"""Caregiver authentication.

Scope: one household — one elder, one caregiver login. That is a deliberate
choice for this phase, recorded in docs/PRIVACY.md, and it is enough to close the
two holes that actually mattered:

  * every endpoint returning health data, transcripts or the action log was open
    to anyone who could reach the port;
  * the S3 presign endpoints would mint an upload or download URL for ANY
    family_id supplied by the caller, so one family could read another's photos.

What this is NOT: multi-tenant. There is no per-user data isolation because there
is exactly one user. Adding a second household means adding an elder_id to every
query — see docs/PRIVACY.md for the migration.

No new dependencies: hashing is hashlib.scrypt and the session cookie is signed
with hmac, both stdlib. A password library would buy nothing here.
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import threading
import time
from pathlib import Path

from fastapi import Cookie, Header, HTTPException, Response, status

SESSION_COOKIE = "ke_session"
SESSION_TTL_SECONDS = int(os.environ.get("SESSION_TTL_SECONDS", 12 * 3600))
TOKEN_VERSION = 1
VALID_ROLES = {"elder", "caregiver"}
MIN_PAIRING_CODE_LENGTH = 16
DEMO_HOUSEHOLD_PATTERN = re.compile(r"^demo_[a-f0-9]{24}$")
DEMO_ELDER_PATTERN = re.compile(r"^elder_[a-f0-9]{24}$")
DEMO_CAREGIVER_PATTERN = re.compile(r"^caregiver_[a-f0-9]{24}$")
DEMO_IP_HASH_PATTERN = re.compile(r"^[a-f0-9]{64}$")

_attempt_lock = threading.Lock()
_attempts: dict[tuple[str, str], tuple[float, int]] = {}
_pairing_lock = threading.Lock()

# scrypt parameters. n=2**15 is the interactive-login recommendation; this runs
# once per login, so the cost is imperceptible to the user and material to an
# attacker. maxmem must be set explicitly: n=2**15, r=8 needs 128*n*r = 32MB,
# which is exactly OpenSSL's default cap, and it raises rather than degrading.
_SCRYPT = {"n": 2**15, "r": 8, "p": 1, "dklen": 32, "maxmem": 64 * 1024 * 1024}


def _secret() -> bytes:
    """The cookie signing key.

    Refuses to fall back to a hardcoded default: a predictable signing key means
    anyone can mint a valid session, which is worse than the service not starting.
    """
    secret = os.environ.get("SESSION_SECRET", "").strip()
    if not secret:
        raise RuntimeError(
            "SESSION_SECRET is not set. Generate one with: openssl rand -hex 32\n"
            "Caregiver endpoints stay locked until it is configured."
        )
    if len(secret) < 32:
        raise RuntimeError("SESSION_SECRET must be at least 32 characters.")
    return secret.encode()


def auth_configured() -> bool:
    """True when caregiver credential login is configured."""
    fixed_household = bool(
        os.environ.get("SESSION_SECRET", "").strip()
        and os.environ.get("HOUSEHOLD_ID", "").strip()
        and os.environ.get("CAREGIVER_EMAIL", "").strip()
        and os.environ.get("CAREGIVER_PASSWORD_HASH", "").strip()
    )
    return fixed_household or bool(os.environ.get("SESSION_SECRET", "").strip() and public_demo_enabled())


def public_demo_enabled() -> bool:
    """Public demo tenants are accepted only after an explicit deployment opt-in."""
    return os.environ.get("PUBLIC_DEMO_MODE", "").strip().lower() == "true"


def session_auth_configured() -> bool:
    """True when signed sessions can be verified; no public-auth fallback."""
    return bool(
        os.environ.get("SESSION_SECRET", "").strip()
        and (os.environ.get("HOUSEHOLD_ID", "").strip() or public_demo_enabled())
    )


def elder_pairing_configured() -> bool:
    """Pairing must be explicitly provisioned and sufficiently long."""
    return bool(
        os.environ.get("ELDER_ID", "").strip()
        and len(os.environ.get("ELDER_PAIRING_CODE", "")) >= MIN_PAIRING_CODE_LENGTH
        and pairing_deployment_safe()
    )


def pairing_deployment_safe() -> bool:
    try:
        replica_count = int(os.environ.get("AUTH_REPLICA_COUNT", "1"))
    except ValueError:
        return False
    known_serverless = any(
        os.environ.get(name)
        for name in ("VERCEL", "AWS_LAMBDA_FUNCTION_NAME", "FUNCTIONS_WORKER_RUNTIME")
    )
    # A per-instance filesystem can never provide cross-instance one-time
    # redemption. An assertion cannot make a known serverless runtime safe.
    if known_serverless:
        return False
    known_multi_host = replica_count > 1
    return not known_multi_host or os.environ.get("PAIRING_SINGLE_HOST", "").lower() == "true"


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------


def hash_password(password: str) -> str:
    """Produce a CAREGIVER_PASSWORD_HASH value. See scripts/set-password.py."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"scrypt${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    """Constant-time password check. Returns False on any malformed hash."""
    try:
        scheme, salt_b64, digest_b64 = stored.split("$")
        if scheme != "scrypt":
            return False
        expected = base64.b64decode(digest_b64)
        actual = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt_b64), **_SCRYPT)
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(expected, actual)


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------


