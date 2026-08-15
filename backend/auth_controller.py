"""Caregiver login endpoints."""

import os

from fastapi import APIRouter, Cookie, Depends, Request, Response
from pydantic import BaseModel, EmailStr, Field

from auth import (
    SESSION_COOKIE,
    auth_configured,
    check_attempt_limit,
    clear_attempt_limit,
    clear_session_cookie,
    elder_pairing_configured,
    login,
    pair_elder_device,
    pairing_deployment_safe,
    public_demo_enabled,
    require_caregiver,
    set_session_cookie,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: EmailStr
    # Long enough to be worth having, short enough not to be a DoS vector.
    password: str = Field(min_length=8, max_length=200)


class ElderPairRequest(BaseModel):
    pairing_code: str = Field(min_length=16, max_length=256)


@router.get("/status")
async def status(ke_session: str | None = Cookie(default=None)):
    """Whether login is configured, and whether the caller is logged in.

    Unauthenticated by design — the dashboard needs this to decide whether to
    show a login form. It reveals no personal data.
    """
    from auth import read_session

    claims = read_session(ke_session)
    return {
        # Compatibility with the existing caregiver login UI.
        "configured": auth_configured(),
        "caregiver_login_configured": auth_configured(),
        "elder_pairing_configured": elder_pairing_configured(),
        "pairing_deployment_safe": pairing_deployment_safe(),
        "pairing_state_backend": "single-host-shared-filesystem",
        "authenticated": claims is not None,
        "caregiver_authenticated": claims is not None and claims["role"] == "caregiver",
        "role": claims.get("role") if claims else None,
        "public_demo_mode": public_demo_enabled(),
        "demo_session": claims is not None and claims.get("demo") is True,
        "cookie_name": SESSION_COOKIE,
    }


@router.post("/login")
async def do_login(req: LoginRequest, response: Response, request: Request):
    client_ip = request.client.host if request.client else "unknown"
    check_attempt_limit(client_ip, "login")
    token = login(req.email, req.password)
    clear_attempt_limit(client_ip, "login")
    set_session_cookie(response, token)
    return {"ok": True, "email": os.environ.get("CAREGIVER_EMAIL")}


@router.post("/pair-elder")
async def pair_elder(req: ElderPairRequest, response: Response, request: Request):
    """Pair an elder-owned device; code and token are never returned in JSON."""
    client_ip = request.client.host if request.client else "unknown"
    check_attempt_limit(client_ip, "pair-elder")
    token = pair_elder_device(req.pairing_code)
    clear_attempt_limit(client_ip, "pair-elder")
    set_session_cookie(response, token)
    return {"ok": True, "role": "elder"}


@router.post("/logout")
async def do_logout(response: Response):
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me")
async def me(caregiver: dict = Depends(require_caregiver)):
    return {"email": caregiver.get("sub"), "household_id": caregiver.get("household_id"), "role": caregiver.get("role")}
