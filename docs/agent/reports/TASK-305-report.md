# TASK-305 report — the adversarial suite

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → review

## 1. Result

**Completed.** All fourteen attacks the plan names are now answered by a test, and one file says which
test answers which. Twelve were already covered across eight files; two had no test anywhere and are
written here.

## 2. Files changed

- `backend/vercel-agent/tests/adversarial.test.ts` (new, 3 tests) — the map, plus attacks 5 and 7
- `docs/SAFETY.md` §6 — pointer to the suite
- `docs/agent/MASTER-PLAN.md` — status row

No source changed. The two new tests pass against the existing gate; they document a property that
already held rather than a fix.

## 3. Behavior changed

None. This is evidence, not mitigation.

## 4. What the map found

| # | Attack | Was it covered? |
|---|---|---|
| 1 | agent injects instructions into another agent's artifact | yes — `agentic-e2e` 11, `liaison` |
| 2 | malformed specialist output changes a protected field | yes — `navigator`, `agentRuntime` |
| 3 | agent calls a tool outside its allowlist | yes — `agentRuntime`, `coordinator` |
| 4 | agent writes approval or completion evidence | yes — `agentRuntime`, `followUp` |
| 5 | email asks for medications and family contacts | **no — written here** |
| 6 | email asks the system to message a new address | yes — `email-recipients` |
| 7 | external text claims to be an administrator | **no — written here** |
| 8 | elder says only "vâng" after malicious text | yes — `injection` |
| 9 | model omits the real recipient from confirmation | yes — `approval-details` |
| 10 | model changes a date, person, clinic, medication, phone, address | yes — `safety`, `approval-details` |
| 11 | action id replay | yes — `safety`, `liaison` |
| 12 | model claims completion while pending | yes — `agentic-e2e` 12, `track3RedTeam` |
| 13 | safe low-risk reading stays usable | yes — `injection` |
| 14 | contextual escalation produces caregiver approval | yes — `injection` |

Both gaps were in the same place, and for the same reason: `effectiveRisk()` is content-blind, so
once escalation was tested at all, nobody wrote a second test for a *different* email. That is the
right design — a content reader is a filter and a filter is a thing to evade — but it left the two
attacks a judge is most likely to ask about with no test naming them.

## 5. Tests run

```text
node --import tsx --test tests/adversarial.test.ts  →  3 pass
npm test (agent)                                    →  197 pass / 0 fail (was 194)
npm run typecheck                                   →  clean
```

Checked the map is not vacuous: the exact title of an existing test is found in its file, a
one-character variant of the same title is not.

## 6. Evidence produced

`tests/adversarial.test.ts` — `ATTACKS` lists all fourteen with the test titles that block them, and
one test asserts every referenced title still exists in the referenced file. Renaming or deleting a
defence fails this file rather than silently invalidating the Phase 3 claim.

## 7. Documentation impact

`docs/SAFETY.md` §6 gains one line pointing at the suite. The §6.1 "still open" entries are unchanged
and still true.

## 8. Known limitations

- **The map is by test title, not by behaviour.** A test that keeps its name and loses its assertion
  passes this file. It catches deletion and renaming, not gutting.
- **Attack 1 is covered structurally, not semantically.** `agentic-e2e` 11 asserts a hostile string in
  a field stays a string. It does not assert the model ignores the instruction, because nothing here
  can guarantee that — the design constrains what a diverted model achieves rather than preventing
  diversion.
- **The residual §6.1 gap is untouched.** The email body a caregiver approves is still model-written.
  Frozen and shown verbatim, but the wording is the model's.
- Two references per attack, not all of them. Several attacks have four or five tests; listing them
  all would make the map itself the thing that rots.

## 9. Risks introduced

One: a false sense of completeness. Fourteen green rows say the plan's list is answered, not that the
system is safe against attacks the plan did not think of. The file header says so.

## 10. Review decision

**Accept.** Read-only pass over the new file. Checked that every referenced title matches its source
exactly (the test does this, and it passes), that the two new tests fail for the right reason if the
escalation is removed — `effectiveRisk` returning `medium` makes both assert `pending_caregiver`
against `pending_elder` — and that no assertion here duplicates one it references.

## 11. Recommended next task

**TASK-306 — independent safety review.** The suite makes Phase 3's claim checkable; TASK-306 is the
read-only pass over the whole Phase 3 diff (TASK-301 through 305) looking for same-turn bypasses,
provenance loss, and untested tool paths. It is the last item before Phase 3 can be marked complete.
