"""Family media — photos and messages uploaded for the elder.

Two things were wrong here and both are fixed:

  1. Every endpoint was unauthenticated. Anyone who could reach the port could
     mint an upload URL, or list and download another family's photos.
  2. `family_id` came straight from the caller, so even with a login, one family
     could name another's prefix and read their pictures. The family id is now
     derived from the session and the caller's value is ignored entirely.

The Beeper/WhatsApp scraper that used to feed this is gone — the spec forbids
scraping private conversations. This is now a plain consented upload flow.
A ZaloIntegrationAdapter would slot in beside it if an official API appears; it
is deliberately absent rather than mocked, because a mock adapter here would
imply a capability that does not exist.
"""

from __future__ import annotations

import os
import uuid

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from auth import require_caregiver

router = APIRouter()

PRESIGN_TTL_SECONDS = 900
MAX_PHOTOS = 24

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "video/mp4", "audio/mpeg", "audio/wav"}


def _bucket() -> str:
    bucket = os.environ.get("AWS_S3_BUCKET", "").strip()
    if not bucket:
        raise HTTPException(status_code=503, detail="Family media is not configured (AWS_S3_BUCKET unset).")
    return bucket


def _s3():
    return boto3.client("s3", region_name=os.environ.get("AWS_REGION", "ap-southeast-1"))


def _prefix(claims: dict) -> str:
    """Derive the media namespace from the signed household claim only."""
    return f"families/{claims['household_id']}/"


def _reject_public_demo(claims: dict) -> None:
    if claims.get("demo") is True:
        raise HTTPException(status_code=403, detail="Family media is unavailable in the public demo.")


class PresignUploadRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=255)
    content_type: str = "image/jpeg"


class PresignDownloadRequest(BaseModel):
    key: str = Field(min_length=1, max_length=1024)


@router.post("/get-upload-presign")
async def get_upload_presign(req: PresignUploadRequest, claims: dict = Depends(require_caregiver)):
    """A short-lived URL for uploading one family photo.

    The object key is generated here from a UUID plus a sanitised basename, so a
    caller cannot choose where in the bucket their file lands.
    """
    _reject_public_demo(claims)
    if req.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported content type: {req.content_type}")

    # basename() strips any path, and the UUID prefix means a crafted name cannot
    # collide with or overwrite an existing object.
    safe_name = os.path.basename(req.filename).replace("\\", "_") or "upload.jpg"
    key = f"{_prefix(claims)}{uuid.uuid4().hex}_{safe_name}"

    try:
        url = _s3().generate_presigned_url(
            "put_object",
            Params={"Bucket": _bucket(), "Key": key, "ContentType": req.content_type},
            ExpiresIn=PRESIGN_TTL_SECONDS,
        )
    except (BotoCoreError, ClientError) as e:
        print(f"[companionship] presign upload failed: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="Could not prepare the upload.") from e

    return {"upload_url": url, "key": key, "expires_in": PRESIGN_TTL_SECONDS}


@router.post("/get-download-presign")
async def get_download_presign(req: PresignDownloadRequest, claims: dict = Depends(require_caregiver)):
    """A short-lived URL for one object, confined to this family's prefix."""
    _reject_public_demo(claims)
    # The check that closes the hole: an authenticated caller still cannot reach
    # outside their own prefix, and cannot traverse out of it.
    if not req.key.startswith(_prefix(claims)) or ".." in req.key:
        raise HTTPException(status_code=403, detail="Key is outside this family's media.")

    try:
        url = _s3().generate_presigned_url(
            "get_object",
            Params={"Bucket": _bucket(), "Key": req.key},
            ExpiresIn=PRESIGN_TTL_SECONDS,
        )
    except (BotoCoreError, ClientError) as e:
        print(f"[companionship] presign download failed: {type(e).__name__}")
        raise HTTPException(status_code=502, detail="Could not prepare the download.") from e

    return {"download_url": url, "expires_in": PRESIGN_TTL_SECONDS}


@router.get("/family-photos")
async def family_photos(limit: int = 5, claims: dict = Depends(require_caregiver)):
    """Recent family photos as presigned URLs.

    The previous version returned a `debug` block containing every object key in
    the bucket prefix — a listing of the family's whole media library on an
    unauthenticated endpoint. It is gone.
    """
    if claims.get("demo") is True:
        return {"photos": [], "total": 0, "configured": False, "publicDemo": True}
    limit = max(1, min(limit, MAX_PHOTOS))

    try:
        client = _s3()
        objects = []
        for page in client.get_paginator("list_objects_v2").paginate(Bucket=_bucket(), Prefix=_prefix(claims)):
            for obj in page.get("Contents") or []:
                key = obj.get("Key")
                if key and not key.endswith("/"):
                    objects.append((obj.get("LastModified"), key))

        objects.sort(key=lambda item: item[0] or 0, reverse=True)

        photos = [
            {
                "key": key,
                "url": client.generate_presigned_url(
                    "get_object", Params={"Bucket": _bucket(), "Key": key}, ExpiresIn=PRESIGN_TTL_SECONDS
                ),
                "last_modified": modified.isoformat() if modified else None,
            }
            for modified, key in objects[:limit]
        ]
    except (BotoCoreError, ClientError) as e:
        print(f"[companionship] listing failed: {type(e).__name__}")
        # An empty list is a renderable state; a 500 would break the dashboard.
        return {"photos": [], "total": 0, "configured": True, "error": "unavailable"}

    return {"photos": photos, "total": len(objects), "configured": True}
