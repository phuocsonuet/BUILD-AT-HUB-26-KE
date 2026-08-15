# TASK-005N — Bound the research record to evidence

## Assigned model

Luna xHigh

## Objective

Correct `docs/RESEARCH.md` so it remains a dated research record of reproducible synthetic/single-model work and planned human research, not a competing active execution plan or a source of unregistered product, clinical, partner, or release claims.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/RELEASE-STATUS.md`
- `evidence/README.md`, registries, generated artifacts, benchmark inputs/outputs, and current experiment scripts/tests.

The existing research narrative must be verified against its actual artifacts. Do not browse or manufacture missing provenance.

## Files owned and allowed to change

- `docs/RESEARCH.md`
- `docs/agent/reports/TASK-005N-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Add a clear record date/baseline and state that synthetic, model, and research results are not product-release, real-user, clinical, operational, or business outcomes.
2. Verify every retained result, dataset size, model/provider, command, date, and limitation against committed artifacts/scripts; remove or mark unverified anything without provenance.
3. Label human-participant, clinical-partner, ethics, recruitment, consent, MoCA-V, and elder-speech work as planned and unapproved unless accepted evidence exists.
4. Remove or demote any “order of work,” deployment prohibition, or active engineering instruction that competes with `docs/agent/MASTER-PLAN.md`; retain it only as dated historical research rationale where useful.
5. Preserve strong methodology and limitations while routing claim state to the evidence registry and live readiness to release status.
6. Do not imply clinical validation, diagnostic value, partners, participants, external review, or generalized regional performance.

## Non-goals

- Do not rerun expensive/model/network experiments, change scripts/data/code/tests/evidence, edit other docs, contact researchers, or approve human research.
- Do not delete legitimate research history merely because it is non-production.

## Acceptance criteria

- Every quantitative current result points to a committed reproducible artifact or is visibly unverified/historical.
- Planned human work cannot be read as approved, recruited, collected, or completed.
- The document no longer competes with the active master plan.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm run test:evidence
npm run validate:evidence
git diff --check -- docs/RESEARCH.md docs/agent/reports/TASK-005N-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005N-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
