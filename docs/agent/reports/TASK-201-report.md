# TASK-201 report — runtime-agent and appointment lifecycle contract

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Commit traced:** `454552d`
**Mode:** Deep planning → contract authoring → verification against source → review pass

## 1. Result

**Completed, accepted with fixes.** The contract is recorded as DEC-015 through DEC-021, with five
amendments — DEC-019A, DEC-019B from the first review pass and DEC-016A, DEC-016B, DEC-018A from a
second adversarial pass — all folded in before acceptance.

## 2. Files changed

- `docs/agent/tasks/TASK-201-runtime-agent-contract.md` (new)
- `docs/agent/DECISIONS.md` — DEC-015…DEC-021 plus amendments DEC-016A, DEC-016B, DEC-018A,
  DEC-019A, DEC-019B
- `docs/agent/BLOCKERS.md` — BLK-008, BLK-009, BLK-010 opened
- `docs/agent/reports/TASK-201-report.md` (this file)
- `docs/agent/MASTER-PLAN.md` — task status

No file under `backend/`, `frontend/`, `shared/`, `scripts/`, or `evidence/` was touched. This task
is a contract.

## 3. Behavior changed

None. No runtime code exists yet.

## 4. Assumptions — direct evidence vs inference

**Direct evidence, traced to file and line:** every current-behaviour claim in DEC-015…DEC-021. The
citation list was re-checked against the files after writing, not against the draft.

**Inference, and flagged as such:**

- That 8 steps / 6 tool calls / 120 s are the right budget numbers. They are the governing plan's
  suggestion plus one wall-clock figure chosen from the existing `maxSteps: 10` request path. They
  are configuration and will be re-measured in Phase 4.
- That a 5-run-per-case cap is sufficient to bound a pause/resume cycle. Untested.
- That the Follow-up/Status agent needs no model call. Believed correct because every decision it
  makes is a state-machine transition, but it is a design bet, not a measurement.

## 5. Verification performed

Source traced, not summarised, for: the model call path, the tool registry, the safety gate, the
action store, the appointment tool, the caregiver and elder decision routes, household scoping, both
storage backends, and the referral idempotency pattern. Each line cited in DEC-015…DEC-021 was
re-opened and confirmed to say what the decision claims.

`npm test` and `npm run validate:evidence` were **not** re-run: this task changed no code, and the
green baseline from TASK-008 stands at the same commit. Claiming a fresh test result for a
documentation-only diff would be exactly the kind of unsupported claim this run exists to prevent.

## 6. Evidence produced

`docs/agent/DECISIONS.md` DEC-015…DEC-021 and the five amendments — the accepted contract, classified
`implemented` for nothing and `planned` for everything. No claim state is upgraded by this task.

## 7. Documentation impact

`docs/ARCHITECTURE.md` will need the runtime-agent section once TASK-202 lands, and `docs/SAFETY.md`
§2 will need the case-status axis added alongside the action-state axis. Neither is edited now —
canonical documents describe the shipped release, and nothing has shipped.

## 8. Known limitations

- The contract is unproven. Nothing in it has executed.
- `completed` has no automatic path in this release and will remain unreachable without a human
  recording an outcome. That is honest, and it means the flagship demo ends at `handed_off`.
- The file-store run claim is not atomic across processes (recorded as a `ponytail:` ceiling in
  DEC-018).
- Medical review remains deferred. No wording in the caregiver review packet has been reviewed by
  the medical-domain member or mentor, and none of it may be described as reviewed.
- The contract now stores elder speech verbatim in a store no deletion path reaches (BLK-010). This
  is a privacy consequence of the design, not an oversight in it, and it needs a human decision
  rather than a technical one.

## 9. Risks introduced

The main risk is scope: four agents, four collections, thirteen event kinds, and eleven case states
is still a lot to build in the days remaining. The mitigation already in the contract is that the
Follow-up/Status agent is deterministic and the Coordinator holds an empty tool allowlist, so two of
the four roles need no new model integration at all.

