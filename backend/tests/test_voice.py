"""Round-trip check for the local Vietnamese voice stack.

Speak a Vietnamese sentence, transcribe it back with gipformer, and require most
of the words to survive. One test per property rather than a suite, because this
is the smallest thing that fails if either model, the resampler, or the WAV
plumbing breaks.

Runs against whichever TTS providers are installed. VieNeu is the default but its
weights are ~1GB, so a bare `uv sync` gets piper only and the VieNeu tests skip
rather than fail.

First run downloads model weights.
"""

import importlib.util
import io
import re
import unicodedata
import wave

import numpy as np
import pytest

from voice import stt, tts

SENTENCE = "Chào bà Lan, sáng nay bà đã uống thuốc chưa ạ"

VIENEU_INSTALLED = importlib.util.find_spec("vieneu") is not None

#: Providers to exercise. Each is set via the module global, since provider
#: selection is read from the environment at import time.
PROVIDERS = ["piper"] + (["vieneu"] if VIENEU_INSTALLED else [])


@pytest.fixture(params=PROVIDERS)
def provider(request, monkeypatch):
    """Run the test body once per installed provider."""
    monkeypatch.setattr(tts, "PROVIDER", request.param)
    return request.param


def _words(text: str) -> set[str]:
    """Lowercase, strip diacritics and punctuation, split into syllables.

    Diacritics are stripped for comparison only: the TTS front end and
    gipformer's BPE tokens disagree on tone marks often enough that comparing
    them would test the models' agreement on tone, not the plumbing.
    """
    folded = unicodedata.normalize("NFD", text.lower())
    stripped = "".join(c for c in folded if not unicodedata.combining(c))
    return set(re.findall(r"\w+", stripped, flags=re.UNICODE))


def test_tts_produces_wav(provider):
    wav = tts.synthesize(SENTENCE)
    assert wav[:4] == b"RIFF" and wav[8:12] == b"WAVE", f"{provider}: not a WAV file"
    assert len(wav) > 8000, f"{provider}: suspiciously short audio"


#: Minimum slow-to-fast duration ratio. An accessibility floor, not a style
#: preference: piper's original 1.35/0.85 length_scale pair spread durations by
#: only 15% — technically "working" while being useless to someone hard of
#: hearing, which is the entire population this setting exists for.
MIN_SPEED_SPREAD = 1.4


def _wav_seconds(wav: bytes) -> float:
    """Duration straight from the WAV header.

    Deliberately not stt.transcribe_bytes()["duration_sec"]: that value is just
    len(samples) / SAMPLE_RATE, so running a speech recognition model to obtain
    it loads a model and decodes audio to compute a number the header already
    holds.
    """
    with wave.open(io.BytesIO(wav)) as w:
        return w.getnframes() / w.getframerate()


def test_configured_speed_spread_is_perceptible(provider):
    """The rate tables must be able to produce an audible difference.

    Asserted on the configuration rather than on rendered audio, because this is
    where the guarantee actually lives and because a config check cannot flake.
    The historical defect was a config defect: 1.35/0.85 shipped a 15% spread.

    VieNeu resamples, so duration scales as 1/rate and the ratio is exact.
    piper's length_scale maps to duration sublinearly — measured on
    vi_VN-vais1000-medium, 2.0 gives 1.46x and 0.75 about 0.88x, i.e. ~1.67x
    slow-to-fast. The 2.2 floor below is the length_scale ratio needed to clear
    MIN_SPEED_SPREAD on that curve; the broken 1.35/0.85 pair (1.59) fails it.
    """
    if provider == "vieneu":
        ratio = tts.VIENEU_RATE["fast"] / tts.VIENEU_RATE["slow"]
        assert ratio >= MIN_SPEED_SPREAD, f"vieneu rates give only {ratio:.2f}x: {tts.VIENEU_RATE}"
    else:
        ratio = tts.PIPER_LENGTH_SCALE["slow"] / tts.PIPER_LENGTH_SCALE["fast"]
        assert ratio >= 2.2, f"piper length_scale spread {ratio:.2f} is too narrow: {tts.PIPER_LENGTH_SCALE}"


