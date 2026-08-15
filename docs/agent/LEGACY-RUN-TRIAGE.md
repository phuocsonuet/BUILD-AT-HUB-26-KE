# Legacy Run Triage

**Document status:** Decision record (TASK-R002)
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04
**Owner:** Opus Lead Executor
**Type:** Deep read-only analysis. Nothing was edited, migrated, or deleted by this task.

## 1. What the previous run was

A Sol-orchestrated, Luna-worker run started 2026-08-03. It produced 33 uncommitted files and modified 3 tracked ones. It committed nothing: HEAD is unchanged from before the run began.

It reached **TASK-005C of Phase 0** and stopped. Its own records state why: `BLK-006`, exhaustion of the host command-approval quota, which it said would last until 2026-08-08 18:54. It correctly refused to call unverified drafts complete and did not attempt to bypass the control.

**BLK-006 does not apply to this run.** Every command re-executed normally (see `RESTART-BASELINE.md` §5). The blocker is closed as specific to the previous session's environment.

## 2. Triage classification

Categories per the governing plan: **verified & migrated** · **useful lead requiring verification** · **stale/superseded, scheduled for deletion** · **blocked by human/credential** · **unrelated to the release**.

### 2.1 Accepted decisions — DEC-001 through DEC-012

| ID | Subject | Classification | Basis |
|---|---|---|---|
| DEC-001 | Truth hierarchy | **Verified — carried forward** | Matches the governing plan §5. Reaffirmed. |
| DEC-002 | Feature freeze during Phase 0 | **Verified — carried forward** | Matches plan §12. Reaffirmed. |
| DEC-003 | Web-only, six routes, three services | **Independently verified** | Route tree and production build both emit exactly `/`, `/_not-found`, `/caregiver`, `/caregiver/settings`, `/caregiver/transcript`, `/elder`, `/login`. No `expo`/`react-native` in any manifest outside `node_modules`. No `mobile/` directory. Three dev services on 8000/3001/3002. |
| DEC-004 | CKEY `deepseek-v4-flash` provider contract | **Useful lead — not re-verified this task** | Not re-traced in TASK-002B; scheduled with the TASK-005 verification sweep. |
| DEC-005 | `npm test` = evidence 1/1, analytics **99/99**, agent 72/72, 5 frontend scripts | **PARTIALLY REJECTED — correction required** | This run observed analytics **1 failed / 98 passed**. See §3. |
| DEC-006 | Auth and rate-limit coverage | **Partially verified** | `require_session` confirmed present and fail-closed at `backend/auth.py:422-442`; `app.use("/api", …)` confirmed at `backend/vercel-agent/src/index.ts:58`. Full route-by-route re-audit not repeated. |
| DEC-007 | Consent and deletion coverage | **Confirmed and broadened** | Voice-processing consent is worse than recorded. See §4 and `reports/TASK-002B-report.md` §3. |
| DEC-008 | Service-action semantics | **Useful lead — not re-verified this task** | Scheduled with TASK-005D/005F verification. |
| DEC-009 | Environment schema follows code | **Useful lead — not re-verified this task** | Scheduled with TASK-005G. |
| DEC-010 | Deletion boundary | **Verified as a decision — execution still pending** | The 10 named deletion candidates all still exist. TASK-006 has not run. |
| DEC-011 | Express→FastAPI voice auth broken | **INDEPENDENTLY CONFIRMED** | Source-traced end to end. See §4. |
| DEC-012 | Raw-audio and retention narrower than old copy | **INDEPENDENTLY CONFIRMED** | Five reads of `STORE_RAW_AUDIO`, zero writers. Plus a new finding: a misleading docstring at `backend/voice/controller.py:43`. |

### 2.2 Task reports

| Report | Previous claim | Classification |
|---|---|---|
| `TASK-001-report.md` | Completed, accepted | **Verified as an audit artifact.** Its output (`DOC-AUDIT.md`) is a usable inventory. Retained. |
| `TASK-002-report.md` | Completed, accepted with blocked live checks | **Retained with one correction** — its test figures inherit the DEC-005 flake problem. Its typecheck/build/evidence results reproduced exactly. |
| `TASK-002B-report.md` | *did not exist* | **Created by this run.** The previous run never produced the required P0-lead verification report. |
| `TASK-004-report.md` | Completed, accepted | **Verified as an artifact.** `docs/DOCS-INDEX.md` exists and is coherent. One staleness noted in §5. |
| `TASK-005A-report.md` | Completed, accepted | **Useful lead requiring verification.** README was rewritten; its gates were claimed before the quota ran out but are not independently re-run yet. |
| `TASK-005B-report.md` | Worker complete, gates passed, **orchestrator acceptance blocked** | **Unaccepted. Re-verification required.** The rewrite exists in the working tree. |
| `TASK-005C-report.md` | **Explicitly incomplete** — zero of six required commands ran | **Unaccepted. Must be resumed.** The report is honest and self-marks as not complete. |

