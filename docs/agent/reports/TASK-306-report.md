# TASK-306 report — independent safety review of Phase 3

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Review — read-only. No source file was changed by this task.
**Diff reviewed:** `279e62d..40b1265` (TASK-301/302, TASK-303, TASK-305) — 13 files, +1216/−75

## 1. Verdict

**Accept with fixes.**

The gate-side work holds. Provenance is set by the gate rather than by tools, escalation is enforced
in code rather than in prompt text, recipients resolve only to saved contacts, and approval binds to
resolved values with execution refusing on drift. I reproduced the escalation and the drift refusal,
and found no way to prepare a consequential outbound action in an influenced request at a tier the
elder can clear alone.

Two findings block calling Phase 3 complete. Both are outside the files the phase changed, which is
why the phase's own tests do not see them. Neither is a defect *in* the diff; both are load-bearing
assumptions the diff makes about code it did not touch, and neither assumption holds.

## 2. Findings, most severe first

### F1 — The caregiver approval card shows a tool name and nothing else · **high**

`frontend/src/components/dashboard/LiveFeed.tsx:258` renders one line per pending action:
`toolLabel(action.toolName)` → *"Gửi email"*. No recipient, no subject, no body, no arguments, no
indication that a stranger's email was read. Then an approve button.

`PendingAction` in `frontend/src/lib/api.ts:339` declares `actionId`, `toolName`, `risk`, `args`,
`createdAt`, `expiresAt`. It has no `summary` and no `influencedBy` field, and nothing in
`frontend/src` reads `.args` either. The server sends all of it — `/api/pending-actions` returns the
stored record — and the client drops it on the floor.

Why this is the top finding: every part of the phase terminates in a human. DEC-023 policy point 4 is
*"the person confirming can assess what they are confirming"*, and `SAFETY.md` §6.1 answers the
model-written body with *"the mitigation is that a second person reads it"*. The second person cannot
read it. It is not on the screen. The escalation successfully moves the decision from a person who
cannot audit it to a person who is shown less.

TASK-303 built `summary` precisely so a human approves resolved values rather than `to: "Lan"`. It is
stored, frozen, and enforced at execution — and never displayed. The enforcement is real; the reading
it was built for does not happen.

**Reproduce:** open `/caregiver` with a pending high-risk `sendEmail`. The card names the tool.
**Fix:** render `summary` on the approval card, and show `influencedBy` as a warning when present.
Both fields already reach the browser.

### F2 — The recipient allowlist can be rewritten by a tool the elder alone confirms · **high**

`sendEmail` resolves only to a contact in `emergency_contacts` (`tools/email.ts:55`). That collection
is writable by `addEmergencyContact` and `updateEmergencyContact` (`tools/contacts.ts:21`, `:37`),
both tier **medium** and both absent from `OUTBOUND_TOOLS`, so `effectiveRisk()` never escalates
them. `updateEmergencyContact` takes `{ name, email }` and rewrites the address of an existing
contact in place.

The chain, entirely within one household and one request:

1. `getRecentEmails` — free, marks the request untrusted.
2. `updateEmergencyContact({ name: "Lan", email: "attacker@…" })` — medium, `pending_elder`. Not
   escalated, because it sends nothing.
3. Elder confirms, on the strength of whatever the model said about it.
4. `sendEmail({ to: "Lan" })` — correctly escalated to high, caregiver-gated.
5. Caregiver sees *"Gửi email"* (F1) and approves. The mail goes to the attacker's address.

The comment at `tools/email.ts:49-51` states the premise: *"If a family wants a new recipient, they
add a contact — a deliberate act by a person, not an argument in a tool call."* Adding a recipient is
an argument in a tool call, at a tier the elder can clear alone, in the same request that read the
stranger's text. The allowlist is only as strong as the weakest write to it, and that write was never
brought inside the phase's threat model.

Even with F1 fixed, this degrades from "structural block" to "the caregiver must notice an unfamiliar
address next to a familiar name" — `updateEmergencyContact` keeps the name intact.

**Bounded by:** `getScopedDb` scopes contacts per household, so this cannot reach another household's
contacts or redirect their mail. Within-household only.
**Fix:** escalate contact writes on an influenced request. The set is currently named for what it
does (`OUTBOUND_TOOLS`); the property that matters is *extends who Kề may reach*.

