# TASK-005M — Verify the transcript-repair reference

## Assigned model

Luna xHigh

## Objective

Correct `docs/TRANSCRIPT-REPAIR.md` as a focused, code-verified explanation of raw/effective transcript handling, conservative repair, protected spans, confirmation, downstream analysis, logging, consent, and limitations.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- Current transcript-repair implementation, Express voice path, safety wrapper, frontend confirmation UI, analytics path, logging projection, storage behavior, and tests.

Legacy prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/TRANSCRIPT-REPAIR.md`
- `docs/agent/reports/TASK-005M-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Verify raw, repaired, and effective transcript fields and the exact server-generated candidate-confirmation binding.
2. Verify protected span categories, auto-apply conditions, model/tool separation, safety-gate sequencing, analysis input, UI behavior, and audit projection.
3. State exact transcript-storage consent and caregiver-display boundaries; do not imply full transcript retention or sharing when code prevents it.
4. Acknowledge BLK-004/BLK-005 where they affect the end-to-end voice path; a correct repair layer does not prove the live chain works.
5. Separate deterministic spelling repair from medical inference and keep diagnosis/treatment/emergency-cause boundaries explicit.

## Non-goals

- Do not change source, tests, config, evidence, other docs, or medical-review state.
- Do not invent probabilistic repair, clinical accuracy, or model capabilities.

## Acceptance criteria

- Every behavior statement maps to current code/tests.
- Current live-chain and consent limitations are visible.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm run validate:evidence
git diff --check -- docs/TRANSCRIPT-REPAIR.md docs/agent/reports/TASK-005M-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005M-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
