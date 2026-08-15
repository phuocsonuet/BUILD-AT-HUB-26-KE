# TASK-005A — Rewrite the repository README from evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `README.md` as the concise repository entry point for the current web-only Kề system, using checked-out code, configuration, accepted decisions, and the TASK-002 baseline rather than legacy prose.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`
- Current manifests, scripts, routes, environment reads, and tests.

Legacy prose may identify material to verify, but it is not evidence.

## Files owned and allowed to change

- `README.md`
- `docs/agent/reports/TASK-005A-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Lead with the product's verified purpose and bounded non-clinical role.
2. Describe the current three-service, web-only repository and link to the canonical documentation map.
3. Provide commands that actually exist for install, local development, tests, typecheck, frontend build, normal evidence validation, strict evidence validation, health, and demo.
4. Document only public environment-variable names verified from manifests/configuration or `.env.example`; call out service ports and do not publish secrets.
5. State exact action boundaries: appointment, ride, pharmacy, and bill flows support coordination or handoff and do not prove provider booking, purchase, payment, or real-world completion.
6. Avoid timeless hand-written test counts, deployment claims, clinical validation claims, Expo/mobile topology, Anthropic-as-current-provider claims, and unauthenticated-elder claims.
7. Keep detailed architecture, safety, privacy, feature status, research, and release readiness in their canonical owner documents via links.

## Non-goals

- Do not change code, configuration, dependencies, tests, evidence, other documentation, or medical-review state.
- Do not claim the strict evidence gate or live health/demo gate passes.
- Do not invent credentials, URLs, routes, commands, integrations, results, or partner relationships.

## Acceptance criteria

- Setup commands and named scripts exist in the checked-out manifests.
- The README agrees with DEC-003 through DEC-009 and the accepted runtime baseline.
- Every current-state detail is either directly verified or routed to its canonical owner.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm run validate:evidence
npm run typecheck
npm --prefix frontend run build
git diff --check -- README.md docs/agent/reports/TASK-005A-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005A-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