### 2.3 Task packets

17 packets exist in `docs/agent/tasks/`. TASK-001, 002, 004, 005A, 005B, 005C have reports. **TASK-005D through TASK-005N have packets but no report — they were never executed.** All 17 are retained as execution contracts; none is a product-truth claim.

### 2.4 Medical review records

`docs/medical/MEDICAL-SCOPE-REVIEW.md`, `SAFETY-LANGUAGE-REVIEW.md`, `RELEASE-CLAIM-REVIEW.md` exist as pending-gate placeholders. **Blocked by human.** No agent may complete them. BLK-001/002/003 remain open and correct.

### 2.5 Files eligible for later deletion

The 10 paths named in DEC-010 remain in the tree and remain deletion candidates. **Deletion is still blocked** — four of them are the same files that fail strict evidence validation, so the strict gate and TASK-006 must be sequenced together. No deletion is authorised until canonical replacements are accepted and inbound links are repaired.

### 2.6 Unrelated to the active release

`docs/competition/2026/14-multi-household-migration.md` — deferred plan, backlog item B3. Retained, not active.

## 3. Correction to the accepted baseline (DEC-005)

DEC-005 recorded analytics as **99/99**. This run recorded **98 passed, 1 failed**:

```text
FAILED tests/test_voice.py::test_speed_control_is_perceptible[vieneu]
AssertionError: vieneu: spread too small to notice: {'slow': 2.97, 'normal': 2.4, 'fast': 2.24}
```

Isolated reruns passed 3/3. The test measures real neural TTS output through a real STT model, so its ratio is nondeterministic; the observed 1.33 fell under the required 1.40 while the monotonic assertion held.

The previous run's figure was not wrong when it was taken — it was a real observation of one run. What is wrong is treating it as **the** baseline. `npm test` chains with `&&`, so this flake aborts the suite before `test:agent` and `test:web` execute, and it can fail the 13 August freeze gate for a reason unrelated to any change under test.

DEC-005 must be amended: analytics is **98–99 of 99, with one known-flaky test**. Recorded as **BLK-007**.

## 4. P0 leads — outcome

All three leads the governing plan told this run to reproduce rather than trust are **confirmed**. Full trace in `reports/TASK-002B-report.md`.

1. **Voice authentication (DEC-011/BLK-004) — confirmed.** `transcribeAudio` and `textToSpeech` send no cookie and no `Authorization` header to two FastAPI routes that both `Depends(require_session)`, which fails closed. The chained voice path cannot complete under any configuration.
2. **Voice consent (DEC-007/BLK-005) — confirmed and broader.** `may_process_voice` is computed at `backend/consent.py:54` and **read by nothing**. Its three sibling permissions are all enforced in `backend/server.py`. Voice processing is the single gap in an otherwise-implemented pattern, and it is the consent item the module's own docstring calls "Without this nothing works."
3. **Raw audio and retention (DEC-012) — confirmed.** No writer exists. Additionally, `backend/voice/controller.py:43` claims "Nothing is written to disk unless STORE_RAW_AUDIO is on," implying an opt-in recorder that does not exist.

## 5. Additional findings this triage produced

- **`docs/DOCS-INDEX.md` is stale about its own run.** It lists the README, architecture, and implementation-status rewrites as "Rewrite pending in TASK-005," but all three files are modified in the working tree — 005A and 005B completed and 005C drafted after the index was written. The index must be refreshed when TASK-005 closes.
- **`docs/agent/RELEASE-STATUS.md` says "Working tree at start: clean."** True for the previous run; false now. It must be updated to the actual restart state.
- **`docs/agent/MASTER-PLAN.md` assigns owners "Sol", "Luna xHigh", "Luna Max".** Those roles no longer exist. Ownership is now the single Opus Lead Executor operating in planning / implementation / verification / review modes.

## 6. Human decisions that remain valid

- MR-001, MR-002, MR-003 remain required human gates. Their due dates (06, 10, 13 August) are unchanged and now under two days away for MR-001.
- No push, deploy, remote tag, external side effect, participant recruitment, or public claim without explicit human approval.
- DEC-010's authorisation to delete superseded documentation remains granted, and remains conditional on migration and link repair first.

## 7. Tasks that must restart from zero

None. The previous run's completed artifacts are honest and independently useful, and it self-marked its incomplete work correctly. Its integrity held under audit: the one figure that needed correcting (DEC-005) failed because of test nondeterminism, not because the run misreported anything.

Work resumes at the point it stopped, with acceptance reset to `unverified` for everything not independently re-confirmed above.
