# TASK-005J — Verify stable product scope and boundaries

## Assigned model

Luna xHigh

## Objective

Rewrite or correct `PRODUCT.md` so it owns stable product purpose, users, value, principles, and bounded scope without acting as a second implementation, research-results, deployment, or release-status document.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/IMPLEMENTATION-STATUS.md` after TASK-005C acceptance
- `docs/SAFETY.md` after TASK-005D acceptance
- `docs/PRIVACY.md` after TASK-005E acceptance
- Current web routes and product configuration only where needed to verify a stable boundary.

Legacy product claims, research numbers, and deleted-plan links are not evidence.

## Files owned and allowed to change

- `PRODUCT.md`
- `docs/agent/reports/TASK-005J-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Preserve the durable Vietnamese voice-first, older-adult/caregiver, family-coordination purpose and design principles.
2. State the non-clinical, human-confirmed, single-household pilot boundary and action limits without duplicating runtime internals.
3. Correct stale unauthenticated-elder, mobile, deployment, and deleted `docs/TASKS.md` references.
4. Remove or route commit-bound benchmark numbers, exact performance measurements, implementation inventory, study protocol, and live release assertions to their canonical owners.
5. Treat external demographic facts, partner/pilot intent, and research measurements according to the evidence registry; do not preserve an unverified fact as product truth.
6. State absent outcomes plainly: no clinical validation, partners, participants, customers, bookings, purchases, payments, revenue, or live deployment evidence unless the accepted registry/status later proves otherwise.

## Non-goals

- Do not change code, configuration, tests, evidence, other docs, medical-review state, or product scope beyond the governing plan.
- Do not present planned research or release work as a shipped feature or commitment to users.

## Acceptance criteria

- The document is stable product intent rather than a duplicate status/research plan.
- Every dynamic claim is removed or routed to the correct canonical owner.
- It agrees with accepted decisions and current action/medical boundaries.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm run validate:evidence
git diff --check -- PRODUCT.md docs/agent/reports/TASK-005J-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005J-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
