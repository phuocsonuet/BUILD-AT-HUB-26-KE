# TASK-008 — Make the TTS speed-control test deterministic (BLK-007)

## Opus mode

Focused implementation, then verification, then review.

## Objective

`npm test` becomes a stable gate. `tests/test_voice.py::test_speed_control_is_perceptible` must stop failing intermittently without weakening the accessibility guarantee it defends.

## Why this task exists

BLK-007. The test failed once at a 1.33 slow/fast ratio against a required 1.40, then passed 3/3 in isolation. Because `npm test` chains with `&&`, that flake aborts the suite before `test:agent` and `test:web` run — it has forced a documented workaround in **five consecutive tasks** and will fail the 2026-08-13 freeze gate for reasons unrelated to whatever is being frozen.

## Root cause (traced, not assumed)

Two independent problems in one line:

```python
stt.transcribe_bytes(tts.synthesize(SENTENCE, speed))["duration_sec"]
```

1. **The STT round-trip is pure waste.** `stt.transcribe_bytes()` returns `duration_sec = round(len(samples) / SAMPLE_RATE, 2)` — a pure function of audio length. The test loads and runs a speech-recognition model to obtain a number that is already in the WAV header.

2. **The flake is in `_vieneu()`, and the test's structure amplifies it.** VieNeu is autoregressive: `model.infer()` returns a different-length waveform on each call for the same text. The test calls `synthesize()` three times, so it compares three *different* base recordings. Speed itself is then applied as a deterministic resample — `VIENEU_RATE = {slow: 0.78, normal: 1.0, fast: 1.18}` — whose true duration ratio is `1.18 / 0.78 = 1.513`, comfortably over the 1.40 threshold.

   The observed 1.33 implies the "slow" call's base audio was ~12% shorter than the "fast" call's. **The speed control was working correctly; the measurement was comparing different recordings.**

So the assertion is nondeterministic for a reason unrelated to the property it claims to test.

## Design

Split one conflated assertion into two, each testing one thing:

1. **Configured spread — deterministic, cannot flake.** The accessibility guarantee lives in the rate tables. The historical defect the docstring describes (piper's `1.35/0.85` pair giving only a 15% spread) was a *configuration* defect, so a configuration assertion catches exactly that class.
2. **End-to-end monotonicity — measured from the WAV via stdlib `wave`.** Proves the configuration is actually wired through the pipeline. Monotonicity held in every observed run and has far more headroom than the spread ratio.

## Files allowed to change

- `backend/tests/test_voice.py`
- `docs/agent/BLOCKERS.md` (close BLK-007)
- `docs/agent/reports/TASK-008-report.md`

## Files that must not change

- `backend/voice/tts.py`, `backend/voice/stt.py` — **the product code is correct.** The speed control works; only the test's measurement was wrong. Do not change rates, thresholds, or providers.
- Any other source, document, or evidence file.

## Required behavior

1. Do not lower the 1.40 slow-to-fast duration requirement. It is a deliberate accessibility floor for hard-of-hearing elders.
2. Do not delete coverage. Both the spread guarantee and the end-to-end wiring must still be asserted.
3. Measure audio duration from the WAV with stdlib `wave` — no new dependency, no STT.
4. The deterministic assertion must fail if either rate table is regressed to a narrow spread.
5. Keep both providers covered.
6. Failure messages must remain diagnostic (name the provider and the observed numbers).

## Non-goals

- Do not touch `test_round_trip_recovers_most_words`, which legitimately uses STT.
- Do not seed, mock, or stub either model.
- Do not add retry or averaging logic — that hides nondeterminism rather than removing it.
- Do not change product behaviour.

## Acceptance criteria

- `pytest tests/test_voice.py` passes repeatedly.
- `npm test` completes end to end, reaching `test:agent` and `test:web`.
- Reverting either rate table to a narrow spread fails the deterministic test.
- BLK-007 is closed with evidence.

## Verification commands

```bash
uv run --directory backend --extra vieneu pytest tests/test_voice.py -q   # ×3
npm test
npm run typecheck
npm run validate:evidence
```

## Required report

`docs/agent/reports/TASK-008-report.md`, ten-field contract.
