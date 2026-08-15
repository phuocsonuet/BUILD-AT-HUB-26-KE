# TASK-205 report — the Family Liaison and the approval event

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** A validated appointment request now becomes a deterministic
caregiver review packet, a caregiver-gated pending action, and — on a real caregiver decision — a
resumed case. The second pass added an enforcement the first pass had only recorded.

## 2. Files changed

- `backend/vercel-agent/src/agents/liaison.ts` (new) — review packet, fingerprint, the agent,
  `resolveApproval`
- `backend/vercel-agent/src/agents/tools.ts` (new) — the bridge from an agent to `allTools`
- `backend/vercel-agent/tests/liaison.test.ts` (new, 17 tests)
- `docs/agent/tasks/TASK-205-family-liaison.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

Still no route. Internally the flagship path now runs end to end up to the caregiver gate:
utterance → case → plan → validated artifact → review packet → pending action → caregiver decision →
`approved` or `rejected`.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** `bookAppointment` is classified `high` in `RISK`, so `withSafety` records a
pending action and returns `pending_caregiver` without executing — read in `safety.ts`, and the
liaison refuses to continue if it gets anything else back. `confirmAction` rejects a non-caregiver
role for a high-risk action, which is what makes the elder-said-yes test pass.

**Inference:**

- That `purposeText`, `date`, `time`, `clinic`, and `contactName` are the fields consent attaches to.
  Transport is deliberately outside the fingerprint: nobody's consent hinges on whether they take a
  taxi.
- The Vietnamese packet wording. Template-built and deterministic, but unreviewed — MR-002 is
  deferred, and none of it may be described as reviewed.

## 5. Tests run

```text
npx tsx --test tests/liaison.test.ts   →  17 pass
npm test    →  evidence 1/1; analytics 101; agent 141 pass / 0 fail (was 124); web pass
npm run typecheck / npx tsc --noEmit   →  clean
```

The suite sets `DEMO_MODE=false` so it exercises the real gate path rather than the demo
short-circuit. `node --test` runs each file in its own process, so that does not leak.

Every case the governing plan names for this role has a test: silence, a generic elder "yes", a
replayed approval, a stale approval, and changed protected fields.

## 6. Evidence produced

The four that matter, each an assertion:

- **Silence is not approval.** `resolveApproval` returns `still_pending` and the case does not move.
- **An elder saying yes is not a caregiver saying yes.** The elder tapping confirm returns
  `pending_caregiver`; the case stays awaiting.
- **A replayed approval happens once.** Three calls, one `approval_resolved` event, one transition.
- **No model writes what a caregiver reads.** Asserted mechanically: the liaison source contains no
  `generateObject`, `generateText`, or `getModel`.

## 7. Documentation impact

None yet — deferred to TASK-207 with the rest of the runtime.

## 8. Known limitations

- **`startTimeUtc` receives the elder's requested time as stated, not a UTC timestamp.** The
  navigator produces "thứ Sáu" and "8 giờ sáng"; there is no date resolver, and inventing one would
  be guessing at an older person's appointment. The parameter name is pre-existing and now
  misleading. Worth a rename in a bounded cleanup; not done here because it touches
  `appointments.test.ts` and is outside this task.
- **In demo mode the approval still resolves to `approved`,** because `confirmAction` short-circuits
  and logs `completed` with `demo: true`. That is correct — the caregiver did approve — and DEC-019A
  governs what TASK-206 may do with it: `handed_off`, labelled demo, never further.
- The packet wording is unreviewed.

## 9. Risks introduced

The liaison is the first agent that reaches the safety gate, so it is the first place a mistake could
produce a real pending action. It is constrained hard: one allowlisted tool, and a hard stop if that
tool returns anything other than `pending_caregiver`.

`resolveApproval` is the higher-risk surface, because it is what a route will call. It re-reads the
action log rather than trusting its caller, records evidence as `human` rather than `agent`, and is
idempotent on a deterministic event id.

## 10. Review decisions

**First pass: accept.** Scope held; two new files, no existing source modified.

**Second pass: accept with fixes.**

**The fingerprint was recorded but never enforced.** The first pass built a fingerprint of the fields
a caregiver agreed to, wrote it into the approval evidence, and tested that it changes when a
protected field changes — and then nothing compared it to anything. It was audit decoration.
`resolveApproval` now recomputes it from the case's current artifact and returns `superseded` without
transitioning if they differ, so a case cannot advance on an approval that no longer describes it.
Nothing unsafe could have happened either way — the gate executes the stored arguments, not current
state — but the case would have moved to `approved` carrying values the caregiver never saw.

**One test was wrong, and the product was right.** The expiry test aged the stored `pending_actions`
row and expected the confirmation to fail. It did not: `safety.ts` keeps an in-process `Map` in front
of the store, and that copy still held the original window. The product enforces expiry correctly —
`takePending` checks it — but only the durable record can be aged from outside. Rewritten to insert a
record that exists only in the store, which is exactly the state a restarted process finds. That is
also the case that matters now the high-risk window is 24 hours.

Checked and found sound: a case with no validated artifact never reaches a caregiver; an unknown
action id cannot move a case; an agent cannot write `approval_resolved` or set `approved`, asserted
directly; and a rejection is recorded as `rejected`, not as a failure.

## 11. Recommended next task

**TASK-206 — the Follow-up/Status agent and one honest handoff.** It is the last of the four roles
and the one that has to hold the line the whole design is built around: `approved` is not
`handed_off`, and `handed_off` is not `booked`.
