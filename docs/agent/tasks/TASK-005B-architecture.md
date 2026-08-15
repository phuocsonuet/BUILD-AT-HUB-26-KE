# TASK-005B — Rewrite the current architecture document from evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `docs/ARCHITECTURE.md` as the commit-bound architecture source for the current web-only, three-service Kề system, including exact trust, persistence, provider, consent, and action boundaries.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`
- Current manifests, source code, schemas, route guards, service adapters, stores, and tests.

Legacy architecture/status prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/ARCHITECTURE.md`
- `docs/agent/reports/TASK-005B-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Bind the snapshot to baseline commit `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6` and 2026-08-03.
2. Describe the actual Next.js web app on port 3002, Express runtime-agent service on port 3001, and FastAPI speech/analysis service on port 8000, with their real route/config boundaries.
3. Describe the current CKEY OpenAI-compatible provider and configured model without presenting removed or installed-but-unused providers as active.
4. Trace authenticated elder/caregiver sessions, role enforcement, consent synchronization/enforcement, request flow, persistence, analytics, and exact deletion scope.
5. Distinguish durable stores from in-memory or bounded ephemeral state; identify known single-household/process-local limits when verified.
6. State exact action semantics: manual coordination/handoff today; no provider appointment booking, ride booking, pharmacy purchase, bill payment, or corresponding real-world completion proof.
7. Identify the known untrusted-content/email injection weakness and the missing appointment lifecycle as current gaps, without designing or implementing their fixes.
8. Remove stale Expo/mobile, four-service, Claude-current, broad unauthenticated, or broad rate-limit assertions.

## Non-goals

- Do not change runtime code, configuration, tests, evidence, dependencies, or any other documentation.
- Do not claim release readiness, live deployment, clinical validation, or human medical approval.
- Do not invent a target architecture as current architecture.

## Acceptance criteria

- Every component, route class, trust boundary, persistence claim, and provider claim is traceable to current code/config/tests or accepted decisions.
- Current behavior and known gaps are visibly separated from future work.
- The document agrees with DEC-003 through DEC-009 and the accepted runtime baseline.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm run validate:evidence
npm run typecheck
npm --prefix frontend run build
git diff --check -- docs/ARCHITECTURE.md docs/agent/reports/TASK-005B-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005B-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
