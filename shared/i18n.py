"""Translation lookup (Python mirror of shared/i18n.ts).

Reads the same shared/locales/*.json files, so the two never drift.
"""

import json
import os
import re
from functools import lru_cache
from pathlib import Path

from .product import DEFAULT_LOCALE, LOCALE, PRODUCT_NAME

LOCALES_DIR = Path(__file__).resolve().parent / "locales"
_PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")


@lru_cache(maxsize=None)
def _bundle(locale: str) -> dict:
    path = LOCALES_DIR / f"{locale}.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def t(key: str, locale: str | None = None, **vars: object) -> str:
    """t("elder.home.talk") -> "Nói chuyện với Kề"

    A missing key returns the key itself rather than raising: a broken label is
    recoverable, a 500 on an elder-facing endpoint is not.
    """
    locale = locale or LOCALE
    raw = _lookup(locale, key)
    if raw is None:
        raw = _lookup(DEFAULT_LOCALE, key)
    if raw is None:
        if os.environ.get("ENV") != "production":
            print(f"[i18n] missing key: {key} ({locale})")
        return key

    values = {"product": PRODUCT_NAME, **vars}
    # Unreplaced placeholders stay visible rather than being blanked.
    return _PLACEHOLDER.sub(
        lambda m: str(values[m.group(1)]) if m.group(1) in values else m.group(0),
        raw,
    )


def _lookup(locale: str, key: str) -> str | None:
    node: object = _bundle(locale)
    for part in key.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node if isinstance(node, str) else None
