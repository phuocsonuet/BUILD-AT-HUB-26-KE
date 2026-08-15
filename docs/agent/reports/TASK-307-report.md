# TASK-307 report — show the caregiver the decision, and close the allowlist

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification
**Closes:** TASK-306 findings F1, F2, F3

## 1. Result

**Completed.** The three findings that kept Phase 3 open are fixed. F4 and F5 were recorded, not
fixed — see §8.

## 2. Files changed

- `frontend/src/lib/api.ts` — `summary` and `influencedBy` declared on `PendingAction`
- `frontend/src/components/dashboard/LiveFeed.tsx` — `SUMMARY_LABELS`, the resolved-values list, the
  influenced-request warning
- `backend/vercel-agent/src/safety.ts` — `TRUST_EXTENDING_TOOLS`, `escalatesAfterUntrustedRead()`
- `backend/vercel-agent/src/tools/email.ts` — name resolution must identify one person
- `backend/vercel-agent/tests/injection.test.ts` (+1 test), `tests/email-recipients.test.ts` (+1),
  `tests/adversarial.test.ts` (attack 6 gains the new reference)
- `docs/SAFETY.md` §6.1 and §6.7

## 3. Behavior changed

**The caregiver approval card now shows the decision.** Every field of the frozen `summary` renders
under a Vietnamese label — *Gửi cho*, *Địa chỉ email*, *Tiêu đề*, *Nội dung* — with unmapped keys
shown under their own name rather than dropped, the same rule `TOOL_LABELS` already used. When
`influencedBy` is present the card says the request was prepared after Kề read an email from outside
the family, and to read the content and address before agreeing.

**Contact writes escalate on an influenced request.** `addEmergencyContact` and
`updateEmergencyContact` join a new `TRUST_EXTENDING_TOOLS` set. `effectiveRisk()` now escalates a
tool that either carries information out *or* widens who counts as inside. Ordinary use is untouched:
adding a relative's number in a conversation that read no outside text is still medium.

**A contact name must identify one person.** An exact name wins outright; otherwise the partial match
has to be unique. Two candidates return `null`, which the tool already turns into *"Kề only emails
people saved as contacts"*.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** the server sends `summary` and `influencedBy` — `prepare()` writes both to the
pending record and `/api/pending-actions` returns the record through `toJson`. So F1 was a client
omission and nothing on the backend needed changing. Confirmed by reading both ends.

**Inference:** that escalating contact writes will not annoy anyone. A household adds contacts rarely
and almost never while reading email. If that proves wrong the cost is one caregiver tap, which is
the cheaper error.

## 5. Tests run

```text
npm test (agent)      →  199 pass / 0 fail (was 197)
npm test (root)       →  evidence, analytics, agent, frontend checks all pass
npx tsc --noEmit      →  clean (frontend and agent)
npm run build (web)   →  clean, 8 routes
```

New tests:

- *"changing who Kề may write to also needs a caregiver once outside text has been read"* — asserts
  medium before the read, high after, and that a prepared `updateEmergencyContact` lands
  `pending_caregiver`.
- *"a name that matches two contacts is a refusal, not a guess"* — two similar names in a separate
  household; the partial match refuses, the exact name still resolves.

`tests/adversarial.test.ts` attack 6 now references the escalation test, because redirecting an
existing contact is how "message a new address" actually looks.

## 6. Evidence produced

The two tests above fail against the previous code: `effectiveRisk("updateEmergencyContact")` was
`medium` after an untrusted read, and `findContactEmail("Lan")` returned the first of two matches.

## 7. Documentation impact

`SAFETY.md` §6.7 is rewritten from "found, unfixed" to what was wrong and what closed it. §6.1 gains
the caregiver-sees-it bullet and the contact-write clause. The honest record that §6.1 read
"mitigated" for a day while its human check was not reaching anyone stays in §6.7 — it is the more
useful half of the entry.

## 8. Known limitations

- **F4 and F5 are not fixed.** `markUntrustedSource` still returns silently with no request context
  (low; the DB layer throws before anything can exploit it), and read/act separation from the plan's
  §17 TASK-303 remains unimplemented — now recorded in `MASTER-PLAN.md` rather than fixed.
- **The body is still model-written.** Unchanged, and unchangeable without removing the feature. What
  changed is that a caregiver can now actually read it.
- **Only `sendEmail` has a summariser.** The other six gated tools show a tool label and nothing else,
  exactly as before. `requestRefill`, `bookAppointment`, and `markBillPaid` all resolve arguments at
  execution and would benefit from the same treatment; the card renders whatever a summariser
  produces, so each is now a one-function change.
- **The influenced-request warning is a sentence, not a design.** No icon, no colour beyond the card's
  existing attention tone. Sufficient, and it does not introduce an untested colour pair.

## 9. Risks introduced

The card can now display attacker-influenced text — the body of a message a diverted model composed
— inside the caregiver dashboard. It is rendered as text content in a `<dd>`, never as markup, and
that is the point: the caregiver has to see it to judge it. React escapes it; there is no
`dangerouslySetInnerHTML` anywhere in the component.

## 10. Review decision

**Accept.** Verified the escalation and the ambiguity refusal by test, the render path by build and
by reading the component, and confirmed the other six gated tools are unaffected by the card change
(`action.summary` is absent for them, so the list does not render).

## 11. Recommended next task

**Phase 3 closes here.** Next is Phase 4 — freeze the evaluation protocol (plan TASK-401) before
generating any further measurements, so the agentic and voice numbers in the judge pack have a
protocol version behind them rather than a date.
