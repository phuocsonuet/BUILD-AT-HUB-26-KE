# TASK-006 report — delete stale and superseded documentation

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04
**Authorisation:** DEC-010, granted by the human owner through the governing plan

## 1. Result

**Completed.** All 16 documents named in DEC-010 were deleted with `git rm` after their migration targets were satisfied and inbound references repaired. **Strict evidence validation dropped from 6 failures to 2**, and the 2 remaining are legitimate claim states, not documentation defects.

Deletion surfaced two code dependencies on the deleted text that had to be repaired for the suite to stay green.

## 2. Exact files changed

**Deleted (16):**

`backend/vercel-agent/TEST_PROMPTS.md`, `docs/TASKS.md`, and in `docs/competition/2026/`: `00-claim-ledger.md`, `01-tom-tat-y-tuong.md`, `02-slide-pitch.md`, `03-kich-ban-video-120s.md`, `04-shot-list-va-checklist.md`, `05-bang-chung-va-tieu-chi.md`, `06-checklist-tuan-thu.md`, `07-de-cuong-vong-de-xuat.md`, `08-bo-kit-xac-thuc-thang-8.md`, `09-qa-va-risk-register.md`, `10-terra-execution-backlog.md`, `12-ke-hoach-ky-thuat.md`, `13-sol-technical-remediation-plan.md`, `README.md`

**Modified (7):** `.env.example` (migration), `PRODUCT.md` and `docs/competition/2026/11-…` (link repair), `scripts/validate-evidence.mjs` and `evidence/tests/evidence-registry.test.mjs` (consequential), `docs/DOCS-INDEX.md` and `docs/agent/DECISIONS.md` (records).

**Surviving in `docs/competition/2026/`:** `11-phan-hoi-vong-1-va-ke-hoach-sua.md` (round-one feedback record) and `14-multi-household-migration.md` (deferred design), both retained per DEC-010.

## 3. Behavior changed

No product behaviour. Two build-time changes: the strict evidence gate no longer requires six deleted files, and the evidence test no longer asserts on a failure only those files produced.

## 4. Migration performed before deleting

Most content was already superseded by the TASK-005A–I rewrites, which is what made deletion safe. Reading the two largest candidates confirmed the classification rather than revealing hidden value:

- **`TEST_PROMPTS.md`** — English manual prompts, including *"book me a 15 minute appointment"* and *"what kind of appointments can i book?"*. Those assume Cal.com-era booking the product does not do, in a language the product does not speak. `docs/DEMO.md` §4 covers the Vietnamese scenarios with honest boundaries.
- **`docs/TASKS.md`** — self-described as *"Checked against the repo on 2026-08-01"* with stale counts (*"41 agent tests, not 37"*). A dated handoff-correction document, superseded by `docs/agent/MASTER-PLAN.md`.

**One item was genuinely worth keeping.** `docs/TASKS.md` carried an operational caution: never export the project's LLM key to an OS-level environment variable, because editor AI extensions read the ambient environment and will spend a key provisioned for this project. That is a real money hazard and appeared nowhere else. Migrated to `.env.example`, generalised away from the obsolete `ANTHROPIC_API_KEY` name (DEC-004 makes CKEY/`OPENAI_API_KEY` current).

## 5. Link repair

Two live references to deleted files, found by scanning every surviving document:

| File | Was | Now |
|---|---|---|
| `PRODUCT.md:69` | *"the runbook in `docs/TASKS.md`"* | `docs/DEPLOY.md` |
| `docs/competition/2026/11-…:27` | *"The claim ledger (`00-claim-ledger.md`) stays exactly as strict"* | rewritten to point at the evidence registry and `RELEASE-STATUS.md`, noting the ledger was deleted here |

No Markdown link resolved to a deleted path — both were bare-text mentions, which a link checker would have missed.

## 6. Two code dependencies on the deleted text

Neither was predictable from the documents themselves. Both were found by running the gates after deleting.

### 6.1 The validator hardcoded the submission package

`scripts/validate-evidence.mjs` held a `SUBMISSION_DOCUMENTS` list naming six of the deleted files and asserted each exists. After deletion the strict gate reported *"is missing from the submission package"* six times — the same count it previously reported as placeholder errors, so the failure count masked the change.

The list is now **empty**, with a comment explaining that the round-one package was deleted after its July deadline elapsed and that the check should be repopulated when the Phase 5 judge pack exists. The mechanism is preserved; only its input is gone.

