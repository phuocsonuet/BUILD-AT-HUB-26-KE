# Evaluation protocol

**Protocol version:** v1.2 amendment, 2026-08-09
**Status:** current protocol for the locally accepted C3/C4 implementation and
focused evidence. It supersedes v1.0's Class R definition;
v1.0 and `evidence/generated/agentic-e2e.json` remain historical 2026-08-05
multi-agent artifacts and are not reproducible C3/C4 evidence. Local C4
acceptance is not release, deployment, live-health, or workflow-execution evidence.

## Evidence classes

| Class | Current scope | Status |
|---|---|---|
| R — runtime | C3 lifecycle and C4 constrained appointment behavior; authority, operation-scoped idempotency, crash recovery, budget, redaction, and public HTTP behavior | Local proof exists in focused tests; no generated C3/C4 aggregate exists. |
| M — model quality | Tool choice, argument quality, protected fields, clarification, under/over-action, latency, malformed structured output | Rules retained; blocked on BLK-011 for LFM measurement. |
| S — speech | STT/TTS quality and protected-field survival | Rules retained; no live end-to-end voice claim. |

## Class R — C3/C4 proof

Run the focused C3/C4 suite from `backend/vercel-agent`:

```text
node --import tsx --import ./tests/model-profile-test-bootstrap.ts --test tests/c3-kernel.test.ts tests/cases-http.test.ts tests/appointments.test.ts tests/c4-appointment-http.test.ts
```

The current local result is 40/40. It covers the one durable coordinator,
exact eight-state transition and authority matrix, and the two active runtime
collections (`care_cases` and `care_events`); validated event/case/envelope corruption refusal;
operation-scoped historical idempotency; no decision-seam rerun after a
post-CAS/pre-event crash; eight real decisions then budget exhaustion without a
ninth seam call; concurrent creation; redacted create/list/detail; cancellation
preconditions/replay/conflict; deterministic process-local in-flight deletion
races; auth boundaries; and C4 route and constrained appointment behavior.
C4 availability and real booking remain unavailable, so every result is
`booked: false`; an acknowledgement records only a local manual clinic-contact
request and never evidence that a clinic was contacted or an appointment was
confirmed. Only configured caregiver-visible HTTPS or phone handoffs may be
exposed. This does not establish distributed/multi-process deletion safety,
live Mongo behavior, release, deployment, live health, or workflow execution.

Class R no longer claims the deleted multi-agent runtime or routing, cross-agent
handoff, automatic retries, tool budgets beyond the eight-decision C3/C4
boundary, or `agentic-e2e` aggregate metrics. A future generated C3/C4
aggregate must declare this v1.2 version and its scenario set; none exists now.

## Class M and S governance retained from v1.0

Every M or S result must record commit, protocol version, exact model ID and
revision/quantization, model location, endpoint, runtime and version, device,
sampling parameters, scenario-set version, sample count, date, evidence class,
speech configuration where applicable, and non-empty limitations. Missing fields
invalidate the run. Synthetic and real-speaker speech results must remain
separate; real audio is never committed. A model change reruns M and S.

Valid current commands:

```text
npm run eval:track2 --prefix backend/vercel-agent
npm run eval:track3 --prefix backend/vercel-agent
npm run eval:track4 --prefix backend/vercel-agent
npm run eval:voice --prefix backend/vercel-agent
```

No metric may be described as clinical performance. BLK-011 remains open: no
served local LFM weights or Class M/S run evidence is claimed.
