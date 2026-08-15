"""Vietnamese text-to-speech.

Two providers, both open source, both CPU:

  vieneu  VieNeu-TTS v3 Turbo. Apache 2.0, ONNX (PyTorch never imported),
          48 kHz, 14 preset voices labelled by REGION — Bắc / Trung / Nam.
          ~1.4x real-time on an Intel laptop. The default.
  piper   VITS ONNX, ~60MB, one voice. Faster to load and far smaller, so it
          stays as the lightweight fallback for constrained hosts.

gwen-tts was the earlier plan and is gone. It requires CUDA 12.4 and >=4GB VRAM,
which this project has no access to, and VieNeu is a better answer regardless:
Apache 2.0 rather than a research licence, runs on CPU, and ships regional voices
that gwen does not.

Rejected alternatives, for the record:
  * F5-TTS-Vietnamese — CC-BY-NC-SA-4.0. Non-commercial only, so unusable in a
    product no matter how good it sounds.
  * MMS-TTS-vie — works, but noticeably more robotic than either option here.
"""

import importlib.util
import io
import os
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np
from huggingface_hub import hf_hub_download

PROVIDER = os.environ.get("TTS_PROVIDER", "vieneu").lower()

# ---------------------------------------------------------------------------
# Regional voices
#
# Vietnamese regional accents differ enough that an elder in Hà Nội hearing a
# Southern voice notices immediately. The default is Northern because that is
# where the product is being demonstrated; set VOICE_REGION per household.
# ---------------------------------------------------------------------------

REGION = os.environ.get("VOICE_REGION", "bac").lower()

#: region -> VieNeu preset voice. Female, natural or storytelling style, since
#: the listener is an older adult and a news-reader cadence is too brisk.
VIENEU_VOICE_BY_REGION = {
    "bac": "Ngọc Linh",  # Nữ · Bắc · kể chuyện — warm, Hà Nội
    "trung": "Ngọc Trân",  # Nữ · Trung · tự nhiên — Huế / Central
    "nam": "Thục Đoan",  # Nữ · Nam · kể chuyện — Sài Gòn / Southern
}

VIENEU_VOICE = os.environ.get("VIENEU_VOICE") or VIENEU_VOICE_BY_REGION.get(REGION, "Ngọc Linh")

PIPER_VOICE = os.environ.get("PIPER_VOICE", "vi_VN-vais1000-medium")
PIPER_REPO = "rhasspy/piper-voices"

# ---------------------------------------------------------------------------
# Speed control
# ---------------------------------------------------------------------------

# piper: length_scale is a duration multiplier, larger is slower — but markedly
# sublinear. Measured on vi_VN-vais1000-medium:
#
#     length_scale   0.6    0.8    1.0    1.5    2.0    2.5
#     duration      0.77x  0.91x  1.01x  1.18x  1.46x  1.80x
#
# The obvious-looking 1.35/0.85 pair gives only a 15% spread, which is not a
# usable control for someone hard of hearing. These give ~1.7x slow-to-fast.
PIPER_LENGTH_SCALE = {"slow": 2.0, "normal": 1.0, "fast": 0.75}

# VieNeu is autoregressive and exposes no duration knob, so speed is applied by
# resampling the output. Pitch shifts slightly as a result, which is why the
# range is deliberately narrower than piper's.
VIENEU_RATE = {"slow": 0.78, "normal": 1.0, "fast": 1.18}


def active_provider() -> str:
    """The provider that will actually be used.

    Falls back from vieneu to piper when the extra is not installed, so a fresh
    clone that ran a plain `uv sync` still speaks Vietnamese instead of erroring.
    The fallback is announced once — a silent downgrade to a worse voice is the
    kind of thing nobody notices until a demo.
    """
    global _fallback_announced

    if PROVIDER == "vieneu" and importlib.util.find_spec("vieneu") is None:
        if not _fallback_announced:
            print(
                "[tts] vieneu is not installed — falling back to piper. "
                "For the better Vietnamese voices run: uv sync --extra vieneu"
            )
            _fallback_announced = True
        return "piper"
    return PROVIDER


_fallback_announced = False


def synthesize(text: str, speed: str = "normal") -> bytes:
    """Vietnamese text -> WAV bytes. Raises if the provider is unavailable."""
    text = (text or "").strip()
    if not text:
        raise ValueError("Nothing to speak.")

    provider = active_provider()
    if provider == "vieneu":
        return _vieneu(text, speed)
    if provider == "piper":
        return _piper(text, speed)
    raise ValueError(f"Unknown TTS_PROVIDER: {provider!r} (expected 'vieneu' or 'piper')")


