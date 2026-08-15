# TASK-005D report — rewrite the implemented safety contract from evidence

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `docs/SAFETY.md` was rewritten from the safety kernel, tool registry, tests, analysis code, and accepted decisions. Four factual defects in the previous text were corrected, and three required subjects that were entirely absent are now documented.

## 2. Exact files changed

- `docs/SAFETY.md`
- `docs/agent/reports/TASK-005D-report.md`

`git status --short --untracked-files=all` confirms no source, test, configuration, evidence, or other documentation file changed as a result of this task. The only other modified paths (`README.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION-STATUS.md`) predate it and belong to TASK-005A/B/C.

## 3. Behavior changed

No application or runtime behavior changed. Documentation only.

## 4. Defects corrected in the previous text

### 4.1 The documented action states did not exist

The previous text listed `request_prepared`, `user_confirmation_required`, and `caregiver_confirmation_required`. **None of these appear in the code.** The `ActionState` union in `safety.ts` is:

`info_retrieved` · `pending_elder` · `pending_caregiver` · `approved` · `declined` · `executing` · `completed` · `cancelled` · `failed`

The document also omitted `approved`, `declined`, and `executing` entirely. Corrected, with an explicit note that the old names were documentation-only, so a reader who saw them elsewhere is not left guessing.

### 4.2 Demo mode was described wrongly

The previous text said `requestRide` returns `completed` with `demoMode: true` alongside the other real-world-effect tools. **`requestRide` is deliberately excluded** from `REAL_WORLD_EFFECT`, and `safety.ts` carries a comment explaining why: short-circuiting it produced a confirmed ride with a notice and no buttons, removing the one control the elder needed. Corrected, with the rationale preserved.

### 4.3 The tool count was stale

The previous text asserted "All 22 tools". The `RISK` map classifies **26** at this commit — 16 low, 7 medium, 3 high — plus `confirmAction` and `cancelAction` injected by the wrapper. Per the packet's ban on unbound hard-coded counts, the figure is now stated as a commit-bound snapshot with an instruction to recount from `RISK` after any tool change.

### 4.4 A stale claim contradicted DEC-006

The previous text closed with *"The elder-facing voice endpoints are unauthenticated in this phase."* That has not been true since session auth landed — `/voice/stt` and `/voice/tts` both `Depends(require_session)`. Removed and replaced with the two defects that *are* current: the broken credential propagation (BLK-004) and the absent consent enforcement (BLK-005/DEC-014).

## 5. Required subjects that were missing entirely

Per packet requirement 7, both of these are now in a dedicated **Known weaknesses** section placed before the evidence section, with a pointer at the top of the document telling readers not to quote the guarantees without it:

- **§6.1 Indirect prompt injection through email.** `getRecentEmails`/`searchEmails` are low-risk and inject up to 300 characters of stranger-written text into model context; `sendEmail` is medium, so the elder alone approves the outbound message. Traced to `tests/injection.test.ts`, which characterises rather than asserts safety.
- **§6.2 No bounded appointment lifecycle.** The generic gate states do not distinguish prepared / approved / handed off / acknowledged / completed, so the "not booked" honesty rests on copy rather than on a state machine.

Also added, none of which appeared before: the 15-minute pending TTL, household scoping of pending actions, the deliberate ordering of the role check before the pending claim, the audit log's deliberate minimisation via `minimumAuditResult()`, and the non-durable in-process pending fallback (§6.5).

## 6. Assumptions

- Direct evidence: every §2 guarantee was read in `safety.ts` and matched to a named test in `safety.test.ts` by reading both. Tier counts were extracted programmatically from the `RISK` map, not counted by eye.
- Direct evidence: DEC-011 and DEC-014 were independently confirmed by this run in `TASK-002B-report.md`, not taken from the legacy decision log.
- Inference: that the urgent-phrase table and analysis-limitation content carried over from the previous text remain accurate. These were **not** re-traced against `vi_text.py` and `vi_analysis.py` in this task — see §9.
- A pending human review gate is recorded as pending, never as an outcome.

## 7. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm --prefix backend/vercel-agent test` | 0 | **72 tests, 72 pass, 0 fail** — run directly rather than through `npm test`, which BLK-007's flake aborts before the agent suite executes |
| `npm run typecheck` | 0 | agent and frontend `tsc --noEmit` clean |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git status --short --untracked-files=all` | 0 | only the two owned files plus pre-existing TASK-005A/B/C changes |
| Path check on all 8 source files cited | — | **8/8 resolve** |

`npm test` was not used as the acceptance gate for this task because it cannot currently pass at this commit for reasons unrelated to it (BLK-007). The agent suite — the one that actually covers the code this document describes — was run directly instead and is green. This substitution is recorded rather than hidden.

## 8. Evidence

- `backend/vercel-agent/src/safety.ts` — gate, `RISK` map, `ActionState`, `REAL_WORLD_EFFECT`, TTL, household scoping, audit minimisation
- `backend/vercel-agent/tests/safety.test.ts` — 15 named tests mapped one-to-one onto the guarantee table in §2
- `backend/vercel-agent/tests/injection.test.ts` — the §6.1 weakness, characterised
- `backend/vercel-agent/tests/tool-household-scope.test.ts` — household isolation
- `backend/consent.py` — the §6.3 gap
- `docs/agent/DECISIONS.md` DEC-006, DEC-007, DEC-008, DEC-011, DEC-014
- `docs/agent/reports/TASK-002B-report.md`

## 9. Known limitations

- ~~**The urgent-phrase table, risk levels, and analysis limitations in §3 and §4 were carried forward from the previous text and not independently re-traced.**~~ **Resolved 2026-08-04 by TASK-007.** All of §3 and §4 is now traced to `vi_text.py` and `vi_analysis.py`. That task also found that **this report's own §4.1 correction was wrong** — see `reports/TASK-007-report.md` §4.1.
- No local service was started; no live safety behaviour was exercised.
- DEC-008 remains unverified by this run, so the §5 service-action boundaries inherit that status.
- No human medical reviewer has seen any of this. MR-001 and MR-002 are open.

## 10. Risks introduced

- The document is longer than its predecessor. If a reader stops at §2 they will come away with a more confident impression than the whole document supports. Mitigated by the pointer in the header and at the top of §6, but not eliminated.
- §6.1 states an unmitigated attack path in specific terms. That is deliberate and required by the packet, but it means this document should not be handed to an outside audience before MR-003 decides how the weakness is described publicly.
- Tier counts will go stale the moment a tool is added. Mitigated by the recount instruction rather than by generation — a generated count is the better fix and belongs with the Phase 1 evidence work.

## 11. Review decision

**Accept.** Implementation and verification were performed as separate passes. The diff was inspected, the cited paths were checked, the agent suite was run directly and is green, and the four corrections were each traced to a specific line of code rather than to the previous document's phrasing. The §9 limitation about §3/§4 is recorded honestly rather than papered over.

## 12. Recommended next task

**TASK-005E — rewrite `docs/PRIVACY.md` from evidence.** It is the natural pair to this document, it owns the consent and deletion boundaries that §6.3 only points at, and DEC-007 flags its current broad deletion claims as stale. It is also the second half of what MR-001 needs by 2026-08-06.
