# TASK-005C — Rewrite implementation status from code and evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `docs/IMPLEMENTATION-STATUS.md` as a dated, commit-bound inventory of implemented, partial, demo-only, planned, and unavailable behavior for the current web system.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`
- Current source, manifests, routes, adapters, stores, and tests.

Legacy status prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/IMPLEMENTATION-STATUS.md`
- `docs/agent/reports/TASK-005C-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Bind the snapshot to commit `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`, date 2026-08-03, and the accepted TASK-002 evidence.
2. Use an explicit state vocabulary and define it; do not use unqualified “real” as a substitute for evidence.
3. Cover the voice assistant, communication monitoring, companionship/media, physical-health data, caregiver web app, security/privacy, persistence/infrastructure, and service-action workflows.
4. Correct removed/stale mobile and Expo claims: this checkout is web-only.
5. Record exact authentication, consent, rate-limit, raw-audio, retention, and analytics-only deletion boundaries.
6. Record appointment, ride, refill, bill, and email behavior without implying provider booking, ride booking, purchase, payment, delivery, or external completion.
7. Call out the missing appointment lifecycle and the known untrusted-content/email injection weakness as open release work.
8. Distinguish tested local behavior from blocked live health/demo, unverified deployment, synthetic measurements, real-user measurements, and clinical/external review.
9. Link detailed owners rather than duplicating architecture, safety, privacy, research, or release claims.

## Non-goals

- Do not change code, configuration, tests, evidence, other docs, or medical-review state.
- Do not treat installed-but-unused packages, old commits, stubs, mocks, demo fixtures, or planned adapters as shipped behavior.
- Do not claim release readiness or clinical validation.

## Acceptance criteria

- Every feature row is traceable to code/tests/current configuration or explicitly marked unavailable/planned/unverified.
- The document agrees with DEC-003 through DEC-009 and the accepted baseline.
- Test/build statements are commit/date-bound and point to generated evidence instead of becoming timeless counts.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm --prefix frontend run build
npm run validate:evidence
git diff --check -- docs/IMPLEMENTATION-STATUS.md docs/agent/reports/TASK-005C-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005C-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
