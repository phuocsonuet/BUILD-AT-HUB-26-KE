# Safety

**Document status:** C3 and C4 accepted locally; C4 accepted 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`

Kề is not a diagnostic, treatment, booking, payment, or emergency service. Tool-action states are distinct from C3 care-case states; a tool saying `completed` never proves external fulfilment.

## C3 authority and bounds

The only C3 statuses are `collecting`, `awaiting_elder`, `awaiting_caregiver`, `ready_to_handoff`, `awaiting_external`, `completed`, `failed`, and `cancelled`. The transition graph and actor gate fail closed. The one coordinator has no tools, only moves collecting to an elder or caregiver wait, and may make at most eight decisions with no automatic retry.

Evidence accepts only the reason-specific strict payload: clarification evidence has `note`, handoff has `receipt: manual_clinic_contact`, and caregiver completion has `external_evidence`; advance requires exactly one `prompt`; cancel accepts only an optional `note`; failure has no payload. New handoff-executor writes require system provenance; stored legacy external-provenance history remains read-compatible. These checks prevent raw model output or invented evidence from entering durable events.

`POST /api/cases` persists only a collecting case and invokes neither model nor tool. C4 mutations require established authentication, `Idempotency-Key`, and `If-Match`: deterministic advance can only prepare a caregiver wait; answer has a strict clarification/approval contract; acknowledge and complete are caregiver-only, with the latter requiring external evidence. Acknowledgement records a local manual clinic-contact request and exposes only configured caregiver-visible safe `https`/`tel` actions. No mutation books an appointment, calls a clinic/provider, checks availability, or implies external confirmation; all C4 results remain `booked: false`.

Stored records and events are strictly validated; the last-transition envelope must match case ID, version, status, event ID, and terminal reason. A post-CAS crash is recovered without re-running the coordinator seam. Local tests prove this, redaction, authority, idempotency, decision budget, and deterministic in-process deletion races. The deletion barrier is process-local; distributed/multi-process deletion safety and live MongoDB remain unproved, as do deployed voice, model quality, and appointment fulfilment. BLK-011 remains open.
