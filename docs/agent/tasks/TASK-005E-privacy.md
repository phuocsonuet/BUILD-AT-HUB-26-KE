# TASK-005E — Rewrite privacy and data handling from evidence

## Assigned model

Luna xHigh

## Objective

Rewrite `docs/PRIVACY.md` as the exact current data-flow, authentication, consent, storage, retention, sharing, and deletion contract for the single-household pilot.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/agent/BLOCKERS.md`
- `docs/agent/reports/TASK-002-report.md`
- Current auth, consent, analysis/store, API, media, wearable, agent-store, frontend consent, and tests.

Legacy privacy prose is an audit subject, not evidence.

## Files owned and allowed to change

- `docs/PRIVACY.md`
- `docs/agent/reports/TASK-005E-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Diagram or describe the current browser, web proxy, Express agent, FastAPI service, local speech models, LLM provider, optional integrations, and stores, including what data crosses each boundary.
2. Describe signed elder and caregiver sessions, role checks, pairing, fail-closed configuration, cookie/proxy constraints, and the exact public login/pairing limiter coverage.
3. Describe the four consent fields, false defaults, elder UI, server synchronization, analysis/storage/family-sharing enforcement, and withdrawal behavior from code/tests.
4. State the raw-audio behavior precisely, including any configuration caveat found in code; do not convert an intended default into an absolute guarantee if a setting can change it.
5. Inventory durable and ephemeral stores and distinguish file, MongoDB, object-storage, integration, and in-process state.
6. State `POST /privacy/delete` exactly: `transcripts` and `everything` cover analytics sessions/baseline only; they do not currently delete agent, consent, media, wearable, integration, audit, or all-platform data.
7. State retention behavior and its scope exactly; do not imply every store has the same retention policy.
8. List current single-household, plaintext-at-rest, multi-instance, distributed-rate-limit, and deletion/export limitations without presenting deployment duties as implemented controls.

## Non-goals

- Do not change runtime code, configuration, tests, evidence, other docs, or consent records.
- Do not promise regulatory compliance, complete erasure, encryption, data isolation, or external-provider retention guarantees that are not implemented and evidenced.
- Do not claim medical or external review.

## Acceptance criteria

- Every auth, consent, store, retention, sharing, and deletion statement maps to code/tests or is explicitly a limitation.
- The document agrees with DEC-006 and DEC-007 and the accepted runtime baseline.
- Stale claims about unauthenticated elder routes, absent consent UI, or full-platform deletion are removed.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm run validate:evidence
git diff --check -- docs/PRIVACY.md docs/agent/reports/TASK-005E-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005E-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
