# TASK-007 — Verify carried-forward Vietnamese copy and analysis behaviour

## Opus mode

Focused implementation, then verification, then review.

## Objective

Raise `docs/SAFETY.md` §3–§4 and `docs/DEMO.md` §4 from *carried forward* to *verified against code*, so that both canonical documents have uniform evidential standing before MR-002.

## Why this task exists

TASK-005D and TASK-005F each recorded the same limitation: the urgent-phrase table, concerning-symptom tier, risk levels, analysis limits, permitted labels, and Vietnamese user-facing strings were inherited from the previous documents rather than traced to source. Every other section of both documents was verified line by line.

This is the weakest material in two otherwise-verified canonical documents, and it is exactly the content MR-002 reviews on 2026-08-10. A medical reviewer must not be handed unverified strings presented with the same confidence as verified ones.

## Authoritative inputs

- `backend/analysis/vi_text.py` — `find_urgent()`, concerning-symptom detection
- `backend/analysis/vi_analysis.py` — risk levels, quality gate, confidence cap, session threshold, labels, limitations
- `frontend/src/components/elder/` and `frontend/src/app/caregiver/` — elder and caregiver strings
- `shared/locales/vi.json` — Vietnamese string catalogue
- `backend/tests/test_*.py`, frontend tests
- DEC-005, DEC-008; `reports/TASK-005D-report.md` §9, `reports/TASK-005F-report.md` §9

## Files allowed to change

- `docs/SAFETY.md`
- `docs/DEMO.md`
- `docs/agent/reports/TASK-007-report.md`

## Files that must not change

Any source, test, locale, configuration, or evidence file. Any other document. This is a verification task: it corrects documentation to match code, never the reverse.

## Required behavior

1. Verify every urgent phrase and its code against `find_urgent()`. Correct any phrase, code, or omission.
2. Verify the concerning-symptom list and that it escalates to `FOLLOW_UP`, not `URGENT`.
3. Verify the quality-gate threshold, the session threshold before judgement, and the confidence cap as literal values in code.
4. Verify the four risk levels and that escalation is one-way.
5. Verify the permitted-label list and that no label names a condition.
6. Verify that the limitations list is non-empty on every path, including the insufficient-quality path.
7. Verify every Vietnamese user-facing string quoted in either document against the components or locale catalogue that render it.
8. For anything that cannot be verified from code, mark it explicitly rather than leaving it to read as verified.
9. Remove the carried-forward limitation notes from both documents only for material actually verified.

## Non-goals

- Do not change code, tests, locales, or behaviour to match the documents.
- Do not rewrite verified sections of either document.
- Do not add new scenarios, phrases, or claims.
- Do not perform or simulate medical review.

## Acceptance criteria

- Every phrase, code, threshold, label, and quoted string in the named sections maps to a specific source location, or is explicitly marked unverified.
- Any discrepancy is corrected in the document, never in the code.
- `reports/TASK-005D-report.md` §9 and `reports/TASK-005F-report.md` §9 limitations are resolved or narrowed with the residue stated.
- No file outside the three allowed outputs changes.
- The report uses the ten-field contract.

## Verification commands

```bash
uv run --directory backend --extra vieneu pytest -q --ignore=tests/test_voice.py
npm --prefix backend/vercel-agent test
npm run typecheck
npm run validate:evidence
git status --short --untracked-files=all
```

`npm test` is excluded deliberately: BLK-007 aborts the chain before later suites. Suites are run individually and the substitution is recorded.

## Required report

`docs/agent/reports/TASK-007-report.md` with result, files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, review decision, and one recommended next task.
