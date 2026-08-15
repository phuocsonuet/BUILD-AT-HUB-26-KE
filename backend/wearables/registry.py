"""Wearable readings from whatever source is available, always labelled.

The rule this module exists to enforce: a caregiver looking at a heart-rate
number must always be able to tell whether it came off a device, was typed in by
hand, or is demo filler. Unlabelled health data invites a family to act on a
number that was never measured.

Three sources are implemented — WHOOP (real), manual entry, and deterministic
demo data. There are deliberately NOT six empty adapter classes for Apple Health,
Garmin, Fitbit, Xiaomi and Samsung Health: an interface with no implementation
constrains nothing and will be the wrong shape when a real SDK arrives. What
makes this provider-independent is the Reading dataclass and the `source` field,
which every future provider fills in the same way.

To add a provider: write a function returning list[Reading] and register it in
SOURCES. That is the whole contract.
"""

from __future__ import annotations

import os
from dataclasses import asdict, dataclass
from datetime import timedelta

from shared.product import SOURCE_DEMO, SOURCE_DEVICE, SOURCE_MANUAL, SOURCE_MISSING, now_vn

#: Metrics the dashboard knows how to display. Keys are stable identifiers; the
#: Vietnamese labels live in shared/locales/*.json under "health".
METRICS = (
    "sleep_hours",
    "sleep_efficiency",
    "recovery_score",
    "resting_heart_rate",
    "heart_rate",
    "hrv_ms",
    "spo2_percent",
    "steps",
    "strain",
)


@dataclass
class Reading:
    """One measurement, with its provenance attached and never optional."""

    metric: str
    value: float | None
    unit: str
    #: "device" | "manual" | "demo" | "missing" — see shared/product.py
    source: str
    #: Which provider, e.g. "whoop". None for manual and demo.
    provider: str | None
    #: ISO timestamp in Vietnam time.
    recorded_at: str

    def as_dict(self) -> dict:
        return asdict(self)


def _missing(metric: str) -> Reading:
    """An absent measurement is data too — say so rather than omitting the row.

    A dashboard that silently drops a metric looks the same as one where the
    device is dead, and the second case is the one a family should notice.
    """
    return Reading(
        metric=metric,
        value=None,
        unit=UNITS.get(metric, ""),
        source=SOURCE_MISSING,
        provider=None,
        recorded_at=now_vn().isoformat(),
    )


UNITS = {
    "sleep_hours": "giờ",
    "sleep_efficiency": "%",
    "recovery_score": "%",
    "resting_heart_rate": "bpm",
    "heart_rate": "bpm",
    "hrv_ms": "ms",
    "spo2_percent": "%",
    "steps": "bước",
    "strain": "",
}


# ---------------------------------------------------------------------------
# WHOOP — the real device
# ---------------------------------------------------------------------------


def _whoop_readings() -> list[Reading]:
    """Map WHOOP's API shape onto Reading. Returns [] if WHOOP is not connected."""
    from whoop import service as whoop

    if not whoop.is_whoop_connected():
        return []

    try:
        sleep_records = whoop.get_weekly_sleep()
        recovery_records = whoop.get_weekly_recovery()
        cycle_records = whoop.get_weekly_cycle()
    except Exception as e:
        # A provider outage must not take the dashboard down; the caregiver sees
        # "missing" for these metrics, which is the truth.
        print(f"[wearables] WHOOP unavailable: {type(e).__name__}: {e}")
        return []

    readings: list[Reading] = []
    stamp = now_vn().isoformat()

    if sleep_records:
        latest = sleep_records[0]
        score = latest.get("score") or {}
        stage = score.get("stage_summary") or {}
        in_bed_ms = stage.get("total_in_bed_time_milli")
        if in_bed_ms:
            readings.append(Reading("sleep_hours", round(in_bed_ms / 3_600_000, 1), "giờ", SOURCE_DEVICE, "whoop", stamp))
        if score.get("sleep_efficiency_percentage") is not None:
            readings.append(
                Reading("sleep_efficiency", round(score["sleep_efficiency_percentage"], 1), "%", SOURCE_DEVICE, "whoop", stamp)
            )

    if recovery_records:
        score = (recovery_records[0].get("score") or {})
        for metric, key, unit in (
            ("recovery_score", "recovery_score", "%"),
            ("resting_heart_rate", "resting_heart_rate", "bpm"),
            ("hrv_ms", "hrv_rmssd_milli", "ms"),
            ("spo2_percent", "spo2_percentage", "%"),
        ):
            if score.get(key) is not None:
                readings.append(Reading(metric, round(float(score[key]), 1), unit, SOURCE_DEVICE, "whoop", stamp))

    if cycle_records:
        score = (cycle_records[0].get("score") or {})
        if score.get("strain") is not None:
            readings.append(Reading("strain", round(float(score["strain"]), 1), "", SOURCE_DEVICE, "whoop", stamp))
        if score.get("average_heart_rate") is not None:
            readings.append(Reading("heart_rate", float(score["average_heart_rate"]), "bpm", SOURCE_DEVICE, "whoop", stamp))

    return readings


