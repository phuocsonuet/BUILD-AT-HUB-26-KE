# TASK-207A — Care-case routes and wiring

## Opus mode

Focused implementation, then verification, then two review passes.

## Objective

The runtime becomes reachable. An elder's sentence enters through an HTTP route; a caregiver's
decision carries the case to its handoff.

## Why this task exists

All four agent roles exist and nothing can call them. TASK-207 as written also carried a UI and a
documentation rewrite — three tasks under one number. Split so each lands finished: 207A routes,
207B the caregiver timeline, 207C the canonical documents.

## Files allowed to change

- `backend/vercel-agent/src/agents/index.ts` (new), `store.ts` (a list helper)
- `backend/vercel-agent/src/index.ts` — routes and registration
- `backend/vercel-agent/tests/cases-http.test.ts` (new)
- `docs/agent/tasks/TASK-207A-case-routes.md`, `reports/TASK-207A-report.md`, `MASTER-PLAN.md`

## Files that must not change

- Any agent implementation. The four roles were accepted in TASK-203 through TASK-206; a route that
  needs one changed is a defect in the route.
- `safety.ts`, `auth.ts` — reused as they are.
- Frontend. That is 207B.

## Required behavior

1. Every case route sits behind the existing `/api` session auth.
2. A case may not be opened from a transcript repair the elder never confirmed.
3. `POST /api/cases` returns the case id, its status, and why the run stopped.
4. The caregiver decision route resumes any case waiting on that action.
5. An approved case carries through to `handed_off` — recording a decision is not acting on it.
6. Acknowledgement and completion are caregiver-only, refuse out of order with 409, and are the only
   way past `handed_off`.
7. A resume failure never fails the decision request: the gate already recorded the human's choice.

## Non-goals

- No UI, no canonical-document rewrite.
- No queued or background run. The run happens in the request.
- No rate limiting. DEC-006 records the existing gap; narrowing it is separate.
- No notifier for stale cases.

## Acceptance criteria

- An elder's request crosses three roles and stops at the caregiver gate — asserted over HTTP.
- A caregiver confirmation reaches `handed_off` with `booked: false` and no acknowledgement event.
- Cross-household and unauthenticated access are both refused.
- `npm test`, both typechecks pass.

## Verification commands

```bash
npx tsx --test tests/cases-http.test.ts   # from backend/vercel-agent
npx tsc --noEmit
npm test
npm run typecheck
```
