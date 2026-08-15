import os
import random
import string
import requests
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlencode

from dotenv import load_dotenv

load_dotenv()
load_dotenv(Path(__file__).resolve().parent.parent / ".env")

AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth"
TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token"
API_BASE = "https://api.prod.whoop.com/developer"
SCOPES = "read:sleep read:cycles read:recovery offline"

BACKEND_BASE_URL = os.environ.get("BACKEND_BASE_URL", "http://localhost:8000").rstrip("/")
REDIRECT_URI = f"{BACKEND_BASE_URL}/whoop/callback"
OAUTH_STATES: dict[str, bool] = {}

WHOOP_DIR = Path(__file__).resolve().parent


def _creds() -> tuple[str, str]:
    """WHOOP credentials, read lazily.

    Read at call time, not import time: the analytics service must boot (and
    DEMO_MODE must work) on a machine with no WHOOP account at all.
    """
    client_id = os.environ.get("WHOOP_CLIENT_ID", "").strip()
    client_secret = os.environ.get("WHOOP_CLIENT_SECRET", "").strip()
    if not client_id or not client_secret:
        raise ValueError(
            "WHOOP is not configured. Set WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET, "
            "or use DEMO_MODE / the manual-entry source instead."
        )
    return client_id, client_secret


REFRESH_TOKEN_FILE = WHOOP_DIR / ".whoop_refresh_token"


def _get_refresh_token() -> str | None:
    token = os.environ.get("WHOOP_REFRESH_TOKEN", "").strip()
    if token:
        return token
    if REFRESH_TOKEN_FILE.exists():
        return REFRESH_TOKEN_FILE.read_text().strip() or None
    return None


def _set_refresh_token(token: str) -> None:
    REFRESH_TOKEN_FILE.write_text(token)


def refresh_access_token() -> tuple[str, str]:
    token = _get_refresh_token()
    if not token:
        raise RuntimeError("No refresh token. Connect WHOOP once from the dashboard (or set WHOOP_REFRESH_TOKEN after running OAuth).")
    client_id, client_secret = _creds()
    resp = requests.post(
        TOKEN_URL,
        data={
            "grant_type": "refresh_token",
            "refresh_token": token,
            "client_id": client_id,
            "client_secret": client_secret,
            "scope": SCOPES,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    if resp.status_code in (400, 401):
        try:
            err = resp.json()
            if err.get("error") == "invalid_grant" or resp.status_code == 401:
                if REFRESH_TOKEN_FILE.exists():
                    REFRESH_TOKEN_FILE.unlink()
                raise RuntimeError("Whoop refresh token expired or was revoked. Connect WHOOP again from the dashboard.")
        except (ValueError, KeyError):
            pass
    resp.raise_for_status()
    data = resp.json()
    new_refresh = data.get("refresh_token") or token
    if new_refresh != token:
        _set_refresh_token(new_refresh)
    return data["access_token"], new_refresh


def get_auth_url() -> str:
    client_id, _ = _creds()
    state = "".join(random.choices(string.ascii_letters + string.digits, k=12))
    OAUTH_STATES[state] = True
    params = {
        "client_id": client_id,
        "redirect_uri": REDIRECT_URI,
        "response_type": "code",
        "scope": SCOPES,
        "state": state,
    }
    return f"{AUTH_URL}?{urlencode(params)}"


def exchange_code_for_token(code: str, state: str) -> None:
    if state not in OAUTH_STATES:
        raise ValueError("invalid or expired state")
    del OAUTH_STATES[state]
    client_id, client_secret = _creds()
    resp = requests.post(
        TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": REDIRECT_URI,
        },
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    resp.raise_for_status()
    data = resp.json()
    new_refresh = data.get("refresh_token")
    if new_refresh:
        _set_refresh_token(new_refresh)


def is_whoop_connected() -> bool:
    return _get_refresh_token() is not None


def get_access_token() -> str:
    if not _get_refresh_token():
        # Never start an interactive flow here — this runs inside a request handler.
        # The caregiver connects WHOOP via /whoop/auth-url + /whoop/callback.
        raise ValueError("WHOOP not connected. Connect it from the dashboard first.")
    access_token, _ = refresh_access_token()
    return access_token


def get_weekly_sleep() -> list[dict]:
    access_token = get_access_token()
    end_time = datetime.utcnow()
    start_time = end_time - timedelta(days=DEFAULT_RANGE_DAYS)
    params = {
        "start": start_time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end": end_time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "limit": 25,
    }
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }
    url = f"{API_BASE}/v2/activity/sleep"
    response = requests.get(url, headers=headers, params=params)
    response.raise_for_status()
    data = response.json()
    return data.get("records", [])


def _auth_headers() -> dict:
    access_token = get_access_token()
    return {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    }


DEFAULT_RANGE_DAYS = 7


def _default_range_params() -> dict:
    end_time = datetime.utcnow()
    start_time = end_time - timedelta(days=DEFAULT_RANGE_DAYS)
    return {
        "start": start_time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "end": end_time.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "limit": 25,
    }


def get_weekly_cycle() -> list[dict]:
    url = f"{API_BASE}/v2/cycle"
    response = requests.get(url, headers=_auth_headers(), params=_default_range_params())
    response.raise_for_status()
    data = response.json()
    return data.get("records", [])


def get_weekly_recovery() -> list[dict]:
    url = f"{API_BASE}/v2/recovery"
    response = requests.get(url, headers=_auth_headers(), params=_default_range_params())
    response.raise_for_status()
    data = response.json()
    return data.get("records", [])


if __name__ == "__main__":
    import json
    print(json.dumps(get_weekly_sleep(), indent=2))
