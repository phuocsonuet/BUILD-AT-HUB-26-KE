# Blockers

**Document status:** Active blocker log  
**Last reviewed:** 2026-08-09, C4 local implementation/test reconciliation

## Current release gates

| ID | Severity | State | Owner | Blocking condition |
|---|---|---|---|---|
| BLK-001 | deferred | **deferred 2026-08-04 by human owner** | medical-domain member + medical mentor + human owner | MR-001 scope review. Deferred to after the hackathon. No longer blocks technical work or the release candidate. |
| BLK-002 | deferred | **deferred 2026-08-04 by human owner** | medical-domain member + medical mentor + human owner | MR-002 safety-language review. Deferred to after the hackathon. |
| BLK-003 | deferred | **deferred 2026-08-04 by human owner** | medical-domain member + medical mentor + human owner | MR-003 release-claim review. Deferred to after the hackathon. |
| BLK-004 | P0 release gate | **fixed in code; signed local chain passed 2026-08-09; browser microphone outstanding** | Opus Lead Executor | Express voice-chat forwarded no credential to protected FastAPI STT/TTS, so the chained voice path could not complete under any configuration. **Fixed by TASK-404.** The isolated public-demo rehearsal has now driven synthetic WAV through the signed STT → hosted agent → local TTS path with all three services running. Browser microphone permission/capture/playback and deployed voice remain unobserved, so no browser or live-deployment voice claim is supported yet. |
| BLK-005 | P0 release gate | **closed locally; signed consent chain passed 2026-08-09** | C1 boundary closure | The historical gap let an authenticated direct caller bypass the UI. Both `/voice/stt` and `/voice/tts` require signed elder claims and the signed subject's current `voice_processing` grant. Boundary tests remain green, analytics is 121/121, and the isolated three-service rehearsal granted consent through the elder API before the chained audio run. This is not browser-microphone, production, or deployed voice evidence. See DEC-014 amendment. |
| BLK-006 | P0 execution gate | **closed 2026-08-04** | — | Host command-approval exhaustion in the previous session. Does not apply to run `OPUS-SOLO-2026-08-04`; all gates re-executed normally. |
| BLK-007 | P1 release gate | **closed 2026-08-04** | Opus Lead Executor | Flaky TTS speed test aborted `npm test` before later suites. **Fixed by TASK-008.** Root cause was the test, not the product: it compared three separate autoregressive syntheses and used a speech-recognition model to read a duration the WAV header already held. `npm test` now completes end to end, verified 3/3. See `reports/TASK-008-report.md`. |
| BLK-008 | P0 Phase 2 gate | **closed 2026-08-04** | Opus Lead Executor | The caregiver approval window was 15 minutes for every risk tier, so a caregiver-gated request expired out of `/api/pending-actions` and became unconfirmable before a family member at work could answer. **Fixed by TASK-200A:** per-tier TTL, medium unchanged at 15 minutes, high at 24 hours, with a regression test that was seen to fail on the old value. See `reports/TASK-200A-report.md` and DEC-021A. |
| BLK-009 | P1 Phase 2 gate | **closed 2026-08-04** | Opus Lead Executor | The action-state vocabulary existed in six places and disagreed, and `approved`/`executing` had no caregiver-facing label at all. **Fixed by TASK-200B:** one vocabulary (`ActionState` in `safety.ts`), all display strings in `shared/locales/*.json` keyed by state name, dead `shared/product.{ts,py}` constants deleted, inline component label maps removed, and the system prompt corrected to name states the server emits. Regression test asserts the properties, not the strings. See `reports/TASK-200B-report.md`. |
| BLK-011 | P1 evaluation gate | open | human owner (infrastructure) | Class M and Class S measurement of `LiquidAI/LFM2.5-2.6B` (DEC-025) needs weights actually served behind a reachable loopback OpenAI-compatible endpoint — llama.cpp, LM Studio, or vLLM on a machine that can hold them. C2 makes local LFM the default configuration, but does not download weights or stand up a server. Until run evidence exists, every LFM statement remains a vendor card fact: no loaded-weights, isolation, privacy, latency, memory, Vietnamese-quality, or tool-quality claim. `web-demo` remains the explicit hosted demo fallback. |
| BLK-010 | P1 release gate | **closed 2026-08-04** | Opus Lead Executor | `care_cases.goal_text` holds the elder's words verbatim and no deletion path reached it. **Fixed by TASK-209:** `DELETE /api/cases` erases the four care-case collections for the signed household and returns a per-collection receipt. The eleven older agent collections remain uncovered — that is pre-existing B1 backlog, and none of them stores speech. One product question stays open and is recorded in `docs/PRIVACY.md` §8.9 rather than settled in code: whether an elder may erase their own words without a caregiver. See `reports/TASK-209-report.md` and DEC-016C. |

