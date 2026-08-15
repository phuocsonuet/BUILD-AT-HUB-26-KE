"""Voice endpoints: Vietnamese STT and TTS, both served locally.

The agent server calls these instead of a cloud speech vendor, so recorded
audio never leaves this process.
"""

import os

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from shared.product import STORE_RAW_AUDIO
from auth import consume_public_demo_usage, require_session
import consent as consent_module

from . import stt, tts

router = APIRouter(prefix="/voice", tags=["voice"])

MAX_AUDIO_BYTES = int(os.environ.get("MAX_AUDIO_BYTES", 25 * 1024 * 1024))
MAX_TTS_CHARS = 1000


def require_voice_processing_claims(claims: dict = Depends(require_session)) -> dict:
    """Require the signed elder subject's current voice-processing grant.

    ``require_session`` remains the authority for the signature, expiry, token
    version, configured-household binding, role vocabulary, and non-empty
    signed subject.  Voice processing adds the narrower authorization rule:
    only that elder may invoke either local speech backend, and only while
    their current ``voice_processing`` consent is granted.

    This is intentionally a one-household binding. If alternate elder issuers
    or multi-household support is introduced, the signed-subject-to-consent
    relationship must be revisited alongside that authorization model.

    ``get_consent`` is called for every request and defaults every item to
    ``False``; a missing answer and a withdrawal therefore both fail closed.
    """
    if claims["role"] != "elder":
        raise HTTPException(status_code=403, detail="Chỉ người cao tuổi mới được xử lý giọng nói.")

    elder_id = claims["sub"]
    if not consent_module.get_consent(elder_id)["may_process_voice"]:
        raise HTTPException(
            status_code=403,
            detail="Chưa được phép xử lý giọng nói. Cần ông bà đồng ý trước.",
        )
    consume_public_demo_usage(claims, "voice", 40)
    return claims


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TTS_CHARS)
    speed: str = Field(default="normal", pattern="^(slow|normal|fast)$")


@router.get("/health")
async def voice_health():
    return {
        "stt": {"provider": os.environ.get("STT_PROVIDER", "gipformer"), "model": stt.MODEL_REPO},
        "tts": tts.provider_info(),
        "store_raw_audio": STORE_RAW_AUDIO,
    }


@router.post("/stt")
async def speech_to_text(audio: UploadFile = File(...), _: dict = Depends(require_voice_processing_claims)):
    """Transcribe Vietnamese speech.

    After authorization, this route reads uploaded bytes into memory for the
    duration of the call and then drops them. This controller has no raw-audio
    persistence branch; ``STORE_RAW_AUDIO`` only appears in reported metadata.

    FastAPI may parse the multipart upload before dependencies run. On denial,
    this handler body does not read the upload and neither speech backend runs.

    The same signed-subject consent dependency also gates TTS: both endpoints
    are voice-processing capabilities and must close immediately on withdrawal.
    """
    data = await audio.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty audio upload.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail=f"Audio exceeds {MAX_AUDIO_BYTES} bytes.")

    try:
        result = stt.transcribe_bytes(data)
    except HTTPException:
        raise
    except Exception as e:
        # Don't leak internals (file paths, model names) to the caller.
        print(f"STT failed: {type(e).__name__}: {e}")
        raise HTTPException(status_code=502, detail="Could not transcribe the audio.") from e

    return result


@router.post("/tts")
async def text_to_speech(req: SpeakRequest, _: dict = Depends(require_voice_processing_claims)):
    """Speak Vietnamese text. Returns WAV audio."""
    try:
        wav = tts.synthesize(req.text, req.speed)
    except RuntimeError as e:
        # Provider misconfiguration — this is the operator's own message
        # (e.g. "install the vieneu extra") and safe to surface.
        raise HTTPException(status_code=503, detail=str(e)) from e
    except Exception as e:
        print(f"TTS failed: {type(e).__name__}: {e}")
        raise HTTPException(status_code=502, detail="Could not generate speech.") from e

    return Response(content=wav, media_type="audio/wav")
