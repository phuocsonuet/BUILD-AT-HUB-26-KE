# TASK-203 report — the Care Coordinator agent

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** A goal now becomes a persisted case, a validated typed plan, and
delegated specialist tasks. The second review pass found two defects, one of them in TASK-202's
runtime rather than in this task.

## 2. Files changed

- `backend/vercel-agent/src/agents/coordinator.ts` (new) — planner schema, plan acceptance, the
  agent, and `openCase`
- `backend/vercel-agent/src/agents/store.ts` — `createTasksFromPlan` now appends
- `backend/vercel-agent/src/agents/runtime.ts` — loop ordering fix
- `backend/vercel-agent/tests/coordinator.test.ts` (new, 13 tests)
- `docs/agent/tasks/TASK-203-care-coordinator.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

Still nothing user-facing: no route calls `openCase`. What exists now is the first complete path from
an elder's sentence to delegated work, exercised end to end in tests.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** `generateObject` is available in the installed `ai@4.3.19` — checked against the
package's actual exports rather than assumed from the major version.

**Inference:**

- The Vietnamese system prompt's effectiveness. It is unmeasured; Phase 4 measures routing accuracy.
  It has had no medical review, and MR-002 is deferred, so none of its wording may be described as
  reviewed.
- That three specialist roles are the right delegation vocabulary for the flagship case.

## 5. Tests run

```text
npx tsx --test tests/coordinator.test.ts   →  13 pass
npx tsx --test tests/{coordinator,agentRuntime}.test.ts  →  33 pass, 0 fail
npm test         →  evidence 1/1; analytics 101; agent 106 pass / 0 fail (was 93); web pass
npm run typecheck / npx tsc --noEmit      →  clean
```

Every test injects the planner, so the suite runs with no model and no API key. The model's job is to
propose; these tests are about what happens to a proposal after it arrives.

## 6. Evidence produced

The coordinator cannot: delegate to itself (the schema does not admit the role, so a planning loop
cannot form), name an unregistered agent, exceed the plan cap, produce a partial plan from nonsense,
call any tool, or approve the case it planned. Each is a test.

The one worth the most: **a planner outage fails the case.** When the model is unavailable the
coordinator returns failure rather than a guessed plan, and the case ends `failed` with nothing
delegated. A care system that invents a plan when its planner is down is worse than one that stops.

## 7. Documentation impact

None yet — deferred to TASK-207 with the rest of the runtime, for the same reason: canonical
documents describe what ships, and no user can reach this.

## 8. Known limitations

- **A coordinator task that succeeded twice would delegate twice.** `plan_created` is idempotent on
  the task id, but `createTasksFromPlan` is not, so a re-run would append a second set of specialist
  tasks while the event was silently deduplicated. Not reachable today: `nextRunnableTask` selects
  only `queued` and `retry_scheduled`, and a succeeded task is neither. It is guarded by loop
  behaviour rather than structurally, so a future replan path must make task creation idempotent
  first. Recorded rather than fixed — building for it now would be machinery for a case that cannot
  occur.
- The prompt is untested against a real model. It may under- or over-plan.
- Clarification is one question, once. Multi-turn clarification is TASK-204's problem.

## 9. Risks introduced

The coordinator is the only component that decides what happens next, so a bad plan is the widest
failure available. Everything downstream of it is constrained: the plan is validated against
registered agents and a step cap, each specialist has its own allowlist, and no agent can approve or
complete. The blast radius of a wrong plan is wasted steps, not a wrong action.

## 10. Review decisions

**First pass: accept.** Scope held; only the two runtime files this task legitimately extends were
touched alongside the new ones.

**Second pass: accept with fixes.** Two defects, found by attacking rather than re-reading.

1. **A plan the coordinator was allowed to produce could not be executed in the run that produced
   it.** The planner cap was `RUN_BUDGET.maxSteps`, but the coordinator's own planning task also
   costs a step — so a full-length plan exhausted the budget on its final step and needed a resume to
   finish work it had just decided on. Capped at `maxSteps - 1`, with the value threaded into the
   prompt so the model is told the real limit.

2. **A plan that exactly filled the budget reported exhaustion instead of completion.** Writing the
   test for the fix above exposed this in TASK-202's loop: the budget check ran *before* asking
   whether any task remained, so the iteration after the last step reported
   `step_budget_exhausted`. The case had finished; the audit trail would have said it ran out of
   room. Reordered so the loop asks what is left before asking what it would cost. The existing
   budget test still passes, because it queues more tasks than the budget allows and so genuinely has
   work remaining.

The second one is the more interesting result: it was in code that had already passed a review pass
and 20 tests, and it only surfaced because a *different* task's test drove the loop to its exact
boundary. Budgets are worth testing at the boundary, not just past it.

Also removed: an unused `isModelConfigured` re-export.

Checked and found sound: the empty allowlist is enforced by the runtime, not by the prompt — a
coordinator that tried to call `getUserProfile` fails its task with `tool_not_allowed` and the tool
never runs; plan rejection always yields zero tasks, so the model cannot cause an action by proposing
one; and the clarification path records the question as an event without delegating anything.

## 11. Recommended next task

**TASK-204 — the Appointment Navigator.** It is the first agent that touches real tools, so it is
where the allowlist stops being theoretical, and it owns the ambiguous-date and missing-clinic cases
that decide whether Kề asks or guesses.
