# TASK-200A report — per-tier pending-action TTL (BLK-008)

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → review

## 1. Result

**Completed and accepted.** BLK-008 is closed.

## 2. Files changed

- `backend/vercel-agent/src/safety.ts` — per-tier TTL, exported `pendingTtlMs`, `expiresAt` on `PreparedResult`
- `backend/vercel-agent/tests/safety.test.ts` — one regression test
- `docs/agent/tasks/TASK-200A-pending-action-ttl.md`, `reports/TASK-200A-report.md` (new)
- `docs/agent/BLOCKERS.md`, `DECISIONS.md`, `MASTER-PLAN.md`

## 3. Behavior changed

A high-risk prepared action now stays confirmable for 24 hours instead of 15 minutes. It therefore
stays visible in `/api/pending-actions` and remains claimable by `takePending` for that period.
Medium-risk actions are unchanged at 15 minutes. Nothing about *who* may confirm changed: the elder
still cannot approve a high-risk action, and every other gate guarantee is untouched.

`PreparedResult` gained `expiresAt`, matching the field the caregiver dashboard already receives on
pending actions (`frontend/src/lib/api.ts:346`).

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** the three consequences of the single TTL were each read in source, not inferred
— the queue filter at `index.ts:353`, the claim refusal at `safety.ts:272`, and the single constant
at the old `safety.ts:218`.

**Inference:** that 24 hours is the right number. It is a judgement about households, not a
measurement. The test asserts ≥ 12 hours rather than exactly 24, so the number can be tuned without
rewriting the test, while the property it defends stays enforced.

## 5. Tests run

```text
npx tsx --test tests/safety.test.ts   →  16 pass, 0 fail
npm test                              →  analytics 101 passed; agent 73 pass / 0 fail; web suites pass
npm run typecheck                     →  clean
```

**The regression was reproduced before it was accepted.** With `high` temporarily set back to
15 minutes, the new test fails with `a caregiver gets 0.25h to respond; that is not a realistic
household`. Restored, it passes. A test that has never been seen to fail is not evidence.

Note on counts: analytics now reports **101 passed**, not the 99 in DEC-005/DEC-013. That is
expected and not an anomaly — TASK-008 split one conflated assertion into two tests across two
providers. The previously flaky test is stable across this run.

## 6. Evidence produced

The assertion itself, in `tests/safety.test.ts`. No generated evidence file: this is a behaviour
guarantee, and the right place for it is an executable one.

## 7. Documentation impact

**This section was wrong when first written, and is corrected here.** It claimed `docs/SAFETY.md`
"does not state a TTL, so nothing there became wrong." It states it twice, and `docs/ARCHITECTURE.md`
a third time. All three were made false by this change and are now fixed:

- `docs/SAFETY.md:62` — "Confirmations expire after 15 minutes" → per-tier, with the reason each tier
  has the window it has.
- `docs/SAFETY.md:268` — "Acceptable for something that expires in 15 minutes" → corrected, and while
  correcting it, a second error surfaced: that paragraph called the in-memory `Map` a *fallback* that
  makes pending confirmations non-durable. It is a cache in front of a write-through store
  (`savePending` writes to `getDb()`, which is the file store when Mongo is absent), so a pending
  approval does survive a restart. That mattered little at 15 minutes and matters a great deal at 24
  hours.
- `docs/ARCHITECTURE.md:171` — same two corrections.

How the error happened: I searched the canonical documents for the *symbol* `PENDING_TTL_MS` and for
the code path, not for the *claim* in prose. "15 minutes" appears as an English phrase in three
places that never name the constant. Grep for the fact, not only for the identifier.

## 8. Known limitations

- `memoryPending` has no eviction, so an unconfirmed high-risk action now holds a map entry for 24
  hours instead of 15 minutes. It is a per-process cache for a single household; the storage backing
  it is the real store. Not worth a sweep.
- A 24-hour window means an approval can be carried out against a request made yesterday. That is the
  intended trade and the reason the window is a day rather than a week.

## 9. Risks introduced

Low. The change widens one number per tier and adds one field to a returned object. The elder path is
untouched, and every existing gate test still passes unchanged.

The one thing worth watching: `expiresAt` is now visible to the model in the tool result. The system
prompt tells it not to read technical strings aloud, and the annotate() description does not mention
the field, so it has no reason to surface it.

## 10. Deviation from DEC-021

DEC-021 said the high-risk TTL should be "configurable and long". It is long; it is **not**
configurable. Recorded as an amendment (DEC-021A) rather than done silently.

The reason: TASK-005G established that this repository holds a declared-equals-readers discipline for
environment variables — 72 declared, 72 read, six dead ones removed. Adding a variable costs a schema
entry, a documentation entry, validation, and a reader, and buys the ability to vary a value that has
no per-deployment reason to differ. A constant with a comment explaining the tier boundary is the
smaller and more honest artefact. YAGNI applies to configuration too.

## 11. Review decision

**Accept.** Read-only pass over the complete diff.

Checked: expiry is still enforced, not removed; the medium tier is byte-for-byte the same window; the
risk table is untouched, so no tool changed tier as a side effect; `pendingTtlMs` fails closed for
`low` by returning 0, and `low` never reaches `prepare()` anyway (`safety.ts:369-372`); the queue
filter and the claim path both read the stored `expiresAt` and needed no change; and the new field on
`PreparedResult` is the same name and shape the frontend already types for pending actions.

The failure path was exercised, not just described.

## 12. Recommended next task

**TASK-200B — resolve the action-state vocabulary drift (BLK-009).** It is the last thing standing
between here and TASK-202, and it must land before case statuses add a fifth vocabulary on top of the
four that already disagree.
