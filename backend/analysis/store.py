"""Persistence for baselines, analyses and transcripts.

Replaces the module-level ``_sessions: list[dict]`` the service used to keep in
memory, which lost every baseline on restart and mixed all users together.

ponytail: JSON files under ``data/``, not a database. The analytics service is
single-household in this phase (see docs/PRIVACY.md), the write rate is a few
records a day, and this keeps the demo runnable with no infrastructure. The
interface is narrow enough that swapping in Mongo or Postgres touches only this
file — do that when there is a second household.
"""

from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

from shared.product import STORE_RAW_AUDIO, now_vn

from .baseline import Baseline

DATA_DIR = Path(os.environ.get("XYZ_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
RETENTION_DAYS = int(os.environ.get("TRANSCRIPT_RETENTION_DAYS", "90"))

# Serialises read-modify-write on the JSON files. Uvicorn with --reload runs a
# single worker, so a process-local lock is sufficient.
# ponytail: move to the database's own atomicity if this ever runs multi-worker.
_lock = threading.Lock()


class DemoUsageLimitError(RuntimeError):
    pass


def _purge_expired_demo_subjects_locked(now: float) -> dict:
    subjects = _read("demo_subjects.json", {})
    if not isinstance(subjects, dict):
        subjects = {}
    expired = {
        elder_id
        for elder_id, record in subjects.items()
        if isinstance(record, dict) and float(record.get("expires_at", 0)) <= now
    }
    if not expired:
        return {"subjects": 0, "sessions": 0, "baselines": 0, "consents": 0, "manual_vitals": 0}

    sessions = _read("sessions.json", [])
    kept_sessions = [item for item in sessions if item.get("elder_id") not in expired]
    baselines = _read("baselines.json", {})
    consents = _read("consent.json", {})
    manual_vitals = _read("manual_vitals.json", [])
    kept_vitals = [item for item in manual_vitals if item.get("elder_id") not in expired]

    baseline_count = sum(1 for elder_id in expired if baselines.pop(elder_id, None) is not None)
    consent_count = sum(1 for elder_id in expired if consents.pop(elder_id, None) is not None)
    for elder_id in expired:
        subjects.pop(elder_id, None)

    _write("sessions.json", kept_sessions)
    _write("baselines.json", baselines)
    _write("consent.json", consents)
    _write("manual_vitals.json", kept_vitals)
    _write("demo_subjects.json", subjects)
    return {
        "subjects": len(expired),
        "sessions": len(sessions) - len(kept_sessions),
        "baselines": baseline_count,
        "consents": consent_count,
        "manual_vitals": len(manual_vitals) - len(kept_vitals),
    }


def purge_expired_demo_subjects(now: float | None = None) -> dict:
    """Delete expired public-demo analytics data, including stored words."""
    with _lock:
        return _purge_expired_demo_subjects_locked(time.time() if now is None else now)


def register_demo_subject(elder_id: str, expires_at: float) -> None:
    """Register one random demo elder for automatic analytics retention cleanup."""
    if not elder_id.startswith("elder_") or expires_at <= time.time():
        raise ValueError("Invalid or expired demo subject.")
    with _lock:
        _purge_expired_demo_subjects_locked(time.time())
        subjects = _read("demo_subjects.json", {})
        current = subjects.get(elder_id) if isinstance(subjects, dict) else None
        if isinstance(current, dict) and float(current.get("expires_at", 0)) == expires_at:
            return
        if not isinstance(subjects, dict):
            subjects = {}
        subjects[elder_id] = {"expires_at": expires_at}
        _write("demo_subjects.json", subjects)


def consume_demo_usage(elder_id: str, kind: str, limit: int) -> None:
    """Durably consume one public-demo analytics operation."""
    if kind not in {"voice", "analysis", "write"} or limit < 1:
        raise ValueError("Invalid demo usage counter.")
    with _lock:
        _purge_expired_demo_subjects_locked(time.time())
        subjects = _read("demo_subjects.json", {})
        record = subjects.get(elder_id) if isinstance(subjects, dict) else None
        if not isinstance(record, dict) or float(record.get("expires_at", 0)) <= time.time():
            raise ValueError("Demo subject is not active.")
        field = f"{kind}_count"
        count = int(record.get(field, 0))
        if count >= limit:
            raise DemoUsageLimitError(f"Public demo {kind} limit reached.")
        record[field] = count + 1
        subjects[elder_id] = record
        _write("demo_subjects.json", subjects)


def _path(name: str) -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    return DATA_DIR / name


def _read(name: str, default):
    path = _path(name)
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        # A corrupt file must not take the service down; a lost baseline rebuilds.
        print(f"[store] could not read {name}, starting fresh")
        return default


def _write(name: str, payload) -> None:
    path = _path(name)
    # Write-then-rename so a crash mid-write cannot leave a truncated file.
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


# ---------------------------------------------------------------------------
# Baselines
# ---------------------------------------------------------------------------


def load_baseline(elder_id: str = "default") -> Baseline:
    data = _read("baselines.json", {})
    stored = data.get(elder_id)
    return Baseline.from_dict(stored) if stored else Baseline(elder_id=elder_id)


def save_baseline(baseline: Baseline) -> None:
    with _lock:
        data = _read("baselines.json", {})
        data[baseline.elder_id] = baseline.to_dict()
        _write("baselines.json", data)


# ---------------------------------------------------------------------------
# Sessions
# ---------------------------------------------------------------------------


def save_session(analysis: dict, transcript: str, *, consent_to_store_transcript: bool, elder_id: str = "default") -> None:
    """Store one analysed session.

    The transcript is kept only with explicit consent, and raw audio is never
    stored here at all — STT runs locally and the bytes are dropped after
    transcription (see backend/voice/stt.py).
    """
    with _lock:
        sessions = _read("sessions.json", [])
        sessions.append(
            {
                "elder_id": elder_id,
                "analysis": analysis,
                # Derived metrics and the transcript are stored separately so a
                # transcript deletion leaves the trend history intact.
                "transcript": transcript if consent_to_store_transcript else None,
                "transcript_withheld": not consent_to_store_transcript,
                "raw_audio_stored": STORE_RAW_AUDIO,
                "created_at": now_vn().isoformat(),
            }
        )
        _write("sessions.json", _apply_retention(sessions))


def list_sessions(elder_id: str = "default", limit: int = 100) -> list[dict]:
    sessions = [s for s in _read("sessions.json", []) if s.get("elder_id", "default") == elder_id]
    return sessions[-limit:]


def acknowledge_human_review(elder_id: str, session_id: str, acknowledged_by: str, note: str = "") -> dict | None:
    """Persist a caregiver acknowledgement without changing the analysis.

    Acknowledgement makes the hand-off auditable; it is expressly not clinical
    validation, diagnosis, or a modification of the original result.
    """
    with _lock:
        sessions = _read("sessions.json", [])
        for session in reversed(sessions):
            analysis = session.get("analysis") or {}
            if session.get("elder_id", "default") != elder_id or analysis.get("session_id") != session_id:
                continue
            review = analysis.get("human_review") or {}
            if not review.get("required"):
                return None
            review.update(
                {
                    "required": True,
                    "acknowledged": True,
                    "acknowledged_at": now_vn().isoformat(),
                    "acknowledged_by": acknowledged_by,
                    "acknowledgment_note": note,
                    "is_clinical_signoff": False,
                }
            )
            analysis["human_review"] = review
            session["analysis"] = analysis
            _write("sessions.json", sessions)
            return {"session_id": session_id, "human_review": review, "is_diagnosis": False}
    return None


def _apply_retention(sessions: list[dict]) -> list[dict]:
    """Drop transcripts past the retention window, keeping the derived metrics.

    Deliberately not deleting whole sessions: the trend a caregiver relies on
    should survive, while the words themselves expire.
    """
    cutoff = now_vn().timestamp() - RETENTION_DAYS * 86400
    for session in sessions:
        if session.get("transcript") is None:
            continue
        try:
            created = now_vn().fromisoformat(session["created_at"]).timestamp()
        except (KeyError, ValueError):
            continue
        if created < cutoff:
            session["transcript"] = None
            session["transcript_expired"] = True
    return sessions


# ---------------------------------------------------------------------------
# Deletion (the "delete my data" flow)
# ---------------------------------------------------------------------------


def delete_transcripts(elder_id: str = "default") -> int:
    """Remove stored transcripts, keeping derived metrics and trends."""
    with _lock:
        sessions = _read("sessions.json", [])
        removed = 0
        for session in sessions:
            if session.get("elder_id", "default") == elder_id and session.get("transcript") is not None:
                session["transcript"] = None
                session["transcript_deleted"] = True
                removed += 1
        _write("sessions.json", sessions)
    return removed


def delete_everything(elder_id: str = "default") -> dict:
    """Erase all analysis data for one person, including their baseline."""
    with _lock:
        sessions = _read("sessions.json", [])
        kept = [s for s in sessions if s.get("elder_id", "default") != elder_id]
        deleted_sessions = len(sessions) - len(kept)
        _write("sessions.json", kept)

        baselines = _read("baselines.json", {})
        had_baseline = baselines.pop(elder_id, None) is not None
        _write("baselines.json", baselines)

    return {"sessions_deleted": deleted_sessions, "baseline_deleted": had_baseline}