### 6.2 The evidence test asserted on that failure

`evidence/tests/evidence-registry.test.mjs` asserted `strict.stderr` matches `/unresolved submission placeholder/` — a failure that existed only because those documents did. With the list empty nothing can produce it, so `npm test` failed.

**This is a genuine loss of test coverage,** recorded rather than quietly absorbed: the placeholder guard is still wired in the validator but is no longer exercised by any test. The assertion is replaced by a comment naming the condition for restoring it. Until the Phase 5 judge pack repopulates the list, nothing verifies that guard works.

## 7. Assumptions

- Direct evidence: every deletion target came from DEC-010, not from my own judgement about staleness.
- Direct evidence: inbound references were found by scanning all surviving Markdown, including bare-text mentions, not only Markdown links.
- Direct evidence: the two code dependencies were found by running the gates after deleting, not by inspection.
- Inference: that nothing of durable value remains in the 14 documents not individually read end to end. Their migration targets in `docs/DOCS-INDEX.md` were assigned by TASK-004 and each target document has since been rewritten from evidence. This is the residual risk of the task — see §9.
- Git history is the archive. No in-tree copy was created, per DEC-010.

## 8. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm test` | **0** | full suite green after the §6.2 repair |
| `npm run typecheck` | 0 | clean |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `npm run validate:evidence:strict` | 1 | **6 errors → 2.** The 4 placeholder failures are gone. The 2 remaining (`claims[0] is unverified`, `claims[2] is planned`) are legitimate claim states that strict mode rejects by design; they are Phase 1 work, not documentation defects. |
| `git status --short` | — | 16 deletions staged, correct paths |
| Residual-reference scan | — | remaining mentions are only in intentional records: `DECISIONS.md`, `DOC-AUDIT.md`, `DOCS-INDEX.md`, `RESTART-BASELINE.md`, task packets, and the TASK-004 report |

## 9. Known limitations

- **14 of the 16 documents were not read end to end** before deletion. Their disposition rests on TASK-004's migration map and the completed TASK-005 rewrites. Git history makes any error recoverable, but recovery requires someone noticing.
- The placeholder guard now has no test (§6.2).
- `docs/agent/DOC-AUDIT.md` still describes the deleted files in the present tense as inventory rows. That is a historical audit record and was left intact deliberately, but a reader could mistake it for a current file list.
- Strict evidence still fails on 2 claim states. TASK-006 was never going to fix those; they need the Phase 1 claim registry.
- Deletion is staged, **not committed**. The working tree remains uncommitted per the restart protocol.

## 10. Risks introduced

- **Deletion is the least reversible action taken in this run.** Mitigated by DEC-010's explicit authorisation, by Git history, and by staging rather than committing — but it is the one step where a mistake costs real work to undo.
- Emptying `SUBMISSION_DOCUMENTS` weakens the strict gate. It now checks claim states but no document completeness. If the Phase 5 judge pack ships without repopulating that list, placeholders in judge-facing material would pass. Recorded in both the validator and the test.
- `docs/competition/2026/` now holds two documents and a screenshots directory. Its remaining contents are a feedback record and a deferred design, neither of which is current state — the directory name may still suggest an active submission package.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. Preconditions were checked before deleting rather than assumed: canonical replacements accepted, inbound references scanned across all survivors including bare text, and the one durable item migrated. The two code dependencies were caught by running gates afterwards, and the resulting coverage loss is documented in three places rather than absorbed silently.

The sequencing mattered. Deleting before the TASK-005 rewrites were accepted would have removed the only description of several subjects. Deleting after meant every migration target already existed.

## 12. Recommended next task

**TASK-201 — the runtime-agent and appointment lifecycle contract.**

Phase 0's exit criteria are now met: canonical documents are rewritten and verified against one commit, stale documents are deleted, links are repaired, and the suite is green. With medical review deferred (2026-08-04), MR-001 no longer gates Phase 2.

TASK-201 is the longest pole remaining and the entire basis of the competition's agentic-AI claim. Ten days remain to the 14 August package. The residual Phase 0 items — `PRODUCT.md`, `DESIGN.md`, `VIETNAM-LOCALIZATION.md`, `TRANSCRIPT-REPAIR.md`, `RESEARCH.md` (TASK-005J–N) — are retained reference documents with no known contradictions, and are better done after the runtime exists than before it.
