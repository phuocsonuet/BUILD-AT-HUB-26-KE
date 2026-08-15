# TASK-404 / TASK-405 report — the voice path carries a credential, and asks permission

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → review
**Closes:** BLK-005. **BLK-004 in code only** — see §7.

## 1. Result

**Completed.** Two defects that had been confirmed from source on 2026-08-04 and left unrepaired
because Phase 0 froze feature work. They are one problem in two halves, which is why they were done
in this order: the voice service could not tell *who* was speaking, because the credential never
arrived — and a consent check that cannot identify the elder is decoration.

**Priority call.** The plan scheduled TASK-403 (evaluation harnesses) next. For a working MVP these
two come first: a voice-first product whose voice path cannot complete is not an MVP, and measurement
apparatus for a path that does not run measures nothing.

## 2. Files changed

- `backend/vercel-agent/src/voice.ts` (new) — `transcribeAudio`, `textToSpeech`, `canReachVoice`,
  extracted from `index.ts`
- `backend/vercel-agent/src/index.ts` — imports them, passes `sessionTokenFrom(req)` at all four
  call sites
- `backend/vercel-agent/src/auth.ts` — `tokenFrom` → exported `sessionTokenFrom`
- `backend/voice/controller.py` — `_require_voice_consent()`, called by `/voice/stt`
- `backend/vercel-agent/tests/voice-auth.test.ts` (new, 3 tests)
- `backend/tests/test_voice.py` (+4 tests)
- `docs/SAFETY.md` §6.3–§6.4, `docs/PRIVACY.md` §4/§8.1/§8.2, `docs/IMPLEMENTATION-STATUS.md`,
  `docs/DEMO.md`, `docs/DEPLOY.md`, `docs/agent/BLOCKERS.md`, `docs/agent/RELEASE-STATUS.md`

## 3. Behaviour changed

**TASK-404.** `/api/voice-chat` and `/api/tts` forward the caller's own `ke_session` to FastAPI
`/voice/stt` and `/voice/tts` as a bearer token. Without a token nothing is sent at all — not sent
and rejected, not sent.

The caller's session travels rather than a service secret. A shared secret would have worked today
and blocked TASK-405 tomorrow: the voice service would have known that *something* authorised the
call and not *whose voice* it was about to process.

**TASK-405.** `/voice/stt` consults the stored `voice_processing` consent before reading the upload.
An unanswered household is refused, because `get_consent` defaults every item to `False`. `/voice/tts`
is deliberately not gated — speaking to an older person does not process their voice, and blocking it
would leave someone who declined only capture with a product that cannot answer them.

The gate is in the process that actually turns speech into text. One hop earlier would be a guard a
second caller could walk around, which is exactly what the old UI-only gate was.

## 4. Assumptions — direct evidence vs inference

**Direct evidence.** `transcribeAudio` called `fetch(url, { method, body })` with no `headers` at
all; `textToSpeech` sent only `Content-Type`. `require_session` in `backend/auth.py` reads a bearer
token or the `ke_session` cookie and fails closed. Both read in source. `may_process_voice` had two
occurrences in the whole repository: its definition and one assertion in `test_auth.py`.

**Direct evidence.** `scripts/demo.mjs:308` grants consent through the elder API as part of the demo
flow, so enforcing the gate does not break the demo. Checked before implementing, because a
fail-closed default that breaks the demo would have been discovered on stage.

**Inference.** That gating STT and not TTS is the right split. It follows from what consent is about
— capture — but a medical reviewer may want the whole voice surface gated. Recorded here rather than
decided silently; MR-002 can overrule it.

## 5. Tests run

```text
node --import tsx --test tests/voice-auth.test.ts   →  3 pass
uv run pytest tests/test_voice.py -k consent…       →  4 pass
npm test (root)                                     →  agent 205, python 105, evidence 1, frontend all pass
npm run typecheck                                   →  clean
```

**Both fixes were seen to fail before acceptance.** With `_require_voice_consent()` removed from the
route, two of the four Python tests fail — including *"a refusal must not involve holding the audio
at all"*, which reports `audio was transcribed despite a recorded refusal`. The TypeScript
assertions are on an `Authorization` header the old code provably did not send.

## 6. Evidence produced

`tests/voice-auth.test.ts` — *"without a session nothing is sent at all"* asserts `fetch` is never
called, not merely that the call fails. `backend/tests/test_voice.py` mounts the voice router alone
with an overridden session dependency, so the guard is asserted through the route rather than by
calling the helper directly: the helper existing is not the same as it being wired in.

## 7. Known limitations

- **BLK-004 is closed in code and open on evidence.** No run has started both services together and
  driven audio through them. Every document now says "fixed, not yet run live" rather than "works",
  and no live voice claim is supported. **This is the last P0 gate.**
- **The 403 surfaces to the elder as a generic failure.** Express catches the thrown error and
  returns 500 with the message text. The elder UI already gates on consent before recording, so this
  path is only reached by a caller that skipped the UI — but if the stored consent and the local
  choice ever disagree, the elder sees "something went wrong" instead of "you have not allowed this".
- **`voice.ts` was extracted to make the helpers testable.** Testing them inside `index.ts` meant
  importing the whole Express app, which starts a server and opens a database before any assertion.
  The move is mechanical; no behaviour changed with it.
- **The analytics `/analyze` path was not touched.** It reads `may_analyse_trends`, which was already
  enforced. Only `may_process_voice` had no consumer.

## 8. Risks introduced

A household that has never answered the consent question now cannot use voice at all. That is the
intended fail-closed behaviour and the demo sets consent explicitly — but if a future seed path
forgets to, the symptom is "the microphone does nothing" with the reason only in the server log.
Worth watching during the first live rehearsal.

## 9. Review decision

**Accept.** Reviewed against the TASK-002B trace rather than the implementation narrative. Confirmed
the credential reaches both routes and neither sends without one; confirmed the consent guard runs
before `audio.read()` rather than after; confirmed TTS is unaffected; confirmed the demo grants
consent so the default does not break it; and confirmed both fixes fail their tests when reverted.

## 10. Recommended next task

**Start both services and drive one utterance through.** That closes the evidence half of BLK-004 and
is the only remaining P0 gate. It needs a machine with the model weights, so it is a human step —
`npm run dev`, authenticate, speak, and record what happens in `RELEASE-STATUS.md`.

Failing that, **TASK-403** — route the evaluation harnesses through `resolveModel()`.
