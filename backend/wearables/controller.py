"""Wearable endpoints. Every reading carries its source."""

import os

from fastapi import APIRouter, Depends, HTTPException
from auth import consume_public_demo_usage, require_caregiver, require_session
from pydantic import BaseModel, Field

from . import registry

router = APIRouter(prefix="/wearables", tags=["wearables"])


class ManualReading(BaseModel):
    metric: str = Field(description="One of registry.METRICS")
    value: float


def _elder_id(claims: dict) -> str:
    if claims.get("demo") is True:
        return claims["elder_id"]
    return os.environ.get("ELDER_ID", "default").strip() or "default"


@router.get("/readings")
async def readings(claims: dict = Depends(require_caregiver)):
    """All known metrics, labelled device / manual / demo / missing."""
    return registry.get_readings(_elder_id(claims), allow_device=claims.get("demo") is not True)


@router.get("/sources")
async def sources(claims: dict = Depends(require_caregiver)):
    elder_id = _elder_id(claims)
    allow_device = claims.get("demo") is not True
    return {
        "active": registry.active_source(elder_id, allow_device=allow_device),
        "available": registry.available_sources(elder_id, allow_device=allow_device),
        "metrics": list(registry.METRICS),
    }


@router.post("/manual")
async def record_manual(entry: ManualReading, claims: dict = Depends(require_session)):
    """Record a hand-entered vital, e.g. a blood-pressure cuff reading.

    Stored as source='manual' so it is never mistaken for a device measurement.
    """
    try:
        consume_public_demo_usage(claims, "write", 60)
        return registry.record_manual(entry.metric, entry.value, _elder_id(claims)).as_dict()
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