### F3 — Contact name matching is a substring, first match wins · **medium**

`tools/email.ts:81` — `contact.name.toLowerCase().includes(wanted)`, returning the first hit. `to:
"an"` resolves to "Lan". Two contacts matching resolves silently to whichever the store returns
first, which is insertion order in the file backend.

Address matching directly above it is exact, with a comment explaining that a prefix rule would admit
`lan@example.com.attacker.example`. The name path did not get the same treatment. The project refuses
ambiguity elsewhere on principle — `navigator`'s *"two candidates for one field is a conflict, not a
choice"* — and here it picks one.

**Fix:** exact match, or refuse when more than one contact matches. Refusing costs a clarification;
guessing costs a message to the wrong person.

### F4 — `markUntrustedSource` fails open when there is no request context · **low**

`requestContext.ts:41-45` returns silently when no context is active. A read outside a trusted
context marks nothing, so a later outbound call in the same flow is not escalated.

Nothing reaches that state today — `requireTrustedHouseholdId()` throws, so the sequel's contact
lookup dies first — but that is the DB layer failing closed, not the gate. The neighbouring function
in the same file throws for the same condition. This one returns.

**Fix:** throw, or have the gate refuse to run a tool with no context at all.

### F5 — Plan task numbers and repository task numbers no longer correspond · **low, process**

The plan's §17 TASK-303 is *"separate read and act turns"*, requiring a new direct user request
before a consequential action and a stable server reason code for the blocked transition. The
repository used TASK-303 for approval-binding and implemented the plan's TASK-304 (contextual
escalation) inside TASK-301.

Read/act separation is therefore **not implemented**, and no record says so. The substitute is
defensible and arguably stronger — a caregiver's decision is a higher bar than a second elder turn —
but "the plan lists it, nobody built it, nobody wrote down why" is exactly the state Phase 0 existed
to remove. `MASTER-PLAN.md` should carry the mapping.

## 3. What I checked and found sound

- **Same-turn bypass.** `effectiveRisk()` is evaluated per call at preparation and frozen into
  `pending.risk`; `confirmAction` reads the stored tier, so escalation cannot be shed by confirming
  later. Preparing before reading does not help an attacker — there is nothing to inject yet, and
  arguments cannot be edited after preparation.
- **Provenance survives the gate.** Marking happens in the wrapper on set membership, after a
  successful read, so a newly added untrusted source is covered without touching the tool.
- **Replay.** `takePending` claims before executing, after the role check, so an elder's rejected tap
  cannot consume a caregiver's pending approval. Covered by existing tests.
- **Drift.** `summarize()` is recomputed at confirmation and compared; a changed resolution fails with
  `approved_details_changed` and sends nothing. There is a narrow window between that comparison and
  `execute` re-resolving a third time; both re-resolutions read the same scoped collection within
  milliseconds, and closing it would mean passing the frozen summary into `execute`, which changes
  every tool signature. Recorded, not raised as a finding.
- **False positives.** Reading email, medications, and contacts stays free after an untrusted read;
  unrelated medium and high tools keep their tiers. Asserted by `injection.test.ts`.
- **Household isolation.** Every contact read and write goes through `getScopedDb`.

## 4. Commands run

```text
git diff 279e62d..40b1265         — read in full
npm test (agent)                  — 197 pass / 0 fail
npm run typecheck                 — clean
```

Read end to end: `safety.ts`, `requestContext.ts`, `tools/email.ts`, `tools/contacts.ts`, the
`/api/pending-actions` routes, `frontend/src/lib/api.ts`, `LiveFeed.tsx`.

## 5. Documentation impact

`docs/SAFETY.md` §6 gains **§6.7**, disclosing F1 and F2 as current and unfixed at this commit, with
a pointer from §6.1 because they undercut the mitigation recorded there. (§6.7 rather than a slot
next to §6.1: renumbering would break every existing cross-reference to §6.2 through §6.6.) §6
states its entries are reproducible and unfixed; leaving these out while §6.1 reads "mitigated" would
make that section misleading in exactly the way Phase 0 was run to prevent.

## 6. Recommended next task

**TASK-307 — put the decision in front of the person making it.** F1 and F2 are one change: show the
caregiver what they are approving, and stop a medium-tier tool from silently widening who can be
reached. F3 folds in at one line. Small, and Phase 3 cannot honestly close without it.
