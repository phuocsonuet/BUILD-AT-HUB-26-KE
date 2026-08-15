# TASK-209 report — care-case deletion (BLK-010), and an action-id defect found on the way

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** BLK-010 is closed: `DELETE /api/cases` erases the household's
care-case data, verbatim words included.

Verifying it uncovered a separate, more serious defect that had been dismissed as flaky tests:
**roughly one prepared action in thirty-two got an id that the status endpoint refused to look up.**

## 2. Files changed

- `backend/vercel-agent/src/agents/store.ts` — `deleteCareCaseData`, `DeletionReceipt`
- `backend/vercel-agent/src/agents/index.ts`, `src/index.ts` — `DELETE /api/cases`, caregiver-only
- `backend/vercel-agent/src/safety.ts` — `newActionId` now emits hex
- `backend/vercel-agent/src/actionStatus.ts` — `ACTION_ID_PATTERN` exported
- `backend/vercel-agent/tests/cases-http.test.ts`, `tests/safety.test.ts`
- `docs/PRIVACY.md` §6 and §8.9, `docs/ARCHITECTURE.md`, `docs/agent/DECISIONS.md` (DEC-016C),
  `BLOCKERS.md`
- `docs/agent/tasks/TASK-209-care-case-deletion.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

A caregiver can erase the household's `care_cases`, `agent_runs`, `agent_tasks`, and `agent_events`
and receives a per-collection receipt. The household can open new cases immediately afterwards.

Action ids are now twelve uppercase hex characters instead of eight base64url. Same 48 bits of
entropy.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** the deletion scope covers the only agent-service field holding elder speech —
checked against the store, not assumed. `action_log` records state and actors and deliberately not
speech, so leaving it out loses nothing personal.

**Inference:** that caregiver-only is the right access rule. It matches the existing
`/privacy/delete`, and I did not want the person who wrote the route to also decide who may erase
whose words. Flagged in PRIVACY §8.9 as an open product question rather than settled.

## 5. Tests run

```text
npx tsx --test tests/cases-http.test.ts   →  10 pass
npm test    →  evidence 1/1; analytics 101; agent 176 pass / 0 fail (was 173); web pass
npm run typecheck / validate:evidence     →  clean / PASS
npm run evidence:agentic                  →  regenerated
```

**Six consecutive full agent runs, all green.** Before the action-id fix, roughly one run in three
failed — sequentially as well as in parallel.

## 6. Evidence produced

The deletion test asserts what a receipt is for: the elder's words are present before, the case is a
404 after, the receipt says how much went, and the household still works. Nothing here is a soft
delete.

The action-id test generates ten thousand ids and asserts every one matches the pattern the status
endpoint enforces. At the old rate the chance of that passing by luck is nil.

## 7. Documentation impact

`docs/PRIVACY.md` §6 now shows **two** deletion calls on two services and states that neither covers
the other — there is no single "delete everything" button and no document may imply one. §8.9 states
the remaining scope honestly and records the open question about elder-initiated deletion.
`docs/ARCHITECTURE.md` gains the route and loses the "no deletion path reaches it" claim.

## 8. Known limitations

- **Four collections, not fifteen.** The eleven older agent collections still have no deletion path.
  That is B1 backlog, it predates this run, and none of them stores speech.
- **Two separate calls.** Nothing in the product calls both.
- **No UI.** A caregiver needs an API client.
- **The elder cannot do it themselves.** Deliberate, and unresolved rather than decided.
- The unidentified single analytics failure from TASK-208 remains unexplained. It is a different
  suite (Python) and is not this defect.

## 9. Risks introduced

A destructive route. Mitigations: caregiver session required, household scoping applied by the same
proxy every other query uses (a caller cannot name another household), and a receipt returned so the
effect is visible rather than silent. There is no confirmation step and no undo — deletion is
deletion, which is the point, but it means a mis-click costs a household its care history.

## 10. Review decisions

**First pass: accept.** Scope held to the four collections.

**Second pass: accept with fixes.** The pass consisted of running the suite repeatedly rather than
re-reading the diff, and that is what found the real defect.

**`newActionId` produced ids the status endpoint rejects, about 3% of the time.** The generator was
`randomBytes(6).toString("base64url").toUpperCase()`; `ACTION_ID_PATTERN` is
`/^[A-Z0-9][A-Z0-9_-]{5,63}$/`. Base64url indices 62 and 63 are `-` and `_`, so one id in
thirty-two began with a character the pattern refuses as the first character. `getActionStatus` threw
`InvalidActionIdError`, and the route answers 400.

In production that is an elder or caregiver asking what happened to a prepared action and being told
"Invalid action id." for one action in thirty-two. It has been latent since the generator and the
pattern were written; nothing polled status often enough to make it visible until `resolveApproval`
started calling `getActionStatus` on every approval.

**I nearly filed it as flake.** It first appeared as "analytics 1 failed, 100 passed" (a different
suite — still unexplained), then as different agent tests failing on different runs. The temptation
to call that environmental was strong, and the thing that broke it open was refusing to: running the
suite in a loop until it failed, capturing the message instead of re-running, and reading the
alphabet rather than the stack trace. Fixed to hex — same entropy, always conforming, and easier to
read aloud in Vietnamese since there is no case distinction to convey.

Checked and found sound: deletion is scoped by `getScopedDb()` so a caller cannot reach another
household; the in-process run-claim set is cleared so a deleted household is not left unable to start
a case; and the receipt counts are taken before the delete, so they describe what actually went.

## 11. Recommended next task

**Phase 3 — untrusted-content and inter-agent safety.** It owns `docs/SAFETY.md` §6.1, the only
release-blocking weakness left that Phase 2 did not touch.
