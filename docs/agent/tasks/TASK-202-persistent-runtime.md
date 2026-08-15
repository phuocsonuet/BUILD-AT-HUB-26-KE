# TASK-202 — The persistent agent runtime

## Opus mode

Deep implementation, then verification, then two review passes.

## Objective

A durable, bounded, resumable runtime that the four agent roles plug into. It owns state, budgets,
allowlists, and the audit trail; it owns no domain logic and makes no model call.

## Why this task exists

The current runtime is one `generateText({ maxSteps: 10 })` per HTTP request. It holds no case, no
plan, and nothing that survives the response. Every Phase 2 acceptance criterion — persistence,
delegation, pause, resume, restart, budgets, evidence — needs a substrate that does not exist.

Building it before the agents means the agents are about appointments rather than about plumbing,
and it means the safety properties get tested without a model in the loop.

## Files allowed to change

- `backend/vercel-agent/src/agents/contracts.ts`, `store.ts`, `runtime.ts` (new)
- `backend/vercel-agent/tests/agentRuntime.test.ts` (new)
- `docs/agent/tasks/TASK-202-persistent-runtime.md`, `reports/TASK-202-report.md`, `MASTER-PLAN.md`

## Files that must not change

- `safety.ts` — the runtime calls the gate; it does not extend, wrap, or duplicate it. A second
  safety system is the explicit failure mode DEC-015 forbids.
- `actionStatus.ts`, `scopedDb.ts`, `requestContext.ts` — reused as they are. Household scoping is
  inherited, not reimplemented.
- Any route, tool, or UI file. Nothing calls this runtime yet, and wiring it up is TASK-207.

## Required behavior

1. Four collections — `care_cases`, `agent_runs`, `agent_tasks`, `agent_events` — all through
   `getScopedDb()`.
2. Events are idempotent on `sha256(case_id : kind : key)`.
3. `recordEvent` refuses an `agent` actor for the four evidence kinds.
4. `setCaseStatus` refuses an `agent` actor for `approved`, `provider_acknowledged`, `completed`.
5. Illegal transitions fail closed.
6. One active run per case; a case is capped at `maxRunsPerCase` runs total.
7. Step, tool-call, retry, and wall-clock budgets are enforced, each with its own reason code.
8. An agent's output is parsed before it can affect anything; a parse failure fails the task closed.
9. The runtime, not the agent, derives task and case status from the parsed result.
10. Tool calls pass an allowlist check *before* budget is charged.
11. A paused run releases its claim so the case can be resumed by a later run.

## Non-goals

- No agent implementations. TASK-203 through TASK-206.
- No HTTP route, no UI, no model call.
- No prompt-injection mitigation — Phase 3 — beyond carrying a `provenance` field it will need.
- No deletion path for the new collections. That is BLK-010 and needs a human decision.

## Acceptance criteria

- Every property in the governing plan's TASK-202 test list has a test.
- An agent cannot approve, acknowledge, complete, or write evidence — asserted, not asserted about.
- A case survives a simulated restart with its plan and status intact.
- A duplicate resume event produces exactly one record.
- `npm test`, both typechecks, and evidence validation pass.

## Verification commands

```bash
npx tsx --test tests/agentRuntime.test.ts   # from backend/vercel-agent
npx tsc --noEmit                            # from backend/vercel-agent
npm test
npm run typecheck
npm run validate:evidence
```
