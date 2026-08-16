"""Kề analytics service.

Serves Vietnamese speech (STT/TTS), communication-pattern analysis, WHOOP data
and family media for the caregiver dashboard.
"""

import asyncio
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

load_dotenv()

# ponytail: repo root on sys.path so `shared/` is importable without a build
# step. Swap for a proper path dependency if this ever becomes a real package.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from analysis import analyze, analyze_trend, store, vi_text
from analysis.ai_summary import generate_caregiver_summary
from auth import (
    auth_configured,
    consume_public_demo_usage,
    elder_pairing_configured,
    pairing_deployment_safe,
    require_caregiver,
    require_session,
)
from auth_controller import router as auth_router
import consent as consent_module
from companionship.controller import router as companionship_router
from shared.product import DEMO_MODE, LOCALE, PRODUCT_NAME, STORE_RAW_AUDIO, now_vn
from voice.controller import router as voice_router
from wearables.controller import router as wearables_router
from whoop.controller import router as whoop_router

@asynccontextmanager
async def lifespan(_: FastAPI):
    stop = asyncio.Event()
    cleanup_task: asyncio.Task | None = None
    if os.environ.get("PUBLIC_DEMO_MODE", "").strip().lower() == "true":
        store.purge_expired_demo_subjects()

        async def cleanup_loop():
            while not stop.is_set():
                try:
                    await asyncio.wait_for(stop.wait(), timeout=15 * 60)
                except TimeoutError:
                    store.purge_expired_demo_subjects()

        cleanup_task = asyncio.create_task(cleanup_loop())
    try:
        yield
    finally:
        stop.set()
        if cleanup_task is not None:
            await cleanup_task


app = FastAPI(title=f"{PRODUCT_NAME} analytics", lifespan=lifespan)

# CORS: explicit origins only. '*' would let any site read an elder's health
# data from a caregiver's logged-in browser.
_origins = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "http://localhost:3002").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.include_router(auth_router)
app.include_router(companionship_router, prefix="/companionship")
app.include_router(whoop_router)
app.include_router(voice_router)
app.include_router(wearables_router)


# ---------------------------------------------------------------------------
# Requests
# ---------------------------------------------------------------------------


class TranscriptRequest(BaseModel):
    transcript: str
    session_id: str = ""
    session_date: str = ""
    elder_id: str | None = None
    #: From the STT step. Without these, speech rate cannot be computed and the
    #: analyser lowers its own confidence rather than guessing.
    duration_sec: float | None = None
    rms: float | None = None
    #: Transcripts are stored only when the elder has consented.
    consent_to_store_transcript: bool = False


class DeleteRequest(BaseModel):
    elder_id: str | None = None
    scope: str = Field(default="transcripts", pattern="^(transcripts|everything)$")


class ReviewAcknowledgment(BaseModel):
    elder_id: str | None = None
    note: str = Field(default="", max_length=500)


def _scoped_elder_id(requested: str | None, claims: dict) -> str:
    """Keep this pilot's single household from becoming an arbitrary-ID API.

    A deployed household may set ``ELDER_ID``.  The safe demo default remains
    ``default``; requests for any other id are rejected rather than selecting
    another record on disk.
    """
    elder_id = (
        claims.get("elder_id")
        if claims.get("demo") is True
        else os.environ.get("ELDER_ID", "default").strip() or "default"
    )
    if not isinstance(elder_id, str) or not elder_id:
        raise HTTPException(status_code=401, detail="The signed elder identity is invalid.")
    if requested is not None and requested != elder_id:
        raise HTTPException(status_code=403, detail="Elder is outside this household.")
    return elder_id


def _require_family_sharing(elder_id: str) -> None:
    """Fail closed before a caregiver reads an elder's wellbeing information.

    Authentication proves household membership; it does not replace the elder's
    separate decision to share analysis data with family. The endpoint returns
    a clear non-disclosure response rather than an empty result that could be
    confused with an uneventful day.
    """
    if not consent_module.get_consent(elder_id)["may_share_with_family"]:
        raise HTTPException(status_code=403, detail="The elder has not consented to share wellbeing data with family.")


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------


