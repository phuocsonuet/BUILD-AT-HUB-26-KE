# TASK-005L — Verify the shipped web design contract

## Assigned model

Luna xHigh

## Objective

Correct `DESIGN.md` so it owns the current visual system and shipped web surface contract without stale platform, feature, accessibility-certification, architecture, or release claims.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- Current Next.js route tree, components, styles, fonts, assets, locale loading, and frontend tests/build.

Legacy design prose is an audit subject, not evidence.

## Files owned and allowed to change

- `DESIGN.md`
- `docs/agent/reports/TASK-005L-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Bind the described interface to the current web-only route and component tree.
2. Verify typography, color tokens, layout, interaction states, responsive surfaces, localization, and status-label examples against code.
3. Distinguish automated accessibility checks or implemented affordances from a full accessibility audit, which has not been established.
4. Remove stale mobile/native, missing-route, unimplemented interaction, runtime-architecture, research-result, or release-readiness claims.
5. Link detailed product, architecture, safety, status, and localization owners instead of duplicating them.

## Non-goals

- Do not change UI/source/assets/tests/configuration/evidence/other docs.
- Do not perform a redesign or claim human usability/accessibility validation.

## Acceptance criteria

- Every shipped-surface statement is traceable to current frontend code/tests/build.
- Scope stays visual/interface-focused and does not compete with canonical owners.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm --prefix frontend test
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm run validate:evidence
git diff --check -- DESIGN.md docs/agent/reports/TASK-005L-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005L-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
