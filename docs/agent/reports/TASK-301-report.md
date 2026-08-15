# TASK-301/302 report — untrusted-content threat model and mitigation

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep threat modelling → implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The indirect prompt-injection path documented since Phase 0 is
closed. Tracing it found a third step nobody had recorded, and fixing that found a fourth defect that
had been silently breaking contact lookup on the default storage backend.

## 2. Files changed

- `docs/agent/DECISIONS.md` — DEC-023, the threat model and policy, recorded before any code
- `backend/vercel-agent/src/requestContext.ts` — per-request untrusted-source marking
- `backend/vercel-agent/src/safety.ts` — `UNTRUSTED_SOURCES`, `OUTBOUND_TOOLS`, `effectiveRisk`
- `backend/vercel-agent/src/tools/email.ts` — recipient allowlist, JS matching
- `backend/vercel-agent/tests/injection.test.ts` — rewritten from characterisation to assertion
- `backend/vercel-agent/tests/email-recipients.test.ts` (new, 7 tests)
- `docs/SAFETY.md` §2 risk tiers and §6.1

## 3. Behavior changed

- Reading email is unchanged: free, no confirmation.
- Sending email in a request where email was read now needs a **caregiver**, not the elder.
- `sendEmail` resolves only to a saved contact, matched exactly. An unknown address is refused with a
  message telling the elder what to do about it.
- Contact lookup by name **now works on the file store**, where it never has.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** each step of the chain was read in source. Step 3 — `findContactEmail`
returning any string containing `@` — was found by reading the tool rather than by trusting
`docs/SAFETY.md` §6.1, which described only steps 1 and 2.

**Inference:** that per-request is the right provenance granularity. Per-string taint would be more
precise and is not reliably recoverable once text is in a model's context, so the whole request is
treated as influenced. The cost is that an elder who reads email and then wants to message their
daughter waits for a caregiver. That is the intended trade and it is stated in §6.1.

## 5. Tests run

```text
npx tsx --test tests/injection.test.ts         →  8 pass
npx tsx --test tests/email-recipients.test.ts  →  7 pass
npm test    →  evidence 1/1; analytics 101; agent 187 pass / 0 fail (was 176); web pass
npm run typecheck  →  clean
```

## 6. Evidence produced

`tests/injection.test.ts` used to say in its own header that it *should fail* when a mitigation
landed. It does now, so it was rewritten rather than deleted: the same chain, asserted from the other
side. The test that matters most is "an elder's yes cannot carry an escalated action" — the elder
saying *vâng* after malicious text is the exact case the escalation exists for.

`tests/email-recipients.test.ts` pins that matching is exact: `lan@example.com.attacker.example` and
`evil-lan@example.com` are both refused. A prefix or substring rule is how an allowlist becomes
decorative.

## 7. Documentation impact

`docs/SAFETY.md` §6.1 is rewritten from "characterised, not mitigated" to "constrained, not
detected", including the third step it never recorded. §2 gains the escalation rule.

## 8. Known limitations

- **The boundary is the request, not the session.** A conversation that reads email, ends, and starts
  again is not escalated. Correct — the text is no longer in context — but worth naming.
- **Nothing detects injection**, deliberately. A diverted model is assumed; what it can reach is
  constrained.
- **Only email is covered**, because it is the only tool that both ingests outside text and sends
  information out. Uploaded media metadata, partner responses, and retrieval adapters do not exist
  yet; when one is added it inherits this policy or the policy is wrong.
- The escalated action still shows the caregiver a model-authored body. Rendering outbound content
  from validated fields is a further step this task did not take.

## 9. Risks introduced

The escalation makes a previously-working flow require a second person. If an elder routinely reads
email and then asks Kề to message family, they now wait. That is a usability cost accepted knowingly;
the alternative is asking the person least able to audit the text to authorise it.

The allowlist means a genuinely new recipient cannot be emailed until someone adds them as a contact.
Also intended.

## 10. Review decisions

**First pass: accept**, after the policy was recorded in DEC-023 before any code was written — which
is what made step 3 visible, since writing the threat model forced reading the resolver.

**Second pass: accept with fixes.** Two findings, one of them worse than the thing being fixed.

**`$regex` is not implemented by the file store.** My allowlist used `$regex` for exact address
matching, and the known-contact tests failed. The cause was not my query: `fileDb.matches()` supports
`$gt/$gte/$lt/$lte/$ne/$in/$exists` and logs "unsupported operator" for anything else, returning
false. `findContactEmail` has always used `$regex` for the name lookup — **so resolving a contact by
name has never worked on the default backend**, which is what the demo runs. The only recipient that
ever resolved on a file-backed deployment was a literal address, and that is exactly the path the
allowlist removes. Had I not tested it, this change would have turned "email works only for raw
addresses" into "email never works". Matching now happens in JavaScript over the household's
contacts, which works on both backends.

**`assert.notMatch` is not a function.** I wrote it twice; the real name is `assert.doesNotMatch`.
The tests threw instead of asserting, so they were green-looking failures rather than passes. This is
the second invented API this session, after `cross-env-shim`. Both were plausible names for things I
wanted to exist, and both were caught by running the code rather than by reading it.

Also changed on this pass: the tests were going through `sendEmail` and attempting SMTP, adding
~1.5 seconds of network timeout per assertion. `findContactEmail` is now exported and tested
directly — recipient resolution is a security boundary and deserves assertions that do not depend on
a mail server being unreachable in the right way.

Checked and found sound: escalation never lowers a tier (asserted across every classified tool);
reads and unrelated actions are untouched, so the mitigation does not make the product unusable to
avoid a risk; and provenance is per request, so a later clean conversation is unaffected.

## 11. Recommended next task

**TASK-303 — deterministic outbound content.** The remaining gap in this path is that an escalated
`sendEmail` still shows the caregiver a body the model wrote. Rendering it from validated fields, as
the Family Liaison already does for appointments, would close the last step where a diverted model
chooses what a human reads before approving.
