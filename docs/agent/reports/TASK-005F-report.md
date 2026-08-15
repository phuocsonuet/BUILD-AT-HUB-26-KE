# TASK-005F report — rewrite the demo runbook from evidence

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `docs/DEMO.md` was rewritten against `scripts/demo.mjs`, `scripts/health.mjs`, `seed.ts`, the manifests, and the route tree. **One command that does not exist was removed, one judge instruction that contradicts the demo script was retracted, three stale test counts were deleted**, and the scenario inventory was corrected from five to six plus privacy checks.

## 2. Exact files changed

- `docs/DEMO.md`
- `docs/agent/reports/TASK-005F-report.md`

No source, script, seed, configuration, test, or evidence file changed. Other modified paths belong to TASK-005A–E.

## 3. Behavior changed

None. Documentation only. No service was started, no message sent, no provider contacted, nothing deployed or seeded.

## 4. Defects corrected

### 4.1 A command that does not exist

Previous text instructed `npm run dev:elder`. A scan of every `package.json` outside `node_modules` returns **zero matches** — the script exists nowhere in the repository. The elder app is the `/elder` route on the :3002 server that `npm run dev` already starts.

This is the worst kind of runbook defect: a reader following the quickstart hits a hard failure on line four. Removed, with the full six-route table substituted and a note so a reader who saw the old command knows it was wrong.

### 4.2 A judge instruction that contradicts the demo script

Previous "What to show a judge" step 5 was: *"Delete the data — `POST /privacy/delete` with scope `transcripts` — and show the trend history survives."*

`scripts/demo.mjs` ends its privacy section with an explicit comment: *"This integration script never deletes data. Destructive verification belongs in an isolated demo data directory, not a possibly reused account."*

So the document told a presenter to do live, on stage, the exact thing the script deliberately refuses to do. The route also requires a caregiver session, and running it destroys the seeded transcripts being demonstrated. Replaced with a fail-closed demonstration (`/sessions` returning 401/503, which the demo asserts on **every** run regardless of configuration), and §6 now explains why deletion is not a demo step.

### 4.3 Three stale test counts

Previous text: *"`npm test` # 73 backend + 13 contrast"* and *"`npm --prefix backend/vercel-agent test` # 12 safety-gate guarantees."*

All three numbers are wrong. The agent suite is **72 tests**; `safety.test.ts` alone holds 15. Packet non-goal 3 forbids hand-written counts as timeless evidence. Removed entirely and replaced with a caution against quoting counts from prose at all, plus the BLK-007 warning that `npm test` is not currently a stable gate.

### 4.4 The scenario inventory was incomplete

The document described five scenarios. `demo.mjs` runs **preflight → privacyChecks → scenarioOne → scenarioTwo → scenarioVoice → scenarioThree → scenarioFour → scenarioFive**. The Vietnamese voice scenario and the entire privacy-check block were undocumented. Corrected to a full step table in §2.

## 5. Required subjects that were missing

- **Live-run disclaimer (packet req 2).** A prominent header block now states that no live health or demo run has been verified, that commands are checked to exist but that is not the same as a passing demo, and that live readiness lives only in `RELEASE-STATUS.md`.
- **Degraded and failure states (req 6).** Two new tables. §2 documents the demo script's six skip conditions extracted from `preflight()`, framed as the script reporting skips honestly rather than passing quietly. §7 covers LLM unavailable, speech model missing, STT failure, mic denied, auth unconfigured, storage unavailable, stopped service, and the currently-broken chained voice path (BLK-004).
- **`RELEASE-STATUS.md` link (req 7).** Present in the header and in §9, both times labelled as the only record of live readiness.
- **Lifecycle boundaries (req 4).** §4 opens with a five-row table stating, per service action, where the system stops: prepared / confirmed / handed off / externally completed. Every "externally completed" cell reads **never**, except email, whose delivery the demo does not verify.

## 6. Assumptions

