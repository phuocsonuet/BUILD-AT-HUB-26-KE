# TASK-005H — Verify the cross-service deployment runbook

## Assigned model

Luna xHigh

## Objective

Rewrite or correct `docs/DEPLOY.md` as a procedural, code-verified three-service deployment runbook that never presents instructions or example URLs as evidence of a live deployment.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-002-report.md`
- Current manifests, proxy configuration, auth/cookie code, health endpoints, storage selection, deployment manifests, and environment reads.

Legacy deployment prose and historical remote-project claims are not proof.

## Files owned and allowed to change

- `docs/DEPLOY.md`
- `docs/agent/reports/TASK-005H-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Describe the actual web, Express agent, and FastAPI speech/analysis deployment responsibilities and constraints.
2. Verify same-origin proxy, cookie-domain, CORS, pairing, limiter, persistent-storage, model-size, replica, and serverless boundaries against code/configuration.
3. List only required/current environment-variable names, deferring the exhaustive reference to `.env.example`.
4. Use placeholder domains/project names unless a live target is independently verified; do not preserve historical branch/project assertions as current facts.
5. Include preflight, deploy-order, migration/seed, health, authentication, workflow smoke, rollback, and evidence-capture steps that are safe and reproducible.
6. State that deployment is currently unverified and `docs/agent/RELEASE-STATUS.md` alone owns live readiness.
7. Require human approval before remote deployment, seed against a real database, DNS/project mutation, push, or public release.

## Non-goals

- Do not deploy, call remote services, create projects/databases, write credentials, change code/config/tests/evidence, or edit other docs.
- Do not claim that a command was run remotely or that an example endpoint is live.

## Acceptance criteria

- Every technical constraint is traceable to current code/config/tests.
- All operationally risky steps have explicit prerequisites and evidence/rollback points.
- The runbook does not contradict DEC-003, DEC-005, DEC-006, DEC-009, or the accepted baseline.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm run typecheck
npm --prefix frontend run build
npm run validate:evidence
git diff --check -- docs/DEPLOY.md docs/agent/reports/TASK-005H-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005H-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
