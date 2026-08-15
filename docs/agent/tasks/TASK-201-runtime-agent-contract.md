# TASK-201 — Runtime-agent and appointment lifecycle contract

## Opus mode

Deep planning → contract authoring → verification against source → separate review pass.

**This task writes no runtime code.** Its only outputs are decision records, this packet, and a report. TASK-202 may not begin until the review verdict here is `accept`.

## Objective

One accepted, source-traced contract that defines the Kề runtime agent system precisely enough that TASK-202 through TASK-208 can be implemented without re-litigating architecture, and strictly enough that no agent can self-approve, exceed its role, or claim an appointment is booked.

## Why this task exists

The current runtime is a single `generateText({ maxSteps: 10 })` call per HTTP request
([index.ts:1199](backend/vercel-agent/src/index.ts#L1199), [index.ts:1293](backend/vercel-agent/src/index.ts#L1293), [index.ts:1320](backend/vercel-agent/src/index.ts#L1320)).
It holds no case, no plan, and no state that survives the response. Per governing plan §10B that is a
useful assistant, not the agentic system the competition claim rests on. Everything in Phase 2
depends on the contract this task fixes.

## Authoritative inputs (read, not assumed)

| Concern | Source of truth |
|---|---|
| Model call path | `backend/vercel-agent/src/agent.ts`, `index.ts` `/api/voice-chat`, `/api/chat`, `/api/generate` |
| Tool registry | `backend/vercel-agent/src/tools/index.ts` — `withSafety(rawTools)` |
| Safety gate | `backend/vercel-agent/src/safety.ts` |
| Action states, public projection | `safety.ts:49-58`, `actionStatus.ts:4-12` |
| Household scoping | `scopedDb.ts`, `requestContext.ts` |
| Appointment behaviour | `tools/appointments.ts`, `providers/clinics.ts` |
| Caregiver approval route | `index.ts:348` `/api/pending-actions`, `index.ts:385` decision route |
| Idempotent event pattern already in use | `referrals.ts:64-77`, `:138-191` |
| Storage backends | `db.ts`, `fileDb.ts` |
| Accepted service semantics | DEC-008 |

## Deliverables

1. `docs/agent/DECISIONS.md` — DEC-015 through DEC-021.
2. This packet.
3. `docs/agent/reports/TASK-201-report.md` — ten-field contract, including the review verdict.
4. `docs/agent/BLOCKERS.md` — BLK-008 (pending-action TTL), BLK-009 (action-state vocabulary drift).
5. `docs/agent/MASTER-PLAN.md` — task status and the two prerequisite tasks TASK-200A/200B.

## Files allowed to change

- `docs/agent/DECISIONS.md`
- `docs/agent/BLOCKERS.md`
- `docs/agent/MASTER-PLAN.md`
- `docs/agent/tasks/TASK-201-runtime-agent-contract.md`
- `docs/agent/reports/TASK-201-report.md`

## Files that must not change

- Every file under `backend/`, `frontend/`, `shared/`, `scripts/`, `evidence/`. This task is a
  contract, not an implementation. A source edit here would be scope drift into TASK-202.
- Canonical documents (`README.md`, `docs/ARCHITECTURE.md`, `docs/SAFETY.md`, `docs/PRIVACY.md`,
  `docs/IMPLEMENTATION-STATUS.md`, `docs/DEMO.md`). They describe the shipped release; they are
  updated when the runtime exists, not when it is designed.

## Required behavior of the contract

1. Name exactly four runtime roles, each with responsibilities, restrictions, and a tool allowlist.
2. Define the persisted entities and say which existing store each piece of evidence lives in.
3. Make agent self-approval and agent self-certified completion **structurally** impossible, not
   prompt-discouraged.
4. Define budgets, stop conditions, and what a pause costs.
5. Define resume idempotency using a mechanism already proven in this repository.
6. Define the appointment case lifecycle with non-overlapping state meanings, and state which
   transitions are legal.
7. Keep the case-status vocabulary strictly separate from the tool action-state vocabulary, and
   forbid mapping `action.state = "completed"` onto any case state meaning the appointment happened.
8. Say which decisions are model-assisted and which are deterministic.
9. Record every defect found while tracing the contract against source, as its own blocker — not as
   a silent assumption that the flow will work.

## Non-goals

- No runtime code, schema migration, test, or UI.
- No fix for BLK-004 (voice credential forwarding) or BLK-005 (voice-consent enforcement). Both are
  real and both are separate bounded tasks with their own regression tests.
- No prompt-injection mitigation. Phase 3 owns it; this contract only preserves the provenance field
  the mitigation will need.
- No new agent framework, no second safety system, no replacement of the AI SDK.
- No medical scope claim. MR-001/002/003 are deferred and no claim is upgraded by that deferral.

## Acceptance criteria

- Every factual claim about current behaviour in DEC-015…DEC-021 cites a file and line, and that
  line says what the claim says it says.
- The contract names a structural reason — not a rule — why an agent cannot write its own approval
  or completion evidence.
- The appointment lifecycle has no two states that could both truthfully describe the same moment.
- No proposed state name collides with a `safety.ts` `ActionState` value while carrying a different
  meaning.
- The review pass reproduces at least one way the contract could be violated and shows the contract
  closes it.
- A verdict of `accept`, `accept with fixes`, or `reject` is recorded.

## Verification commands

```bash
git diff --stat                    # documentation only; no source path may appear
npm test                           # unchanged green baseline — this task changes no code
npm run validate:evidence
```

## Required report

`docs/agent/reports/TASK-201-report.md`, ten-field contract, plus the review verdict and the
single recommended next task.
