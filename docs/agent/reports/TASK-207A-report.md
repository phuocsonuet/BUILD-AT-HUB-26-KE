# TASK-207A report — care-case routes and wiring

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The runtime is reachable. An elder's sentence now goes in through
an HTTP route and comes back as a case waiting at the caregiver gate; a caregiver's decision carries
it to `handed_off`.

TASK-207 was split because it was three tasks wearing one number. **207A is routes and wiring.**
207B is the caregiver timeline UI; 207C is the canonical-document update. Splitting kept each one
finishable rather than leaving a large task half-done.

## 2. Files changed

- `backend/vercel-agent/src/agents/index.ts` (new) — the module's public surface,
  `registerAllAgents`, `caseTimeline`, `resumeAfterApproval`
- `backend/vercel-agent/src/agents/store.ts` — `listCases`
- `backend/vercel-agent/src/index.ts` — five routes, agent registration, decision-route resume
- `backend/vercel-agent/tests/cases-http.test.ts` (new, 8 tests)
- `docs/agent/tasks/TASK-207A-case-routes.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

Five new routes, all under the existing `/api` auth middleware:

| Route | Who | What |
|---|---|---|
| `POST /api/cases` | elder, caregiver | Open a case from an utterance and run it to the next gate |
| `GET /api/cases` | elder, caregiver | The household's recent cases |
| `GET /api/cases/:id` | elder, caregiver | Case, tasks, and the full event trail |
| `POST /api/cases/:id/acknowledge` | caregiver | Record that the other end received it |
| `POST /api/cases/:id/complete` | caregiver | Record the outcome |

`POST /api/pending-actions/:id/:decision` now also resumes any case waiting on that action.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** cross-household access is refused at `auth.ts:85`, before any route runs — read
after a test expecting a 404 got a 401. The route-level 404 still exists for a missing case within
the right household; both are now pinned.

**Inference:**

- That running the case synchronously inside `POST /api/cases` is acceptable. With a real model that
  is two `generateObject` calls in one request. Fine for the demo; if it is too slow, the fix is a
  queued run, not a shorter plan.
- That `listCases()` capped at 20 is enough to find the case a decision belongs to. One household,
  and the search is filtered to `awaiting_caregiver`.

## 5. Tests run

```text
npx tsx --test tests/cases-http.test.ts   →  8 pass
npm test    →  evidence 1/1; analytics 101; agent 160 pass / 0 fail (was 152); web pass
npm run typecheck / npx tsc --noEmit      →  clean
```

The route tests inject both model seams, so they exercise the real HTTP path, the real safety gate,
and the real store with no provider and no API key.

## 6. Evidence produced

An end-to-end HTTP test that a real elder's request crosses three agent roles, and a caregiver's
confirmation carries it to `handed_off` with `booked: false` and **no** `external_acknowledged`
event. That is the flagship claim, asserted through the doors a user actually comes through rather
than through internal calls.

## 7. Documentation impact

Now overdue. `docs/SAFETY.md` and `docs/ARCHITECTURE.md` describe an appointment flow that ends at
the safety gate, and there are now five routes and a case lifecycle beyond it. **TASK-207C.** Nothing
in those documents is wrong yet — they do not describe the runtime at all — but they are incomplete
in a way that matters once a judge reads them.

## 8. Known limitations

- **No UI.** 207B.
- **`POST /api/cases` blocks for the whole run.** Two model calls in one request.
- **The transcript guard only runs when the caller supplies `rawTranscript`.** A client that never
  sends it gets no check. That is the honest boundary of a server-side guard over a client-side
  repair, and the elder client does send it; a future client that does not would silently lose the
  protection.
- `staleCases` still has no caller.

## 9. Risks introduced

These are the first routes that can start an agent run, so they are the first place a request can
cost model calls. They are behind the same session auth as everything else, and the run is bounded by
the budgets from TASK-202 — 8 steps, 6 tool calls, 120 seconds — so a hostile caller can spend a
bounded amount per request but there is no per-household rate limit on opening cases. DEC-006 already
records that Kề has no general API rate limiter; this widens what that gap costs.

## 10. Review decisions

**First pass: accept.**

**Second pass: accept with fixes.** Two findings, and the first one is embarrassing in a useful way.

**My own test name contradicted its assertion.** The test was called "a caregiver decision resumes
the case to handed_off" and asserted `status === "approved"`. Both were consistent with the code I
had written — and the code was wrong. `resolveApproval` recorded the decision and moved the case to
`approved`, and then nothing ran: the plan's tasks were all finished, so `runCase` found no work and
returned. The case would have sat at `approved` forever with the caregiver believing their yes went
somewhere.

Fixed with `resumeAfterApproval`, which appends the follow-up task deterministically rather than
trusting the coordinator's plan to have included one — "the model usually remembers" is not a
guarantee worth resting a caregiver's approval on. It is idempotent: an unfinished follow-up task is
reused, so a double-clicked approval does not queue the work twice.

The lesson is about the test, not the code: a test whose name and assertion disagree is a test that
has stopped checking anything. The name was the specification and I let the assertion drift to match
the implementation.

**A cross-household test asserted the weaker guarantee.** It expected a 404 from the route; the real
answer is a 401 from `auth.ts:85`, before the route is reached. Corrected to pin the stronger
behaviour, and the route-level 404 for a missing case is now asserted separately.

Checked and found sound: `resumeCasesFor` never throws into the response, because the caregiver's
decision was recorded by the gate whether or not a case was also waiting, and failing the request
afterwards would misreport what happened to them; the acknowledge and complete routes are
caregiver-only and return 409 rather than 500 when called out of order; and an elder attempting to
record an acknowledgement gets 403.

## 11. Recommended next task

**TASK-207B — the caregiver timeline UI.** The trail exists and nothing renders it. That is also what
makes the runtime demonstrable to a judge rather than assertable in a report.
