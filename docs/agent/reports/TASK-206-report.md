# TASK-206 report — the Follow-up/Status agent and one honest handoff

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The fourth and last runtime role. The flagship path now runs end
to end and stops exactly where the evidence stops. The second pass found a crash on a path a real
family would hit within a day.

## 2. Files changed

- `backend/vercel-agent/src/agents/followUp.ts` (new) — the agent, the two human-only records,
  stale-case surfacing
- `backend/vercel-agent/src/agents/runtime.ts` — a failing task may no longer illegally fail a case
- `backend/vercel-agent/tests/followUp.test.ts` (new, 11 tests)
- `docs/agent/tasks/TASK-206-follow-up.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

The full path exists internally: utterance → case → plan → validated artifact → caregiver packet →
pending action → caregiver decision → `handed_off`. It goes no further without a person recording
that something happened. Still no HTTP route.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** after a caregiver confirms, `confirmAction` has already executed
`bookAppointment` — so the "handoff" is a record that the request left Kề, not a second send. Read in
`safety.ts`. `getActionStatus` returning `completed` means the tool ran, which for this tool means a
manual-contact request was recorded with `booked: false`.

**Inference:**

- The stale thresholds: 24 hours for a family member, 3 days for a clinic. Chosen from what those two
  waits mean, not measured. A clinic that has not replied by tomorrow is normal; a family member who
  has not is worth surfacing.
- That `provider_acknowledged` needs a caregiver to record it by hand. There is no inbound adapter,
  and DEC-008 says there is no integration to build one against.

## 5. Tests run

```text
npx tsx --test tests/followUp.test.ts   →  11 pass
npm test    →  evidence 1/1; analytics 101; agent 152 pass / 0 fail (was 141); web pass
npm run typecheck / npx tsc --noEmit    →  clean
```

## 6. Evidence produced

The three assertions this whole project rests on:

- **An approved case becomes `handed_off`, never `completed`.** The action's `completed` state means
  the tool ran; the case says only that the request left.
- **The agent cannot advance past `handed_off` however many times it runs.** Run three times, the
  case sits still and no acknowledgement appears.
- **A case cannot complete without having been acknowledged,** and both records are written by
  `human`, asserted on the stored event.

Plus: nothing is sent for a case no caregiver approved, and the agent holds no tools and calls no
model — both asserted mechanically.

## 7. Documentation impact

Now material. `docs/SAFETY.md` and `docs/ARCHITECTURE.md` both describe an appointment flow that ends
at the safety gate; the case lifecycle is new and user-visible once TASK-207 lands. Deferred to
TASK-207 so the documents are written against something reachable.

## 8. Known limitations

- **The handoff channel is whatever `CLINIC_CONTACT_*` configures, or nothing.** When nothing is
  configured the tool says so and the case still moves to `handed_off` — the request did leave Kề,
  to the family. That is honest but thin, and it is the "human concierge" option the governing plan
  allows rather than an integration.
- **`provider_acknowledged` has no inbound path.** A caregiver records it by hand. Until a route
  exists (TASK-207), nothing can.
- **`staleCases` is a query, not a notifier.** Nothing calls it yet.
- In demo mode the case still reaches `handed_off`, labelled demo on every event, and stops there —
  DEC-019A.

## 9. Risks introduced

Low in code, high in claim. This is the file that decides what Kề says happened, so the risk is that
a later change quietly relaxes one of the three assertions above. They are pinned by tests that read
stored state rather than return values, which is the harder thing to fake accidentally.

## 10. Review decisions

**First pass: accept.**

**Second pass: accept with fixes.** One defect, reachable within a day of real use, in two layers.

**A follow-up on a case still awaiting a caregiver crashed the run.** The agent returned a failure
when the case was not yet `approved`. The runtime retried it twice, then tried to resolve the
exhausted retries by setting the case to `failed` — except `awaiting_caregiver → failed` is not in
the transition table. `setCaseStatus` threw, the exception escaped the loop, `runCase` aborted the
run and rethrew. A family member who simply had not answered yet would have produced a crashed run.

Fixed in both places, because either alone leaves a sharp edge:

- The agent now waits rather than failing when the case is at a human gate. Nothing is wrong; there
  is just nothing to do yet.
- The runtime only fails a case when the lifecycle permits it. Any task failing on a case parked at a
  gate had the same problem, not just this one — `needs_clarification` and `awaiting_caregiver` are
  both non-failable, so this was a general robustness hole that happened to surface here.

This is the third defect of the same shape across TASK-202, 204, and 206: code that assumed a
transition was always legal. The transition table fails closed, which is right, and every caller
therefore has to ask before moving. `tryTransition` now exists for exactly that.

**One test was wrong, not the product.** The stale-case test asserted a global count of one, and
earlier tests in the same file leave their own cases parked at gates — which is what the real store
looks like too. Scoped to the case under test.

Checked and found sound: `recordProviderAcknowledgement` refuses unless the case is `handed_off`;
`recordCompletion` refuses unless acknowledged; both write `human` events on deterministic ids, so a
retry cannot double-record; and an agent attempting either is refused by `setCaseStatus` and
`recordEvent` independently.

## 11. Recommended next task

**TASK-207 — the agent-run timeline and the routes that reach it.** All four roles exist and nothing
can call them. That task also carries the constraint recorded in TASK-204: the route opening a case
must not do so from an unconfirmed repaired transcript.
