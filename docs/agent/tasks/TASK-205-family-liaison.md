# TASK-205 — The Family Liaison and the approval event

## Opus mode

Deep implementation, then verification, then two review passes.

## Objective

A validated appointment request becomes text a family member can read and agree to, a
caregiver-gated pending action, and — only on a real caregiver decision — a resumed case.

## Why this task exists

This is the boundary the whole design is built around. Everything before it is Kề talking to itself;
here a real person is asked to agree to something on behalf of someone they care about. The failure
modes are specific and all of them are about consent: silence treated as yes, an elder's yes standing
in for a caregiver's, a replayed click acting twice, and a caregiver agreeing to one thing while
another is sent.

## Files allowed to change

- `backend/vercel-agent/src/agents/liaison.ts`, `tools.ts` (new)
- `backend/vercel-agent/tests/liaison.test.ts` (new)
- `docs/agent/tasks/TASK-205-family-liaison.md`, `reports/TASK-205-report.md`, `MASTER-PLAN.md`

## Files that must not change

- `safety.ts` — the liaison calls the gate through the normal tool path. It adds no confirmation
  logic of its own; a second way to approve something is a second safety system.
- `contracts.ts`, `runtime.ts` — unchanged unless a defect is found in them.
- Any route, tool, or UI file.

## Required behavior

1. Every line a caregiver reads is built from validated fields and fixed templates. No model output.
2. The elder's verbatim words appear beside the normalised fields, not instead of them.
3. The packet states what has **not** happened.
4. Preparation goes through `bookAppointment`, which is high risk, and must come back
   `pending_caregiver`. Anything else is a hard stop.
5. A case with no validated artifact never asks anyone to approve anything.
6. `resolveApproval` re-reads the action log rather than trusting its caller.
7. Approval evidence is written as `human`, never `agent`.
8. A replayed approval produces one event and one transition.
9. An approval does not carry over to values the caregiver never saw.

## Non-goals

- No handoff. Sending the approved request anywhere is TASK-206.
- No HTTP route. TASK-207 wires `resolveApproval` to the decision routes.
- No date resolution. There is no resolver, and inventing one would be guessing at an older person's
  appointment.
- No medical-wording review; MR-002 is deferred.

## Acceptance criteria

- Silence, an elder's confirmation, an unknown action id, and an expired request all leave the case
  awaiting.
- A caregiver confirmation moves the case to `approved`; a cancellation to `rejected`.
- Three `resolveApproval` calls produce one `approval_resolved` event.
- The liaison source contains no model call — asserted mechanically.
- `npm test`, both typechecks pass.

## Verification commands

```bash
npx tsx --test tests/liaison.test.ts    # from backend/vercel-agent
npx tsc --noEmit
npm test
npm run typecheck
```