Second risk: BLK-008 and BLK-009 are now on the critical path in front of TASK-202. Both are small,
but both touch code with tests around it. BLK-010 is not on the critical path for building the
runtime, but it is on the critical path for shipping it honestly.

## 10. Review decision

**Accept with fixes.** Read-only review pass against the written contract and the source, ignoring
the authoring narrative.

Two defects found in the contract as first written, both now fixed:

1. **DEC-019A — the demo path writes no appointment request row.** The contract assumed
   `handoff_sent` could always reference an `appointment_requests` row. `bookAppointment` is in
   `REAL_WORLD_EFFECT` (`safety.ts:122`) and `DEMO_MODE` defaults to on (`safety.ts:62`), so
   `confirmAction` short-circuits at `safety.ts:519-535` and that row is never written on the default
   configuration. This is the reproduced failure path the review was required to find, and it is a
   dangerous one: the obvious repair is to treat the action's `completed` state as sufficient
   evidence of handoff, which is precisely the false-completion claim the contract exists to block.
2. **DEC-019B — nothing resumed the case.** The contract defined pause states with no trigger to
   leave them. `runPendingDecision` (`index.ts:362-379`) knows about actions, not cases, and emitted
   no event any agent could observe. The two decision routes are now named as the sole resume
   triggers, emitting one idempotent `approval_resolved` event.

### Second review pass

A second adversarial pass was run against the contract **after** it had already been accepted with
fixes, attacking it from the source rather than re-reading the prose. It found three more defects.
That result matters more than the defects: a contract that had been reviewed once still had three
holes, and the same discipline is owed to TASK-202 before any of this ships as code.

1. **DEC-016A — a resumed run could not reach the database.** `getScopedDb()` calls
   `requireTrustedHouseholdId()`, which throws with no AsyncLocalStorage store
   (`requestContext.ts:31-35`). Every existing caller gets that context from an HTTP session; the
   Follow-up/Status agent resumes from an event with no request in flight. Fixed by running
   background work as `role: "system"` — which, usefully, `confirmActionTool` and `cancelActionTool`
   already refuse (`safety.ts:476-482`, `:564-571`). The contract's self-approval bar rests on that
   guard, so it is now stated instead of assumed.
2. **DEC-016B — the contract stores elder speech in a place nothing deletes.** `care_cases.goal_text`
   holds the request verbatim, which DEC-015 genuinely needs. But it reverses the explicit rule at
   `safety.ts:26-28` that the audit stores "never speech text", and `/privacy/delete`
   (`server.py:291-302` → `analysis/store.py:181-193`) covers only the analytics store. The agent
   service has no privacy endpoint at all. Opened as **BLK-010**: either Phase 2 brings the four
   collections under deletion, or `docs/PRIVACY.md` says plainly that they cannot be deleted.
3. **DEC-018A — two budget systems, and the looser one wins.** The contract caps a run at 6 tool
   calls while every existing call site passes a constant `maxSteps: 10` (`index.ts:1205`, `:1294`,
   `:1321`, `chat.ts:41`). `maxSteps` must now be computed from the run's remaining budget.

Also verified in this pass: all five tools in the Appointment Navigator allowlist exist as real
exports (`tools/contacts.ts:5`, `:57`; `tools/appointments.ts:27`, `:33`, `:84`) — a `RISK` entry
classifies a tool but does not prove one exists, and citing the classification table alone would have
been the same mistake this run has made twice before.

Checked and found sound: an agent cannot write approval or completion evidence, because those
records live in stores reached only through routes that fix the actor from the session; the
Coordinator's empty allowlist means it cannot act at all; `confirmAction` is in no allowlist; the
case-status vocabulary shares no word with `ActionState` while carrying a different meaning; and no
two case states can both be true at the same instant.

## 11. Recommended next task

**TASK-200A — per-tier pending-action TTL (BLK-008).** It is the smallest of the three, it is on the
critical path for the flagship pause-and-resume flow, and it must land before the runtime is built on
top of a fifteen-minute approval window. TASK-200B (BLK-009 vocabulary) follows, then TASK-202.
