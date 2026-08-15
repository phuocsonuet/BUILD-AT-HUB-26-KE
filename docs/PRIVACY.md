# Privacy

**Document status:** C3 and C4 accepted locally; C4 accepted 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`

## C3 case data

The C3/C4 runtime uses only `care_cases` and `care_events`. A case retains `goal_text`, lifecycle state, versions, timestamps, and its last-transition envelope. Events retain a validated transition, actor/provenance, bounded reason-specific payload, and timestamp; C4 adds only caregiver approval, a manual clinic-contact request record, and caregiver-recorded external-outcome evidence. Public case/timeline output excludes database IDs, household IDs, idempotency hashes, request digests, and internal envelopes.

`care_cases.goal_text` may contain the elder's words and is sensitive. Event payloads are bounded and never accept raw model output or chain-of-thought. Malformed C3 data fails closed rather than being coerced into public output.

## Deletion

`DELETE /api/cases` is caregiver-only and household-scoped. It deletes `care_cases` and `care_events`, and reports a receipt. It also deletes legacy `agent_runs`, `agent_tasks`, and `agent_events` when old data remains; those names are cleanup only, not C3 runtime storage.

This is not full-platform deletion: analytics data, configuration, action logs, browser storage, S3 objects, third-party data, and other pre-existing stores remain outside it. Whether an elder may erase their own case record without a caregiver is unresolved.

Local tests verify household/auth boundaries, redaction, and deterministic in-flight create/transition deletion races in the file-store process. The deletion barrier is process-local: distributed/multi-process deletion safety and live Mongo integration remain unproved. A local synthetic-audio STT → agent → TTS chain has passed, but browser microphone behavior, deployed retention/voice operation, and external-processor deletion remain unproved. BLK-011 remains open.

## Public demo isolation and retention

`PUBLIC_DEMO_MODE=true` is an explicit no-login web-demo mode. The web service
creates a cryptographically random household, elder, and caregiver identifier
and places the signed identity in HttpOnly cookies. A browser keeps the same
fictional pair while its two-hour session is active; switching between elder
and caregiver changes only the signed role. An IP address never selects or owns
a profile. It is HMAC-hashed with `SESSION_SECRET` and used only to limit new
households, so shared networks do not share records and raw IPs are not stored.

Public-demo data expires after 24 hours. Analytics registers each signed demo
elder and checks every 15 minutes for expired sessions, baselines, consent, and
manual vitals. The agent removes expired households and their scoped records in
batches when a new demo is provisioned. Therefore access expires at the signed
deadline, while physical agent deletion is lazy and depends on later public-demo
traffic. Deployed Mongo retention/TTL operation has not yet been observed.

The seeded profiles and contact details are fictional. A visitor's spoken or
typed words may still be personal data. Public-demo sessions cannot connect a
real WHOOP account, upload family media, expose real ride/clinic handoffs, or
perform email, refill, payment, booking, clinic-contact, or appointment-
confirmation side effects. Local tests and a signed API rehearsal verify these
boundaries; no deployed retention or browser-microphone claim is made.
