# Kề current architecture

**Document status:** Current hackathon backend plus retained C3/C4 compatibility record
**Snapshot:** 2026-08-15 local verification

Kề is a web system with a Next.js client, an Express agent service, and a FastAPI
voice/analytics service. This document describes local behavior; it is not
deployment, live-provider, clinical, or release evidence.

## CORE HACKATHON PATH: Voice-first task assistant

The elder speaks a goal in Vietnamese. Transcript repair runs before protected
values reach tools. `prepareConversationTurn` selects or continues one durable
task, reuses confirmed context, asks only required clarification, and exposes only
the tools for the current step. `withSafety` then runs self-service actions,
prepares elder-confirmable actions, and blocks prohibited actions. Tool results
advance, wait, fail, or replan the task; only observed external evidence may mark
external work complete.

The five current demo stories are appointment, replanning, lost outside, scam
protection, and emergency response. They use the existing conversation model;
there is no multi-agent runtime on this path.

## OUTSIDE CURRENT DEMO

Cognitive and wellbeing research, wearables/WHOOP, companionship, specialist-agent
experiments, future providers, and the older caregiver coordination workflow are
retained but are not claims of the current hackathon demo.

## Retained C3/C4 compatibility coordinator

The case routes below remain because the caregiver surface and older demo scripts
still call them. They are not the core task-assistant state machine and should not
be used to infer that ordinary elder tasks require caregiver approval.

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

Local verification commands are the backend agent tests, the focused demo regression,
backend typecheck, repository verification scripts, and `git diff --check`. The
household deletion barrier gives an in-process/file-store guarantee; it is not a
distributed guarantee. Live Mongo, multi-process deletion safety, deployed service,
live-provider fulfilment, and release readiness remain unproved.

## Web location-recovery boundary

The Node backend cannot read browser or native-phone geolocation. `getCurrentLocation`
therefore returns either an explicit unavailable/permission-denied result or configured
`LOCATION_DEMO_*` data labelled `demo_adapter`. Saved home and trusted contacts reuse
the household-scoped profile/contact collections. Navigation returns a sanitized Google
Maps handoff with `navigationStarted: false`; opening it is not arrival evidence.

## External action adapter

External provider work uses one bounded adapter over the durable task step. `prepare`
stores a provider-labelled `prepared` envelope while the step remains executing.
`execute` records either `handed_off` or `waiting_external` and moves the task to
`waiting_external`. `observe` reads one provider result without mutating task state;
`resume` obtains its own provider observation and completes only when that result
contains provider evidence, or records a provider failure. Thus prepare, execution,
handoff, and completion remain separate.

The first implementation is `clinic-sandbox`: a deterministic, explicitly labelled
demo provider with no real booking semantics. Its optional browser path uses
`playwright-core` with an installed browser to open the repository-owned Demo Clinic
page, locate the fixed demo appointment, fill the date/time/destination fields, submit,
and record the page's structured confirmation or failure. It accepts only a local file
or loopback URL, uses fake identifiers, a 2.5-second action timeout, a 0.5-second
observation timeout, and at most two browser attempts. Browser state and selectors stay
inside the provider; core task orchestration sees only the external-action envelope.
Existing manual clinic, ride, navigation, and emergency handoffs are unchanged.
Trusted-contact calls and manual location sharing require elder confirmation. Neither
tool calls a person or sends location automatically, and no child is notified by default.
