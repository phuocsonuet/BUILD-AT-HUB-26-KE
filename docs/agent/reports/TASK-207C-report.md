# TASK-207C report — canonical documents for the runtime

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → two review passes

## 1. Result

**Completed, accepted with fixes.** The three canonical documents now describe the product that
exists. Along the way, three more stale TTL statements surfaced that DEC-022's correction had missed.

## 2. Files changed

- `docs/SAFETY.md` — the care case lifecycle and runtime agent roles as subsections of §2; §6.2
  rewritten; §6.5 heading corrected; §3 now distinguishes the two urgent mechanisms
- `docs/ARCHITECTURE.md` — a runtime agent system section, five routes added to the access table, the
  four collections added to the persistence table, one stale TTL cell corrected
- `docs/PRIVACY.md` — the store list goes from eleven collections to fifteen; a new §8.9 stating that
  care-case data cannot be deleted; one stale TTL bullet corrected
- `backend/vercel-agent/src/safety.ts` — a stale `ponytail:` comment
- `docs/agent/DECISIONS.md` — DEC-022A
- `docs/agent/tasks/TASK-207C-canonical-documents.md`, this report, `MASTER-PLAN.md`

## 3. Behavior changed

None. One code comment; no logic.

## 4. Assumptions — direct evidence vs inference

Everything written into the three documents was traced to source rather than to a previous report:
the lifecycle table against `contracts.ts`, the allowlists against `AGENT_TOOLS`, the three
enforcement points against `store.ts`, the budgets against `RUN_BUDGET`, the route access classes
against the `requireAuth` arguments in `index.ts`, and the collection list against the four constants
in `store.ts` plus the existing eleven.

The only inference is editorial: that the lifecycle belongs inside §2 rather than as a new top-level
section. Renumbering §3–§8 would have broken references in the agent records for no reader benefit.

## 5. Tests run

```text
npm test                  →  evidence 1/1; analytics 101; agent 160; web suites pass
npm run typecheck         →  clean
npm run validate:evidence →  PASS
```

## 6. Evidence produced

The documentation itself. Three statements in it are worth naming because they are what a judge or a
reviewer will check:

- `approved → completed` and `handed_off → completed` do not exist as transitions.
- Three independent enforcement points stop an agent claiming a booking, none of them a prompt.
- An elder cannot ask Kề to forget what they said.

## 7. Documentation impact

This *is* the documentation task. `README.md`, `docs/IMPLEMENTATION-STATUS.md`, and `docs/DEMO.md`
were checked and are not yet wrong — none of them describes the appointment flow at a level the
runtime changes. `IMPLEMENTATION-STATUS.md` will need a row for the runtime before the release
package; that belongs with Phase 5 rather than here.

## 8. Known limitations

- **No claim in these documents has been medically reviewed.** MR-002 is deferred, and the urgent
  redirect wording is explicitly flagged as unreviewed in both the code and §3.
- The lifecycle sits inside §2 rather than having its own section, which makes §2 long.
- `docs/IMPLEMENTATION-STATUS.md` has no runtime row yet.

## 9. Risks introduced

Documentation risk only, and it runs the opposite way to usual: these documents now describe
capabilities that exist but have never been exercised by a person in a browser. The claims are
traceable to code and tests; none of them is traceable to a demo anyone has watched.

## 10. Review decisions

**First pass: accept.**

**Second pass: accept with fixes.** The pass found that a *previous* correction was incomplete, which
is more useful than finding a new defect.

**DEC-022 said three documentation statements were stale. There were six.** At TASK-200A I searched
for `15 minutes` and fixed what matched. Three more said the same thing differently:
`docs/ARCHITECTURE.md` used the hyphenated `15-minute`; `docs/PRIVACY.md` §5 said "15-minute TTL …
**Lost on restart**", wrong on both counts and the last document still asserting a non-durability
DEC-022 had corrected elsewhere; and `safety.ts` still carried a `ponytail:` comment calling the
cache a fallback.

A fourth was self-inflicted: `SAFETY.md` §6.5 was titled "Pending actions do not survive a restart"
while its body — which I had corrected at DEC-022 — said the opposite. Correcting a paragraph and
leaving its heading is worse than either state alone, because a skimming reader sees only the
heading.

Recorded as DEC-022A with the sharpened rule: grepping for the fact is not enough if you grep one
spelling of it, and correcting a section means re-reading its heading. This is the second time this
run a confident correction was itself incomplete, and both times the cause was trusting a single
search rather than misreading code.

**Also corrected:** §6.2 claimed no bounded appointment lifecycle exists. It does now, so the section
was rewritten to state what actually remains open — that nothing external can acknowledge a request,
so `provider_acknowledged` is reachable only by a caregiver recording it by hand, and a clinic that
never replies leaves a case at `handed_off` with nobody notified.

Checked and found sound: every route in the access table matches its `requireAuth` argument; the
collection count went from eleven to fifteen and the four new names match `store.ts`; and PRIVACY §8.9
states the deletion gap as a disclosure rather than softening it, which is what DEC-016B required
when Phase 2 did not close it.

## 11. Recommended next task

**TASK-208 — agentic end-to-end tests and metrics.** Phase 2's last item. The flagship path works and
is documented; what is missing is the measured evidence that it works *repeatedly*, which is what
Phase 4 will report and what a judge will ask for.
