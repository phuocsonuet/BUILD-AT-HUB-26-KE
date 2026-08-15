# TASK-206 — The Follow-up/Status agent and one honest handoff

## Opus mode

Deep implementation, then verification, then two review passes.

## Objective

An approved request becomes `handed_off` and stops there. Nothing advances to
`provider_acknowledged` or `completed` without a person recording that it happened.

## Why this task exists

This is the role that holds the line the whole design was built for. Three states carry three
different truths — a family member agreed, the request left Kề, someone at the other end wrote down
that they got it — and every dishonest care product collapses them into one.

It is also the last of the four roles, so after it the flagship path exists end to end.

## Files allowed to change

- `backend/vercel-agent/src/agents/followUp.ts` (new)
- `backend/vercel-agent/src/agents/runtime.ts` — only if a defect is found
- `backend/vercel-agent/tests/followUp.test.ts` (new)
- `docs/agent/tasks/TASK-206-follow-up.md`, `reports/TASK-206-report.md`, `MASTER-PLAN.md`

## Files that must not change

- `safety.ts`, `contracts.ts` — the lifecycle was accepted in TASK-201.
- `liaison.ts` — approval is TASK-205's and is settled.
- Any route, tool, or UI file.

## Required behavior

1. Deterministic. No model call — every decision here is a state machine reading evidence.
2. `approved` → `handed_off` is the only transition this agent may make.
3. It re-reads the action log rather than trusting its own memory of the approval.
4. Nothing is sent for a case no caregiver approved.
5. A case at a human gate is waited on, not failed.
6. `provider_acknowledged` and `completed` are written only by functions a human-session route calls,
   and both are refused to an agent actor independently by `setCaseStatus` and `recordEvent`.
7. A case cannot complete without having been acknowledged.
8. Cases stuck at a gate can be listed, with a shorter patience for a silent family member than for a
   silent clinic.

## Non-goals

- No HTTP route or UI. TASK-207.
- No new external integration. The handoff is the configured `CLINIC_CONTACT_*` route or the family,
  which is the human-concierge option the governing plan allows.
- No notifier. `staleCases` is a query; something has to call it.
- No demo fast-forward. DEC-019A: a demo case reaches `handed_off`, labelled demo, and stops.

## Acceptance criteria

- Running the agent repeatedly leaves a `handed_off` case exactly where it was.
- Acknowledgement and completion each refuse to run out of order.
- Both are recorded with `actor: "human"` — asserted on stored state, not on a return value.
- `npm test`, both typechecks pass.

## Verification commands

```bash
npx tsx --test tests/followUp.test.ts   # from backend/vercel-agent
npx tsc --noEmit
npm test
npm run typecheck
```
