# TASK-005K — Verify Vietnamese localization documentation

## Assigned model

Luna xHigh

## Objective

Correct `docs/VIETNAM-LOCALIZATION.md` as a focused explanation of verified Vietnamese text, locale, speech, regional, formatting, and cultural design behavior without stale topology or unscoped measurement claims.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- Current locale files, tokenizer/analyzer code, speech adapters/configuration, UI routes/components, and tests.
- Evidence registry and research records for any retained measurement.

Legacy localization prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/VIETNAM-LOCALIZATION.md`
- `docs/agent/reports/TASK-005K-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Preserve verified Unicode normalization, segmentation, filler, honorific, Vietnamese date/time, emergency number, locale, and speech-provider behavior.
2. Correct stale mobile and four-service wording to the current web/three-service topology or remove topology detail that belongs in architecture.
3. Verify route/surface, locale-key, provider/model, voice-region, and action-state examples against current code.
4. Remove or explicitly bind measured latency/speed/round-trip claims to a current evidence artifact; do not leave unreproducible measurements as timeless facts.
5. Distinguish provider-advertised regional support from Kề measurements and state that real older-adult/regional accuracy is not validated.
6. Avoid diagnosis or clinical-performance implications.

## Non-goals

- Do not change locale/source code, tests, configuration, evidence, other docs, or medical-review state.
- Do not add cultural or speech claims from memory or external browsing.

## Acceptance criteria

- Every technical statement maps to current code/tests or a current evidence record.
- No stale platform/service-count or unsupported measurement claim remains.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm run validate:evidence
git diff --check -- docs/VIETNAM-LOCALIZATION.md docs/agent/reports/TASK-005K-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005K-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
