"""Central product configuration (Python mirror of shared/product.ts).

Keep the two in sync. They are deliberately duplicated rather than generated:
two ~80-line files are cheaper to maintain than a codegen step.
"""

import os
from datetime import datetime
from zoneinfo import ZoneInfo

PRODUCT_NAME = "Kề"
DEFAULT_LOCALE = "vi"
SUPPORTED_LOCALES = ("vi", "en")
DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh"

DEMO_MODE = os.environ.get("DEMO_MODE", "true").lower() != "false"
LOCALE = os.environ.get("DEFAULT_LOCALE", DEFAULT_LOCALE)
TIMEZONE = ZoneInfo(os.environ.get("DEFAULT_TIMEZONE", DEFAULT_TIMEZONE))

STORE_RAW_AUDIO = os.environ.get("STORE_RAW_AUDIO", "false").lower() == "true"

# Seven legacy action-state constants used to live here. Nothing imported them,
# and they named states the safety gate never emits. Deleted rather than
# migrated: the authoritative vocabulary is ActionState in
# backend/vercel-agent/src/safety.ts, and display names live in
# shared/locales/*.json under action.state.*.

# Where a piece of health data came from. Always shown to the caregiver.
SOURCE_DEVICE = "device"
SOURCE_MANUAL = "manual"
SOURCE_DEMO = "demo"
SOURCE_MISSING = "missing"


def now_vn() -> datetime:
    """Current time in Vietnam. Use this instead of datetime.now()/utcnow()."""
    return datetime.now(TIMEZONE)


def today_vn() -> str:
    """Today's date in Vietnam as YYYY-MM-DD — the daily check-in key."""
    return now_vn().strftime("%Y-%m-%d")


def format_date(d: datetime) -> str:
    """DD/MM/YYYY in Vietnam time."""
    return _to_vn(d).strftime("%d/%m/%Y")


def format_time(d: datetime) -> str:
    """HH:MM, 24-hour, in Vietnam time."""
    return _to_vn(d).strftime("%H:%M")


def format_datetime(d: datetime) -> str:
    return f"{format_date(d)} {format_time(d)}"


def _to_vn(d: datetime) -> datetime:
    """Naive datetimes are assumed to already be Vietnam local time."""
    return d.astimezone(TIMEZONE) if d.tzinfo else d.replace(tzinfo=TIMEZONE)