def _sign(payload: bytes) -> str:
    return base64.urlsafe_b64encode(hmac.new(_secret(), payload, hashlib.sha256).digest()).decode().rstrip("=")


def issue_session(subject: str, *, household_id: str | None = None, role: str = "caregiver") -> str:
    """Mint the HMAC token also verified by ``vercel-agent/src/auth.ts``.

    There is deliberately no unsigned development mode.  ``HOUSEHOLD_ID`` is
    required in deployed configuration; the optional argument exists only for
    tightly scoped identity flows and tests.
    """
    # Validate the cryptographic precondition first so operators receive the
    # most useful error when both required variables are missing.
    _secret()
    household_id = household_id or os.environ.get("HOUSEHOLD_ID", "").strip()
    if not household_id:
        raise RuntimeError("HOUSEHOLD_ID is not set; refusing to mint a session.")
    if role not in VALID_ROLES:
        raise ValueError("role must be elder or caregiver")
    payload = json.dumps(
        {"v": TOKEN_VERSION, "sub": subject, "household_id": household_id, "role": role, "exp": int(time.time()) + SESSION_TTL_SECONDS},
        separators=(",", ":"),
    ).encode()
    body = base64.urlsafe_b64encode(payload).decode().rstrip("=")
    return f"{body}.{_sign(payload)}"


def read_session(token: str | None) -> dict | None:
    """Validate signature, expiry, version, household and role."""
    if not session_auth_configured() or not isinstance(token, str) or not token or "." not in token:
        return None

    body, signature = token.rsplit(".", 1)
    try:
        payload = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
    except (ValueError, TypeError):
        return None

    # Signature first, then contents — never parse claims we have not verified.
    if not hmac.compare_digest(signature, _sign(payload)):
        return None

    try:
        claims = json.loads(payload)
    except json.JSONDecodeError:
        return None

    if not isinstance(claims, dict):
        return None

    configured_household = os.environ.get("HOUSEHOLD_ID", "").strip()
    fixed_household = bool(configured_household and claims.get("household_id") == configured_household)
    demo_expiry = claims.get("demo_expires_at")
    demo_household = (
        public_demo_enabled()
        and claims.get("demo") is True
        and isinstance(claims.get("household_id"), str)
        and DEMO_HOUSEHOLD_PATTERN.fullmatch(claims["household_id"]) is not None
        and isinstance(claims.get("elder_id"), str)
        and DEMO_ELDER_PATTERN.fullmatch(claims["elder_id"]) is not None
        and isinstance(claims.get("caregiver_id"), str)
        and DEMO_CAREGIVER_PATTERN.fullmatch(claims["caregiver_id"]) is not None
        and isinstance(claims.get("ip_hash"), str)
        and DEMO_IP_HASH_PATTERN.fullmatch(claims["ip_hash"]) is not None
        and isinstance(demo_expiry, (int, float))
        and not isinstance(demo_expiry, bool)
        and demo_expiry > time.time()
        and isinstance(claims.get("exp"), (int, float))
        and claims["exp"] <= demo_expiry
        and claims.get("sub") in {claims.get("elder_id"), claims.get("caregiver_id")}
    )
    if (
        not isinstance(claims, dict)
        or claims.get("v") != TOKEN_VERSION
        or not isinstance(claims.get("sub"), str)
        or not claims["sub"]
        or not (fixed_household or demo_household)
        or claims.get("role") not in VALID_ROLES
        or (demo_household and claims.get("role") == "elder" and claims.get("sub") != claims.get("elder_id"))
        or (demo_household and claims.get("role") == "caregiver" and claims.get("sub") != claims.get("caregiver_id"))
        or not isinstance(claims.get("exp"), (int, float))
        or isinstance(claims.get("exp"), bool)
        or claims["exp"] <= time.time()
    ):
        return None
    return claims


# ---------------------------------------------------------------------------
# Public identity endpoint throttling
# ---------------------------------------------------------------------------


