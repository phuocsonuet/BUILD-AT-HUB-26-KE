# TASK-209 — Care-case deletion (BLK-010)

## Opus mode

Focused implementation, then verification, then two review passes.

## Objective

A household can erase its care-case data, including the elder's recorded words, and gets a receipt
saying what went.

## Why this task exists

BLK-010. DEC-016B set an either/or — bring the new collections under deletion, or state in
`docs/PRIVACY.md` that they cannot be deleted. Phase 2 ended without deletion and the disclosure was
written.

Reversing that, deliberately. The pre-existing undeletable collections are accepted backlog: they
predate this run and none stores speech. `care_cases.goal_text` is none of those things. It records
what an older person said, it was introduced by this run, and shipping a new store of someone's words
with "this cannot be erased" is a fresh choice rather than an inherited constraint.

## Files allowed to change

- `backend/vercel-agent/src/agents/store.ts`, `agents/index.ts`, `src/index.ts`
- `backend/vercel-agent/tests/cases-http.test.ts`
- `docs/PRIVACY.md`, `docs/ARCHITECTURE.md`, and the agent records

## Files that must not change

- `action_log` and the rest of the older agent collections. Widening scope here turns a bounded fix
  into B1, which is deferred for reasons that still hold.
- The analytics `/privacy/delete`. Two services, two calls, and pretending otherwise is the claim
  this task must not make.
- Any agent or runtime logic.

## Required behavior

1. `DELETE /api/cases` erases `care_cases`, `agent_runs`, `agent_tasks`, `agent_events`.
2. Caregiver session required; household scoping comes from the proxy, never from the request.
3. A per-collection receipt is returned.
4. The household can open a new case immediately afterwards.
5. `docs/PRIVACY.md` shows two separate deletion calls and states that neither covers the other.
6. The elder-initiated question is recorded as open, not settled in code.

## Non-goals

- No UI.
- No export.
- No deletion for the eleven older collections.
- No confirmation step or undo.

## Acceptance criteria

- The elder's words are present before the call and the case is a 404 after.
- An elder is refused with 403.
- `npm test`, typecheck, and evidence validation pass.

## Verification commands

```bash
npx tsx --test tests/cases-http.test.ts   # from backend/vercel-agent
npm test
npm run typecheck
npm run validate:evidence
```
