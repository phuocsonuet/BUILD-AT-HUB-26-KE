"""Caregiver authentication and consent.

These guard the two holes that were actually exploitable before P7: every
endpoint returning health data was open, and the S3 presign endpoints would mint
a URL for any family_id the caller named.
"""

import os
import base64
import json
import subprocess
import sys
import time

import pytest
from fastapi import HTTPException, Request
from starlette.responses import Response

import auth
import consent as consent_module

GOOD_SECRET = "x" * 40
PASSWORD = "correct horse battery staple"


@pytest.fixture(autouse=True)
def clean_env(monkeypatch, tmp_path):
    """Each test gets its own env and its own store directory."""
    monkeypatch.setenv("SESSION_SECRET", GOOD_SECRET)
    monkeypatch.setenv("HOUSEHOLD_ID", "household-test")
    monkeypatch.setenv("PAIRING_STATE_PATH", str(tmp_path / "pairing-state.json"))
    for name in (
        "VERCEL",
        "AWS_LAMBDA_FUNCTION_NAME",
        "FUNCTIONS_WORKER_RUNTIME",
        "PAIRING_SINGLE_HOST",
        "PAIRING_REUSE_FOR_DEMO",
        "DEMO_MODE",
        "AUTH_REPLICA_COUNT",
        "PUBLIC_DEMO_MODE",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("XYZ_DATA_DIR", str(tmp_path))
    auth.reset_attempt_limits_for_tests()
    # analysis.store caches DATA_DIR at import; point it at the temp dir.
    from analysis import store

    monkeypatch.setattr(store, "DATA_DIR", tmp_path)
    yield
    auth.reset_attempt_limits_for_tests()


def request_from(ip: str = "127.0.0.1") -> Request:
    return Request({"type": "http", "method": "POST", "path": "/", "headers": [], "client": (ip, 12345)})


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------


def test_password_roundtrip():
    stored = auth.hash_password(PASSWORD)
    assert stored.startswith("scrypt$")
    assert auth.verify_password(PASSWORD, stored) is True


def test_wrong_password_rejected():
    stored = auth.hash_password(PASSWORD)
    assert auth.verify_password("wrong", stored) is False
    assert auth.verify_password("", stored) is False


def test_password_salt_is_unique():
    """Two identical passwords must not produce the same hash."""
    assert auth.hash_password(PASSWORD) != auth.hash_password(PASSWORD)


def test_malformed_hash_is_rejected_not_crashed():
    for garbage in ("", "garbage", "scrypt$only-two", "bcrypt$a$b", "scrypt$!!!$!!!"):
        assert auth.verify_password(PASSWORD, garbage) is False


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------


def test_session_roundtrip():
    token = auth.issue_session("caregiver@example.com")
    claims = auth.read_session(token)
    assert claims["sub"] == "caregiver@example.com"
    assert claims["v"] == 1 and claims["household_id"] == "household-test" and claims["role"] == "caregiver"


def test_tampered_session_is_rejected():
    token = auth.issue_session("caregiver@example.com")

    # Flipped signature.
    assert auth.read_session(token[:-4] + "AAAA") is None
    # Swapped payload, original signature — the forgery this must stop.
    forged_body = auth.base64.urlsafe_b64encode(b'{"sub":"attacker","exp":9999999999}').decode().rstrip("=")
    assert auth.read_session(f"{forged_body}.{token.rsplit('.', 1)[1]}") is None


def test_garbage_tokens_are_rejected():
    for garbage in (None, "", "nonsense", "a.b", "....", "x" * 500):
        assert auth.read_session(garbage) is None


def test_expired_session_is_rejected(monkeypatch):
    monkeypatch.setattr(auth, "SESSION_TTL_SECONDS", -1)
    assert auth.read_session(auth.issue_session("caregiver@example.com")) is None


def test_session_signed_with_a_different_secret_is_rejected(monkeypatch):
    token = auth.issue_session("caregiver@example.com")
    monkeypatch.setenv("SESSION_SECRET", "y" * 40)
    assert auth.read_session(token) is None


def test_role_and_household_are_part_of_the_signed_claims(monkeypatch):
    token = auth.issue_session("default", role="elder")
    claims = auth.read_session(token)
    assert claims and claims["role"] == "elder"
    monkeypatch.setenv("CAREGIVER_EMAIL", "caregiver@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))
    monkeypatch.setenv("HOUSEHOLD_ID", "another-household")
    # Signature remains valid but the dependency must deny cross-household use.
    import asyncio
    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth.require_session(ke_session=token))
    assert exc.value.status_code == 401


def test_weak_or_missing_secret_refuses_to_sign(monkeypatch):
    """A predictable signing key would let anyone mint a session."""
    monkeypatch.delenv("SESSION_SECRET")
    with pytest.raises(RuntimeError, match="SESSION_SECRET"):
        auth.issue_session("caregiver@example.com")

    monkeypatch.setenv("SESSION_SECRET", "short")
    with pytest.raises(RuntimeError, match="at least 32"):
        auth.issue_session("caregiver@example.com")


def _public_demo_token(role: str = "elder") -> str:
    suffix = "1" * 24
    now = int(time.time())
    claims = {
        "v": 1,
        "sub": f"{role}_{suffix}",
        "household_id": f"demo_{suffix}",
        "role": role,
        "exp": now + 7200,
        "demo": True,
        "demo_expires_at": now + 86400,
        "elder_id": f"elder_{suffix}",
        "caregiver_id": f"caregiver_{suffix}",
        "ip_hash": "a" * 64,
    }
    payload = json.dumps(claims, separators=(",", ":")).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    return f"{body}.{auth._sign(payload)}"


def test_public_demo_session_accepts_dynamic_household_and_scopes_elder(monkeypatch):
    import asyncio
    from server import _scoped_elder_id

    monkeypatch.delenv("HOUSEHOLD_ID")
    monkeypatch.setenv("PUBLIC_DEMO_MODE", "true")
    claims = asyncio.run(auth.require_session(ke_session=_public_demo_token("caregiver")))
    assert claims["household_id"].startswith("demo_")
    assert _scoped_elder_id(None, claims) == claims["elder_id"]
    with pytest.raises(HTTPException) as exc:
        _scoped_elder_id("elder_outside", claims)
    assert exc.value.status_code == 403

    monkeypatch.setenv("PUBLIC_DEMO_MODE", "false")
    assert auth.read_session(_public_demo_token()) is None


def test_public_demo_analytics_data_is_purged_after_expiry():
    from analysis import store

    elder_id = "elder_" + "2" * 24
    store.register_demo_subject(elder_id, time.time() + 60)
    store._write("sessions.json", [{"elder_id": elder_id}, {"elder_id": "default"}])
    store._write("baselines.json", {elder_id: {"elder_id": elder_id, "history": {}}, "default": {}})
    store._write("consent.json", {elder_id: {"granted": {}}, "default": {}})
    store._write("manual_vitals.json", [{"elder_id": elder_id}, {"elder_id": "default"}])

    receipt = store.purge_expired_demo_subjects(time.time() + 61)
    assert receipt == {"subjects": 1, "sessions": 1, "baselines": 1, "consents": 1, "manual_vitals": 1}
    assert store._read("sessions.json", []) == [{"elder_id": "default"}]


# ---------------------------------------------------------------------------
# Elder device pairing
# ---------------------------------------------------------------------------


def test_elder_pairing_issues_canonical_elder_session(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")

    token = auth.pair_elder_device("pairing-code-2026")
    claims = auth.read_session(token)
    assert claims and claims["role"] == "elder" and claims["sub"] == "ba-lan"
    assert claims["household_id"] == "household-test" and claims["exp"] > 0


def test_pair_elder_endpoint_sets_http_only_cookie_and_status_hides_code(monkeypatch):
    import asyncio
    from auth_controller import ElderPairRequest, pair_elder, status

    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    response = Response()
    result = asyncio.run(
        pair_elder(ElderPairRequest(pairing_code="pairing-code-2026"), response, request_from())
    )
    assert result == {"ok": True, "role": "elder"}
    assert "HttpOnly" in response.headers["set-cookie"] and "pairing-code-2026" not in response.headers["set-cookie"]
    pairing_status = asyncio.run(status())
    assert pairing_status["elder_pairing_configured"] is True
    assert "pairing_code" not in pairing_status


def test_elder_pairing_rejects_incorrect_or_missing_configuration(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("wrong-pairing-code")
    assert exc.value.status_code == 401

    monkeypatch.delenv("ELDER_PAIRING_CODE")
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("pairing-code-2026")
    assert exc.value.status_code == 503


def test_pairing_code_is_single_use_persistently_and_rotation_works(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    auth.pair_elder_device("pairing-code-2026")

    # pair_elder_device re-reads the file on every call, matching a fresh
    # process after restart; plaintext must never be persisted.
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("pairing-code-2026")
    assert exc.value.status_code == 409
    state_text = (auth._pairing_state_path()).read_text(encoding="utf-8")
    assert "pairing-code-2026" not in state_text

    monkeypatch.setenv("SESSION_SECRET", "z" * 40)
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("pairing-code-2026")
    assert exc.value.status_code == 409

    monkeypatch.setenv("ELDER_PAIRING_CODE", "rotated-code-2027")
    claims = auth.read_session(auth.pair_elder_device("rotated-code-2027"))
    assert claims and claims["role"] == "elder"


def test_demo_pairing_reuse_is_explicit_and_disabled_for_non_demo(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    monkeypatch.setenv("DEMO_MODE", "true")
    monkeypatch.setenv("PAIRING_REUSE_FOR_DEMO", "true")

    auth.pair_elder_device("pairing-code-2026")
    auth.pair_elder_device("pairing-code-2026")

    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "production-code-2027")
    auth.pair_elder_device("production-code-2027")
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("production-code-2027")
    assert exc.value.status_code == 409


def test_pairing_fails_closed_on_known_multi_host_without_explicit_constraint(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    monkeypatch.setenv("AUTH_REPLICA_COUNT", "2")
    assert auth.elder_pairing_configured() is False
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("pairing-code-2026")
    assert exc.value.status_code == 503

    monkeypatch.setenv("PAIRING_SINGLE_HOST", "true")
    assert auth.elder_pairing_configured() is True


@pytest.mark.parametrize("serverless_marker", ["VERCEL", "AWS_LAMBDA_FUNCTION_NAME", "FUNCTIONS_WORKER_RUNTIME"])
def test_known_serverless_pairing_cannot_be_overridden(monkeypatch, serverless_marker):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    monkeypatch.setenv("PAIRING_SINGLE_HOST", "true")
    monkeypatch.setenv(serverless_marker, "1")

    assert auth.pairing_deployment_safe() is False
    assert auth.elder_pairing_configured() is False
    with pytest.raises(HTTPException) as exc:
        auth.pair_elder_device("pairing-code-2026")
    assert exc.value.status_code == 503


def test_pairing_redemption_is_atomic_across_processes(monkeypatch, tmp_path):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    start_path = tmp_path / "start"
    backend_dir = os.path.dirname(auth.__file__)
    code = """
import os, time
from pathlib import Path
from fastapi import HTTPException
from auth import pair_elder_device
while not Path(os.environ["PAIRING_TEST_START"]).exists():
    time.sleep(0.005)
try:
    pair_elder_device(os.environ["ELDER_PAIRING_CODE"])
    print("OK")
except HTTPException as exc:
    print(f"ERR:{exc.status_code}")
"""
    process_env = os.environ.copy()
    process_env["PAIRING_TEST_START"] = str(start_path)
    processes = [
        subprocess.Popen(
            [sys.executable, "-c", code],
            cwd=backend_dir,
            env=process_env,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
        )
        for _ in range(2)
    ]
    start_path.touch()
    results = [process.communicate(timeout=15) for process in processes]
    assert all(process.returncode == 0 for process in processes), results
    outcomes = [stdout.strip() for stdout, _stderr in results]
    assert outcomes.count("OK") == 1
    assert outcomes.count("ERR:409") == 1


def test_paired_elder_session_tamper_and_expiry_are_rejected(monkeypatch):
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")
    token = auth.pair_elder_device("pairing-code-2026")
    assert auth.read_session(token[:-4] + "AAAA") is None
    monkeypatch.setattr(auth, "SESSION_TTL_SECONDS", -1)
    monkeypatch.setenv("ELDER_PAIRING_CODE", "rotated-code-2027")
    assert auth.read_session(auth.pair_elder_device("rotated-code-2027")) is None


def test_session_cookie_domain_is_optional_and_consistent_on_logout(monkeypatch):
    token = auth.issue_session("caregiver@example.com")
    host_only = Response()
    auth.set_session_cookie(host_only, token)
    assert "HttpOnly" in host_only.headers["set-cookie"] and "Domain=" not in host_only.headers["set-cookie"]
    assert "Secure" in host_only.headers["set-cookie"]

    monkeypatch.setenv("COOKIE_DOMAIN", ".ke.example")
    shared = Response()
    auth.set_session_cookie(shared, token)
    assert "Domain=.ke.example" in shared.headers["set-cookie"]
    cleared = Response()
    auth.clear_session_cookie(cleared)
    assert "Domain=.ke.example" in cleared.headers["set-cookie"]
    assert "Secure" in cleared.headers["set-cookie"]

    monkeypatch.setenv("COOKIE_SECURE", "false")
    local = Response()
    auth.set_session_cookie(local, token)
    assert "Secure" not in local.headers["set-cookie"]


def test_public_identity_attempts_are_throttled_per_ip_and_route(monkeypatch):
    monkeypatch.setenv("AUTH_RATE_LIMIT_ATTEMPTS", "2")
    monkeypatch.setenv("AUTH_RATE_LIMIT_WINDOW_SECONDS", "60")
    auth.check_attempt_limit("203.0.113.7", "login")
    auth.check_attempt_limit("203.0.113.7", "login")
    with pytest.raises(HTTPException) as exc:
        auth.check_attempt_limit("203.0.113.7", "login")
    assert exc.value.status_code == 429
    assert int(exc.value.headers["Retry-After"]) > 0

    # A separate public route and separate source have independent budgets.
    auth.check_attempt_limit("203.0.113.7", "pair-elder")
    auth.check_attempt_limit("203.0.113.8", "login")


# ---------------------------------------------------------------------------
# Login
# ---------------------------------------------------------------------------


def test_login_succeeds_with_correct_credentials(monkeypatch):
    monkeypatch.setenv("CAREGIVER_EMAIL", "minhanh@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))

    token = auth.login("minhanh@example.com", PASSWORD)
    assert auth.read_session(token)["sub"] == "minhanh@example.com"


def test_login_is_case_insensitive_on_email(monkeypatch):
    monkeypatch.setenv("CAREGIVER_EMAIL", "minhanh@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))
    assert auth.login("MinhAnh@Example.com", PASSWORD)


def test_login_rejects_bad_credentials(monkeypatch):
    monkeypatch.setenv("CAREGIVER_EMAIL", "minhanh@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))

    for email, password in [
        ("minhanh@example.com", "wrong"),
        ("attacker@example.com", PASSWORD),
        ("attacker@example.com", "wrong"),
    ]:
        with pytest.raises(HTTPException) as exc:
            auth.login(email, password)
        assert exc.value.status_code == 401
        # One message for both failure modes, so the response cannot be used to
        # discover whether an email is the configured one.
        assert exc.value.detail == "Email hoặc mật khẩu không đúng."


def test_login_unavailable_when_not_configured(monkeypatch):
    monkeypatch.delenv("CAREGIVER_EMAIL", raising=False)
    monkeypatch.delenv("CAREGIVER_PASSWORD_HASH", raising=False)

    with pytest.raises(HTTPException) as exc:
        auth.login("anyone@example.com", PASSWORD)
    assert exc.value.status_code == 503


def test_auth_status_uses_full_session_semantics_and_reports_role(monkeypatch):
    import asyncio
    import json
    from auth_controller import status

    monkeypatch.setenv("CAREGIVER_EMAIL", "minhanh@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))
    monkeypatch.setenv("ELDER_ID", "ba-lan")
    monkeypatch.setenv("ELDER_PAIRING_CODE", "pairing-code-2026")

    caregiver = asyncio.run(status(auth.issue_session("minhanh@example.com", role="caregiver")))
    assert caregiver["caregiver_login_configured"] is True
    assert caregiver["authenticated"] is True
    assert caregiver["caregiver_authenticated"] is True
    assert caregiver["role"] == "caregiver"

    elder = asyncio.run(status(auth.issue_session("ba-lan", role="elder")))
    assert elder["authenticated"] is True
    assert elder["caregiver_authenticated"] is False
    assert elder["role"] == "elder"

    def forged_claims(**updates):
        claims = {
            "v": 1,
            "sub": "ba-lan",
            "household_id": "household-test",
            "role": "elder",
            "exp": int(auth.time.time()) + 60,
            **updates,
        }
        payload = json.dumps(claims, separators=(",", ":")).encode()
        body = auth.base64.urlsafe_b64encode(payload).decode().rstrip("=")
        return f"{body}.{auth._sign(payload)}"

    for invalid in (
        forged_claims(v=2),
        forged_claims(household_id="another-household"),
        forged_claims(exp=1),
        forged_claims(role="operator"),
    ):
        result = asyncio.run(status(invalid))
        assert result["authenticated"] is False
        assert result["caregiver_authenticated"] is False
        assert result["role"] is None


# ---------------------------------------------------------------------------
# The guard
# ---------------------------------------------------------------------------


def test_guard_fails_closed_when_auth_not_configured(monkeypatch):
    """An unconfigured deployment must not become a public one."""
    import asyncio

    monkeypatch.delenv("CAREGIVER_EMAIL", raising=False)
    monkeypatch.delenv("CAREGIVER_PASSWORD_HASH", raising=False)
    assert auth.auth_configured() is False

    with pytest.raises(HTTPException) as exc:
        asyncio.run(auth.require_caregiver(xyz_session="anything"))
    assert exc.value.status_code == 503


def test_guard_rejects_missing_and_forged_cookies(monkeypatch):
    import asyncio

    monkeypatch.setenv("CAREGIVER_EMAIL", "minhanh@example.com")
    monkeypatch.setenv("CAREGIVER_PASSWORD_HASH", auth.hash_password(PASSWORD))

    for cookie in (None, "", "forged.token"):
        with pytest.raises(HTTPException) as exc:
            asyncio.run(auth.require_caregiver(xyz_session=cookie))
        assert exc.value.status_code == 401

    valid = auth.login("minhanh@example.com", PASSWORD)
    assert asyncio.run(auth.require_caregiver(xyz_session=valid))["sub"] == "minhanh@example.com"


def test_omitted_elder_id_resolves_canonical_id_and_explicit_mismatch_is_rejected(monkeypatch):
    from server import _scoped_elder_id

    monkeypatch.setenv("ELDER_ID", "ba-lan")
    claims = {"sub": "ba-lan", "role": "elder", "household_id": "household-test"}
    assert _scoped_elder_id(None, claims) == "ba-lan"
    assert _scoped_elder_id("ba-lan", claims) == "ba-lan"
    with pytest.raises(HTTPException) as exc:
        _scoped_elder_id("default", claims)
    assert exc.value.status_code == 403


# ---------------------------------------------------------------------------
# Consent
# ---------------------------------------------------------------------------


def test_consent_defaults_to_nothing_granted():
    """Consent must be given, never assumed."""
    state = consent_module.get_consent("test-elder")
    assert all(granted is False for granted in state["granted"].values())
    assert state["may_process_voice"] is False
    assert state["may_store_transcript"] is False
    assert state["may_analyse_trends"] is False


def test_consent_can_be_granted_and_withdrawn():
    consent_module.set_consent("test-elder", "voice_processing", True)
    consent_module.set_consent("test-elder", "communication_trends", True)

    state = consent_module.get_consent("test-elder")
    assert state["may_analyse_trends"] is True

    consent_module.set_consent("test-elder", "communication_trends", False)
    assert consent_module.get_consent("test-elder")["may_analyse_trends"] is False


def test_transcript_storage_requires_both_consents():
    """store_transcript alone is not enough without voice_processing."""
    consent_module.set_consent("test-elder", "store_transcript", True)
    assert consent_module.get_consent("test-elder")["may_store_transcript"] is False

    consent_module.set_consent("test-elder", "voice_processing", True)
    assert consent_module.get_consent("test-elder")["may_store_transcript"] is True


def test_consent_changes_are_audited():
    consent_module.set_consent("test-elder", "voice_processing", True, actor="elder")
    consent_module.set_consent("test-elder", "voice_processing", False, actor="caregiver")

    history = consent_module.get_consent("test-elder")["history"]
    assert len(history) == 2
    assert history[0]["granted"] is True and history[0]["actor"] == "elder"
    assert history[1]["granted"] is False and history[1]["actor"] == "caregiver"
    assert all(entry["at"] for entry in history), "every change must be timestamped"
    assert history[-1]["policy_version"] == consent_module.POLICY_VERSION
    assert consent_module.get_consent("test-elder")["updated_at"]


def test_withdraw_all_clears_everything():
    for key in consent_module.CONSENT_KEYS:
        consent_module.set_consent("test-elder", key, True)

    state = consent_module.withdraw_all("test-elder")
    assert all(granted is False for granted in state["granted"].values())


def test_unknown_consent_item_is_rejected():
    with pytest.raises(ValueError, match="Unknown consent item"):
        consent_module.set_consent("test-elder", "invent_something", True)


def test_human_review_acknowledgement_is_scoped_and_not_clinical():
    from analysis import store

    store.save_session(
        {"session_id": "needs-review", "human_review": {"required": True}, "is_diagnosis": False},
        "",
        consent_to_store_transcript=False,
        elder_id="test-elder",
    )
    assert store.acknowledge_human_review("other-elder", "needs-review", "caregiver@example.com") is None
    ack = store.acknowledge_human_review("test-elder", "needs-review", "caregiver@example.com", "Called family")
    assert ack and ack["human_review"]["acknowledged"] is True
    assert ack["human_review"]["is_clinical_signoff"] is False


def test_caregiver_wellbeing_endpoints_require_elder_family_sharing_consent():
    """Household authentication is not permission to read the elder's analysis."""
    import asyncio

    from analysis import store
    from server import (
        ReviewAcknowledgment,
        acknowledge_human_review,
        get_baseline,
        get_latest_session,
        get_sessions,
        get_trend,
        privacy_summary,
    )

    caregiver_claims = {"sub": "caregiver@example.com", "role": "caregiver", "household_id": "household-test"}
    store.save_session(
        {
            "session_id": "sharing-gate",
            "session_date": "2026-08-03",
            "risk_level": "FOLLOW_UP",
            "confidence": 0.0,
            "quality": {},
            "metrics": {},
            "human_review": {"required": True},
            "is_diagnosis": False,
        },
        "private stored words",
        consent_to_store_transcript=False,
        elder_id="default",
    )

    protected_reads = (
        lambda: get_sessions(claims=caregiver_claims),
        lambda: get_latest_session(claims=caregiver_claims),
        lambda: get_trend(claims=caregiver_claims),
        lambda: get_baseline(claims=caregiver_claims),
        lambda: privacy_summary(claims=caregiver_claims),
        lambda: acknowledge_human_review("sharing-gate", ReviewAcknowledgment(), claims=caregiver_claims),
    )
    for endpoint in protected_reads:
        with pytest.raises(HTTPException) as exc:
            asyncio.run(endpoint())
        assert exc.value.status_code == 403
        assert exc.value.detail == "The elder has not consented to share wellbeing data with family."

    # The elder's own explicit preference releases only the scoped record.
    consent_module.set_consent("default", "share_with_family", True, actor="elder")
    assert consent_module.get_consent("default")["may_share_with_family"] is True

    sessions = asyncio.run(get_sessions(claims=caregiver_claims))
    assert [session["analysis"]["session_id"] for session in sessions] == ["sharing-gate"]
    assert asyncio.run(get_latest_session(claims=caregiver_claims))["analysis"]["session_id"] == "sharing-gate"
    assert isinstance(asyncio.run(get_trend(claims=caregiver_claims)), dict)
    assert asyncio.run(get_baseline(claims=caregiver_claims))["elder_id"] == "default"
    assert asyncio.run(privacy_summary(claims=caregiver_claims))["sessions_stored"] == 1
    review = asyncio.run(acknowledge_human_review("sharing-gate", ReviewAcknowledgment(), claims=caregiver_claims))
    assert review["human_review"]["acknowledged"] is True

    # Consent never broadens the household's canonical elder scope.
    with pytest.raises(HTTPException) as exc:
        asyncio.run(get_sessions(elder_id="another-elder", claims=caregiver_claims))
    assert exc.value.status_code == 403
