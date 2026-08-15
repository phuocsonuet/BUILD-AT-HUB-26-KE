# Restart Baseline — Opus Solo Run

**Document status:** Generated baseline record (TASK-R001)
**Run ID:** `OPUS-SOLO-2026-08-04`
**Captured:** 2026-08-04, Asia/Ho_Chi_Minh
**Owner:** Opus Lead Executor
**Type:** Read-only inspection. No file in the working tree was modified, reset, cleaned, stashed, or checked out to produce this record.

## 1. Repository location and identity

| Field | Value |
|---|---|
| Local path | `c:\Users\ADMIN\Projects\Build@Hub` |
| Branch | `main` |
| HEAD | `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6` |
| HEAD subject | `Harden care handoffs and evidence gates` |
| `origin` | `https://github.com/truong-tt/build-at-hub-26.git` |
| `upstream` | `https://github.com/Kevinxygu/treehacks.git` |
| Local branches | `main` (checked out), `greensm-partner-actions` |

HEAD matches the baseline commit recorded by the previous run, so the previous run committed nothing. All of its output is uncommitted.

## 2. Working tree at capture time

`git status --short`:

```text
 M README.md
 M docs/ARCHITECTURE.md
 M docs/IMPLEMENTATION-STATUS.md
?? docs/DOCS-INDEX.md
?? docs/agent/
?? docs/medical/
?? evidence/generated/
```

`git diff --stat` (tracked, unstaged):

```text
 README.md                     | 316 +++++++++++++++-----------------------
 docs/ARCHITECTURE.md          | 342 ++++++++++++++++++++++--------------------
 docs/IMPLEMENTATION-STATUS.md | 300 ++++++++++++++++++------------------
 3 files changed, 452 insertions(+), 506 deletions(-)
```

Staged changes: none. `git diff --cached --stat` is empty.

### 2.1 Complete uncommitted-path inventory

Modified, tracked (3):

- `README.md`
- `docs/ARCHITECTURE.md`
- `docs/IMPLEMENTATION-STATUS.md`

Untracked (30):

- `docs/DOCS-INDEX.md`
- `docs/agent/BLOCKERS.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/DOC-AUDIT.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-001-report.md`
- `docs/agent/reports/TASK-002-report.md`
- `docs/agent/reports/TASK-004-report.md`
- `docs/agent/reports/TASK-005A-report.md`
- `docs/agent/reports/TASK-005B-report.md`
- `docs/agent/reports/TASK-005C-report.md`
- `docs/agent/tasks/TASK-001-doc-inventory.md`
- `docs/agent/tasks/TASK-002-runtime-baseline.md`
- `docs/agent/tasks/TASK-004-canonical-doc-map.md`
- `docs/agent/tasks/TASK-005A-readme.md`
- `docs/agent/tasks/TASK-005B-architecture.md`
- `docs/agent/tasks/TASK-005C-implementation-status.md`
- `docs/agent/tasks/TASK-005D-safety.md`
- `docs/agent/tasks/TASK-005E-privacy.md`
- `docs/agent/tasks/TASK-005F-demo.md`
- `docs/agent/tasks/TASK-005G-environment-reference.md`
- `docs/agent/tasks/TASK-005H-deployment-runbook.md`
- `docs/agent/tasks/TASK-005I-agent-deployment-supplement.md`
- `docs/agent/tasks/TASK-005J-product.md`
- `docs/agent/tasks/TASK-005K-localization.md`
- `docs/agent/tasks/TASK-005L-design.md`
- `docs/agent/tasks/TASK-005M-transcript-repair.md`
- `docs/agent/tasks/TASK-005N-research.md`
- `docs/medical/MEDICAL-SCOPE-REVIEW.md`
- `docs/medical/RELEASE-CLAIM-REVIEW.md`
- `docs/medical/SAFETY-LANGUAGE-REVIEW.md`
- `evidence/generated/runtime-baseline.json`

**Preservation note.** Every path above is retained untouched. `docs/agent/RESTART-BASELINE.md` and `docs/agent/LEGACY-RUN-TRIAGE.md` are the only files this task adds.

## 3. Recent history (15 commits)

```text
8a3e3d9 Harden care handoffs and evidence gates
7886d76 record the three destinations, transcript repair and the flat-agent decision
b7fcd0b merge research tracks into one doc and delete dead files
94e109f raise body-prose contrast from AA to AAA
30acad7 add safe transcript repair and clarification flow
06a6ead add ASR propagation and study calibration research
155e029 improve routed architecture with structured fallback
cd82ff9 measure flat versus routed agent architecture
0d3feec expand Vietnamese red-team voice evaluation
b42de40 evaluate Vietnamese red-team safety baseline
961ffe2 calibrate communication risk statistic
61d18fa calibrate Vietnamese agent benchmarks and routing
70bc17e build labelled Vietnamese Track 2 benchmark
e442a17 record closed-loop voice evaluation result
b26d58d build closed-loop Vietnamese voice harness
```

