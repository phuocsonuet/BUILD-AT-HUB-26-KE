# TASK-208 — Agentic end-to-end tests and metrics

## Opus mode

Focused implementation, then verification, then two review passes.

## Objective

The twelve Phase 2 scenarios run end to end, and their results are the measurement.

## Why this task exists

The flagship path works and is documented. What is missing is evidence that it works *repeatedly*,
across every way it can go wrong — and a judge will ask for exactly that. Phase 2's acceptance list
names the twelve cases; none of them had a test that ran the whole stack.

## Files allowed to change

- `backend/vercel-agent/tests/agentic-e2e.test.ts` (new)
- `backend/vercel-agent/src/agents/` — only if a scenario exposes a missing capability
- `scripts/agentic-evidence.mjs` (new), `package.json` — one script entry
- The agent records

## Files that must not change

- `safety.ts`, `contracts.ts` — a scenario that needs the contract changed is a finding, not an edit.
- Canonical documents. TASK-207C just verified them.

## Required behavior

1. All twelve plan-mandated scenarios: clarification through acknowledgement, caregiver rejection,
   missing detail, ambiguous date, bounded retry, missing acknowledgement, restart while awaiting,
   duplicate resume, budget exhaustion, malformed output, untrusted content, unsupported completion.
2. Real store, real runtime, real safety gate, all four agents. Only the model seams injected.
3. Every scenario records its observations; the totals are the metrics.
4. Evidence is written only on request, never by `npm test`.
5. A failing scenario aborts regeneration rather than writing numbers about something broken.
6. The evidence file states its own class and what it does not cover.

## Non-goals

- No model evaluation. Injected seams throughout; Phase 4 measures the model.
- No injection defence. Phase 3 owns it; scenario 11 asserts structure only.
- No latency claim. There is no model call in these runs.
- No new dependency.

## Acceptance criteria

- Twelve scenarios pass, and an aggregate test fails if one stops running.
- `unsupportedCompletionRate` and `duplicateSideEffectRate` are 0; `budgetCompliance` is 1.
- `npm test` leaves the working tree clean.
- `npm run evidence:agentic` regenerates the file.

## Verification commands

```bash
npx tsx --test tests/agentic-e2e.test.ts   # from backend/vercel-agent
npm test
npm run typecheck
npm run evidence:agentic
git status --short                          # must be clean after npm test
```