def test_speed_control_reaches_the_audio(provider):
    """The configured spread must survive the pipeline, not just the table.

    Only monotonicity is asserted here. VieNeu is autoregressive, so infer()
    returns a slightly different-length waveform on each call — comparing the
    exact ratio across three separate syntheses measures that variance rather
    than the speed control, which is what made this test flaky (BLK-007).
    """
    durations = {speed: _wav_seconds(tts.synthesize(SENTENCE, speed)) for speed in ("slow", "normal", "fast")}

    assert durations["slow"] > durations["normal"] > durations["fast"], f"{provider}: not monotonic: {durations}"


def test_round_trip_recovers_most_words(provider):
    result = stt.transcribe_bytes(tts.synthesize(SENTENCE))

    assert result["duration_sec"] > 0.5
    assert result["rms"] > 0.001, f"{provider}: synthesised audio is silent"

    expected, heard = _words(SENTENCE), _words(result["text"])
    recovered = len(expected & heard) / len(expected)
    assert recovered >= 0.6, (
        f"{provider}: only {recovered:.0%} of syllables survived the round trip.\n"
        f"  said:  {SENTENCE}\n  heard: {result['text']}"
    )


def test_empty_audio_is_not_an_error():
    """A silent recording must return empty text, not raise — elders will tap
    the button and say nothing, and that has to be a graceful 'did not hear'."""
    silence = tts.pcm_to_wav(np.zeros(1600, dtype="float32"), 16000)
    assert stt.transcribe_bytes(silence)["text"] == ""


def test_rejects_blank_text():
    with pytest.raises(ValueError):
        tts.synthesize("   ")


def test_unknown_provider_is_rejected(monkeypatch):
    monkeypatch.setattr(tts, "PROVIDER", "nonexistent")
    with pytest.raises(ValueError, match="Unknown TTS_PROVIDER"):
        tts.synthesize("xin chào")


def test_missing_vieneu_falls_back_to_piper_rather_than_failing(monkeypatch):
    """A fresh clone that ran a plain `uv sync` must still speak.

    TTS_PROVIDER defaults to vieneu, whose weights are ~1GB and therefore an
    extra. Erroring in that case would leave a new checkout mute.
    """
    monkeypatch.setattr(tts, "PROVIDER", "vieneu")
    monkeypatch.setattr(tts, "_fallback_announced", False)
    monkeypatch.setattr(tts.importlib.util, "find_spec", lambda name: None if name == "vieneu" else object())

    assert tts.active_provider() == "piper"
    # And it really produces audio, not just a different string.
    assert tts.synthesize(SENTENCE)[:4] == b"RIFF"


# ---------------------------------------------------------------------------
# Regional voices — the reason VieNeu replaced gwen-tts
# ---------------------------------------------------------------------------


@pytest.mark.skipif(not VIENEU_INSTALLED, reason="vieneu extra not installed")
def test_every_region_has_a_voice(monkeypatch):
    """Northern, Central and Southern must all be selectable.

    The product is demonstrated in Hà Nội (Northern) and the demo elder profile
    is from Huế (Central), so both have to exist — a single-accent voice would
    sound wrong to one of them.
    """
    monkeypatch.setattr(tts, "PROVIDER", "vieneu")
    by_region: dict[str, list[str]] = {}
    for voice in tts.available_voices():
        by_region.setdefault(voice["region"], []).append(voice["id"])

    for region in ("bac", "trung", "nam"):
        assert by_region.get(region), f"no voice for region {region}: {by_region.keys()}"


@pytest.mark.skipif(not VIENEU_INSTALLED, reason="vieneu extra not installed")
def test_default_voice_matches_the_configured_region(monkeypatch):
    monkeypatch.setattr(tts, "PROVIDER", "vieneu")
    default = tts.VIENEU_VOICE_BY_REGION[tts.REGION]

    match = next((v for v in tts.available_voices() if v["id"] == default), None)
    assert match, f"configured default voice {default!r} is not a preset"
    assert match["region"] == tts.REGION, f"{default!r} is {match['region']}, not {tts.REGION}"