## 4. Orchestration, plan, task, and status files present at capture

**Governing plan (outside the repository):** `KE_OPUS_SOLO_PLAN.md`, supplied to this run as the governing execution specification. It is not a checked-in file.

**In-tree orchestration records (all untracked, all from the previous run):** the 6 `docs/agent/*.md` status/decision files, 6 reports in `docs/agent/reports/`, 17 task packets in `docs/agent/tasks/`, and 3 empty-gate records in `docs/medical/`.

Neither `RESTART-BASELINE.md` nor `LEGACY-RUN-TRIAGE.md` existed before this task.

## 5. Independently reproduced verification commands

Run at HEAD `8a3e3d9` with the working tree in the state described above. Full logs are in this session's scratchpad; the results are transcribed here.

| Command | Exit | Result |
|---|---:|---|
| `npm test` | **1** | Failed at `test:analytics`: **1 failed, 98 passed** in 37.89s. `test:agent` and `test:web` did not run because `npm test` chains with `&&`. |
| `npm test` (earlier run, same tree) | — | All four suites ran and reported no failure. Exit code was masked by a pipe to `tail` and is not evidence. |
| `npm run typecheck` | 0 | Agent and frontend `tsc --noEmit` both clean. |
| `npm --prefix frontend run build` | 0 | Next.js production build succeeded. |
| `npm run validate:evidence` | 0 | `PASS evidence registry (normal mode; planned=1, synthetic=1, unverified=1)`. |
| `npm run validate:evidence:strict` | **1** | 2 non-accepted claim states + 4 unresolved submission placeholders. |
| `uv run --directory backend --extra vieneu pytest tests/test_voice.py::test_speed_control_is_perceptible -q` ×3 | 0,0,0 | 2 passed each run. |

### 5.1 The one test failure

```text
FAILED tests/test_voice.py::test_speed_control_is_perceptible[vieneu]
AssertionError: vieneu: spread too small to notice: {'slow': 2.97, 'normal': 2.4, 'fast': 2.24}
backend/tests/test_voice.py:71
```

The monotonic assertion (`slow > normal > fast`) held. Only the spread assertion (`slow > fast * 1.4`) failed: the observed ratio was 2.97 / 2.24 = **1.33** against a required 1.40. The test synthesises real audio with VieNeu and measures its duration through the gipformer STT model, so the value is nondeterministic between runs. Isolated reruns passed 3/3.

This is a **flaky release gate**, not a reproducible defect in speed control. It is recorded as BLK-007 and it contradicts the previous run's accepted "analytics 99/99" figure.

### 5.2 Strict evidence validation output

```text
- claims[0] is unverified; strict mode permits only verified claims or explicitly synthetic demo claims
- claims[2] is planned; strict mode permits only verified claims or explicitly synthetic demo claims
- docs\competition\2026\01-tom-tat-y-tuong.md contains an unresolved submission placeholder
- docs\competition\2026\04-shot-list-va-checklist.md contains an unresolved submission placeholder
- docs\competition\2026\05-bang-chung-va-tieu-chi.md contains an unresolved submission placeholder
- docs\competition\2026\06-checklist-tuan-thu.md contains an unresolved submission placeholder
```

## 6. Code-derived topology facts (independently observed)

| Fact | Observed value | Source |
|---|---|---|
| Client | Web-only, one Next.js app | `frontend/src/app/**/page.tsx` |
| Frontend routes | `/`, `/elder`, `/login`, `/caregiver`, `/caregiver/settings`, `/caregiver/transcript` | route tree **and** production build output |
| Expo / React Native | **Absent.** No `expo` or `react-native` string in any `package.json` outside `node_modules`. | manifest scan |
| `mobile/` directory | **Does not exist** | filesystem |
| Runtime services | 3: FastAPI (8000), Express agent (3001), Next.js web (3002) | root `package.json` dev scripts |
| Node | v24.18.0 | `node -v` |
| npm | 11.16.0 | `npm -v` |
| Python | 3.12.10 | `uv run --directory backend python -V` |

`npm test` fans out to four suites: `test:evidence` (node --test), `test:analytics` (pytest), `test:agent`, `test:web`.

## 7. Environment and execution status

The previous run recorded BLK-006, a host command-approval exhaustion said to last until 2026-08-08 18:54. **That condition does not apply to this run.** Every command in section 5 executed normally. BLK-006 is closed as environment-specific to the previous session.

## 8. What this task did not do

- Did not modify, delete, stage, commit, revert, reset, clean, stash, or check out any pre-existing file.
- Did not start any local service; live health and demo checks remain unverified.
- Did not read any secret file or credential value.
- Did not repair the failing test or any confirmed defect.
- Did not accept, reject, or migrate any previous-run claim. That is TASK-R002 and TASK-R003.
