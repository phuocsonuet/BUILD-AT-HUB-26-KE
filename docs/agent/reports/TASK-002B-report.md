# TASK-002B report — independent verification of the P0 leads

**Opus mode:** Deep implementation / read-only investigation
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04
**Type:** Read-only. No fix was applied in this task.

## 1. Result

Completed. Four leads carried forward from the previous run were traced directly in source at HEAD. Three are **confirmed**, one is **confirmed and broader than previously recorded**, and one previously accepted baseline figure is **corrected**.

| Lead | Prior record | This run | Change |
|---|---|---|---|
| Express→FastAPI voice authentication broken | DEC-011 / BLK-004 | **confirmed** | none |
| Server-side voice-consent enforcement incomplete | DEC-007 / BLK-005 | **confirmed, broader** | consent value has *zero* consumers, not merely a missing check on two routes |
| Raw-audio and retention narrower than documented | DEC-012 | **confirmed** | plus a misleading code docstring |
| Baseline `npm test` = analytics 99/99 | DEC-005 | **rejected as stated** | analytics is 98–99/99; one test is flaky |

## 2. Lead 1 — authenticated voice chaining fails at the service boundary

**State: CONFIRMED.**

Trace:

1. `backend/vercel-agent/src/index.ts:58` — `app.use("/api", …)` applies the shared signed-session middleware to everything under `/api`.
2. `backend/vercel-agent/src/index.ts:1083` — `POST /api/voice-chat` therefore requires a valid `ke_session` from the browser.
3. `backend/vercel-agent/src/index.ts:158-171` — `transcribeAudio()` calls `fetch(\`${VOICE_BASE}/voice/stt\`, { method: "POST", body: formData })`. **No `headers`, no `credentials`, no cookie, no `Authorization`.**
4. `backend/vercel-agent/src/index.ts:173-181` — `textToSpeech()` calls `fetch(\`${VOICE_BASE}/voice/tts\`, …)` with `headers: { "Content-Type": "application/json" }` only. **No credential.**
5. `backend/voice/controller.py:38` — `speech_to_text(audio, _: dict = Depends(require_session))`.
6. `backend/voice/controller.py:64` — `text_to_speech(req, _: dict = Depends(require_session))`.
7. `backend/auth.py:422-442` — `require_session` reads the credential from the `ke_session` cookie or the `Authorization` header, and **fails closed**: `503` when session auth is unconfigured, rejection when configured and absent.

Conclusion: with authentication configured as intended, the server-to-server hop presents no credential and FastAPI rejects it. The chained voice path cannot complete end to end. With authentication unconfigured, the same routes return `503`. There is no configuration in which the current chained path succeeds against a session-protected analytics service.

**Classification:** code defect (missing credential propagation), not configuration or documentation.
**Affected surface:** `POST /api/voice-chat`, `POST /api/speak` (line 1269 also calls `textToSpeech`), FastAPI `/voice/stt`, `/voice/tts`.
**Reproduction:** start both services with `SESSION_SECRET` set, authenticate a browser session, POST audio to `http://localhost:3001/api/voice-chat`. FastAPI logs a rejected `/voice/stt`; Express surfaces `STT failed (401)`.
**Missing test:** no test asserts that the Express voice helpers forward a credential. This is the regression test the fix must add.

## 3. Lead 2 — voice-processing consent is not enforced server-side

**State: CONFIRMED, and broader than DEC-007 recorded.**

`backend/consent.py:54` computes `may_process_voice` from the stored `voice_processing` grant. A repository-wide scan for its consumers:

```text
backend/consent.py:54    may_process_voice        <- definition only
backend/server.py:109    may_share_with_family
backend/server.py:167    may_analyse_trends
backend/server.py:211    may_store_transcript
```

`may_process_voice` is **defined and never read by any caller in the backend.** `backend/voice/controller.py` does not import `consent` at all — its only guard is `require_session`.

DEC-007 stated that the FastAPI voice routes "do not independently enforce that stored consent." That is accurate but understates it: the derived permission has no consumer anywhere, so voice-processing consent has **no server-side enforcement point at all**. The sole gate is the elder UI in `frontend/src/components/elder/Conversation.tsx`, which any authenticated caller bypasses by calling the API directly.

The three sibling permissions (`may_share_with_family`, `may_analyse_trends`, `may_store_transcript`) *are* enforced in `backend/server.py`. Voice processing is the one gap in an otherwise-implemented pattern.