def check_attempt_limit(client_ip: str, route: str) -> None:
    """Fixed-window, bounded in-process limiter for public identity endpoints."""
    now = time.time()
    limit = max(1, int(os.environ.get("AUTH_RATE_LIMIT_ATTEMPTS", "5")))
    window = max(1, int(os.environ.get("AUTH_RATE_LIMIT_WINDOW_SECONDS", "300")))
    max_keys = max(100, int(os.environ.get("AUTH_RATE_LIMIT_MAX_KEYS", "10000")))
    key = (client_ip or "unknown", route)

    with _attempt_lock:
        expired = [stored_key for stored_key, (started, _) in _attempts.items() if now - started >= window]
        for stored_key in expired:
            _attempts.pop(stored_key, None)
        if len(_attempts) >= max_keys and key not in _attempts:
            oldest = min(_attempts, key=lambda stored_key: _attempts[stored_key][0])
            _attempts.pop(oldest, None)

        started, count = _attempts.get(key, (now, 0))
        if count >= limit:
            retry_after = max(1, math.ceil(window - (now - started)))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Try again later.",
                headers={"Retry-After": str(retry_after)},
            )
        _attempts[key] = (started, count + 1)


def clear_attempt_limit(client_ip: str, route: str) -> None:
    with _attempt_lock:
        _attempts.pop((client_ip or "unknown", route), None)


def reset_attempt_limits_for_tests() -> None:
    """Test isolation hook; production callers should never need this."""
    with _attempt_lock:
        _attempts.clear()


def login(email: str, password: str) -> str:
    """Check credentials and return a session token. Raises 401 on failure."""
    expected_email = os.environ.get("CAREGIVER_EMAIL", "").strip()
    stored_hash = os.environ.get("CAREGIVER_PASSWORD_HASH", "").strip()

    if not expected_email or not stored_hash:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Caregiver login is not configured. Set CAREGIVER_EMAIL and CAREGIVER_PASSWORD_HASH.",
        )

    # Compare both factors before answering, and give one message for either
    # failure, so the response cannot be used to enumerate valid emails.
    email_ok = hmac.compare_digest(email.strip().lower(), expected_email.lower())
    password_ok = verify_password(password, stored_hash)

    if not (email_ok and password_ok):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Email hoặc mật khẩu không đúng.")

    return issue_session(expected_email, role="caregiver")


def _pairing_state_path() -> Path:
    configured = os.environ.get("PAIRING_STATE_PATH", "").strip()
    return Path(configured) if configured else Path(__file__).resolve().parent / "data" / "pairing_state.json"


def _pairing_identifier(code: str) -> str:
    """Stable digest: secret rotation cannot make an old pairing code reusable."""
    household = os.environ.get("HOUSEHOLD_ID", "").strip().encode()
    return hashlib.sha256(b"ke-elder-pairing\0" + household + b"\0" + code.encode()).hexdigest()


def pairing_reuse_for_demo() -> bool:
    """Allow repeated pairing only when an operator explicitly opts into it.

    The default remains single-use. The extra demo guard is deliberate: a
    reusable pairing code is convenient for a live walkthrough but is not a
    safe production authentication policy.
    """
    return (
        os.environ.get("DEMO_MODE", "true").strip().lower() != "false"
        and os.environ.get("PAIRING_REUSE_FOR_DEMO", "").strip().lower() == "true"
    )


@contextlib.contextmanager
def _exclusive_pairing_file_lock(path: Path):
    lock_path = path.with_suffix(path.suffix + ".lock")
    stale_seconds = max(30, int(os.environ.get("PAIRING_LOCK_STALE_SECONDS", "120")))
    wait_seconds = max(1, int(os.environ.get("PAIRING_LOCK_WAIT_SECONDS", "10")))
    deadline = time.time() + wait_seconds
    owner = secrets.token_hex(16)
    while True:
        try:
            fd = os.open(lock_path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(json.dumps({"owner": owner, "created_at": time.time()}))
            break
        except FileExistsError:
            try:
                if time.time() - lock_path.stat().st_mtime > stale_seconds:
                    lock_path.unlink()
                    continue
            except FileNotFoundError:
                continue
            if time.time() >= deadline:
                raise HTTPException(status_code=503, detail="Pairing is busy; try again.")
            time.sleep(0.05)
    try:
        yield
    finally:
        try:
            current = json.loads(lock_path.read_text(encoding="utf-8"))
            if current.get("owner") == owner:
                lock_path.unlink()
        except (OSError, ValueError, json.JSONDecodeError):
            pass


def _consume_pairing_identifier(identifier: str) -> None:
    """Atomically persist one-time use; fail closed if state is unavailable."""
    path = _pairing_state_path()
    with _pairing_lock:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with _exclusive_pairing_file_lock(path):
                _consume_pairing_identifier_locked(path, identifier)
        except HTTPException:
            raise
        except (OSError, ValueError, json.JSONDecodeError) as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Pairing state is unavailable; pairing is disabled.",
            ) from exc