def warm_up() -> None:
    """Load the model at startup, not on the elder's first question."""
    provider = active_provider()
    if provider == "vieneu":
        _vieneu_model()
    elif provider == "piper":
        _piper_voice()


def provider_info() -> dict:
    """Reported by /voice/health so the dashboard shows what is actually running."""
    provider = active_provider()
    return {
        "provider": provider,
        "requested_provider": PROVIDER,
        "voice": VIENEU_VOICE if provider == "vieneu" else PIPER_VOICE,
        "region": REGION,
        "runs_on": "cpu",
        "license": "Apache-2.0" if provider == "vieneu" else "MIT",
    }


def available_voices() -> list[dict]:
    """Preset voices with their region, for a settings screen."""
    if active_provider() != "vieneu":
        return [{"id": PIPER_VOICE, "label": PIPER_VOICE, "region": "unknown"}]

    voices = []
    for label, voice_id in _vieneu_model().list_preset_voices():
        # Labels look like "Ngọc Linh — Nữ · Bắc · Phong cách kể chuyện".
        region = "bac" if "· Bắc ·" in label else "trung" if "· Trung ·" in label else "nam" if "· Nam ·" in label else "unknown"
        voices.append({"id": voice_id, "label": label, "region": region})
    return voices


# ------------------------------------------------------------------ #
#  VieNeu-TTS — the default                                           #
# ------------------------------------------------------------------ #


@lru_cache(maxsize=1)
def _vieneu_model():
    try:
        from vieneu import Vieneu
    except ImportError as e:
        raise RuntimeError(
            "TTS_PROVIDER=vieneu needs the vieneu extra: `uv sync --extra vieneu`. "
            "Or set TTS_PROVIDER=piper for the lighter fallback."
        ) from e

    # First call downloads ~1GB of ONNX weights.
    return Vieneu()


def _vieneu(text: str, speed: str) -> bytes:
    model = _vieneu_model()

    # An explicit voice is REQUIRED. Calling infer() without one produces
    # unintelligible audio — verified by round-tripping it through our own STT,
    # which returned an empty transcript. Do not remove this argument.
    audio = model.infer(text, voice=VIENEU_VOICE, style=os.environ.get("VIENEU_STYLE", "tu_nhien"))

    samples = np.asarray(audio, dtype="float32").reshape(-1)
    rate = VIENEU_RATE.get(speed, 1.0)
    sample_rate = int(model.sample_rate)

    if rate != 1.0:
        samples = _resample(samples, rate)

    return pcm_to_wav(samples, sample_rate)


def _resample(samples: np.ndarray, rate: float) -> np.ndarray:
    """Change playback speed by rate. >1 is faster.

    ponytail: linear interpolation, which shifts pitch as well as tempo. A proper
    time-stretch needs a phase vocoder; at these small ratios the pitch change is
    slight and an elder-facing speed control is worth more than tonal purity.
    """
    if samples.size == 0:
        return samples
    target = int(samples.size / rate)
    return np.interp(
        np.linspace(0, samples.size - 1, target),
        np.arange(samples.size),
        samples,
    ).astype(np.float32)


# ------------------------------------------------------------------ #
#  piper — the lightweight fallback                                   #
# ------------------------------------------------------------------ #


@lru_cache(maxsize=1)
def _piper_voice():
    from piper import PiperVoice

    lang, speaker, quality = _parse_piper_voice(PIPER_VOICE)
    subdir = f"{lang.split('_')[0]}/{lang}/{speaker}/{quality}"

    model = hf_hub_download(PIPER_REPO, f"{subdir}/{PIPER_VOICE}.onnx")
    config = hf_hub_download(PIPER_REPO, f"{subdir}/{PIPER_VOICE}.onnx.json")
    return PiperVoice.load(Path(model), config_path=Path(config))


def _parse_piper_voice(name: str) -> tuple[str, str, str]:
    """'vi_VN-vais1000-medium' -> ('vi_VN', 'vais1000', 'medium')"""
    parts = name.split("-")
    if len(parts) != 3:
        raise ValueError(f"PIPER_VOICE must look like 'vi_VN-vais1000-medium', got {name!r}")
    return parts[0], parts[1], parts[2]


def _piper(text: str, speed: str) -> bytes:
    from piper import SynthesisConfig

    config = SynthesisConfig(length_scale=PIPER_LENGTH_SCALE.get(speed, 1.0))

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        _piper_voice().synthesize_wav(text, wav, syn_config=config)
    return buf.getvalue()


# ------------------------------------------------------------------ #


def pcm_to_wav(samples: np.ndarray, sample_rate: int) -> bytes:
    """float32 [-1,1] -> 16-bit PCM WAV."""
    pcm16 = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        wav.writeframes(pcm16.tobytes())
    return buf.getvalue()
