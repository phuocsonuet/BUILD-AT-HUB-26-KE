# TASK-203 — The Care Coordinator agent

## Opus mode

Deep implementation, then verification, then two review passes.

## Objective

An elder's goal becomes a persisted case, a validated typed plan, and delegated specialist tasks —
without the coordinator being able to act on the world, approve anything, or guess when it should ask.

## Why this task exists

TASK-202 built a runtime that executes plans and has no way to produce one. The coordinator is the
first of the four roles and the one that makes the delegation claim real: without it, tasks would
have to be hand-written, which is not an agentic system.

It is also the safest role to build first. Its tool allowlist is empty, so the worst a wrong plan can
do is waste steps.

## Files allowed to change

- `backend/vercel-agent/src/agents/coordinator.ts` (new)
- `backend/vercel-agent/src/agents/store.ts` — task positions must append
- `backend/vercel-agent/src/agents/runtime.ts` — only if the loop is found wrong
- `backend/vercel-agent/tests/coordinator.test.ts` (new)
- `docs/agent/tasks/TASK-203-care-coordinator.md`, `reports/TASK-203-report.md`, `MASTER-PLAN.md`

## Files that must not change

- `safety.ts`, `actionStatus.ts`, `scopedDb.ts` — untouched, as in TASK-202.
- `contracts.ts` — the contract was accepted in TASK-201 and implemented in TASK-202. If the
  coordinator needs it changed, that is a decision amendment, not an edit.
- Any route, tool, or UI file.

## Required behavior

1. The planner is injectable, so the runtime is testable without a model or an API key.
2. The model may not name `care_coordinator` in a plan — no self-delegation loop can form.
3. A plan naming an unregistered agent is rejected before it becomes a task.
4. A plan is capped so it fits within the run budget *including* the planning step itself.
5. Unparseable output, an empty plan, or a plan failing the contract yields zero tasks.
6. `needsClarification` pauses the case with one recorded question and delegates nothing.
7. A planner outage fails the case rather than producing a guessed plan.
8. Task positions append, so specialist tasks run after the coordinator rather than colliding with it.
9. The elder's words are stored verbatim on the case.

## Non-goals

- No specialist agents. TASK-204 through TASK-206.
- No HTTP route or UI. TASK-207.
- No multi-turn clarification.
- No replanning after a specialist reports back — that needs idempotent task creation first.
- No medical-wording review; MR-002 is deferred and no prompt text may be called reviewed.

## Acceptance criteria

- A goal runs end to end into delegated tasks across three roles, in plan order.
- Every rejection path yields zero delegated tasks.
- The coordinator cannot call a tool or set an evidenced status — asserted.
- The largest plan the coordinator may produce completes in one run.
- `npm test`, both typechecks, and evidence validation pass.

## Verification commands

```bash
npx tsx --test tests/coordinator.test.ts      # from backend/vercel-agent
npx tsx --test tests/agentRuntime.test.ts     # the loop it shares
npx tsc --noEmit
npm test
npm run typecheck
```