def _consume_pairing_identifier_locked(path: Path, identifier: str) -> None:
    consumed: list[str] = []
    if path.exists():
        payload = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(payload, dict) or not isinstance(payload.get("consumed"), list):
            raise ValueError("invalid pairing state")
        consumed = [item for item in payload["consumed"] if isinstance(item, str)]
    if identifier in consumed:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Pairing code has already been used.")
    path.parent.mkdir(parents=True, exist_ok=True)
    # Bound old rotation identifiers while retaining ample audit-free replay
    # protection. Only one-way identifiers are stored.
    next_payload = {"consumed": [*consumed[-99:], identifier]}
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(next_payload, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def pair_elder_device(pairing_code: str) -> str:
    """Exchange a locally supplied pairing code for a canonical elder session.

    The caller never selects a subject: the pairing code only authorises this
    device for the configured ``ELDER_ID`` in the configured household.
    """
    expected = os.environ.get("ELDER_PAIRING_CODE", "")
    elder_id = os.environ.get("ELDER_ID", "").strip()
    if not elder_id or len(expected) < MIN_PAIRING_CODE_LENGTH or not session_auth_configured() or not pairing_deployment_safe():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Elder device pairing is not configured.")
    # compare_digest has a constant-time implementation for equal-length input;
    # normalise length before comparison so incorrect lengths follow one path.
    supplied = pairing_code.encode()
    expected_bytes = expected.encode()
    supplied = supplied[: len(expected_bytes)].ljust(len(expected_bytes), b"\0")
    if not hmac.compare_digest(supplied, expected_bytes) or len(pairing_code.encode()) != len(expected_bytes):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Pairing code is invalid.")
    if not pairing_reuse_for_demo():
        _consume_pairing_identifier(_pairing_identifier(expected))
    return issue_session(elder_id, role="elder")


def set_session_cookie(response: Response, token: str) -> None:
    secure = os.environ.get("COOKIE_SECURE", "true").strip().lower() != "false"
    domain = os.environ.get("COOKIE_DOMAIN", "").strip() or None
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,  # not readable from JavaScript
        samesite="lax",
        # Secure by default. Local HTTP must explicitly opt out.
        secure=secure,
        path="/",
        # Host-only is the fail-safe localhost default. In production, set a
        # shared parent domain only for trusted same-site subdomains.
        domain=domain,
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        SESSION_COOKIE,
        path="/",
        domain=os.environ.get("COOKIE_DOMAIN", "").strip() or None,
        secure=os.environ.get("COOKIE_SECURE", "true").strip().lower() != "false",
        httponly=True,
        samesite="lax",
    )


# ---------------------------------------------------------------------------
# Dependency
# ---------------------------------------------------------------------------


def _bearer_token(authorization: str | None) -> str | None:
    if isinstance(authorization, str) and authorization.lower().startswith("bearer "):
        return authorization[7:].strip() or None
    return None


async def require_session(
    ke_session: str | None = Cookie(default=None),
    authorization: str | None = Header(default=None),
    # Compatibility only for direct Python callers of the old dependency. It
    # is not an HTTP cookie name and FastAPI never binds a browser value to it.
    xyz_session: str | None = None,
) -> dict:
    """FastAPI dependency guarding every endpoint that exposes personal data.

    Fails closed: if auth is not configured, protected endpoints return 503
    rather than becoming open. An unconfigured deployment must not be a public
    one.
    """
    if not session_auth_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured; protected endpoints are disabled. See .env.example.",
        )

    cookie_token = ke_session if isinstance(ke_session, str) else None
    compat_token = xyz_session if isinstance(xyz_session, str) else None
    claims = read_session(_bearer_token(authorization) or cookie_token or compat_token)
    if not claims:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Cần đăng nhập.")
    if claims.get("v") != TOKEN_VERSION or claims.get("role") not in VALID_ROLES:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Phiên đăng nhập không hợp lệ.")
    if claims.get("demo") is True:
        try:
            from analysis import store

            store.register_demo_subject(claims["elder_id"], float(claims["demo_expires_at"]))
        except (OSError, ValueError, KeyError) as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Demo retention storage is unavailable.",
            ) from exc
    return claims


async def require_caregiver(
    ke_session: str | None = Cookie(default=None), authorization: str | None = Header(default=None), xyz_session: str | None = None
) -> dict:
    """A caregiver-only guard for health data and household configuration."""
    if not auth_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Caregiver authentication is not configured; caregiver endpoints are disabled.",
        )
    claims = await require_session(ke_session, authorization, xyz_session)
    if claims["role"] != "caregiver":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cần quyền người chăm sóc.")
    return claims


def consume_public_demo_usage(claims: dict, kind: str, limit: int) -> None:
    """Apply a durable analytics-side cap to signed public-demo sessions."""
    if claims.get("demo") is not True:
        return
    from analysis import store

    try:
        store.consume_demo_usage(claims["elder_id"], kind, limit)
    except store.DemoUsageLimitError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Bản demo đã đạt giới hạn sử dụng.",
            headers={"Retry-After": "3600"},
        ) from exc
