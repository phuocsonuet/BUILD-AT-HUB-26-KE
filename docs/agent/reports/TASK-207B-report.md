# TASK-207B report — the caregiver agent-run timeline

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The runtime is visible. A caregiver — and a judge — can now read
what Kề planned, who it delegated to, what it asked, what a family member decided, and what has *not*
happened.

## 2. Files changed

- `shared/locales/vi.json`, `en.json` — a new `care.*` namespace: 11 statuses, 13 event kinds, 4 roles
- `frontend/src/lib/api.ts` — case types and two fetchers
- `frontend/src/components/dashboard/CaseTimeline.tsx` (new)
- `frontend/src/app/caregiver/cases/page.tsx` (new)
- `frontend/src/app/caregiver/page.tsx` — one link
- `frontend/tests/usability.test.mjs` — completeness and honesty assertions
- `docs/agent/tasks/TASK-207B-timeline-ui.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

A new caregiver page at `/caregiver/cases`, linked from the dashboard. It shows up to five recent
cases, each with its full trail. The elder interface is untouched — it should show the current status
and the next thing needed, not internal orchestration.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** `text-ok` and the tone tokens are real classes, checked against the `TONE` map in
`Primitives.tsx` rather than assumed from the naming.

**Inference:** that five cases inline is the right amount, and that a caregiver would rather read the
trail than click into it. Both are guesses about a person nobody has watched using this.

## 5. Tests run

```text
npm test              →  evidence 1/1; analytics 101; agent 160; web suites pass
npm run typecheck     →  clean
npm --prefix frontend run build  →  compiled; /caregiver/cases present as a dynamic route
```

## 6. Evidence produced

The locale test is the important one, and it is the BLK-009 lesson applied to a vocabulary on the day
it was created rather than months later: every case status, every event kind, and every agent role
must have a Vietnamese label, asserted, in both locales. A caregiver can never be shown a raw enum.

The second: the not-booked line is asserted to appear for all five statuses where nothing is arranged
yet — `planned`, `needs_clarification`, `awaiting_caregiver`, `approved`, `handed_off`. It is the one
piece of text on the page carrying the product's honesty.

## 7. Documentation impact

TASK-207C. `docs/SAFETY.md` and `docs/ARCHITECTURE.md` still do not describe the case lifecycle, and
now there is a user-facing surface for it.

## 8. Known limitations

- **Unstyled beyond the existing primitives.** It reuses `Card`, `Chip`, and `Section`; no new visual
  language. Deliberate, but it means the page is plain.
- **No pagination, no filtering, no per-case link.** Five cases inline.
- **The timeline is read-only.** The acknowledge and complete routes exist and nothing on this page
  calls them; a caregiver still needs an API client to record either.
- **No screenshot or browser check.** The build compiles and the assertions are source-level. Nobody
  has looked at this page in a browser.

## 9. Risks introduced

Low. One new page, no new dependency, no change to any existing view except an added link. The
frontend accessibility suite still passes, including all 64 contrast pairs.

## 10. Review decisions

**First pass: accept.**

**Second pass: accept with fixes.** One real defect, against the project's own standard.

**Two meanings were carried by colour and shape alone.** A finished step was a green tick; an event
recorded by a person rather than an agent was a green dot. `Primitives.tsx` states the rule the rest
of the dashboard follows — "Never colour alone" — and both of these broke it. A screen-reader user
got a bullet with no meaning, and a colour-blind user got two identical-looking marks.

The second one matters more than a normal accessibility slip: "a human recorded this, not an agent"
is the claim the entire approval design rests on. Encoding it as a coloured dot means the one fact a
caregiver most needs to be able to trust was the one fact least legible. It now says *người thật ghi*
in words, and the task tick carries an `sr-only` "đã xong"/"chưa xong".

Checked and found sound: the not-booked line covers every non-arranged status; the elder's verbatim
words are rendered, not only the extracted fields; `detailOf` surfaces one known field per event
rather than dumping a payload, so no raw tool output or transcript reaches the page; and every label
falls back to readable text rather than rendering `care.status.planned` at a caregiver.

## 11. Recommended next task

**TASK-207C — the canonical documents.** `docs/SAFETY.md` and `docs/ARCHITECTURE.md` describe a
product whose appointment flow ends at the safety gate. It now has a case lifecycle, five routes, and
a caregiver page. That gap is the kind this run exists to prevent.
