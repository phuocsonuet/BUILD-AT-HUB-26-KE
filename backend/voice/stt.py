"""Vietnamese speech-to-text — gipformer 65M RNN-T via sherpa-onnx.

Runs locally on CPU. gipformer is a scripts-only repo (its pyproject says
`package = false`), so there is nothing to vendor: the model lives on the
HuggingFace Hub and sherpa-onnx is the runtime. This module is the whole
integration.

Privacy consequence worth stating: because transcription happens in-process,
audio never leaves the machine. STORE_RAW_AUDIO=false is therefore a fact about
the data flow, not a promise about a vendor's retention policy.
"""

import io
import os
import wave
from functools import lru_cache

import numpy as np
import sherpa_onnx
import soundfile as sf
from huggingface_hub import hf_hub_download

MODEL_REPO = os.environ.get("STT_MODEL_REPO", "g-group-ai-lab/gipformer-65M-rnnt")
DECODING = os.environ.get("STT_DECODING", "greedy_search")
# int8 is ~4x smaller and noticeably faster on CPU; quality loss is slight.
QUANTIZED = os.environ.get("STT_QUANTIZED", "true").lower() == "true"

SAMPLE_RATE = 16000
_CHECKPOINT = "epoch-35-avg-6"


@lru_cache(maxsize=1)
def _recognizer() -> sherpa_onnx.OfflineRecognizer:
    """Load the model once. First call downloads ~280MB (~80MB quantized)."""
    suffix = ".int8.onnx" if QUANTIZED else ".onnx"

    def get(name: str) -> str:
        return hf_hub_download(MODEL_REPO, f"{name}-{_CHECKPOINT}{suffix}")

    return sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=get("encoder"),
        decoder=get("decoder"),
        joiner=get("joiner"),
        tokens=hf_hub_download(MODEL_REPO, "tokens.txt"),
        num_threads=int(os.environ.get("STT_THREADS", "2")),
        decoding_method=DECODING,
    )


def warm_up() -> None:
    """Load the model at startup so the first elder utterance isn't slow."""
    _recognizer()


def transcribe_bytes(audio: bytes) -> dict:
    """Transcribe an audio file held in memory.

    Returns the transcript plus the quality signals the communication analyser
    needs. It cannot judge what it never heard clearly, so `duration_sec` and
    `rms` travel with the text rather than being recomputed downstream from a
    recording we deliberately did not keep.
    """
    samples, sr = _read_audio(audio)

    if samples.size == 0:
        return {"text": "", "duration_sec": 0.0, "rms": 0.0, "sample_rate": sr}

    recognizer = _recognizer()
    stream = recognizer.create_stream()
    stream.accept_waveform(SAMPLE_RATE, samples)
    recognizer.decode_stream(stream)

    return {
        "text": normalize_case(stream.result.text),
        "duration_sec": round(len(samples) / SAMPLE_RATE, 2),
        "rms": round(float(np.sqrt(np.mean(samples**2))), 5),
        "sample_rate": SAMPLE_RATE,
        # gipformer emits no punctuation at all. Anything downstream that wants
        # sentence boundaries must derive them from timing, not from '.!?'.
        "has_punctuation": False,
    }


def normalize_case(text: str) -> str:
    """gipformer returns ALL CAPS. Fold to sentence case for display.

    Uppercase Vietnamese is genuinely hard to read for older eyes, and the
    caregiver reads these transcripts verbatim. Lowercasing loses proper-noun
    capitalisation ("huế" not "Huế"); restoring that needs a truecasing model,
    which is not worth it when the analyser is case-insensitive and the
    caregiver only needs legibility.
    """
    text = text.strip()
    if not text:
        return ""
    lowered = text.lower()
    return lowered[0].upper() + lowered[1:]


def _read_audio(audio: bytes) -> tuple[np.ndarray, int]:
    """Decode to 16 kHz mono float32, which is what the model expects."""
    samples, sr = sf.read(io.BytesIO(audio), dtype="float32", always_2d=True)
    samples = samples.mean(axis=1)  # to mono

    if sr != SAMPLE_RATE:
        samples = _resample_linear(samples, sr, SAMPLE_RATE)

    return samples, sr


def _resample_linear(samples: np.ndarray, src_rate: int, dst_rate: int) -> np.ndarray:
    """Linear resample.

    ponytail: no scipy/librosa for one resample. Phone mics record at 44.1/48kHz
    and downsampling without a low-pass filter aliases, but gipformer's
    filterbank front end is tolerant of it in practice. If accuracy on 48kHz
    device audio measurably lags 16kHz audio, switch to soxr (`pip install soxr`,
    one call) — do not hand-roll a filter.
    """
    if src_rate == dst_rate or samples.size == 0:
        return samples
    duration = samples.size / src_rate
    dst_n = int(duration * dst_rate)
    src_idx = np.linspace(0, samples.size - 1, dst_n, dtype=np.float64)
    return np.interp(src_idx, np.arange(samples.size), samples).astype(np.float32)


def pcm_to_wav(samples: np.ndarray, sample_rate: int = SAMPLE_RATE) -> bytes:
    """float32 [-1,1] -> 16-bit PCM WAV. Used by the TTS providers."""
    clipped = np.clip(samples, -1.0, 1.0)
    pcm16 = (clipped * 32767).astype("<i2")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm16.tobytes())
    return buf.getvalue()
