"""Consent records.

The elder's permissions, stored explicitly with a timestamp, because "the family
said it was fine" is not consent from the person whose voice is being processed.

Four things are asked separately rather than as one blanket agreement, since they
have genuinely different stakes:

  voice_processing    — listen and understand. Without this nothing works.
  store_transcript    — keep the words. Refusing this still allows everything
                        except the caregiver reading transcripts.
  share_with_family   — let the caregiver see wellbeing information.
  communication_trends — run the pattern analysis at all.

Any of them can be withdrawn, and withdrawal is recorded rather than deleting the
history of the decision.
"""

from __future__ import annotations

from typing import Literal

from analysis import store
from shared.product import now_vn

ConsentKey = Literal["voice_processing", "store_transcript", "share_with_family", "communication_trends"]

CONSENT_KEYS: tuple[str, ...] = (
    "voice_processing",
    "store_transcript",
    "share_with_family",
    "communication_trends",
)
POLICY_VERSION = "2026-07-30.1"

#: Default is False for every item. Consent must be given, never assumed —
#: defaulting to True would make the whole record decorative.
_DEFAULT = {key: False for key in CONSENT_KEYS}


def get_consent(elder_id: str = "default") -> dict:
    """Current consent state, plus when each item was last changed."""
    records = store._read("consent.json", {})  # noqa: SLF001 — small internal store
    entry = records.get(elder_id, {})

    granted = {**_DEFAULT, **(entry.get("granted") or {})}
    return {
        "elder_id": elder_id,
        "policy_version": entry.get("policy_version", POLICY_VERSION),
        "updated_at": entry.get("updated_at"),
        "granted": granted,
        "history": entry.get("history", []),
        # Convenience for callers that only care whether they may proceed.
        "may_process_voice": granted["voice_processing"],
        "may_store_transcript": granted["voice_processing"] and granted["store_transcript"],
        "may_analyse_trends": granted["voice_processing"] and granted["communication_trends"],
        # Family disclosure is independent of processing and retention. A
        # caregiver must not infer it from the existence of analysis records.
        "may_share_with_family": granted["share_with_family"],
    }


def set_consent(elder_id: str, key: str, granted: bool, *, actor: str = "elder") -> dict:
    """Grant or withdraw one consent item, keeping an audit trail."""
    if key not in CONSENT_KEYS:
        raise ValueError(f"Unknown consent item: {key}. Expected one of {', '.join(CONSENT_KEYS)}.")

    with store._lock:  # noqa: SLF001
        records = store._read("consent.json", {})  # noqa: SLF001
        entry = records.setdefault(
            elder_id,
            {"granted": dict(_DEFAULT), "history": [], "policy_version": POLICY_VERSION, "updated_at": None},
        )

        entry["granted"] = {**_DEFAULT, **entry.get("granted", {}), key: granted}
        entry["history"].append(
            {
                "item": key,
                "granted": granted,
                "actor": actor,
                "at": now_vn().isoformat(),
                "policy_version": POLICY_VERSION,
            }
        )
        entry["policy_version"] = POLICY_VERSION
        entry["updated_at"] = entry["history"][-1]["at"]
        # Keep the trail bounded but long enough to be meaningful.
        entry["history"] = entry["history"][-200:]

        store._write("consent.json", records)  # noqa: SLF001

    return get_consent(elder_id)


def withdraw_all(elder_id: str = "default", *, actor: str = "elder") -> dict:
    """Withdraw every consent item at once.

    Does not itself delete data — that is /privacy/delete, a separate deliberate
    action, so that withdrawing permission and destroying history stay distinct
    decisions.
    """
    for key in CONSENT_KEYS:
        set_consent(elder_id, key, False, actor=actor)
    return get_consent(elder_id)
