# TASK-004 — Create the canonical documentation map

## Assigned model

Luna xHigh

## Objective

Create one navigation and authority map that tells readers which documents describe the current release, which are generated, which are active plans or research/history, and which will be deleted after migration.

## Why this task exists

TASK-001 found 44 Markdown files at the integration gate and multiple competing architecture, status, setup, deployment, and execution narratives. TASK-003 has now resolved the underlying truth from code/tests. Canonical rewrites and safe deletion need one accepted target map first.

## Authoritative inputs

- `docs/agent/DECISIONS.md`
- `docs/agent/DOC-AUDIT.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/RELEASE-STATUS.md`
- `docs/agent/reports/TASK-001-report.md`
- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`
- Current repository paths only for confirming a named file exists.

Legacy product/competition documents are inventory subjects, not truth authorities.

## Files allowed to change

- `docs/DOCS-INDEX.md`
- `docs/agent/reports/TASK-004-report.md`

## Files that must not change

- Every other file, including code, configuration, evidence registries, existing product/research/competition documents, audit/decision records, and task packets.

## Required behavior

1. List the canonical current-state set with owner, scope, verification/regeneration method, and current rewrite status.
2. List generated evidence and the exact command or task that produces/verifies it.
3. Separate active plans, pending human medical reviews, research records, and dated historical feedback.
4. List every DEC-010 deletion path and its replacement/migration target; do not call it deleted yet.
5. State the source-of-truth hierarchy and that code/test evidence outranks unverified prose.
6. Make clear that `RELEASE-STATUS.md` records live release readiness, deployment runbooks do not prove deployment, and medical review does not mean clinical validation.
7. Give a minimal reader path for setup, architecture, safety, privacy, implementation status, demo, evidence, research, and release status without presenting stale alternatives.

## Non-goals

- Do not rewrite, relabel, move, or delete any existing document.
- Do not add new product claims or copy old test counts into timeless prose.
- Do not promote pending medical records, synthetic research, planned pilots, or deployment instructions into verified outcomes.

## Acceptance criteria

- `docs/DOCS-INDEX.md` exists and every retained category has an unambiguous authority boundary.
- Every deletion candidate in DEC-010 appears once with a specific replacement/migration target.
- Every path in the map exists now, except explicitly named future generated deliverables whose creation task is stated.
- No document outside the two allowed outputs changes.
- The report follows the ten-field worker contract.

## Verification commands

```powershell
rg --files -g '*.md'
rg -n "docs/TASKS.md|TEST_PROMPTS.md|competition/2026/(00|01|02|03|04|05|06|07|08|09|10|12|13)|competition/2026/README.md" docs/DOCS-INDEX.md
npm run validate:evidence
git diff --check
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-004-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
