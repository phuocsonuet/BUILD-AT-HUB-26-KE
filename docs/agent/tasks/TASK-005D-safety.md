# TASK-005D — Rewrite the implemented safety contract from evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `docs/SAFETY.md` as an exact account of the deterministic safety kernel, medical boundaries, confirmation behavior, urgent-language handling, current weaknesses, and pending human review gates.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/BLOCKERS.md`
- `docs/medical/MEDICAL-SCOPE-REVIEW.md`
- `docs/medical/SAFETY-LANGUAGE-REVIEW.md`
- `docs/agent/reports/TASK-002-report.md`
- Current safety wrapper, tool schemas/implementations, prompt handling, transcript repair, analysis code, frontend rendering, and tests.

Legacy safety prose may identify rules to verify, but it is not evidence. Human review packets are pending gates, not accepted outcomes.

## Files owned and allowed to change

- `docs/SAFETY.md`
- `docs/agent/reports/TASK-005D-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. State the non-clinical boundary: no diagnosis, treatment, medication-change advice, clinical validation, or autonomous emergency response.
2. Describe the actual centralized risk classification, fail-closed default, actor/role checks, action-ID binding, confirmation flow, cancellation/replay behavior, audit trail, and demo-mode behavior from code/tests.
3. Use the actual runtime action states and response semantics; remove invented or target lifecycle states from the current-behavior section.
4. Describe transcript-repair protections and what is structurally enforced versus prompt-only.
5. Describe urgent/concerning phrase handling and analysis limits without inferring diagnosis or presenting pending wording as medically approved.
6. State exact service-action boundaries: appointment and ride coordination/handoff only; pharmacy records/refill notice only; bills are records rather than payments unless code and evidence prove otherwise.
7. Prominently document the known untrusted-content/email injection weakness characterized by current tests and the missing bounded appointment lifecycle.
8. Separate deterministic automated evidence from MR-001/MR-002 human review and from clinical validation, which does not exist.
9. Avoid hard-coded tool/test counts unless generated and commit-bound.

## Non-goals

- Do not change source, tests, prompt policy, evidence, other docs, or medical-review status.
- Do not invent a fix for known weaknesses or promote a target design into current behavior.
- Do not claim a human reviewed or approved anything.

## Acceptance criteria

- Every structural guarantee maps to code and an automated test, or is clearly labeled a limitation.
- Current behavior, known weaknesses, target work, and human review gates are visibly distinct.
- The document agrees with DEC-006 through DEC-008 and does not contradict the runtime baseline.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm run validate:evidence
git diff --check -- docs/SAFETY.md docs/agent/reports/TASK-005D-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005D-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
