"""C1 real-token authorization boundaries for both voice endpoints."""

from __future__ import annotations

from collections.abc import Callable

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import auth
import consent as consent_module
from analysis import store
from voice import controller


GOOD_SECRET = "x" * 40
CONFIGURED_ELDER = "configured-elder"
SIGNED_ELDER = "signed-elder"


@pytest.fixture
def voice_client(monkeypatch, tmp_path):
    """The real router, real signed-session dependency, and isolated consent store."""
    monkeypatch.setenv("SESSION_SECRET", GOOD_SECRET)
    monkeypatch.setenv("HOUSEHOLD_ID", "household-test")
    monkeypatch.setenv("ELDER_ID", CONFIGURED_ELDER)
    monkeypatch.setenv("XYZ_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(store, "DATA_DIR", tmp_path)

    app = FastAPI()
    app.include_router(controller.router)
    return TestClient(app)


@pytest.fixture
def backend_spies(monkeypatch):
    calls = {"stt": 0, "tts": 0}

    def transcribe(_data):
        calls["stt"] += 1
        return {"text": "chào bà", "duration_sec": 1.0, "rms": 0.2}

    def synthesize(_text, _speed="normal"):
        calls["tts"] += 1
        return b"RIFF" + b"\0" * 8

    monkeypatch.setattr(controller.stt, "transcribe_bytes", transcribe)
    monkeypatch.setattr(controller.tts, "synthesize", synthesize)
    return calls


ROUTES: tuple[tuple[str, Callable[[TestClient, dict[str, str]], object], str], ...] = (
    (
        "stt",
        lambda client, headers: client.post("/voice/stt", headers=headers, files={"audio": ("a.wav", b"audio")}),
        "stt",
    ),
    (
        "tts",
        lambda client, headers: client.post("/voice/tts", headers=headers, json={"text": "xin chào", "speed": "normal"}),
        "tts",
    ),
)


def _headers(token: str | None) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"} if token else {}


def _assert_backend_untouched(calls: dict[str, int]) -> None:
    assert calls == {"stt": 0, "tts": 0}


@pytest.mark.parametrize(("_name", "route_request", "_backend"), ROUTES, ids=["stt", "tts"])
@pytest.mark.parametrize("failure", ("missing", "invalid", "wrong-household", "expired"))
def test_invalid_sessions_fail_before_consent_or_voice_backend(
    voice_client, backend_spies, monkeypatch, _name, route_request, _backend, failure
):
    """Real bearer tokens must be rejected by ``require_session`` first."""
    consent_lookups = 0
    original_lookup = controller.consent_module.get_consent

    def counted_lookup(elder_id):
        nonlocal consent_lookups
        consent_lookups += 1
        return original_lookup(elder_id)

    monkeypatch.setattr(controller.consent_module, "get_consent", counted_lookup)

    if failure == "missing":
        token = None
    elif failure == "invalid":
        valid_token = auth.issue_session(SIGNED_ELDER, role="elder")
        token = valid_token[:-1] + ("a" if valid_token[-1] != "a" else "b")
    elif failure == "wrong-household":
        token = auth.issue_session(SIGNED_ELDER, household_id="other-household", role="elder")
    else:
        monkeypatch.setattr(auth, "SESSION_TTL_SECONDS", -1)
        token = auth.issue_session(SIGNED_ELDER, role="elder")

    response = route_request(voice_client, _headers(token))

    assert response.status_code == 401
    assert consent_lookups == 0
    _assert_backend_untouched(backend_spies)


@pytest.mark.parametrize(("_name", "route_request", "_backend"), ROUTES, ids=["stt", "tts"])
def test_caregiver_session_cannot_process_voice(voice_client, backend_spies, _name, route_request, _backend):
    response = route_request(voice_client, _headers(auth.issue_session("caregiver", role="caregiver")))

    assert response.status_code == 403
    _assert_backend_untouched(backend_spies)


@pytest.mark.parametrize(("_name", "route_request", "_backend"), ROUTES, ids=["stt", "tts"])
def test_configured_elder_grant_does_not_authorize_another_signed_subject(
    voice_client, backend_spies, _name, route_request, _backend
):
    """Consent belongs to the verified bearer subject, never ``ELDER_ID``."""
    consent_module.set_consent(CONFIGURED_ELDER, "voice_processing", True)
    token = auth.issue_session(SIGNED_ELDER, role="elder")

    denied = route_request(voice_client, _headers(token))

    assert denied.status_code == 403
    _assert_backend_untouched(backend_spies)

    consent_module.set_consent(SIGNED_ELDER, "voice_processing", True)
    allowed = route_request(voice_client, _headers(token))

    assert allowed.status_code == 200
    assert backend_spies[_backend] == 1
    if _backend == "tts":
        assert allowed.headers["content-type"] == "audio/wav"
        assert allowed.content[:4] == b"RIFF"


@pytest.mark.parametrize(("_name", "route_request", "_backend"), ROUTES, ids=["stt", "tts"])
def test_withdrawal_immediately_blocks_the_signed_elder(voice_client, backend_spies, _name, route_request, _backend):
    """The consent store is consulted on every request, not cached at login."""
    token = auth.issue_session(SIGNED_ELDER, role="elder")
    consent_module.set_consent(SIGNED_ELDER, "voice_processing", True)

    allowed = route_request(voice_client, _headers(token))
    assert allowed.status_code == 200
    assert backend_spies[_backend] == 1

    consent_module.set_consent(SIGNED_ELDER, "voice_processing", False)
    backend_spies[_backend] = 0
    withdrawn = route_request(voice_client, _headers(token))

    assert withdrawn.status_code == 403
    _assert_backend_untouched(backend_spies)
