# TASK-008 report — make the TTS speed-control test deterministic (BLK-007)

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed. BLK-007 closed.** `npm test` now runs end to end and exits 0, verified across three consecutive full runs. The accessibility threshold it defends was not weakened.

This is the first task in this run where `npm test` could be used as the acceptance gate. The previous five all recorded a documented workaround.

## 2. Exact files changed

- `backend/tests/test_voice.py`
- `docs/agent/BLOCKERS.md` — BLK-007 closed
- `docs/agent/tasks/TASK-008-fix-flaky-speed-test.md` — the packet
- `docs/agent/reports/TASK-008-report.md`

**No product code changed.** `tts.py`, `stt.py`, the rate tables, and the thresholds are untouched.

## 3. Behavior changed

No runtime behaviour changed. Test-only.

## 4. Root cause

The failing line conflated two problems:

```python
stt.transcribe_bytes(tts.synthesize(SENTENCE, speed))["duration_sec"]
```

**The STT round-trip was pure waste.** `stt.transcribe_bytes()` returns `duration_sec = round(len(samples) / SAMPLE_RATE, 2)` — a pure function of audio length, unrelated to recognition. The test loaded and ran a speech-recognition model on three recordings to obtain a number already present in each WAV header.

**The flake came from the test's structure, not the product.** VieNeu is autoregressive: `model.infer()` returns a slightly different-length waveform on each call for the same text. `synthesize()` was called three times, so the test compared three *different base recordings*. Speed is then applied as a deterministic resample — `VIENEU_RATE = {slow: 0.78, normal: 1.0, fast: 1.18}` — whose true duration ratio is `1.18 / 0.78 = 1.513`, comfortably clear of the 1.40 floor.

The observed 1.33 implies the "slow" call's base audio was about 12% shorter than the "fast" call's. **The speed control was working correctly the whole time; the measurement was comparing different recordings.**

That distinction mattered for the fix. Loosening the threshold — the obvious move — would have degraded a real accessibility guarantee to accommodate a measurement defect.

## 5. The fix

One conflated assertion split into two, each testing one thing.

### `test_configured_speed_spread_is_perceptible` — deterministic

The accessibility guarantee lives in the rate tables, and the historical defect the original docstring described (piper's `1.35/0.85` pair yielding a 15% spread) was a **configuration** defect. A configuration assertion catches exactly that class and cannot flake.

- **VieNeu** resamples, so duration scales as `1/rate`; the ratio is exact. Asserts `fast/slow >= 1.4`.
- **piper** maps `length_scale` to duration sublinearly, per the measured table already in `tts.py` (2.0 → 1.46x, 0.75 → ~0.88x, i.e. ~1.67x slow-to-fast). Asserts a `length_scale` ratio `>= 2.2`, which is what clears 1.40 on that curve.

### `test_speed_control_reaches_the_audio` — end to end

Proves the configuration is actually wired through the pipeline. Asserts **monotonicity only**, measured from the WAV via stdlib `wave` — no new dependency, no STT. Monotonicity held in every observed run and has far more headroom than the exact ratio.

Net: 14 tests become 15, no coverage lost, three model loads and three recognition passes removed per run.

## 6. Assumptions

- Direct evidence: `duration_sec` was read from `stt.py:75` and confirmed to be `len(samples) / SAMPLE_RATE`.
- Direct evidence: the autoregressive `infer()` call and the fixed resample rates were read from `_vieneu()` in `tts.py`.
- Direct evidence: the piper sublinear curve is the measured table in the `PIPER_LENGTH_SCALE` comment, authored when that constant was set. Not independently re-measured — see §9.
- Inference: monotonicity is stable enough to assert end to end. It held in every observed run, and the rate steps (≈28% and ≈18%) exceed the ≈12% variance seen in the one failure. Not risk-free, but far more headroom than the 1.40 ratio had.

## 7. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `pytest tests/test_voice.py -q` ×3 | 0,0,0 | **15 passed** each run (24.97s, 20.55s, 20.33s) |
| `npm test` | **0** | **All four suites ran to completion** — evidence 1/1, analytics **101 passed**, agent 72/72, all five frontend scripts |
| `npm test` ×2 more | 0, 0 | stable |
| Regression check on the guard | — | see below |

Analytics went 99 → 101: one test split into two, across two providers.

### The guard rejects regressed configuration

Verified by evaluating the assertion against the historical broken values without editing source:

```text
current  vieneu 1.513 >= 1.4  -> True
current  piper  2.667 >= 2.2  -> True
historical broken piper 1.35/0.85 -> 1.588 >= 2.2 -> False   (correctly rejected)
narrowed vieneu 1.05/0.95       -> 1.105 >= 1.4 -> False   (correctly rejected)
```

The deterministic test fails on the exact configuration defect that motivated the original threshold.

## 8. Evidence

- `backend/voice/stt.py:75` — `duration_sec` is a pure function of sample count
- `backend/voice/tts.py` — `_vieneu()` autoregressive `infer()`; `VIENEU_RATE`; `PIPER_LENGTH_SCALE` and its measured duration table
- `backend/tests/test_voice.py` — the two replacement tests
- `reports/TASK-002B-report.md` §5 — the original characterisation
- Full-suite logs from three consecutive `npm test` runs

## 9. Known limitations

- **The piper `>= 2.2` floor is derived from a comment, not a fresh measurement.** The table in `tts.py` was measured on `vi_VN-vais1000-medium`; a different piper voice could have a different curve. The assertion guards against a narrow-spread regression, which is the failure mode that actually occurred, but it is not a rendered-audio guarantee for piper.
- Monotonicity is asserted end to end and is not immune to variance in principle — only far more tolerant of it. If it ever flakes, the answer is to synthesise one base waveform and derive the speeds from it, not to relax the assertion.
- Stability is evidenced by 3 full-suite runs plus 3 isolated runs. That is not a statistical proof of non-flakiness; the previous failure rate was roughly 1 in 4 observed runs, so 6 clean runs is meaningful but not conclusive.
- The `en.json`/locale and other suites were unaffected and not re-examined.

## 10. Risks introduced

- **A config-only assertion could pass while the pipeline silently ignores the rate table.** Mitigated by keeping the end-to-end monotonicity test, which fails if the configuration stops reaching the audio.
- Splitting one test into two changes the analytics count from 99 to 101. Any document quoting a hard count is now stale — DEC-013 already forbids citing raw counts, and `docs/IMPLEMENTATION-STATUS.md` was written to describe the suite rather than pin a number.
- Someone reading only the deterministic test might think the 1.40 floor is enforced on rendered audio. The docstrings state explicitly which layer each test covers.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. The root cause was traced to two specific lines before any change was made, which is what prevented the tempting wrong fix: the observed 1.33 ratio looked like a failing product guarantee and was actually a measurement artefact. The product code was correct and remains untouched, the accessibility floor is unchanged, and the guard was positively verified to reject the historical regression rather than merely to pass today.

## 12. Recommended next task

**TASK-005G — rewrite the environment reference from evidence.** It resumes the canonical sweep where it paused, and DEC-009 already flags it as carrying known configuration drift: `AGENT_ORIGIN`/`ANALYTICS_ORIGIN` versus `AGENT_URL`/`ANALYTICS_URL`, `GMAIL_APP_PASSWORD`, the WHOOP callback path, an obsolete `CAL_API_KEY`, and undocumented `CLINIC_CONTACT_*` variables. TASK-005E already found and removed one phantom variable (`FAMILY_ID`) in passing, so that document is likely to hold more.

All acceptance gates can now use `npm test` directly.
