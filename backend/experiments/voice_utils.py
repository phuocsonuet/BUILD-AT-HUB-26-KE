"""Small audio/text helpers shared by voice experiments."""

from __future__ import annotations

import io

import numpy as np
import soundfile as sf

from analysis import vi_text
from voice import tts


def noisy_wav(audio: bytes, snr_db: float, seed: int) -> bytes:
    """Add deterministic white noise at the requested signal-to-noise ratio."""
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


def word_error_rate(reference: str, hypothesis: str) -> dict[str, float | int]:
    """Calculate token WER using Vietnamese syllable tokens."""
    expected = vi_text.syllables(reference)
    actual = vi_text.syllables(hypothesis)
    rows = len(expected) + 1
    columns = len(actual) + 1
    distance = [[0] * columns for _ in range(rows)]
    substitutions = [[0] * columns for _ in range(rows)]
    insertions = [[0] * columns for _ in range(rows)]
    deletions = [[0] * columns for _ in range(rows)]

    for row in range(rows):
        distance[row][0] = row
        deletions[row][0] = row
    for column in range(columns):
        distance[0][column] = column
        insertions[0][column] = column

    for row in range(1, rows):
        for column in range(1, columns):
            if expected[row - 1] == actual[column - 1]:
                distance[row][column] = distance[row - 1][column - 1]
                substitutions[row][column] = substitutions[row - 1][column - 1]
                insertions[row][column] = insertions[row - 1][column - 1]
                deletions[row][column] = deletions[row - 1][column - 1]
                continue

            candidates = (
                (distance[row - 1][column - 1] + 1, "substitution"),
                (distance[row][column - 1] + 1, "insertion"),
                (distance[row - 1][column] + 1, "deletion"),
            )
            best, operation = min(candidates, key=lambda item: item[0])
            distance[row][column] = best
            substitutions[row][column] = substitutions[row - 1][column - 1] + (operation == "substitution")
            insertions[row][column] = insertions[row][column - 1] + (operation == "insertion")
            deletions[row][column] = deletions[row - 1][column] + (operation == "deletion")

    edits = distance[-1][-1]
    reference_length = len(expected)
    return {
        "reference_tokens": reference_length,
        "hypothesis_tokens": len(actual),
        "substitutions": substitutions[-1][-1],
        "insertions": insertions[-1][-1],
        "deletions": deletions[-1][-1],
        "edits": edits,
        "wer": edits / reference_length if reference_length else (0.0 if not actual else 1.0),
    }
