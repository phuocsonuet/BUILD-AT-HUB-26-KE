# Kề current architecture

**Document status:** C3 and C4 accepted locally; C4 accepted 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`
**Snapshot:** 2026-08-09 local C3/C4 acceptance record

Kề is a web-only system with a Next.js web client, an Express agent service, and a FastAPI analytics/voice service. This document records the verified local C3 kernel; it is not deployment, live-voice, Mongo-integration, clinical, or release evidence.

## C3 durable coordinator kernel

The runtime has one bounded coordinator. Its complete lifecycle is:

```text
collecting → awaiting_elder | awaiting_caregiver | failed | cancelled
awaiting_elder → collecting | failed | cancelled
awaiting_caregiver → ready_to_handoff | failed | cancelled
ready_to_handoff → awaiting_external | failed | cancelled
awaiting_external → completed | failed | cancelled
completed | failed | cancelled → (no transition)
```

The coordinator makes at most eight decisions per case and has no automatic retry. Evidence that resumes a case does not consume a decision. Elder or caregiver may resume `awaiting_elder`; caregiver may approve and may complete from `awaiting_external`; the handoff executor records a receipt; and an external actor may complete.

`POST /api/cases` only creates a durable `collecting` case. It calls neither model nor tool. C4 exposes deterministic, model/tool-free coordination routes: advance reaches `awaiting_caregiver`; answer permits the strict clarification/approval path, with approval caregiver-only; caregiver-only acknowledge records a manual clinic-contact request; and caregiver-only complete requires external evidence. Acknowledgement returns only configured caregiver-visible safe `https`/`tel` contact actions. Every C4 result is `booked: false`; the manual request is neither a booking nor a provider appointment, and C4 does not create an `appointment_requests` collection, contact a clinic/provider, check availability, or imply confirmation.

## Storage and recovery

The C3 runtime adds exactly `care_cases` and `care_events`. `care_cases` holds current state and its last-transition envelope; `care_events` is the validated timeline. Stored C3 records are schema-validated before use; malformed and legacy records fail closed. CAS writes the case before event materialization, so a post-CAS crash is recovered from its envelope without re-running the decision seam.

Idempotency scopes are create, coordinator invocation (advance/failure), answer, acknowledge, complete, legacy/internal evidence fallback, and cancel. Same-scope replays return the current case representation without another event, version increment, or effect. Legacy `agent_runs`, `agent_tasks`, and `agent_events` are deletion cleanup only.

## Public HTTP contract

| Route | Contract |
|---|---|
| `POST /api/cases` | Create a collecting case; `Idempotency-Key` required. |
| `GET /api/cases` | Redacted list; legacy data is 409. |
| `GET /api/cases/:caseId` | Redacted `{ case, events }`; direct legacy record is 410. |
| `POST /api/cases/:caseId/advance` | Deterministic coordinator advance only; it never invokes a tool or booking flow. |
| `POST /api/cases/:caseId/answer` | Strict elder/caregiver evidence or caregiver approval; no external action. |
| `POST /api/cases/:caseId/acknowledge` | Caregiver-only manual clinic-contact receipt; it does not contact a clinic or confirm care. |
| `POST /api/cases/:caseId/complete` | Caregiver-only completion with recorded external evidence; it does not claim an appointment. |
| `POST /api/cases/:caseId/cancel` | Human cancellation; `Idempotency-Key` and `If-Match` required. |
| `DELETE /api/cases` | Caregiver-only deletion receipt. |

All C4 mutation bodies are strict and retain the established auth, `Idempotency-Key`, `If-Match`, conflict, and public-redaction boundaries. Evidence idempotency is operation-scoped for answer, acknowledge, and complete; changed input conflicts before a stale precondition, while cross-operation key reuse remains valid. Public output excludes database IDs, household IDs, idempotency hashes, request digests, raw model output, and internal envelopes.

## Evidence and limits

Local evidence is the focused C3/C4 kernel/HTTP gate (40/40), root `npm test` (evidence 1, analytics 119, agent 154, frontend checks), root `npm run typecheck`, and `git diff --check` (passed with line-ending warnings only). The earlier Sol review found a durable-handoff provenance/payload hybrid; the exact Terra correction closed it, verification was rerun, and the fresh post-fix Sol/high review returned `VERDICT: ship`. The household deletion barrier gives a deterministic in-process/file-store guarantee for in-flight create and transition before delete receipt; it is process-local, not distributed. Live Mongo and multi-process deletion safety remain unproved, as do deployed service, end-to-end voice flow, appointment fulfilment, and release readiness. BLK-011 remains open for LFM measurement. C5 is not started or authorized.