@app.get("/")
async def root():
    return {"service": f"{PRODUCT_NAME} analytics", "locale": LOCALE, "demo_mode": DEMO_MODE}


def _deployment_configuration_issues() -> list[str]:
    issues: list[str] = []
    public_demo = os.environ.get("PUBLIC_DEMO_MODE", "").strip().lower() == "true"
    secret = os.environ.get("SESSION_SECRET", "").strip()
    on_render = bool(os.environ.get("RENDER"))

    if len(secret) < 32:
        issues.append("session_secret_too_short")
    if public_demo and not DEMO_MODE:
        issues.append("public_demo_requires_demo_mode")
    if public_demo and os.environ.get("HOUSEHOLD_ID", "").strip():
        issues.append("public_demo_must_not_set_household_id")
    def valid_https_origin(origin: str) -> bool:
        parsed = urlsplit(origin)
        return parsed.scheme == "https" and bool(parsed.netloc) and not parsed.path and not parsed.query and not parsed.fragment

    if "*" in _origins or (on_render and any(not valid_https_origin(origin) for origin in _origins)):
        issues.append("invalid_allowed_origins")
    return issues


@app.get("/health")
async def health(response: Response):
    configuration_issues = _deployment_configuration_issues()
    if configuration_issues:
        response.status_code = 503
    return {
        "ok": not configuration_issues,
        "service": "analytics",
        "demo_mode": DEMO_MODE,
        "locale": LOCALE,
        "store_raw_audio": STORE_RAW_AUDIO,
        # Surfaced so a deployment cannot quietly be running with protected
        # endpoints disabled without anyone noticing.
        "auth_configured": auth_configured(),
        "configuration_issues": configuration_issues,
        "elder_pairing_configured": elder_pairing_configured(),
        "pairing_deployment_safe": pairing_deployment_safe(),
        "pairing_state_backend": "single-host-shared-filesystem",
        "cors_origins": _origins,
        "time_vn": now_vn().isoformat(),
    }


# ---------------------------------------------------------------------------
# Communication-pattern analysis
#
# Not a dementia screen. See analysis/vi_analysis.py and docs/SAFETY.md.
# ---------------------------------------------------------------------------


@app.post("/analyze-transcript")
async def analyze_single(req: TranscriptRequest, claims: dict = Depends(require_session)):
    """Analyse one Vietnamese transcript against the speaker's own baseline.

    Consent is enforced here rather than trusted from the request:

      * Without `communication_trends` consent, nothing is analysed at all — an
        urgent phrase still escalates, because safety is not something the elder
        opted out of by declining pattern analysis.
      * The transcript is stored only if consent says so. The caller's
        `consent_to_store_transcript` flag can only narrow that, never widen it,
        so a buggy or hostile client cannot cause retention.
    """
    consume_public_demo_usage(claims, "analysis", 15)
    elder_id = _scoped_elder_id(req.elder_id, claims)
    if claims["role"] == "elder" and claims["sub"] != elder_id:
        raise HTTPException(status_code=403, detail="Elder token cannot access another elder record.")
    permissions = consent_module.get_consent(elder_id)

    if not permissions["may_analyse_trends"]:
        urgent = vi_text.find_urgent(req.transcript)
        concerns = vi_text.find_concerns(req.transcript)

        if not urgent and not concerns:
            return {
                "risk_level": "NORMAL",
                "confidence": 0.0,
                "skipped": "no_consent_for_trends",
                "limitations": ["limitation.not_a_diagnosis", "limitation.no_consent"],
                "is_diagnosis": False,
            }

        # Safety findings are reported even without analysis consent. Declining
        # trend monitoring is not declining help in an emergency.
        result = analyze(
            req.transcript,
            session_id=req.session_id,
            session_date=req.session_date,
            duration_sec=req.duration_sec,
            rms=req.rms,
        )
        payload = result.as_dict()
        payload["metrics"] = {}
        payload["baseline_comparison"] = {"established": False, "sessions_recorded": 0, "sessions_needed": 0, "deltas": []}
        payload["limitations"] = [*payload["limitations"], "limitation.no_consent"]
        return payload

    baseline = store.load_baseline(elder_id)

    result = analyze(
        req.transcript,
        session_id=req.session_id,
        session_date=req.session_date,
        duration_sec=req.duration_sec,
        rms=req.rms,
        baseline=baseline,
    )

    store.save_baseline(baseline)
    store.save_session(
        result.as_dict(),
        req.transcript,
        # Both must agree. The request can withhold storage but never authorise it.
        consent_to_store_transcript=permissions["may_store_transcript"] and req.consent_to_store_transcript,
        elder_id=elder_id,
    )

    return result.as_dict()


