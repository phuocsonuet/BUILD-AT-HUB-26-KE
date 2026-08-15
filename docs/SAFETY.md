# Safety

**Document status:** C3 and C4 accepted locally; C4 accepted 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`

Kề is not a diagnostic, treatment, booking, payment, or emergency service. Tool-action states are distinct from C3 care-case states; a tool saying `completed` never proves external fulfilment.

## Independence-first tool policy

Every exposed action tool is classified in the central safety gate as `SELF_SERVICE`, `ELDER_CONFIRM`, or `BLOCK_OR_ESCALATE`; unclassified tools default to blocked. Self-service actions run immediately. Elder-confirm actions store the exact proposed action and require an authenticated elder confirmation before execution. Blocked actions are never stored as approvable work and cannot be overridden by either an elder or caregiver.

Caregiver involvement is not a risk tier or a default approval route. A human or service is involved only when the user asks, cannot safely continue, the action is prohibited, an emergency requires it, or an external provider requires it. Reading external text remains self-service, but an outbound message or contact-list change influenced by that text is blocked to preserve the existing prompt-injection boundary.

`addMedication` is blocked because it writes dosage and schedule instructions. `bookAppointment` is elder-confirm because its implementation only records a clinic-contact request and never books. `markBillPaid` is elder-confirm because it changes only a local reminder flag and never transfers money. A handoff or prepared request is never evidence of real-world completion.

## Compatibility C3 authority and bounds — outside current demo

This caregiver coordination kernel remains for existing routes and research/demo
surfaces. It is separate from the core voice-first task path above and does not
make caregiver approval the default for an elder-owned task.

The only C3 statuses are `collecting`, `awaiting_elder`, `awaiting_caregiver`, `ready_to_handoff`, `awaiting_external`, `completed`, `failed`, and `cancelled`. The transition graph and actor gate fail closed. The one coordinator has no tools, only moves collecting to an elder or caregiver wait, and may make at most eight decisions with no automatic retry.

Evidence accepts only the reason-specific strict payload: clarification evidence has `note`, handoff has `receipt: manual_clinic_contact`, and caregiver completion has `external_evidence`; advance requires exactly one `prompt`; cancel accepts only an optional `note`; failure has no payload. New handoff-executor writes require system provenance; stored legacy external-provenance history remains read-compatible. These checks prevent raw model output or invented evidence from entering durable events.

`POST /api/cases` persists only a collecting case and invokes neither model nor tool. C4 mutations require established authentication, `Idempotency-Key`, and `If-Match`: deterministic advance can only prepare a caregiver wait; answer has a strict clarification/approval contract; acknowledge and complete are caregiver-only, with the latter requiring external evidence. Acknowledgement records a local manual clinic-contact request and exposes only configured caregiver-visible safe `https`/`tel` actions. No mutation books an appointment, calls a clinic/provider, checks availability, or implies external confirmation; all C4 results remain `booked: false`.

Stored records and events are strictly validated; the last-transition envelope must match case ID, version, status, event ID, and terminal reason. A post-CAS crash is recovered without re-running the coordinator seam. Local tests prove this, redaction, authority, idempotency, decision budget, and deterministic in-process deletion races. The deletion barrier is process-local; distributed/multi-process deletion safety and live MongoDB remain unproved, as do deployed voice, model quality, and appointment fulfilment. BLK-011 remains open.

## Credential and unsupported-transfer interception

Vietnamese and English references to OTPs, one-time passwords, passwords, PINs,
bank verification codes, and unsupported money transfers pass through a deterministic
semantic classifier before the model receives tools. Direct disclosure instructions,
third-party/quoted requests, and transfer requests receive no tools. Informational
questions and explicit refusal statements are distinguished and answered safely.

The same classifier runs inside the central tool wrapper and `confirmAction`, using
the request-local elder utterance. Therefore an unsafe turn cannot execute a self-service
tool, create a pending action, or confirm an action from an earlier turn even if the model
attempts it. Block results redact proposed arguments. Kề has no payment or banking tools,
and the interception never contacts a caregiver automatically.

## Emergency response boundary

Direct Vietnamese expressions of severe breathing difficulty, chest pain, a fall
with inability to stand, medication error, serious disorientation, or self-harm
are intercepted deterministically before ordinary task orchestration. The active
task is preserved but not advanced, and all ordinary tools are withheld. The only
tool offered on a direct emergency turn is a sanitized `tel:115` handoff; it reports
`callStarted: false` and never claims that a call, emergency response, or trusted-contact
notification occurred.

The same boundary is enforced inside the central tool wrapper and `confirmAction`,
so a model cannot bypass it or confirm a previously prepared ordinary action during
an emergency turn. The response gives a short instruction to call 115 and seek nearby
help, does not diagnose a cause, and does not automatically contact a caregiver.

Negated symptoms, quoted speech, hypothetical questions, and ambiguous symptoms are
classified separately from direct emergencies. Ambiguous symptoms produce a concise
clarification instead of a diagnosis. Serious disorientation requires high-acuity
language; an ordinary statement that the elder does not know their current location
continues through the existing location-recovery flow.