# ---------------------------------------------------------------------------
# Manual entry — the elder or a caregiver types a number
# ---------------------------------------------------------------------------


def _manual_readings(elder_id: str = "default") -> list[Reading]:
    from analysis import store

    entries = store._read("manual_vitals.json", [])  # noqa: SLF001 — same package
    stamp_key = "recorded_at"

    latest: dict[str, dict] = {}
    for entry in entries:
        if entry.get("elder_id", "default") != elder_id:
            continue
        metric = entry.get("metric")
        if metric in METRICS and entry.get(stamp_key, "") >= latest.get(metric, {}).get(stamp_key, ""):
            latest[metric] = entry

    return [
        Reading(
            metric=entry["metric"],
            value=entry.get("value"),
            unit=UNITS.get(entry["metric"], ""),
            source=SOURCE_MANUAL,
            provider=None,
            recorded_at=entry.get(stamp_key, now_vn().isoformat()),
        )
        for metric, entry in latest.items()
    ]


def record_manual(metric: str, value: float, elder_id: str = "default") -> Reading:
    """Store a hand-entered vital. Rejects unknown metrics."""
    if metric not in METRICS:
        raise ValueError(f"Unknown metric: {metric}. Expected one of {', '.join(METRICS)}.")

    from analysis import store

    reading = Reading(metric, float(value), UNITS.get(metric, ""), SOURCE_MANUAL, None, now_vn().isoformat())

    with store._lock:  # noqa: SLF001
        entries = store._read("manual_vitals.json", [])  # noqa: SLF001
        entries.append({**reading.as_dict(), "elder_id": elder_id})
        store._write("manual_vitals.json", entries[-500:])  # noqa: SLF001

    return reading


# ---------------------------------------------------------------------------
# Demo — deterministic, plausible, and unmistakably labelled
# ---------------------------------------------------------------------------

#: Fixed values for a healthy-ish 72-year-old. Deterministic so a demo shows the
#: same numbers every run — a demo that changes on reload looks broken.
DEMO_VALUES = {
    "sleep_hours": 6.8,
    "sleep_efficiency": 88.0,
    "recovery_score": 64.0,
    "resting_heart_rate": 68.0,
    "heart_rate": 74.0,
    "hrv_ms": 32.0,
    "spo2_percent": 96.0,
    "steps": 3200.0,
    "strain": 7.4,
}


def _demo_readings() -> list[Reading]:
    stamp = (now_vn() - timedelta(hours=1)).isoformat()
    return [
        Reading(metric, value, UNITS.get(metric, ""), SOURCE_DEMO, None, stamp)
        for metric, value in DEMO_VALUES.items()
    ]


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

def available_sources(elder_id: str = "default", *, allow_device: bool = True) -> list[str]:
    """Which sources could produce data right now."""
    available = []
    if allow_device and os.environ.get("ENABLE_WHOOP", "true").lower() != "false":
        try:
            from whoop import service as whoop

            if whoop.is_whoop_connected():
                available.append(SOURCE_DEVICE)
        except Exception:
            pass
    if _manual_readings(elder_id):
        available.append(SOURCE_MANUAL)
    if os.environ.get("DEMO_MODE", "true").lower() != "false":
        available.append(SOURCE_DEMO)
    return available


def active_source(elder_id: str = "default", *, allow_device: bool = True) -> str:
    """The source currently supplying most readings, for display."""
    sources = available_sources(elder_id, allow_device=allow_device)
    for preferred in (SOURCE_DEVICE, SOURCE_MANUAL, SOURCE_DEMO):
        if preferred in sources:
            return preferred
    return SOURCE_MISSING


def get_readings(elder_id: str = "default", *, allow_device: bool = True) -> dict:
    """Every known metric, each labelled with where its value came from.

    Real device data wins over manual, which wins over demo. Anything nobody can
    supply is returned explicitly as 'missing' rather than being left out.
    """
    by_metric: dict[str, Reading] = {}

    # Lowest priority first, so better sources overwrite.
    available = available_sources(elder_id, allow_device=allow_device)
    for source in (SOURCE_DEMO, SOURCE_MANUAL, SOURCE_DEVICE):
        if source not in available:
            continue
        readings_for_source = (
            _manual_readings(elder_id)
            if source == SOURCE_MANUAL
            else _whoop_readings() if source == SOURCE_DEVICE else _demo_readings()
        )
        for reading in readings_for_source:
            if reading.value is not None:
                by_metric[reading.metric] = reading

    readings = [by_metric.get(metric) or _missing(metric) for metric in METRICS]

    return {
        "readings": [r.as_dict() for r in readings],
        "active_source": active_source(elder_id, allow_device=allow_device),
        "available_sources": available,
        # So the dashboard can show one honest banner rather than inferring.
        "any_real_device_data": any(r.source == SOURCE_DEVICE for r in readings),
    }
