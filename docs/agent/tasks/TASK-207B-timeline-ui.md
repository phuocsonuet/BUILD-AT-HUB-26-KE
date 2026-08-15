# TASK-207B — The caregiver agent-run timeline

## Opus mode

Focused implementation, then verification, then two review passes.

## Objective

A caregiver can read what Kề planned, who it delegated to, what it asked, what a family member
decided, and what has not happened.

## Why this task exists

The trail exists and nothing renders it. Without this the agentic claim is assertable in a report but
not demonstrable to a judge — and a caregiver has no way to answer "what has it actually done?"

## Files allowed to change

- `shared/locales/vi.json`, `en.json` — a new `care.*` namespace
- `frontend/src/lib/api.ts`, `components/dashboard/CaseTimeline.tsx`, `app/caregiver/cases/page.tsx`
- `frontend/src/app/caregiver/page.tsx` — a link only
- `frontend/tests/usability.test.mjs`
- The agent records

## Files that must not change

- Anything under `backend/`. The routes were accepted in 207A.
- The elder interface. It shows the current status and the next action needed, never internal
  orchestration.
- `action.state.*` in the locales. Case status is a separate axis (DEC-019) and gets its own
  namespace; merging them would rebuild the drift BLK-009 just removed.

## Required behavior

1. Every case status, event kind, and agent role has a Vietnamese and English label.
2. A case that is not yet arranged says so, in words, on the card.
3. The elder's verbatim words appear, not only the extracted fields.
4. An event recorded by a person is distinguishable from one recorded by an agent.
5. No raw payload, tool output, or transcript reaches the page.
6. Nothing carries meaning by colour alone.

## Non-goals

- No new visual language. Reuse the existing primitives.
- No pagination, filtering, or per-case route.
- No write actions. Acknowledge and complete stay API-only for now.
- No canonical-document update. That is 207C.

## Acceptance criteria

- The locale completeness assertions pass for all 11 statuses, 13 event kinds, and 4 roles.
- The not-booked line is asserted for every non-arranged status.
- `npm test`, typecheck, and the production build pass.

## Verification commands

```bash
npm test
npm run typecheck
npm --prefix frontend run build
```
