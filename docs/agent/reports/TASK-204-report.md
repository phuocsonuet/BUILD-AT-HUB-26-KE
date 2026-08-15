# TASK-204 report — the Appointment Navigator

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The navigator collects and validates appointment-support fields,
asks rather than guesses when they conflict or are missing, and sends an urgent concern to a person
instead of turning it into a Friday appointment.

## 2. Files changed

- `backend/vercel-agent/src/agents/navigator.ts` (new)
- `backend/vercel-agent/src/agents/contracts.ts` — `redirected` status, `redirected_to_human` reason
- `backend/vercel-agent/src/agents/runtime.ts` — redirect handling
- `backend/vercel-agent/tests/navigator.test.ts` (new, 18 tests)
- `docs/agent/tasks/TASK-204-appointment-navigator.md`, this report, `DECISIONS.md`, `MASTER-PLAN.md`

## 3. Behavior changed

Nothing user-facing — still no route. Internally, a case can now go from an utterance to a validated
appointment-request artifact, or stop with one specific question.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** `validateProtectedToolArguments` is exported from `safety.ts` and takes the
transcript evidence from the request context; reused rather than reimplemented. The urgent phrases
are the exact strings already in `agent.ts`'s system prompt, checked by reading it.

**Inference, and the weakest part of this task:**

- **The urgent phrase list.** Six substrings matched case-insensitively against Vietnamese text. It
  is crude, it is unreviewed — MR-002 is deferred — and it must not be described as clinical triage.
  It fails safe: a false match costs one unnecessary "please ring your family"; a miss costs a chest
  pain complaint becoming an appointment. Given that asymmetry, matching loosely is the right error.
- That `date` and `clinic` are the only required fields, and time, transport, and contact are
  optional. Interrogating an older person for optional detail is its own harm.
- The extractor prompt is untested against a real model.

## 5. Tests run

```text
npx tsx --test tests/navigator.test.ts   →  18 pass
npm test    →  evidence 1/1; analytics 101; agent 124 pass / 0 fail (was 106); web pass
npm run typecheck / npx tsc --noEmit     →  clean
```

Every plan-mandated case for this role has a test: ambiguous relative date, missing clinic,
conflicting time, ASR-repaired protected field, and a request redirected to urgent human help.

## 6. Evidence produced

The design decision worth naming: **the model returns candidate arrays, not values.** Whether a field
is known, missing, or conflicting is decided by counting distinct candidates in code — not by asking
the model how confident it feels. An utterance containing both "thứ Sáu" and "ngày mai" produces two
candidates and gets a question. The model cannot quietly pick one, because it is never asked to.

Also asserted: the artifact carries `booked: false` and no path in this agent can change it, and the
urgent redirect fires *before* the model is called, so it still works when the provider is down.

## 7. Documentation impact

None yet — deferred to TASK-207 with the rest of the runtime.

`docs/SAFETY.md` will need the urgent-redirect rule when the runtime becomes reachable, stated as
what it is: a keyword redirect, not triage.

## 8. Known limitations

- **A conflict in an optional field still blocks.** Two candidate transport values produce a
  question. Defensible — the elder said two different things about their own trip — but it means an
  otherwise complete request can pause on something that was never required.
- **The protected-transcript check only fires inside the elder's request.** A resumed background run
  has no transcript evidence, so it passes. The real defence belongs one layer up: the route that
  calls `openCase` must not open a case from an unconfirmed repaired transcript. Recorded as a
  constraint on TASK-207, not solved here.
- The phrase list is Vietnamese-only, matching the current market.

## 9. Risks introduced

One contract change: `redirected` as an agent status. It widens the state space, and the widening is
deliberate — see the review below. Everything else is additive.

The urgent list is the highest-risk judgement in the task. It is unreviewed wording on a
safety-adjacent path, and it is flagged as such in the report, the code comment, and the blocker log
rather than quietly shipped.

## 10. Review decisions

**First pass: accept.** Scope held.

**Second pass: accept with fixes.** One integration defect, and it would have broken every real case.

**A coordinator-planned step need not carry the elder's words.** The navigator read
`task.input.goal`, but the coordinator's plan steps carry whatever `input` the *model* chose — which
may be `{}`. Every planned case would have failed at the navigator with `invalid_plan`, and the two
agents pass their own suites in isolation, so nothing caught it until the second pass ran them
together.

The safety consequence is the worse half: the urgent check would have been reading a model's summary
of the request rather than what the elder actually said. Fixed by falling back to the case's
`goal_text`, which is stored verbatim. Both new tests fail without the fallback — verified by
removing it.

**One contract change, made deliberately rather than worked around.** An urgent concern is not a
failure. Modelling it as one meant it would be retried twice and then recorded as `failed` — the
system trying again to book an appointment for someone describing chest pain, then giving up and
calling that an error. `redirected` maps to a cancelled task and a cancelled case with reason
`redirected_to_human`, is never retried, and is recorded in `DECISIONS.md` as DEC-017B rather than
slipped in.

Checked and found sound: the deterministic phrase check precedes the model call, so it survives a
provider outage; the model's own `urgentConcern` flag is honoured on top of it, so the two are
belt-and-braces rather than alternatives; a conflicting field resolves to `value: null`, so no code
path can read a value out of a contradiction; and clarification questions come from fixed templates,
so the model never writes what the elder reads.

## 11. Recommended next task

**TASK-205 — the Family Liaison and the approval event.** It is the first agent that prepares a
caregiver-gated action, so it is where the artifact this task produces meets the safety gate, and
where `awaiting_caregiver` stops being a status set by a stub.
