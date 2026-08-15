# TASK-005F — Rewrite the reproducible demo runbook from evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `docs/DEMO.md` as a truthful local demo runbook whose scenarios, labels, expected observations, blocked paths, and failure states match the checked-out scripts and current web application.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`
- Current root/frontend/agent manifests, health and demo scripts, seed logic, routes, fixtures, UI, service actions, and tests.

Legacy demo prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/DEMO.md`
- `docs/agent/reports/TASK-005F-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Give exact prerequisites, environment setup, seed/start/health/demo commands, expected ports, and browser routes that exist now.
2. State that the accepted baseline could not run live health/demo because services were not running; instructions do not prove a live environment.
3. Use only scenarios currently supported by scripts/code/UI, and label synthetic/demo data and skipped/degraded behavior visibly.
4. For appointment, ride, refill, bill, and email scenarios, distinguish request preparation, confirmation, family/provider handoff, acknowledgement, and actual external completion using current behavior only.
5. Never imply provider booking, ride booking, pharmacy purchase, bill payment, outbound message delivery, deployment, real-user evaluation, partner validation, or clinical validation without corresponding evidence.
6. Include honest expected failure/degraded states for missing LLM, auth, speech models, integrations, storage, or stopped services where the code supports them.
7. Link to `docs/agent/RELEASE-STATUS.md` for current live readiness and the evidence owner for claim reproduction.

## Non-goals

- Do not start services, send messages, contact providers, seed external systems, deploy, change code/config/tests/evidence, or alter other documents.
- Do not invent a target appointment lifecycle as current behavior.
- Do not use hand-written test counts as timeless evidence.

## Acceptance criteria

- Every command/script/route exists and every scenario maps to current code/tests or an explicit demo fixture.
- Demo labels and real-world boundaries are unambiguous.
- The document agrees with DEC-005 and DEC-008 and does not imply that blocked live gates pass.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm --prefix frontend run build
npm run validate:evidence
git diff --check -- docs/DEMO.md docs/agent/reports/TASK-005F-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005F-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