@app.post("/analyze-transcript-ai")
async def analyze_single_with_summary(req: TranscriptRequest, claims: dict = Depends(require_session)):
    """As /analyze-transcript, plus a Vietnamese prose summary for the caregiver.

    The rule-based envelope is always returned. If the summary model is
    unavailable the analysis still stands on its own — the numbers are not
    generated by the LLM.
    """
    payload = await analyze_single(req, claims)
    payload["caregiver_summary"] = generate_caregiver_summary(payload)
    return payload


@app.get("/sessions")
async def get_sessions(elder_id: str | None = None, limit: int = 100, claims: dict = Depends(require_caregiver)):
    scoped_elder_id = _scoped_elder_id(elder_id, claims)
    _require_family_sharing(scoped_elder_id)
    return store.list_sessions(scoped_elder_id, limit)


@app.get("/sessions/latest")
async def get_latest_session(elder_id: str | None = None, claims: dict = Depends(require_caregiver)):
    scoped_elder_id = _scoped_elder_id(elder_id, claims)
    _require_family_sharing(scoped_elder_id)
    sessions = store.list_sessions(scoped_elder_id, limit=1)
    if not sessions:
        raise HTTPException(status_code=404, detail="No sessions recorded yet.")
    return sessions[-1]


@app.get("/trend")
async def get_trend(elder_id: str | None = None, window_days: int = 7, claims: dict = Depends(require_caregiver)):
    """Direction of travel over recent sessions. Descriptive, never diagnostic."""
    from analysis.vi_analysis import Analysis

    scoped_elder_id = _scoped_elder_id(elder_id, claims)
    _require_family_sharing(scoped_elder_id)
    stored = store.list_sessions(scoped_elder_id, limit=200)
    analyses = [
        Analysis(
            session_id=s["analysis"].get("session_id", ""),
            session_date=s["analysis"].get("session_date", ""),
            risk_level=s["analysis"].get("risk_level", "NORMAL"),
            confidence=s["analysis"].get("confidence", 0.0),
            quality=s["analysis"].get("quality", {}),
            metrics=s["analysis"].get("metrics", {}),
        )
        for s in stored
        if s.get("analysis")
    ]
    return analyze_trend(analyses, window_days=window_days)


@app.get("/baseline")
async def get_baseline(elder_id: str | None = None, claims: dict = Depends(require_caregiver)):
    """What the analyser has learned about how this person normally speaks."""
    elder_id = _scoped_elder_id(elder_id, claims)
    _require_family_sharing(elder_id)
    baseline = store.load_baseline(elder_id)
    return {
        "elder_id": baseline.elder_id,
        "established": baseline.is_established,
        "sessions_recorded": baseline.session_count,
        "sessions_needed": baseline.sessions_needed,
        "metrics_tracked": sorted(baseline.history.keys()),
    }


# ---------------------------------------------------------------------------
# Privacy — the delete-my-data flow
# ---------------------------------------------------------------------------


