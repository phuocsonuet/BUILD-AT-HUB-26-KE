# Release status

**Candidate:** draft PR #4 at commit `09b6256`; not a release candidate.
**State:** C0–C4 and public-demo implementation are accepted locally. Two
protected Vercel previews have built, but the public workflow is not configured
end to end and no Render preview exists.

Local checks passed on 2026-08-09: root `npm test` (evidence 1/1,
demo-local 3/3, analytics 121/121, agent 158/158, all frontend checks), root
typecheck, production frontend build, evidence validation, and `git diff
--check` (line-ending warnings only). Focused C3/C4 kernel and HTTP tests remain
40/40.

The isolated public-demo rehearsal also passed with two distinct signed
households, role switching, protected agent/analytics access, elder voice
consent, a synthetic-audio STT → hosted agent → local TTS chain, caregiver
approval, and the C4 manual clinic-contact handoff. Every observed C4 result
remained `booked: false`; acknowledgement also remained
`clinicContacted: false` and `appointmentConfirmed: false`, exposing only the
fictional `https://example.com/demo-clinic` handoff. Temporary stores were
removed on exit.

The 2026-08-09 deployment attempt produced `Ready` Vercel previews for web and
agent. Through Vercel's authenticated protection bypass, agent health reported
MongoDB and the `web-demo` model configured, `PUBLIC_DEMO_MODE=true`, and
`authConfigured=false`; the web `/api/demo/start` route therefore failed closed
with `demo_configuration`. The existing environment had no shared
`SESSION_SECRET`, and no Render CLI/API login, PR-preview integration, or
deployment record was available. `render.yaml` now declares
`PUBLIC_DEMO_MODE=true`, but this is configuration-as-code, not evidence that a
Render service applied it.

The active C3/C4 implementation has one durable coordinator, exactly eight states, and only `care_cases` and `care_events` as active runtime collections. It enforces strict schema validation, redaction, authorization, operation-scoped idempotency, optimistic concurrency, and the deletion boundary; it makes at most eight decisions and performs no automatic retry. The deleted multi-agent runtime remains deleted.

C4 routes are wired for the constrained appointment flow. Availability and real booking remain unavailable: every C4 result is `booked: false`. An acknowledgement records only a local manual clinic-contact request; it does not claim that a clinic was contacted or that an appointment was confirmed. The only exposed handoffs are configured caregiver-visible HTTPS or phone handoffs.

The deletion barrier is process-local: deterministic file-store tests cover
in-flight create/transition before delete receipt, but distributed/multi-process
deletion safety and live Mongo remain unproved. The in-app browser was
unavailable, so landing/elder/caregiver visual behavior, physical microphone
capture, audio playback, and deployed operation remain unproved. No release
candidate, deployment, public live health, appointment execution, clinical
validation, or LFM measurement is claimed. The Vercel previews are build and
fail-closed evidence only, not a usable public demo. BLK-011 remains open and
deferred.