## Notes

**C4 superseding note (2026-08-09).** The active runtime has only
`care_cases` and `care_events`; any older reference in this log to four runtime
care-case collections is historical. `agent_runs`, `agent_tasks`, and
`agent_events` are deletion cleanup only. The C3/C4 focused result is 40/40;
root `npm test` evidence is 1, demo-local 3, analytics 121, agent 158, and frontend checks;
root `npm run typecheck` passed. C4 uses one durable coordinator, exactly eight
states, at most eight decisions, and no automatic retry. Its routes support
only the constrained appointment flow: availability and real booking are
unavailable, every result is `booked: false`, and acknowledgement records only
a local manual clinic-contact request. BLK-011 stays open and this is not
deployment, release, live-health, or workflow-execution evidence: no live
Mongo, deployed voice, clinic contact, appointment confirmation, or
appointment-execution claim is made.

**Medical review is deferred to after the hackathon (human owner decision, 2026-08-04).** BLK-001/002/003 no longer block technical work, TASK-201 onward, or the release candidate.

Deferral changes *when* review happens. It does not change what the product may claim in the meantime. While the gates are open:

- Every medical-review record stays `not reviewed`. No claim moves to `externally_reviewed`.
- The non-clinical boundary in `docs/SAFETY.md` §1 stands on code, not on review, and is unaffected.
- Strict evidence validation continues to reject `clinically validated`, diagnosis-like wording, and treatment claims. That guard is code and is not deferrable.
- `docs/SAFETY.md` §6 and `docs/PRIVACY.md` §8 state remaining defects frankly. Both documents previously said "not before MR-003" about outside audiences; with MR-003 deferred, that judgement now sits with the human owner rather than a reviewer.

**BLK-004 and BLK-005 were repaired on 2026-08-05**, once Phase 0 through Phase 3 had closed and the governing plan no longer froze feature work. Both had been reproduced from source on 2026-08-04 (`reports/TASK-002B-report.md`).

They were one problem in two halves, which is why they were fixed in that order. The voice service could not tell *who* was speaking, because the credential never arrived (BLK-004); a consent check that cannot identify the elder is decoration. TASK-404 forwarded the caller's own session rather than a service secret precisely so TASK-405 could ask a real question of a real record.

**BLK-005 is closed locally with C1 boundary and signed rehearsal evidence.**
**BLK-004 remains open only for browser/deployed evidence:** the isolated local
three-service rehearsal drove synthetic audio through signed STT → hosted agent
→ local TTS, but no physical microphone, browser playback, or deployed endpoint
was observed.

**BLK-008 and BLK-009 were found by tracing, not by testing.** Neither shows up in `npm test`, because both suites are internally consistent — the 15-minute TTL is correct behaviour for the risk tier it was written for, and each consumer of the action-state vocabulary patches around the drift locally. They surfaced only when the TASK-201 contract asked what happens when a *caregiver* is the one waiting. Each is fixed as its own bounded task with its own regression test before TASK-202; neither is folded into the runtime work.

**BLK-008 is closed** by TASK-200A. The regression test was seen to fail against the old fifteen-minute value before the fix was accepted — with `high` temporarily reverted it reports `a caregiver gets 0.25h to respond; that is not a realistic household`. **BLK-009 is closed** by TASK-200B; its regression test was also seen to fail before acceptance. Both Phase 2 prerequisites are now clear.

**BLK-007 is closed.** It was never a defect in the feature it guards — the speed control worked correctly in every observed run. The test was measuring the wrong thing: it compared three separate autoregressive syntheses, so it measured VieNeu's run-to-run length variance rather than the speed control. TASK-008 split the assertion into a deterministic configuration check (which still enforces the 1.40 accessibility floor, and rejects the exact historical `1.35/0.85` regression) and an end-to-end monotonicity check measured from the WAV header. **The 1.40 threshold was not loosened.** `npm test` completes end to end, verified across 3 consecutive full runs.