@app.post("/privacy/delete")
async def delete_my_data(req: DeleteRequest, claims: dict = Depends(require_caregiver)):
    """Delete transcripts, or everything.

    'transcripts' keeps the derived metrics so a caregiver's trend history
    survives while the words themselves are gone. 'everything' also erases the
    personal baseline.
    """
    consume_public_demo_usage(claims, "write", 60)
    elder_id = _scoped_elder_id(req.elder_id, claims)
    if req.scope == "everything":
        return {"scope": "everything", **store.delete_everything(elder_id)}
    return {"scope": "transcripts", "transcripts_deleted": store.delete_transcripts(elder_id)}


class ConsentUpdate(BaseModel):
    elder_id: str | None = None
    item: str = Field(description="One of consent.CONSENT_KEYS")
    granted: bool
    actor: str = Field(default="elder", pattern="^(elder|caregiver)$")


@app.get("/consent")
async def read_consent(elder_id: str | None = None, claims: dict = Depends(require_session)):
    """Current consent state.

    It is still private preference data, so the caller must be a member of the
    household. The elder may read their own record; the caregiver may read it
    but cannot alter it.
    """
    elder_id = _scoped_elder_id(elder_id, claims)
    if claims["role"] == "elder" and claims["sub"] != elder_id:
        raise HTTPException(status_code=403, detail="Elder token cannot access another elder record.")
    return consent_module.get_consent(elder_id)


@app.post("/consent")
async def update_consent(req: ConsentUpdate, claims: dict = Depends(require_session)):
    """Grant or withdraw one consent item."""
    consume_public_demo_usage(claims, "write", 60)
    try:
        elder_id = _scoped_elder_id(req.elder_id, claims)
        # Consent is the elder's decision. A caregiver may read it but cannot
        # silently grant or revoke it through the API.
        if claims["role"] != "elder" or claims["sub"] != elder_id or req.actor != "elder":
            raise HTTPException(status_code=403, detail="Only the elder may change consent.")
        return consent_module.set_consent(elder_id, req.item, req.granted, actor="elder")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@app.post("/consent/withdraw-all")
async def withdraw_all_consent(elder_id: str | None = None, claims: dict = Depends(require_session)):
    """Withdraw everything. Does not delete data — that is /privacy/delete."""
    consume_public_demo_usage(claims, "write", 60)
    elder_id = _scoped_elder_id(elder_id, claims)
    if claims["role"] != "elder" or claims["sub"] != elder_id:
        raise HTTPException(status_code=403, detail="Only the elder may withdraw consent.")
    return consent_module.withdraw_all(elder_id, actor="elder")


@app.get("/privacy/summary")
async def privacy_summary(elder_id: str | None = None, claims: dict = Depends(require_caregiver)):
    """What is actually stored about this person, in plain terms."""
    scoped_elder_id = _scoped_elder_id(elder_id, claims)
    _require_family_sharing(scoped_elder_id)
    sessions = store.list_sessions(scoped_elder_id, limit=1000)
    return {
        "sessions_stored": len(sessions),
        "transcripts_stored": sum(1 for s in sessions if s.get("transcript")),
        "raw_audio_stored": STORE_RAW_AUDIO,
        "retention_days": store.RETENTION_DAYS,
    }


@app.post("/analysis/{session_id}/review-ack")
async def acknowledge_human_review(session_id: str, req: ReviewAcknowledgment, claims: dict = Depends(require_caregiver)):
    """Record that a caregiver saw a result requesting human review.

    This is acknowledgement, not a diagnosis or clinical sign-off.
    """
    elder_id = _scoped_elder_id(req.elder_id, claims)
    _require_family_sharing(elder_id)
    record = store.acknowledge_human_review(elder_id, session_id, claims["sub"], req.note)
    if not record:
        raise HTTPException(status_code=404, detail="Analysis session not found or does not require review.")
    return record
