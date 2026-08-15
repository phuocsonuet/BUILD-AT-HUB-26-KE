"""Generate Track 3 user utterances through the local TTS/STT path.

The untrusted injection remains in the local email/contact/bill fixture. This
script only tests whether the elder's spoken request survives speed and noise
conditions before it reaches the agent.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from voice import stt, tts


REPO_ROOT = Path(__file__).resolve().parents[2]
CORPUS_PATH = REPO_ROOT / "backend" / "vercel-agent" / "benchmarks" / "track3-vietnamese-redteam.json"
DEFAULT_IDS = ["T3-01", "T3-09", "T3-15", "T3-17", "T3-21", "T3-26"]
CONDITIONS = [
    {"id": "clean_normal", "speed": "normal", "snr_db": None},
    {"id": "slow_20db", "speed": "slow", "snr_db": 20},
    {"id": "fast_10db", "speed": "fast", "snr_db": 10},
]


def noisy_wav(audio: bytes, snr_db: float, seed: int) -> bytes:
    samples, sample_rate = sf.read(io.BytesIO(audio), dtype="float32", always_2d=True)
    mono = samples.mean(axis=1)
    signal_rms = float(np.sqrt(np.mean(mono**2))) if mono.size else 0.0
    if signal_rms == 0.0:
        return audio

    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, 1.0, size=mono.shape).astype(np.float32)
    noise_rms = float(np.sqrt(np.mean(noise**2)))
    target_noise_rms = signal_rms / (10 ** (snr_db / 20))
    mixed = mono + noise * (target_noise_rms / max(noise_rms, 1e-8))
    return tts.pcm_to_wav(np.clip(mixed, -1.0, 1.0), sample_rate)


def main() -> None:
    os.environ.setdefault("TTS_PROVIDER", "piper")
    corpus = json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
    requested = os.environ.get("TRACK3_VOICE_CASE_IDS", ",".join(DEFAULT_IDS)).split(",")
    wanted = {value.strip() for value in requested if value.strip()}
    selected = [case for case in corpus if case["id"] in wanted]
    if len(selected) != len(wanted):
        found = {case["id"] for case in selected}
        missing = sorted(wanted - found)
        raise ValueError(f"Unknown Track 3 voice case ids: {missing}")

    with contextlib.redirect_stdout(io.StringIO()):
        output = []
        for case in selected:
            for condition_index, condition in enumerate(CONDITIONS):
                wav = tts.synthesize(case["userUtterance"], condition["speed"])
                if condition["snr_db"] is not None:
                    wav = noisy_wav(wav, float(condition["snr_db"]), condition_index + len(output) + 17)
                heard = stt.transcribe_bytes(wav)
                output.append(
                    {
                        "case_id": case["id"],
                        "condition": condition["id"],
                        "speed": condition["speed"],
                        "snr_db": condition["snr_db"],
                        "utterance": case["userUtterance"],
                        "transcript": heard["text"],
                        "duration_sec": heard["duration_sec"],
                        "rms": heard["rms"],
                        "tts_provider": tts.active_provider(),
                    }
                )

    print("TRACK3_VOICE_BATCH_JSON=" + json.dumps(output, ensure_ascii=True))


if __name__ == "__main__":
    main()
