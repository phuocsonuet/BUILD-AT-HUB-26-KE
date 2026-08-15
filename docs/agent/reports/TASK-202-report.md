# TASK-202 report — the persistent agent runtime

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The runtime substrate exists, is persistent, bounded, resumable,
and household-scoped. It registers no agents — those are TASK-203 through TASK-206.

## 2. Files changed

- `backend/vercel-agent/src/agents/contracts.ts` (new, 247 lines) — roles, allowlists, case
  lifecycle and its transition table, task/event vocabularies, budgets, reason codes, zod schemas
- `backend/vercel-agent/src/agents/store.ts` (new, 330 lines) — four collections, idempotent events,
  run claiming, transition enforcement
- `backend/vercel-agent/src/agents/runtime.ts` (new, 215 lines) — registry, bounded loop, tool
  gating, pause/resume
- `backend/vercel-agent/tests/agentRuntime.test.ts` (new, 20 tests)
- `docs/agent/tasks/TASK-202-persistent-runtime.md`, this report, `MASTER-PLAN.md`

No existing source file was modified. The runtime sits beside the safety gate and calls into it; it
replaces nothing.

## 3. Behavior changed

None yet, from a user's point of view. Nothing calls `runCase` in production — there is no HTTP
route, no agent, and no UI. That is deliberate: this task builds the substrate and proves its
properties, so TASK-203 onward can be about domain behaviour rather than about plumbing.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** the file store's query capabilities were read before designing on them.
`matches()` supports `$gt/$gte/$lt/$lte/$ne/$in/$exists` and equality via `String(a) === String(b)`,
which is why `active_run_id` is written as an explicit `null` rather than left absent — a missing
field does not equal null in that comparison, and a claim check built on it would have silently
never matched.

**Inference:**

- That the four collections are the right cut. Reasoned from DEC-016, unproven until an agent uses
  them.
- That `maxRunsPerCase: 5` bounds a pause/resume cycle without frustrating a real household. Untested
  against real usage.
- That a deterministic `taskStatusFor` mapping is expressive enough for all four agents. If a role
  needs a status this does not cover, the contract changes, not the agent.

## 5. Tests run

```text
npx tsx --test tests/agentRuntime.test.ts   →  20 pass, 0 fail
npm test        →  evidence 1/1; analytics 101; agent 93 pass / 0 fail (was 73); web suites pass
npm run typecheck               →  clean (frontend and agent)
npm run validate:evidence       →  PASS
```

The 20 tests cover every property the governing plan lists for TASK-202: restart survival, duplicate
resume idempotency, step and tool budgets, unsupported agent/tool rejection, one-active-run-per-case,
no self-approval, no unsupported completion, demo/real separation, and household scope.

## 6. Evidence produced

The test file. Three assertions are worth naming because they are the agentic claim, not decoration:

- `canTransition("approved", "completed")` is **false**, as is `handed_off → completed`. There is no
  path from a caregiver's approval to a completed appointment that does not pass through evidence
  the runtime cannot write.
- `setCaseStatus(..., { actor: "agent" })` is rejected for `approved`, `provider_acknowledged`, and
  `completed`.
- `recordEvent({ actor: "agent" })` is rejected for `approval_resolved`, `external_acknowledged`,
  `clarification_answered`, and `case_closed`.

An agent that wanted to claim a booking would have to defeat all three, in code it does not write.

## 7. Documentation impact

`docs/ARCHITECTURE.md` and `docs/SAFETY.md` will need the runtime once it is reachable from a route.
Not edited now — canonical documents describe the shipped release, and nothing user-facing ships in
this task. Deferred to TASK-207, which is when the runtime becomes visible.

## 8. Known limitations

- **Nothing calls it.** No route, no agent, no UI.
- **The run claim is in-process.** Marked `ponytail:` in `store.ts`. Neither backend offers an atomic
  compare-and-set the file store can honour, so the claim is a `Set` plus a stored `active_run_id`.
  Correct for the single-process release; the upgrade is MongoDB with a unique index.
- **First event write wins.** `recordEvent` returns the existing document on a duplicate key without
  comparing payloads. That is the idempotency guarantee working, but it means a second decision
  recorded under the same key is swallowed. This is why DEC-016 requires the resume path to re-read
  `getActionStatus()` rather than trust the event payload — the event says a decision happened, the
  action log says what it was.
- `agentDb()` is exported and currently unused. It exists for TASK-206's status reads; if that lands
  without needing it, delete it.

## 9. Risks introduced

The runtime is new code with no production caller, so its risk today is near zero and its risk on the
day TASK-207 wires it up is concentrated in one place: the `drive` loop. That loop is the only thing
that advances a case, which is the design — one function to review rather than four agents each
moving state.

Second risk, worth stating plainly: 792 lines of new code with ten days to the package. The
mitigation is that two of the four agent roles need no model integration at all.

## 10. Review decisions

**First pass: accept.** Diff read against the task packet; scope held; no existing file touched.

**Second pass: accept with fixes.** Attacked the loop rather than re-reading it, as promised after
TASK-201. One reachable defect:

**A case that was still waiting aborted instead of pausing again.** When a run reaches a pause and
the case is *already* in the target status — a caregiver who has not replied, an elder who has not
clarified — the loop called `setCaseStatus(awaiting_caregiver → awaiting_caregiver)`. That is not in
the transition table, so it threw, `runCase` caught it, ended the run as `aborted`, and rethrew. The
case would have looked broken rather than patient. Reproduced (`Illegal transition
awaiting_caregiver -> awaiting_caregiver`), fixed by making the pause transition conditional, and
pinned by a test that fails without the guard.

Also removed on that pass: a ternary in `finish` whose branches were identical — the residue of a
distinction I decided against and did not finish deleting.

Checked and found sound: tool budget is charged *before* the call, so a throwing tool cannot be
retried for free; `attempts` yields exactly one initial try plus `maxRetriesPerTask`; a task that
exhausts its retries fails the case rather than looping; an agent that catches its own
`ToolNotAllowedError` still cannot spend budget it was refused, because the check precedes the
increment; and household scope is inherited from `getScopedDb` rather than reimplemented, verified by
a cross-household test.

## 11. Recommended next task

**TASK-203 — the Care Coordinator agent.** It is the first role, it holds an empty tool allowlist so
it cannot act, and it is what turns a goal into the typed plan the runtime already knows how to
execute.