@pytest.mark.skipif(not VIENEU_INSTALLED, reason="vieneu extra not installed")
def test_vieneu_requires_an_explicit_voice(monkeypatch):
    """Regression guard.

    Calling VieNeu's infer() without a voice produces unintelligible audio — six
    seconds of noise for a twelve-syllable sentence, and an empty STT transcript.
    This test fails if the voice argument is ever dropped from _vieneu().
    """
    monkeypatch.setattr(tts, "PROVIDER", "vieneu")
    result = stt.transcribe_bytes(tts.synthesize(SENTENCE))
    assert result["text"].strip(), "no voice passed to infer() — output is unintelligible"


# ---------------------------------------------------------------------------
# Voice-processing consent (BLK-005)
# ---------------------------------------------------------------------------
#
# `may_process_voice` was computed by consent.get_consent and read by nobody.
# The elder's browser checked it before opening the microphone, so the only
# thing between a stored "no" and a transcription was the UI — and any
# authenticated caller could skip the UI.
#
# The consent store itself is covered in test_auth.py. What is asserted here is
# that both voice routes consult it, and that they do so before touching either
# speech backend.


def _voice_app(may_process_voice: bool, monkeypatch):
    """The voice router alone, with a session and a fixed consent answer."""
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from auth import require_session
    from voice import controller

    monkeypatch.setattr(
        controller.consent_module,
        "get_consent",
        lambda _elder_id: {"may_process_voice": may_process_voice},
    )

    app = FastAPI()
    app.include_router(controller.router)
    app.dependency_overrides[require_session] = lambda: {"role": "elder", "sub": "default"}
    return TestClient(app)


def test_stt_refuses_when_voice_consent_is_not_recorded(monkeypatch):
    client = _voice_app(False, monkeypatch)

    response = client.post("/voice/stt", files={"audio": ("a.wav", b"not really audio")})

    assert response.status_code == 403
    assert "giọng nói" in response.json()["detail"]


def test_stt_refuses_before_reading_the_upload(monkeypatch):
    """A refusal must not involve holding the audio at all."""
    from voice import controller, stt as stt_module

    transcribed = False

    def _explode(_data):
        nonlocal transcribed
        transcribed = True
        raise AssertionError("audio was transcribed despite a recorded refusal")

    monkeypatch.setattr(stt_module, "transcribe_bytes", _explode)
    monkeypatch.setattr(controller.stt, "transcribe_bytes", _explode)

    client = _voice_app(False, monkeypatch)
    assert client.post("/voice/stt", files={"audio": ("a.wav", b"x" * 1024)}).status_code == 403
    assert transcribed is False


def test_stt_proceeds_once_consent_is_recorded(monkeypatch):
    """The gate must be a gate, not a wall — consent given means consent works."""
    from voice import controller

    monkeypatch.setattr(
        controller.stt,
        "transcribe_bytes",
        lambda _data: {"text": "chào bà", "duration_sec": 1.0, "rms": 0.2},
    )

    client = _voice_app(True, monkeypatch)
    response = client.post("/voice/stt", files={"audio": ("a.wav", b"x" * 16)})

    assert response.status_code == 200
    assert response.json()["text"] == "chào bà"


def test_tts_refuses_when_voice_consent_is_not_recorded(monkeypatch):
    """TTS is also a voice-processing capability and fails closed."""
    from voice import controller

    synthesized = False

    def _explode(_text, _speed="normal"):
        nonlocal synthesized
        synthesized = True
        raise AssertionError("speech was synthesized despite a recorded refusal")

    monkeypatch.setattr(controller.tts, "synthesize", _explode)

    client = _voice_app(False, monkeypatch)
    response = client.post("/voice/tts", json={"text": "xin chào", "speed": "normal"})

    assert response.status_code == 403
    assert synthesized is False