- Direct evidence: the six scenarios and their order were read from the call sequence at the end of `demo.mjs`, not inferred from the previous document.
- Direct evidence: skip conditions were extracted from `preflight()` branch by branch.
- Direct evidence: routes were confirmed against both the `page.tsx` tree and the production build output.
- Direct evidence: every npm script cited was checked programmatically against the manifests.
- Inference: the Vietnamese scenario copy and dashboard card strings are carried from the previous document and not re-traced to the UI components. Plausible and consistent with the seed, but not verified — see §9.
- The `~1.2GB` model figure was corrected to roughly 1 GB, the size stated in `backend/tests/test_voice.py`, and attributed to the `vieneu` extra with `setup:analytics:light` named as the way to skip it.

## 7. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm --prefix frontend run build` | 0 | production build; 7 route lines emitted, matching the documented six routes plus `/_not-found` |
| `npm run typecheck` | 0 | agent and frontend clean |
| `npm --prefix backend/vercel-agent test` | 0 | **72 tests, 72 pass, 0 fail** |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git status --short --untracked-files=all` | 0 | only the two owned files plus pre-existing TASK-005A–E changes |
| Existence check, 8 npm scripts + agent test + 3 script files | — | **12/12 exist** |

`npm test` was not used as the gate, for the fourth task running, because BLK-007 aborts it before later suites. Suites were run individually and the substitution is recorded.

**No live demo or health run was performed.** Starting services was outside this task's non-goals list and would not have changed the document, which explicitly declines to claim a verified live run.

## 8. Evidence

- `scripts/demo.mjs` — preflight, privacy checks, six scenarios, skip conditions, the never-deletes comment
- `scripts/health.mjs` — the three-service status list
- `backend/vercel-agent/src/seed.ts` — household, `VOICE_REGION` default `bac`
- `package.json`, `frontend/package.json`, `backend/vercel-agent/package.json` — every cited script
- `frontend/src/app/**/page.tsx` and the build output — the six routes
- `backend/vercel-agent/src/safety.ts` — `REAL_WORLD_EFFECT`, why `requestRide` is excluded
- DEC-005, DEC-008; BLK-004, BLK-007

## 9. Known limitations

- ~~**The Vietnamese scenario copy and dashboard card strings were not re-traced to the UI components.**~~ **Resolved 2026-08-04 by TASK-007**, which found two wrong strings in §4: the medication card and the ride card state. See `reports/TASK-007-report.md` §4.2 and §4.3.
- No live run, so the expected observations in §4 are derived from code, not witnessed.
- The `~1 GB` model figure comes from a test docstring, not from a measured download.
- DEC-008 remains unverified by this run, so the §4 boundary table inherits that status — though it agrees with the tool implementations read during TASK-005D.

## 10. Risks introduced

- §5 now includes two prepared answers to hostile questions ("Did it book the appointment?", "Is the consent enforced?"). The second admits the voice-consent gap out loud. That is correct for an internal runbook, but it is judge-facing text and must go through MR-003 before anyone rehearses it publicly.
- The document is longer and more qualified than its predecessor. A presenter skimming under time pressure may miss the §4 boundary table, which is the part that prevents an overclaim on stage.
- Removing the deletion demo removes a genuinely good visual. The replacement (fail-closed guard) is less vivid. If a deletion demo is wanted, it needs a throwaway `XYZ_DATA_DIR` and a rehearsal, which is scoped work rather than a documentation change.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. The scenario list came from the script's call sequence, the skip conditions from its preflight branches, the routes from the build output, and every command from a programmatic manifest check. The two most serious defects — a nonexistent command in the quickstart and a judge instruction contradicting the script's own refusal — were each traced to a specific line rather than to the previous document's phrasing.

## 12. Recommended next task

**Close the carried-forward UI-copy gap before continuing down the 005 series.** `docs/SAFETY.md` §3–§4 and `docs/DEMO.md` §4 both contain Vietnamese user-facing strings and analysis behaviour that were inherited rather than verified, and both are inputs to MR-002 (safety language, due 2026-08-10). Verifying them against `vi_text.py`, `vi_analysis.py`, and the elder/caregiver components is one bounded task that raises the standing of two canonical documents and de-risks the medical gate.

Alternatively, if the human owner prefers to keep the documentation sweep contiguous, the next packet in sequence is TASK-005G (environment reference), which DEC-009 already flags as carrying known configuration drift.