**Classification:** code defect, and the highest-consequence one of the three — it is the consent item the product's own module documents as "Without this nothing works."
**Note for the fix:** the lazy correct fix is one dependency on the two voice routes that reads `get_consent(elder_id)["may_process_voice"]`, matching the existing enforcement pattern in `server.py`. It must not be implemented as prompt text or UI-only.

## 4. Lead 3 — raw audio and transcript retention

**State: CONFIRMED.**

Every read of `STORE_RAW_AUDIO` outside `node_modules` and `.venv`:

| Location | Use |
|---|---|
| `shared/product.py:20` | definition from env, default `false` |
| `backend/voice/controller.py:34` | reported in `/voice/health` |
| `backend/analysis/store.py:98` | written into session metadata as `raw_audio_stored` |
| `backend/server.py:130` | reported in health |
| `backend/server.py:358` | reported in privacy summary as `raw_audio_stored` |

There is **no writer**. Setting `STORE_RAW_AUDIO=true` changes five reported values and activates no persistence path. DEC-012 is correct.

**New finding — misleading docstring.** `backend/voice/controller.py:43` states:

> "The uploaded bytes are held in memory for the duration of this call and then dropped. Nothing is written to disk unless STORE_RAW_AUDIO is on."

The second sentence implies an opt-in recorder that does not exist. Nothing is written to disk in **either** state. This is a documentation defect inside source code and should be corrected when the voice routes are next touched, so that a future reader does not treat the flag as an implemented feature.

**Classification:** documentation defect (the flag) plus an unsupported implication in a code comment. Not a code defect — the observed no-write behaviour is the privacy-preferable one.

## 5. Lead 4 — the accepted test baseline is not reproducible

**State: PRIOR CLAIM REJECTED AS STATED.**

DEC-005 accepted "analytics 99/99" at this commit. This run observed:

```text
FAILED tests/test_voice.py::test_speed_control_is_perceptible[vieneu]
AssertionError: vieneu: spread too small to notice: {'slow': 2.97, 'normal': 2.4, 'fast': 2.24}
1 failed, 98 passed in 37.89s
```

`backend/tests/test_voice.py:71` asserts `durations["slow"] > durations["fast"] * 1.4`. Observed ratio: 2.97 / 2.24 = **1.33**. The monotonic assertion on the preceding line held.

The test synthesises real Vietnamese audio through VieNeu and measures its duration through the gipformer STT model. Both are nondeterministic across runs, so the measured ratio varies. Isolated reruns passed 3/3; a full-suite run failed once.

**Classification:** flaky test — an unstable release gate, not a defect in the speed control it guards. The underlying feature behaved correctly (durations remained monotonic) in every observed run.

**Consequence for the plan:** `npm test` chains with `&&`, so this single flake aborts the run before `test:agent` and `test:web` execute. Any gate that depends on `npm test` — the 13 August freeze, release-candidate verification, evidence regeneration — can fail for a reason unrelated to the change under test. Recorded as BLK-007.

No fix was applied. The tolerance is a deliberate accessibility threshold written for hard-of-hearing elders, so loosening the number is a product decision, not a cleanup. Options to weigh when it is scheduled: measure synthesis duration directly from the WAV instead of round-tripping through STT (removes one nondeterministic stage while still testing what the assertion claims to test), or average over repeated syntheses.

## 6. Commands run

| Command | Exit | Result |
|---|---:|---|
| `npm test` | 1 | analytics 1 failed / 98 passed; later suites skipped |
| `npm run typecheck` | 0 | clean |
| `npm --prefix frontend run build` | 0 | 6 routes built |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `npm run validate:evidence:strict` | 1 | 2 claim states + 4 placeholders |
| `pytest tests/test_voice.py::test_speed_control_is_perceptible -q` ×3 | 0,0,0 | 2 passed each |

## 7. Limitations

- No local service was started. The voice-chain failure is confirmed by source trace and the fail-closed dependency, not by an observed live `401`. A live reproduction belongs to the fix task.
- No credential, secret, or `.env` value was read.
- Flakiness is characterised from one observed failure plus three isolated passes. The exact failure rate is unmeasured.
- No fix, test, or documentation change was made by this task.

## 8. Recommended next task

TASK-R003 — record the restart decision, then close out the previous run's incomplete Phase 0 work in order: re-verify TASK-005B/005C under working commands, then TASK-005D onward.
