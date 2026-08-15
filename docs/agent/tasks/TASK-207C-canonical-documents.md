# TASK-207C — Canonical documents for the runtime

## Opus mode

Focused implementation, then verification, then two review passes.

## Objective

`docs/SAFETY.md`, `docs/ARCHITECTURE.md`, and `docs/PRIVACY.md` describe the product that exists: a
case lifecycle, four runtime roles, five routes, four new collections, and one privacy gap stated
plainly.

## Why this task exists

Both documents describe a product whose appointment flow ends at the safety gate. It now has a
lifecycle, routes, and a caregiver page. A canonical document that lags the code is the exact failure
this run's Phase 0 existed to remove, and it would be a poor way to reintroduce it.

`docs/SAFETY.md` §6.2 also asserts that no bounded appointment lifecycle exists. That is now false.

## Files allowed to change

- `docs/SAFETY.md`, `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`
- `backend/vercel-agent/src/safety.ts` — comments only, if one is found stale
- `docs/agent/DECISIONS.md`, `MASTER-PLAN.md`, the task packet and report

## Files that must not change

- Any runtime logic. This task documents; it does not fix.
- `README.md`, `docs/DEMO.md`, `docs/IMPLEMENTATION-STATUS.md` — checked, and none of them is wrong
  yet. A status row for the runtime belongs with the release package.

## Required behavior

1. Every claim traced to source, not to a previous report. The lifecycle to `contracts.ts`, the
   allowlists to `AGENT_TOOLS`, the routes to their `requireAuth` arguments.
2. The case-status axis is described as distinct from the action-state axis, with the shared words
   named.
3. The three independent enforcement points are stated as code, not as prompt instruction.
4. The urgent redirect is described as a keyword redirect, never as triage, and marked unreviewed.
5. PRIVACY states that care-case data cannot be deleted and that it contains the elder's own words.
6. Do not renumber existing sections.

## Non-goals

- No new capability, no runtime change, no test.
- No medical-wording review; MR-002 is deferred and nothing here may be described as reviewed.
- No `IMPLEMENTATION-STATUS.md` row.

## Acceptance criteria

- §6.2 no longer claims the lifecycle is missing, and states what is actually still open.
- The route table and the collection list match the code exactly.
- PRIVACY §8.9 exists and does not soften the deletion gap.
- `npm test`, typecheck, and evidence validation pass.

## Verification commands

```bash
npm test
npm run typecheck
npm run validate:evidence
```
