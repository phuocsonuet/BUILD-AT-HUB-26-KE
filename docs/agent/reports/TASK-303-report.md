# TASK-303 report — approval binds to resolved values

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep implementation → verification → two review passes

## 1. Result

**Completed and accepted.** A person now approves what will happen rather than a description of it.
The task was scoped as "deterministic outbound content"; tracing it found a sharper problem than the
one named, and the fix addresses that instead.

## 2. Files changed

- `backend/vercel-agent/src/safety.ts` — optional `summarize()` on a tool, resolved and frozen at
  preparation, verified before execution; `influencedBy` provenance on the pending action
- `backend/vercel-agent/src/tools/email.ts` — `summarizeSendEmail`
- `backend/vercel-agent/tests/approval-details.test.ts` (new, 7 tests)
- `docs/SAFETY.md` §6.1

## 3. Behavior changed

- A prepared `sendEmail` now carries the **resolved** recipient name and address, plus the message
  body verbatim.
- An unresolvable recipient fails at preparation, so nobody is asked to approve something that would
  fail afterwards.
- If the resolution changes between approval and execution, the action fails with
  `approved_details_changed` and nothing is sent.
- A prepared action records which untrusted sources were read before it.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** `prepare()` stored raw arguments and `confirmAction` passed those same arguments
to `execute`, where `findContactEmail` ran. Read in source. So the recipient of an approved email was
genuinely decided after approval.

**Inference:** that freezing the resolution and refusing on drift is better than re-resolving
silently. Refusing costs the elder a repeat; re-resolving costs them a message sent somewhere they
did not agree to. The asymmetry decides it.

## 5. Tests run

```text
npx tsx --test tests/approval-details.test.ts  →  7 pass
npm test    →  evidence 1/1; analytics 101; agent 194 pass / 0 fail (was 187); web pass
npm run typecheck / validate:evidence          →  clean / PASS
```

## 6. Evidence produced

The test that names the problem: *"if the resolution changes after approval, nothing is sent"*. A
contact is edited between preparing and confirming, and the message does not go to the new address.
Before this task it would have.

Also asserted: a tool with no summariser is entirely unaffected, so the guard did not quietly change
the behaviour of the seven other gated tools.

## 7. Documentation impact

`docs/SAFETY.md` §6.1 gains the binding rule and an honest "still open" entry: the email **body** is
still model-written. It is frozen and shown verbatim, so what a caregiver reads is what goes out, but
the wording is the model's.

## 8. Known limitations

- **The body is not deterministic and will not be.** Templating arbitrary personal messages would
  remove the feature rather than secure it. The mitigation is that escalation puts a second person in
  front of it.
- Only `sendEmail` implements a summariser. `requestRide`, `requestRefill`, `markBillPaid`, and
  `bookAppointment` all take arguments that resolve to something at execution time and would benefit
  from the same treatment. Not done here — one tool, one task, and the mechanism is now available.
- The comparison is `JSON.stringify` equality, which is key-order sensitive. Fine for summaries built
  by one function; it would be fragile if two code paths built the same summary.

## 9. Risks introduced

An approved action can now fail at execution time for a new reason. That is the intended behaviour
and it is visible — `approved_details_changed`, with a notice telling the person to ask again — but
it is a new failure mode on a path that previously always proceeded.

## 10. Review decisions

**First pass: accept.**

**Second pass: accept.** No defects found. The pass focused on whether the guard could be too strict
and break ordinary use: a tool without a summariser skips it entirely (asserted), the summary is
recomputed from the same stored arguments so a stable directory always matches, and nothing in the
appointment or medication paths supplies a summariser, so Phase 2's flows are untouched — confirmed
by the full suite rather than by reading.

One thing worth recording rather than fixing: the task was named "deterministic outbound content",
and I did not make the content deterministic. Reading the code showed the more serious problem was
not that the model writes the body — a caregiver reads it — but that the *recipient* was resolved
after approval, which no amount of reading protects against. I fixed the thing that was actually
wrong and left the named goal explicitly unmet in §6.1, rather than doing the named work and
reporting the path as closed.

## 11. Recommended next task

**TASK-305 — the adversarial suite.** The plan lists fourteen cases; the injection, allowlist, and
approval-binding tests now cover several. Consolidating them into one suite that names each attack
would make the Phase 3 claim checkable in one place, and would show which of the fourteen are still
uncovered.
