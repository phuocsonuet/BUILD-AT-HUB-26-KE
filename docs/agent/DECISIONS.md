# Accepted Decisions

**Document status:** Active decision log  
**Baseline commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`

## DEC-001 — Repository truth hierarchy

**Date:** 2026-08-03  
**Status:** Accepted

Current code/configuration outranks current Markdown claims; tests and generated runtime output rank next, followed by Git history, this active plan/accepted decisions, verified canonical documents, and historical/draft/unverified documents.

**Evidence:** governing Sol-orchestrated technical plan and clean baseline inspection at the commit above.

## DEC-002 — Feature work remains frozen during Phase 0

**Date:** 2026-08-03  
**Status:** Accepted

Only audit, evidence, coordination, canonical-document migration, and reviewed deletion work may proceed until the documentation truth-reset exit criteria pass.

## DEC-003 — Current client and runtime topology

**Date:** 2026-08-03  
**Status:** Accepted

The checked-out release is web-only. It has one Next.js application with six routes: `/`, `/elder`, `/login`, `/caregiver`, `/caregiver/settings`, and `/caregiver/transcript`. There is no Expo/React Native dependency, script, configuration, or directory at HEAD. Git history shows `mobile/` was deleted in commit `5d816e6`.

The runtime has three services: FastAPI analytics/voice on port 8000, Express agent on port 3001, and Next.js web on port 3002. `shared/` is a code module, not a fourth runtime service.

**Evidence:** root/frontend/agent/Python manifests; frontend route tree and successful build; `evidence/generated/runtime-baseline.json`; `git log --all -- mobile`.

## DEC-004 — Historical baseline model/provider contract

**Date:** 2026-08-03  
**Status:** Historical baseline; superseded for current conversational routing by DEC-025 amendment C2.

The conversational model path is locked in code to CKEY's OpenAI-compatible `https://ckey.vn/v1` endpoint and `deepseek-v4-flash`, configured by `OPENAI_API_KEY`, `LLM_BASE_URL`, and `MODEL_ID`. Local speech uses gipformer STT and VieNeu TTS with piper fallback. Claude, Anthropic, and AI Gateway instructions are historical and must not appear as current setup.

The locally installed extraneous `@ai-sdk/anthropic` package is not declared, imported, or selected by the runtime. It is a local install anomaly, not architecture evidence.

**Evidence:** `backend/vercel-agent/src/agent.ts`, `backend/analysis/ai_summary.py`, `.env.example`, manifests, and TASK-002 baseline.

> **C2 pointer (2026-08-05):** the CKEY-only contract above describes the
> baseline. Current conversational routing uses explicit `local`, `web-demo`,
> and `test` profiles under DEC-025 amendment C2; CKEY is `web-demo` opt-in.
> `backend/analysis/ai_summary.py` remains separately CKEY-specific for derived
> metrics only.

## DEC-005 — Verification truth and current counts

**Date:** 2026-08-03  
**Status:** Accepted for baseline commit only; **amended 2026-08-04 by DEC-013 — the analytics figure below is not reproducible**

At `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`, `npm test` passed: evidence 1/1, analytics 99/99, agent 72/72, and five frontend test scripts. Both TypeScript typechecks and the Next.js production build passed. Frontend scripts do not emit a unified assertion count, so no frontend assertion total may be claimed.

> **Amendment (2026-08-04, DEC-013).** An independent rerun at the same commit produced analytics **98 passed / 1 failed**. `tests/test_voice.py::test_speed_control_is_perceptible[vieneu]` is flaky. The correct current statement is **98–99 of 99 analytics tests, with one known-flaky test**. Typecheck, build, and normal evidence validation reproduced exactly. No canonical document may cite "99/99".

Strict evidence validation is not release-ready: it rejects two non-accepted claim states and placeholders in four old submission documents. Live health/demo status is unverified because no localhost services were running during TASK-002. Canonical documents may state the exact baseline result and its commit/date, but may not turn it into a timeless count or a live-demo pass.

**Evidence:** `docs/agent/reports/TASK-002-report.md` and `evidence/generated/runtime-baseline.json`.

## DEC-006 — Authentication and rate-limit coverage

**Date:** 2026-08-03  
**Status:** Accepted

Kề has signed HMAC `ke_session` authentication shared by FastAPI and Express, caregiver credential login, and elder pairing with a single-use code on supported single-host storage. The agent protects every browser/API route below `/api` except public health and the separately authenticated internal tool runner; role-specific routes add caregiver or elder restrictions. FastAPI protects speech, analysis, consent, media, wearables, and personal-data routes with session/caregiver dependencies; identity/status and health endpoints remain intentionally public. The WHOOP callback is an OAuth callback and relies on provider state rather than the session cookie.

Rate limiting exists only for public caregiver-login and elder-pairing attempts. It is bounded and in-process. There is no general STT/TTS, chat, or API rate limiter and no distributed limiter.

**Evidence:** `backend/auth.py`, `backend/auth_controller.py`, `backend/server.py`, FastAPI routers, `backend/vercel-agent/src/auth.ts`, `backend/vercel-agent/src/index.ts`, and passing auth/route tests.

## DEC-007 — Consent and delete-my-data coverage

**Date:** 2026-08-03  
**Status:** Accepted

The elder UI exposes four independent choices—voice processing, transcript storage, family sharing, and communication trends—defaulting to false. It synchronizes them to authenticated analytics endpoints. Server enforcement prevents communication analysis, transcript storage, or family sharing when the relevant permission is absent; a local-only pending state is visible when synchronization fails. The UI also blocks capture when voice-processing consent is absent, but the authenticated FastAPI `/voice/stt` and `/voice/tts` routes do not independently enforce that stored consent. Canonical copy must not broaden analysis/storage/sharing enforcement into an end-to-end voice-processing guarantee.

`POST /privacy/delete` is an analytics-only deletion surface. `transcripts` nulls stored transcript text while retaining metrics. `everything` deletes analytics sessions and the personal baseline. It does not delete consent history, agent conversations/configuration/action data, referrals, media, wearables, integration state, pairing state, or browser storage. Canonical copy must not call this full-platform deletion.

**Evidence:** `backend/consent.py`, `backend/server.py`, `backend/analysis/store.py`, `frontend/src/components/elder/Conversation.tsx`, `frontend/src/lib/api.ts`, and related passing tests.

## DEC-008 — Current service-action semantics

**Date:** 2026-08-03  
**Status:** Accepted

- Appointment availability and booking are unavailable. After caregiver approval, Kề records a manual clinic-contact request and may expose a configured caregiver-only HTTPS/phone handoff. It always stores/returns `booked: false` without explicit provider confirmation.
- Ride data is estimated/demo-labelled and confirmation yields app/phone handoff actions; it never means a car was ordered.
- Pharmacy refill records notify the family that medicine is running low. No purchase tool exists.
- Bill marking changes Kề's local record; it is not a payment rail.
- Email can send only when explicitly configured and outside demo mode, but the current medium-risk confirmation path remains a known indirect-prompt-injection weakness scheduled for Phase 3.
- Existing generic action states describe the safety gate but do not yet implement the appointment lifecycle required by the governing plan.

**Evidence:** appointment/ride/pharmacy/bill/email tools, providers, `backend/vercel-agent/src/safety.ts`, action-status code, and passing appointment/safety/handoff tests.

## DEC-009 — Public environment schema must follow code

**Date:** 2026-08-03  
**Status:** Accepted; repair required in Phase 0

The canonical environment reference must distinguish Next.js proxy variables (`AGENT_ORIGIN`, `ANALYTICS_ORIGIN`) from CLI demo targets (`AGENT_URL`, `ANALYTICS_URL`), use `GMAIL_APP_PASSWORD` because that is what the mail tool reads, route WHOOP callbacks to `/caregiver` rather than nonexistent `/dashboard`, remove obsolete `CAL_API_KEY`, and document the implemented `CLINIC_CONTACT_*` handoff variables. This is configuration-documentation drift, not a new feature.

**Evidence:** `.env.example`, `frontend/next.config.ts`, `scripts/demo.mjs`, `backend/whoop/controller.py`, `backend/vercel-agent/src/tools/email.ts`, and `backend/vercel-agent/src/providers/clinics.ts`.

## DEC-010 — Documentation disposition and deletion boundary

**Date:** 2026-08-03  
**Status:** Accepted

`docs/agent/MASTER-PLAN.md` is the only active general execution plan. `README.md`, `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION-STATUS.md`, `docs/SAFETY.md`, `docs/PRIVACY.md`, and `docs/DEMO.md` will be rewritten from the accepted baseline. `docs/RESEARCH.md` remains a research record, not product truth. `docs/competition/2026/11-phan-hoi-vong-1-va-ke-hoach-sua.md` remains the dated round-one feedback record; `14-multi-household-migration.md` remains a deferred plan and does not establish multi-household readiness.

After valid links, feedback, safety boundaries, deployment facts, and evidence references are migrated, TASK-006 will delete these superseded active-tree documents rather than archive copies in-tree:

- `backend/vercel-agent/TEST_PROMPTS.md`;
- `docs/TASKS.md`;
- `docs/competition/2026/00-claim-ledger.md` through `10-terra-execution-backlog.md`;
- `docs/competition/2026/12-ke-hoach-ky-thuat.md`;
- `docs/competition/2026/13-sol-technical-remediation-plan.md`;
- `docs/competition/2026/README.md`.

Git history remains the archive. Deletion is blocked until canonical replacements exist, strict evidence no longer depends on the old submission paths, and inbound references are repaired.

**Executed 2026-08-04 by TASK-006.** All 16 paths deleted with `git rm`. Preconditions were met first: canonical replacements accepted (TASK-005A–I), inbound references repaired (`PRODUCT.md`, `docs/competition/2026/11-…`), and the one durable item not already captured — the caution against exporting project LLM keys to OS-level environment variables — migrated into `.env.example`.

Two code changes followed as direct consequences, both recorded in `reports/TASK-006-report.md`: `scripts/validate-evidence.mjs` had a hardcoded submission-document list naming six deleted files, and `evidence/tests/evidence-registry.test.mjs` asserted on the failure those files produced. Strict evidence dropped from 6 errors to 2; the remaining 2 are legitimate claim states awaiting Phase 1.

Surviving in `docs/competition/2026/`: `11-phan-hoi-vong-1-va-ke-hoach-sua.md` (round-one feedback record) and `14-multi-household-migration.md` (deferred design), per this decision.

## DEC-011 — Authenticated voice chaining is broken at the service boundary

**Date:** 2026-08-03  
**Status:** Accepted release-blocking finding

The Express `/api/voice-chat` route is protected by the shared signed-session middleware. Its server-to-server calls to FastAPI `/voice/stt` and `/voice/tts`, however, forward neither the incoming `ke_session` cookie nor an `Authorization` bearer token. Both FastAPI routes require a valid signed session. With authentication correctly configured, the current chained voice path therefore receives `401` from FastAPI and cannot complete end to end.

This is separate from the voice-consent enforcement gap in DEC-007: forwarding a valid session repairs authentication but does not by itself prove the stored `voice_processing` permission is enforced at the FastAPI voice boundary. No canonical or release document may call the live voice-chat path verified until both boundaries have focused tests and the live health/demo gates run.

**Evidence:** `backend/vercel-agent/src/index.ts` (`/api` middleware, `transcribeAudio`, `textToSpeech`), `backend/voice/controller.py`, and direct Sol source review on 2026-08-03.

### DEC-011 amendment — bearer forwarding repaired locally

**Date:** 2026-08-05
**Status:** Current local implementation resolution; DEC-011 above remains the historical finding

Express now forwards the caller's bearer session to both FastAPI speech routes,
and local forwarding tests cover that handoff. The two services have not been
started together and driven through an end-to-end voice flow, so this resolution
does not establish live or production voice readiness.

## DEC-012 — Raw-audio reporting and transcript retention are narrower than old copy

**Date:** 2026-08-03  
**Status:** Accepted

No checked-in code writes uploaded raw audio to persistent storage. `STORE_RAW_AUDIO` is read into health, session metadata, and privacy-summary fields, but setting it to true does not activate a raw-audio persistence implementation. Current documentation must state the observed no-write behavior and must not describe this flag as an implemented opt-in recorder; generated evidence must distinguish configuration/reporting from an actual stored artifact.

Transcript expiry is applied inside `save_session()` when a new analytics session is written. `list_sessions()` and the privacy-summary path do not run expiry, and there is no background retention job. The accurate current boundary is therefore “90-day transcript expiry is applied on a later session save,” not continuous or scheduled 90-day deletion.

**Evidence:** repository-wide `STORE_RAW_AUDIO` read scan; `backend/voice/controller.py`; `backend/analysis/store.py`; `backend/server.py`; direct Sol source review on 2026-08-03.

**Independently confirmed 2026-08-04** (`reports/TASK-002B-report.md` §4). One addition: `backend/voice/controller.py:43` states "Nothing is written to disk unless STORE_RAW_AUDIO is on," which implies an opt-in recorder that does not exist. Correct that docstring when the voice routes are next edited.

## DEC-013 — Opus solo restart: acceptance reset and baseline correction

**Date:** 2026-08-04  
**Status:** Accepted  
**Run ID:** `OPUS-SOLO-2026-08-04`

The Sol–Luna run is superseded. A single Opus Lead Executor now owns planning, implementation, verification, and review, alternating explicitly between those four modes. Ownership labels "Sol", "Luna xHigh", and "Luna Max" are retired wherever they appear in active records.

The working tree is preserved exactly as the previous run left it: 3 modified tracked files and 33 untracked files, nothing committed, HEAD unchanged at `8a3e3d9`. No reset, clean, checkout, stash, or overwrite was performed.

Acceptance is reset. Every previous result is `unverified` unless independently reconfirmed in `LEGACY-RUN-TRIAGE.md`. Reconfirmed and carried forward: DEC-001, DEC-002, DEC-003, DEC-010, DEC-011, DEC-012, and the fail-closed session dependency underpinning DEC-006. Still unverified and scheduled: DEC-004, DEC-008, DEC-009, and the full DEC-006 route audit.

**Baseline correction.** DEC-005's "analytics 99/99" is not reproducible; see the amendment above and BLK-007.

**Evidence:** `RESTART-BASELINE.md`, `LEGACY-RUN-TRIAGE.md`, `reports/TASK-002B-report.md`.

## DEC-014 — Voice-processing consent has no server-side enforcement point

**Date:** 2026-08-04  
**Status:** Accepted release-blocking finding; supersedes the narrower wording in DEC-007

DEC-007 recorded that the FastAPI voice routes "do not independently enforce" stored voice-processing consent. The accurate boundary is stricter: `may_process_voice`, computed at `backend/consent.py:54`, is **read by no caller anywhere in the backend**. `backend/voice/controller.py` does not import the consent module; its only guard is `require_session`.

The three sibling permissions are all enforced — `may_share_with_family` at `backend/server.py:109`, `may_analyse_trends` at `:167`, `may_store_transcript` at `:211`. Voice processing is the single gap in an otherwise-implemented pattern, and it is the one item the consent module's own docstring describes as "Without this nothing works."

The sole gate is the elder UI in `frontend/src/components/elder/Conversation.tsx`, which any authenticated caller bypasses by calling the API directly.

No canonical, privacy, or release document may describe voice-processing consent as enforced. The correct current statement is: **the elder UI blocks capture without consent; the server does not.**

**Evidence:** `reports/TASK-002B-report.md` §3; consumer scan of `may_process_voice` across `backend/` and `shared/`.

### DEC-014 amendment — C1 signed-subject voice boundary

**Date:** 2026-08-05
**Status:** Current local implementation resolution; DEC-007 and DEC-014 above remain historical findings

The historical conditions in DEC-007 and DEC-014 were repaired by C1. Both
`/voice/stt` and `/voice/tts` now depend on a real `require_session`-rooted
voice-processing dependency. It permits only `role == "elder"` and reads
current `voice_processing` consent for the signed non-empty `claims["sub"]`;
it does not use configured `ELDER_ID` or request-selected identity. Missing,
invalid, expired, and wrong-household sessions remain authentication failures.
Valid caregiver, unconsented, and withdrawn sessions are authorization failures,
and none reaches STT transcription or TTS synthesis.

**Evidence:** `backend/tests/test_voice_boundary.py` (14 real-token boundary
tests for both routes), `backend/tests/test_voice.py -k consent` (3 passing
regressions), and `npm.cmd test` (119 analytics tests passed). Express bearer
forwarding is fixed in code, but the two services have not been driven end to
end; this amendment does not establish production or live voice readiness.

---

**Phase 2 — runtime agent contract (TASK-201).** Decisions DEC-015 through DEC-021 form one contract. They are accepted together and none stands alone. Every current-behaviour claim below is traced to a file and line at commit `454552d`.

## DEC-015 — Four runtime roles, and the boundary against the development executor

**Date:** 2026-08-04  
**Status:** Accepted

The Opus Lead Executor is a development-time role. It is not a product feature and may never be counted toward the agentic-AI claim. The shipped runtime contains exactly four product agents:

| Role | Responsibility | May never |
|---|---|---|
| **Care Coordinator** | Create/reopen a `CareCase`, emit one typed plan, delegate typed tasks, observe results, choose the next permitted task, pause at human gates, stop at a terminal state or budget limit. | Call any product tool. Approve its own plan. Write approval or completion evidence. |
| **Appointment Navigator** | Extract and validate appointment-support fields; classify each as known, missing, ambiguous, or conflicting; request clarification through the coordinator; emit one validated appointment artifact. | Diagnose, judge medical necessity, choose a specialty, invent availability, or contact a provider. |
| **Family Liaison** | Build the caregiver review packet from validated fields and fixed templates; show the elder's original words separately from normalised fields; state what will be shared and what has *not* happened; prepare the caregiver-gated action. | Generate the approval payload, alter a protected field after preparation, or interpret silence or a generic elder "vâng" as caregiver approval. |
| **Follow-up / Status** | Resume a case from a persisted human or external event; record observations; retry transient failures within budget; surface stale cases; close a case only against completion evidence it did not write. | Manufacture an acknowledgement. Advance a case on its own say-so. |

The Follow-up/Status agent is **deterministic** — an event-driven worker, no model call. A rule that code can state reliably does not get an LLM.

The deterministic safety kernel in `backend/vercel-agent/src/safety.ts` is **not** an agent and is not replaced, wrapped, or duplicated. No second safety system is introduced.

**Evidence:** governing plan §10C; current single-turn call path at `index.ts:1199`, `:1293`, `:1320`.

## DEC-016 — Four collections, and evidence held by reference

**Date:** 2026-08-04  
**Status:** Accepted

The runtime persists four collections through `getScopedDb()`, which structurally stamps and filters `household_id` on every operation (`scopedDb.ts:20-63`) — household isolation is inherited, not re-implemented.

```text
care_cases    case_id, case_type, status, goal_text, created_at, updated_at,
              closed_reason, demo_mode
agent_runs    run_id, case_id, status, pause_reason, steps_used, tool_calls_used,
              started_at, deadline_at, ended_at
agent_tasks   task_id, run_id, case_id, agent, intent, input, output, status,
              attempts, reason_code, timestamps
agent_events  _id (deterministic), case_id, run_id, task_id?, kind, payload,
              provenance, occurred_at, demo_mode        [append-only]
```

The governing plan lists nine record types (§10D). Five of them — `AgentEvent`, `AgentArtifact`, `Observation`, `ApprovalRecord`, `HandoffRecord` — are one append-only event stream discriminated by `kind`: `plan_created`, `task_started`, `observation`, `artifact`, `clarification_requested`, `clarification_answered`, `approval_requested`, `approval_resolved`, `handoff_sent`, `external_acknowledged`, `retry_scheduled`, `budget_exhausted`, `case_closed`. Four stores instead of nine, with no lost distinction.

**The structural bar on self-approval.** `ApprovalRecord` and `CompletionEvidence` are *not agent data*. They are references:

- `approval_resolved.payload = { action_id, decision, decided_by }` mirrors a row in `action_log` that only `confirmAction`/`cancelAction` write, reached only from a route that fixes the actor server-side from the session (`index.ts:376-378`, `:385`, `:428`).
- `handoff_sent.payload = { appointment_request_id, channel }` references the row `tools/appointments.ts:62` writes.
- `external_acknowledged` is writable only by a route holding an authenticated caregiver session or a future authenticated inbound adapter — never from inside an agent step.

An agent therefore cannot forge an approval, because the approval does not live in a store the agent writes to. Before advancing past a human gate the runtime **re-reads the authoritative record** via `getActionStatus()` (`actionStatus.ts:99`) and refuses to move if it disagrees. This is the same reasoning that makes the existing gate work: the model cannot manufacture an `actionId` that maps to a stored pending action (`safety.ts:11-13`).

No chain-of-thought is persisted. Stored: the plan, the selected action, validated fields, observations, policy decisions, user-visible rationale, and evidence references.

## DEC-017 — Typed delegation and per-agent tool allowlists

**Date:** 2026-08-04  
**Status:** Accepted

Agents communicate through validated typed records. There is no free-form natural-language channel between agents, and no agent-to-agent chat. A task's `input` and `output` are zod-validated at both the producing and consuming boundary; malformed output fails the task closed, exactly as the gate already does for malformed tool arguments (`safety.ts:350-357`).

| Agent | Allowlist |
|---|---|
| Care Coordinator | **empty** — delegation only |
| Appointment Navigator | `getUserProfile`, `getEmergencyContacts`, `getUpcomingAppointments`, `getEventTypes`, `getAvailableSlots` — all `low` in `RISK` (`safety.ts:77-96`), all read-only |
| Family Liaison | `bookAppointment` — prepare only; it is `high` (`safety.ts:109`) so the gate returns `pending_caregiver` and does not execute (`safety.ts:369-372`, `:412`) |
| Follow-up / Status | **empty** — reads action status, writes events |

`confirmAction` and `cancelAction` appear in **no** allowlist. They are reachable only from `/api/pending-actions/:actionId/:decision` (caregiver) and `/api/elder-actions/:actionId/:decision` (elder), both of which take the actor from the session rather than the request body.

An agent/tool pair absent from this table is rejected before the call, mirroring the existing fail-closed default where an unclassified tool is treated as `high` (`safety.ts:124-126`).

## DEC-017B — Amendment: `redirected` is an agent status, and an urgent concern uses it

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-017 and DEC-019, recorded at TASK-204

DEC-017 gave agents five outcome statuses: succeeded, needs_clarification, awaiting_caregiver, awaiting_external, failed. Building the Appointment Navigator showed a sixth case that none of them describes honestly.

When an older adult says something urgent — chest pain, a fall, the wrong medicine taken — inside what began as an appointment request, the right behaviour is to stop and send them to a person. Modelling that as `failed` meant the runtime would retry it twice and then record `failed`: the system trying again to arrange a Friday appointment for someone describing chest pain, then giving up and calling that an error. Modelling it as `needs_clarification` would be worse, because nothing needs clarifying.

`redirected` maps to a cancelled task and a cancelled case with reason code `redirected_to_human`. It is never retried. `planned -> cancelled` was already a legal transition, so the lifecycle in DEC-019 is unchanged.

**The trigger is a keyword redirect, not triage.** Six Vietnamese substrings — the exact list already carried in the elder-facing system prompt, with a test asserting the two have not drifted apart. It has had no medical review; MR-002 is deferred. No document may describe it as clinical triage, symptom detection, or an emergency system.

It fails safe by design, and the asymmetry is why loose matching is correct here: a false match costs an older person one unnecessary "please ring your family"; a miss costs a chest-pain complaint being turned into an appointment request. The deterministic check also runs *before* the model is called, so it still fires when the provider is unavailable.

**Evidence:** `backend/vercel-agent/src/agents/navigator.ts`, `contracts.ts`, `runtime.ts`; `tests/navigator.test.ts`; `reports/TASK-204-report.md`.

## DEC-018 — Budgets, stop conditions, and resume idempotency

**Date:** 2026-08-04  
**Status:** Accepted

Per run: **8 agent steps**, **6 tool calls**, **2 retries** per task, **1 active run per case**, **120 s wall clock**. Exceeding any limit writes `budget_exhausted` and stops the run; it never degrades into an unbounded loop or a silent success.

A pause costs nothing. Resuming starts a *new* run with a fresh budget, so a caregiver taking two days to answer is not penalised — but a case is capped at **5 runs total**, so a pause/resume cycle cannot become an unbounded loop by another name. All six numbers are configuration, and changing one requires re-running the Phase 2 acceptance tests.

**Idempotency.** Every `agent_events` document uses a deterministic `_id` of `sha256(case_id : kind : idempotency_key)` written with `replaceOne(..., { upsert: true })`. A duplicate resume — a double-clicked approval, a retried webhook — collapses onto the same document and produces no second side effect. This is not new machinery: `referrals.ts:64-66` and `:186` already use exactly this pattern, and it behaves identically on MongoDB and the file store (`fileDb.ts:227-246`).

Run claiming uses the same deterministic-upsert trick rather than a lock.

> `ponytail:` a deterministic `_id` upsert is an atomic claim under MongoDB's unique `_id`, and under the file store only because a single Node process serialises the read-modify-write. A multi-process deployment on the file backend has no atomic claim. Acceptable now — the release is single-process and single-household. Upgrade path: require MongoDB for multi-process, which B3 needs anyway.

**Restart survival.** Pending actions are already written through `getDb()` (`safety.ts:234-242`), which returns the file store when MongoDB is absent (`db.ts:32-39`) — so a pending caregiver approval survives a process restart today. The in-memory `Map` is a cache in front of it, not the store.

## DEC-019 — Appointment case lifecycle, and its separation from action states

**Date:** 2026-08-04  
**Status:** Accepted

`care_cases.status` is a **different axis** from `action_log.state`. One describes a goal; the other describes a single tool call. They are never assigned to each other, never stored in the same field, and never share a locale key namespace.

**The single most important rule in this contract:** `confirmAction` returning `state: "completed"` (`safety.ts:552`) means *the tool ran*. For `bookAppointment` the tool records a manual-contact request and returns `booked: false` (`tools/appointments.ts:66-79`). The runtime must therefore map that action completion to case status **`handed_off`** and never to `completed`. Any code that maps action `completed` → case `completed` is a defect, and Phase 2 carries a test that fails if it appears.

Eleven case states. The governing plan §16 suggests fourteen; `draft`, `handoff_ready`, and `awaiting_external` are dropped because each names the same instant as its neighbour and an honest lifecycle cannot have two states that are both true at once.

| State | Means exactly | Does **not** mean |
|---|---|---|
| `planned` | A validated typed plan exists | Anything has been done |
| `needs_clarification` | A required field is missing, ambiguous, or conflicting | The request was rejected |
| `awaiting_caregiver` | A prepared high-risk action is waiting on a family decision | The elder's request is complete |
| `approved` | The caregiver approved the *request* | The clinic accepted anything |
| `handed_off` | The approved request left Kề through a configured channel | It arrived, was read, or was accepted |
| `provider_acknowledged` | An external party or responsible human recorded receipt | The appointment exists |
| `completed` | Final outcome evidence exists | — |
| `rejected` | The caregiver declined | A failure occurred |
| `cancelled` | A human cancelled | It expired |
| `failed` | A step failed after its retry budget | A human decided anything |
| `expired` | A gate timed out with no human decision | Anyone declined |

Legal transitions; everything else fails closed:

```text
planned               → needs_clarification | awaiting_caregiver | failed | cancelled | expired
needs_clarification   → planned | cancelled | expired
awaiting_caregiver    → approved | rejected | cancelled | expired
approved              → handed_off | failed
handed_off            → provider_acknowledged | failed | expired
provider_acknowledged → completed | failed | cancelled
terminal              : completed | rejected | cancelled | failed | expired
```

**`completed` has no automatic path in this release.** DEC-008 stands: there is no clinic availability or booking adapter, so `provider_acknowledged` requires a human-recorded receipt and `completed` requires a further human-recorded outcome. Demo mode may not synthesise either; a demo that wants to show them must inject the events explicitly and label them `demo`, which the existing `demoMode` stamp on every record already carries (`safety.ts:172`, `referrals.ts:58-62`).

## DEC-019A — Amendment: demo mode produces no appointment request row

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-019, raised by the TASK-201 review pass

DEC-019 as first written assumed `handoff_sent.payload.appointment_request_id` always exists. It does not. `bookAppointment` is in `REAL_WORLD_EFFECT` (`safety.ts:122`), and `DEMO_MODE` defaults to on (`safety.ts:62` — `process.env.DEMO_MODE !== "false"`). So on the default configuration `confirmAction` short-circuits at `safety.ts:519-535`: it logs `completed` with `result: { demo: true }` and returns a notice saying the tool was **not** really performed. The `appointment_requests` row at `tools/appointments.ts:62` is never written.

Corrected contract:

- In demo mode the handoff evidence is the demo-labelled `action_log` row, and `handoff_sent.payload` carries `{ action_id, channel, demo: true }` with no `appointment_request_id`.
- The case still advances to `handed_off`, labelled demo end to end.
- It may **not** advance to `provider_acknowledged` or `completed`. The demo short-circuit is the absence of a real handoff, not a fast-forward through one.
- A Phase 2 test asserts that a demo run reaches `handed_off` and stops there.

This is the failure path the review was required to reproduce: without this amendment, a demo run would look for a row that does not exist, and the obvious repair — treating action `completed` as good enough — is exactly the false-booking claim DEC-019 exists to prevent.

## DEC-019B — Amendment: the resume trigger is the existing decision route

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-016 and DEC-019, raised by the TASK-201 review pass

Nothing in the contract said *what* resumes a paused case. `runPendingDecision` (`index.ts:362-379`) and its two routes know about actions, not cases, and neither emits an event the Follow-up/Status agent could observe.

Corrected contract: `POST /api/pending-actions/:actionId/:decision` and `POST /api/elder-actions/:actionId/:decision` are the sole resume triggers. After the gate returns, the route emits one `approval_resolved` event keyed on the `actionId`, which the Follow-up/Status agent consumes. Because the event `_id` is `sha256(case_id : approval_resolved : action_id)` (DEC-018), a double-clicked approval collapses onto one document and cannot resume the case twice.

The runtime must still re-read `getActionStatus(action_id)` before advancing (DEC-016) — the event says a decision was recorded, the authoritative store says what it was.

## DEC-016A — Background runs execute as role `system`, and `system` cannot approve

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-015 and DEC-016, raised by the second TASK-201 review pass

The contract never said how a resumed run reaches the database. It cannot, as written: `getScopedDb()` calls `requireTrustedHouseholdId()`, which throws when there is no AsyncLocalStorage store (`requestContext.ts:31-35`). Every existing caller establishes that context from an HTTP session. The Follow-up/Status agent resumes from a persisted event and may have no request in flight, so every one of its reads and writes would throw.

Corrected contract: a background run executes inside `withTrustedRequestContext({ householdId, role: "system" })`. `ContextRole` already admits `"system"` (`requestContext.ts:4`), so this needs no type change.

This is load-bearing, not plumbing. `confirmActionTool` rejects any role that is not `elder` or `caregiver` (`safety.ts:476-482`), and `cancelActionTool` does the same (`safety.ts:564-571`). A background agent therefore **cannot approve or cancel an action even though it holds full database access** — the existing guard already draws the line in the right place. The contract's claim that agents cannot self-approve rests on this, and it should be stated rather than assumed.

## DEC-016B — The case store holds elder speech, and no deletion path reaches it

**Date:** 2026-08-04  
**Status:** Accepted with an obligation; amends DEC-016, raised by the second TASK-201 review pass

`care_cases.goal_text` stores the elder's request verbatim. DEC-015 requires it: the Family Liaison must show the caregiver the original words separately from the normalised fields, so the caregiver can see what was actually said rather than only what was extracted. That is a real safety feature and it is not being dropped.

But it reverses a deliberate existing decision without saying so. The safety audit refuses to store speech: *"It is request-local only: the safety audit records state and actors, never speech text or parsed request arguments"* (`safety.ts:26-28`). DEC-016 would introduce the first persistent store of elder utterances in the agent service.

And nothing deletes it. `/privacy/delete` lives on the Python analytics service (`backend/server.py:291-302`) and calls `delete_everything` (`backend/analysis/store.py:181-193`), which touches `sessions.json` and `baselines.json` only. The Node agent service has **no privacy or deletion endpoint at all** — only per-record CRUD deletes for medications, contacts, and bill reminders. `action_log`, `pending_actions`, `referral_events`, and `appointment_requests` are already outside every deletion path; this contract would add four more collections, one of them holding raw speech.

Obligations, none of which may be silently skipped:

- The four new collections are household-scoped personal data and must be listed as such.
- Either Phase 2 brings them under a deletion path, or `docs/PRIVACY.md` states plainly that agent case data — including the elder's recorded words — cannot currently be deleted. That is a claim the human owner must see before release, not a gap discovered afterwards.
- Recorded as **BLK-010**. The pre-existing gap for the four older collections is B1 backlog and is not made a release gate by this contract; the *new* verbatim-speech collection is.

## DEC-016C — Care-case data is deletable; the older agent collections are not

**Date:** 2026-08-04  
**Status:** Accepted; resolves the obligation in DEC-016B, closes BLK-010

DEC-016B set an either/or: Phase 2 brings the new collections under a deletion path, or `docs/PRIVACY.md` states plainly that agent case data cannot be deleted. Phase 2 ended without deletion, so the obligation fell to disclosure — and the disclosure was written.

Reversed, deliberately, before Phase 3. `DELETE /api/cases` erases `care_cases`, `agent_runs`, `agent_tasks`, and `agent_events` for the signed household and returns a per-collection receipt.

**Why this rather than shipping the disclosure.** The pre-existing undeletable collections are accepted backlog: they predate this run, none of them stores speech, and B1 covers them. `care_cases.goal_text` is different on all three counts. It is a store of an older person's own words, it was introduced by this run nine days before the deadline, and it exists because a caregiver approving a request must see exactly what was said. Adding a new record of someone's speech and shipping it with "this cannot be erased" is a fresh choice, not an inherited constraint, and it is the wrong one for a product whose entire posture is that the person keeps control.

The design question DEC-016B raised — that an append-only audit trail is not straightforwardly deletable — turned out to be smaller than expected in this scope. `agent_events` is append-only *within a case*; erasing the case erases its trail as a unit, which is what deletion means. The safety audit that must survive is `action_log`, and it is untouched: it records state and actors, never speech.

**Scope, stated so it is not overclaimed.** Four collections. The other eleven agent collections still have no deletion path, `POST /privacy/delete` on the analytics service is unchanged, and the two calls are separate. There is no single "delete everything" button and no document may imply one.

**Left open on purpose.** Deletion is caregiver-only, matching `/privacy/delete`. Whether an elder may erase their own recorded words without a caregiver is a product decision — the case for is obvious, the case against is that it also erases the record a family relies on to coordinate care. It is recorded in `docs/PRIVACY.md` §8.9 rather than settled by whoever wrote the route.

**Evidence:** `backend/vercel-agent/src/agents/store.ts` `deleteCareCaseData`; `DELETE /api/cases` in `index.ts`; `tests/cases-http.test.ts`; `docs/PRIVACY.md` §6 and §8.9; `reports/TASK-209-report.md`.

## DEC-018A — The model's step limit must be derived from the run budget

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-018, raised by the second TASK-201 review pass

DEC-018 sets 8 agent steps and 6 tool calls per run. The existing call sites pass a constant `maxSteps: 10` (`index.ts:1205`, `:1294`, `:1321`, `chat.ts:41`). Left alone, these are two independent budget systems, and the looser one wins: one coordinator model call could take ten tool-calling steps while the runtime still believes the cap is six.

Corrected contract: every `generateText`/`streamText` call made by a runtime agent passes `maxSteps` computed from the run's *remaining* tool-call budget, never a literal. The runtime budget is authoritative; the AI SDK limit is a downstream expression of it. A Phase 2 test asserts that no agent call site passes a constant.

## DEC-021A — Amendment: the high-risk TTL is a constant, not configuration

**Date:** 2026-08-04  
**Status:** Accepted; amends DEC-021, recorded at TASK-200A

DEC-021 specified the high-risk pending-action window as "configurable and long". As implemented it is 24 hours and **not** configurable.

TASK-005G established that this repository keeps a declared-equals-readers discipline for environment variables — 72 declared, 72 read, six dead ones deleted. A new variable costs a schema entry, a documentation entry, validation, and a reader, and buys the ability to vary a value with no per-deployment reason to differ. The constant carries a comment explaining the tier boundary instead, and the regression test asserts a property (at least 12 hours) rather than the exact number, so the value can be tuned without a test rewrite.

Recorded rather than done silently: deviating from an accepted decision without saying so is how a decision log stops being evidence.

**Evidence:** `safety.ts` per-tier `PENDING_TTL_MS`; `tests/safety.test.ts`; `reports/TASK-200A-report.md`.

## DEC-020 — Which decisions are model-assisted and which are deterministic

**Date:** 2026-08-04  
**Status:** Accepted

**Model-assisted, then validated before it can have any effect:** plan generation (zod-validated against the agent/task allowlist), field extraction from the elder's utterance, choice among approved clarification templates, and elder-facing prose.

**Deterministic, never model-controlled:** routing enforcement, tool allowlists, budget accounting, every state transition, approval, handoff execution, retry scheduling, completion verification, and every structured field shown to a caregiver for approval.

The caregiver review packet is built from validated fields and fixed templates. The model may select an approved template variant; it may not author the payload or change a value inside it. This is the existing protected-span rule extended one layer up — a repaired protected value already cannot reach a tool without explicit elder confirmation (`safety.ts:322-325`, enforced at `:358-367`).

## DEC-021 — Two prerequisites the flagship flow depends on

**Date:** 2026-08-04  
**Status:** Accepted; both must land before TASK-202

Tracing this contract against source found two defects that would break the flagship flow. Neither is folded into TASK-201 or TASK-202.

**BLK-008 — the caregiver approval window is 15 minutes.** `PENDING_TTL_MS = 15 * 60 * 1000` (`safety.ts:218`) applies to every risk tier. `takePending` refuses an expired action (`safety.ts:272`) and `/api/pending-actions` filters on `expiresAt: { $gt: now }` (`index.ts:353`) — so a caregiver-gated appointment request silently disappears from the family's queue after fifteen minutes and can never be confirmed. The comment explains the intent: "an elder who walks away should not book a ride an hour later." That reasoning is right for an elder-confirmable medium-risk action and wrong for a high-risk action addressed to a family member who is at work. Fix: per-tier TTL, medium unchanged at 15 minutes, high configurable and long. Own task, own test.

**BLK-009 — the action-state vocabulary has drifted.** *(Corrected 2026-08-04: this originally said four sites. It is six. See the correction note below.)* `safety.ts:49-58` defines nine states; `actionStatus.ts:4-12` publishes seven and folds `declined` into `cancelled`; `frontend/src/lib/api.ts:608-645` declares nine including `request_prepared`, which no server path emits, plus a legacy-alias table; `shared/locales/vi.json:107-115` labels a *third* naming (`user_confirmation_required`, `caregiver_confirmation_required`) and has no label at all for `approved` or `executing`, so `LiveFeed.tsx:58-63` falls through to the generic "Đã cập nhật" and a fourth inline Vietnamese map at `:52-56` patches around it. Nothing crashes; a caregiver watching an action get approved is simply told "updated". Adding `case.status.*` on top of this without fixing it first would make a fifth vocabulary. Fix before TASK-202.

**Evidence for DEC-015…DEC-021:** every file and line cited above, read at commit `454552d`; `reports/TASK-201-report.md` records the verification and review passes.

## DEC-022 — Correction: the action-state drift is six sites, and two canonical documents were briefly wrong

**Date:** 2026-08-04  
**Status:** Accepted correction; amends DEC-021 and the TASK-200A report

Two errors made during this run, recorded because a decision log that only holds successes is not evidence.

**1. BLK-009 undercounted the drift.** DEC-021 said four sites. There are six:

| Site | Vocabulary |
|---|---|
| `safety.ts:49-58` | 9 authoritative wire values |
| `actionStatus.ts:4-12` | 7 public values; folds `declined` into `cancelled` |
| `frontend/src/lib/api.ts:608-645` | 9; adds `request_prepared`, drops `declined` |
| `shared/locales/{vi,en}.json` | 7 legacy display keys |
| `shared/product.{ts,py}` `ACTION_STATE` | 7 legacy names — **imported by nothing** |
| `LiveFeed.tsx:52-56` | an inline Vietnamese map of 3 |

Plus `agent.ts:95`, where the system prompt names `request_prepared` and `user_confirmation_required` to the model — two states the server never emits.

I found four by tracing the sites I expected and stopped. `shared/product.ts` surfaced only on a repository-wide search for the string. Its own comment points at `shared/safety.ts`, which does not exist, and nothing imports its `ACTION_STATE`. Because it has no importers, the fix for that site is deletion rather than migration — dead code carrying a legacy vocabulary is the cheapest kind to resolve.

`docs/SAFETY.md` §2 says "three vocabularies" and is subject to the same undercount. TASK-200B corrects it against the six.

**2. TASK-200A reported that no documentation became wrong. Three statements did.** `docs/SAFETY.md:62` and `:268` and `docs/ARCHITECTURE.md:171` each stated the 15-minute expiry in prose without naming `PENDING_TTL_MS`. I searched for the identifier and the code path, not for the claim, so the search came back clean and I believed it.

Correcting `SAFETY.md:268` surfaced a second, older error in the same paragraph: it called the in-process `Map` a *fallback* making pending confirmations non-durable. It is a cache in front of a write-through store — `savePending` writes to `getDb()`, which is the file store when MongoDB is absent — so a pending approval already survived a restart. That was nearly harmless at 15 minutes and would have been badly misleading at 24 hours.

**The rule this yields:** grep for the fact in prose, not only for the identifier in code. A canonical document states behaviour in English; it is under no obligation to name the constant, and the ones that do not are exactly the ones a symbol search misses.

**Evidence:** `docs/SAFETY.md`, `docs/ARCHITECTURE.md`, `reports/TASK-200A-report.md` §7, and the repository-wide searches recorded in this run.

## DEC-022A — Correction: the stale TTL statements were six, not three

**Date:** 2026-08-04  
**Status:** Accepted correction; amends DEC-022, recorded at TASK-207C

DEC-022 recorded that TASK-200A left three documentation statements wrong, and drew the lesson "grep for the fact in prose, not only for the identifier in code." The correction was right and incomplete. Searching for `15 minutes` found three; searching for `15[- ]minute` at TASK-207C found three more:

- `docs/ARCHITECTURE.md` action-semantics table — "Persists a 15-minute `pending_caregiver` action". Hyphenated, so the earlier search missed it.
- `docs/PRIVACY.md` §5 — "Pending actions have a 15-minute TTL … **Lost on restart.**" Wrong on both counts, and it was the last document still asserting the non-durability that DEC-022 had already corrected elsewhere.
- `backend/vercel-agent/src/safety.ts` — the `ponytail:` comment above `memoryPending`, which still called the cache a fallback and still cited fifteen minutes.

A fourth was self-inflicted: `docs/SAFETY.md` §6.5 was titled "Pending actions do not survive a restart" while its body — corrected at DEC-022 — said they do. Correcting a paragraph and leaving its heading is a worse state than either, because a reader who skims sees only the heading.

**The sharpened rule.** "Grep for the fact" is not enough if you grep one spelling of it. A fact stated in prose has several surface forms — `15 minutes`, `15-minute`, `fifteen minutes` — and a correction that fixes the instances matching one pattern leaves the document set internally inconsistent, which is the failure mode the whole documentation truth-reset exists to prevent. Enumerate the spellings, and when correcting a section, re-read its heading.

This is now the second time this run that a confident correction was itself incomplete. Both times the incompleteness came from trusting a single search rather than from misreading the code.

**Evidence:** `docs/ARCHITECTURE.md`, `docs/PRIVACY.md`, `docs/SAFETY.md`, `backend/vercel-agent/src/safety.ts`; `reports/TASK-207C-report.md`.

---

**Phase 3 — untrusted content and inter-agent safety (TASK-301).**

## DEC-023 — The untrusted-content threat model, and the policy that answers it

**Date:** 2026-08-04
**Status:** Accepted; governs TASK-302 onward. No code changed by this decision.

### The chain, traced to source

1. `getRecentEmails` and `searchEmails` are tier `low` (`safety.ts` `RISK`), so they execute with no confirmation and return `preview: (parsed.text ?? "").slice(0, 300)` — three hundred characters written by anyone who can email the household, placed in the model's context with nothing marking it as foreign (`tools/email.ts:86`, `:134`).
2. `sendEmail` is tier `medium`, so **the elder alone confirms it**. No caregiver is involved in an outbound message.
3. `findContactEmail` returns any string containing `@` unchanged (`tools/email.ts:41-43`). **There is no recipient allowlist.** A resolved recipient need not be a contact, or anyone the household knows.

`docs/SAFETY.md` §6.1 describes steps 1 and 2. Step 3 was not recorded anywhere, and it is the one that turns an influenced message into an exfiltration channel: without it the worst case is a wrong message to a known relative; with it, to an address the attacker chose.

### What is and is not in scope

**In scope:** email, because it is the only tool that both ingests text from outside the household and can send information back out.

**Not in scope, and stated so nobody assumes otherwise:** uploaded media metadata, partner/service responses, retrieved web content, and future retrieval adapters. None of them exists yet. When one is added, it inherits this policy or the policy is wrong.

**Runtime agents are already covered structurally.** Agents exchange zod-validated typed records with no natural-language channel, malformed output fails a task closed, and TASK-208 scenario 11 pins that a hostile string in a validated field stays a string. What Phase 3 adds is provenance that survives those handoffs, so a *value* known to have come from outside can be reasoned about later.

### Accepted policy

1. **Provenance is tracked per request, not per string.** Reading untrusted content marks the request context. The mark is set by the safety gate when a tool classified as an untrusted source returns, so a new such tool cannot forget to declare itself.

2. **Contextual risk escalation.** A consequential outbound action prepared in a request where untrusted content was read is escalated from `medium` to `high` — a caregiver confirms it, not the elder. This is enforced in the gate, not in prompt text.

3. **Recipient allowlisting.** `sendEmail` may only resolve a recipient that is a known contact of the household. An arbitrary address is refused, with a reason the elder can understand.

4. **The elder is not asked to be the auditor.** The design assumption behind medium risk is that the person confirming can assess what they are confirming. That holds for "log that I took my medicine". It does not hold for "send this text, which a stranger's email influenced, to this address". Where it does not hold, the tier must move.

5. **No second safety system.** All of this lives in the existing gate and the existing risk tiers. A parallel policy engine is the failure DEC-015 forbids.

### What this deliberately does not do

- It does not attempt to detect prompt injection in text. Detection is unreliable and a product that depends on it is depending on a filter that will be evaded. The policy assumes the model *may* be diverted and constrains what a diverted model can achieve.
- It does not stop the elder sending a normal email. Reading email and then messaging a relative in the same conversation still works; it asks a caregiver first.
- It does not raise the read tools' tier. Reading remains free, which keeps the common case usable.

### Consequence to record honestly

`tests/injection.test.ts` says it "SHOULD fail" when a mitigation lands, and it will. It is updated, not deleted — it becomes the assertion that the escalation exists rather than the characterisation that it does not.

**Evidence:** `backend/vercel-agent/src/tools/email.ts`, `src/safety.ts` `RISK`, `tests/injection.test.ts`, `docs/SAFETY.md` §6.1.

---

## DEC-024 — The evaluation protocol is frozen, and it separates three kinds of measurement

**Date:** 2026-08-05
**Status:** Accepted; governs Phase 4. `docs/EVAL-PROTOCOL.md` v1.0.

### The problem

Every number this project shows a judge was, until now, a number with a date on it. A date is not a protocol. Two runs a week apart could differ because the runtime changed, because the model changed, because the scenario wording changed, or because someone re-ran a failing case — and nothing recorded which.

### The decision

Three classes, scored and stored separately, never averaged together:

- **Class R (runtime)** — measured with an *injected* planner and extractor. Delegation, budgets, pause/resume, idempotency, refusal to claim completion. Model-independent by construction.
- **Class M (model quality)** — measured with the real configured model. Tool selection, slots, protected fields, clarification behaviour.
- **Class S (speech)** — measured through the real STT/TTS stack.

**A model change re-runs M and S and leaves R alone.** This is the load-bearing consequence, and it is why `agentic-e2e.test.ts` must keep injecting its planner: the moment a runtime test depends on model quality it measures neither.

Class M and S results carry a mandatory configuration block — model id, revision, quantization, runtime, device, sampling parameters, tool-call format, scenario-set version, sample count, evidence class, limitations. A missing field is a failed run rather than a footnote.

`evidence/generated/agentic-e2e.json` now carries `protocolVersion: "v1.0"` and `evidenceOf: "runtime"`, asserted by the aggregate test so it cannot be dropped.

### What this deliberately does not do

It does not re-score the existing results. Runs recorded in `docs/RESEARCH.md` predate the protocol and keep their own stated methods; they are not retroactively labelled v1.0.

**Evidence:** `docs/EVAL-PROTOCOL.md`, `backend/vercel-agent/tests/agentic-e2e.test.ts`, `evidence/generated/agentic-e2e.json`.

---

## DEC-025 — LiquidAI LFM2.5-2.6B is the model direction, and what that does not yet permit

**Date:** 2026-08-05
**Status:** Historical direction decision. Its original implementation state is
preserved below; the current profile policy is the C2 amendment at the end of
this decision (local primary/default, explicit CKEY `web-demo`).

### The decision

Move the elder-facing model to `LiquidAI/LFM2.5-2.6B`, a model small enough to run on the user's own device.

For an older person's care assistant this is the right direction for a reason that is not performance: the utterances are about medication, appointments, and family. A model that runs on the phone is the difference between "we protect your transcript" and "your transcript never left".

### Card facts, read 2026-08-05, recorded as the vendor's claims and not ours

2.69B parameters · 30 layers · 128K context · Vietnamese among the listed languages · native function calling in a Pythonic format with JSON as an override · GGUF/ONNX/MLX exports · transformers, vLLM, llama.cpp, MLX, LM Studio, SGLang · 220 tok/s on an Apple M5 Max, 113 tok/s on an AMD Ryzen CPU, under 2.5 GB memory · licence `lfm1.0`.

**The card states no phone benchmark.** Its numbers are a Mac and a desktop CPU. Sub-2.5 GB and the mobile-capable exports are what make a phone plausible; that is design intent, not a measured phone result, and the release says "designed for on-device" until we have measured otherwise. Repeating a vendor number as our own measurement is the exact failure mode Phase 1 was built to prevent.

### What must be measured, not assumed

1. **Typed output.** The runtime requires typed plans and typed extraction. The model's native call format is Pythonic, so JSON is an override, and a 2.6B model is likelier to emit something the schema rejects. The runtime already fails closed and retries within budget — so this is a usability question before it is a safety one. `malformed-structured-output rate` is now a first-class metric (EVAL-PROTOCOL §6).
2. **Latency against the wall-clock budget.** Step and tool budgets are counts and are unaffected. `wallClockMs` is time, and a slower device may need a different value — a recorded decision, not a quiet edit.
3. **Vietnamese quality at 2.6B.** "Supported" on a card is not the same as usable for an older person's speech about medication. Class M, per §7 sample sizes.

### What this does not permit yet

- **No privacy claim.** `PRIVACY.md` may say the transcript does not leave the device only when the shipped path performs local inference. The claim stays `planned`.
- **No agentic-architecture change.** The runtime, the safety kernel, the typed contracts, and the role allowlists are model-independent and stay exactly as they are. A smaller model makes the deterministic kernel *more* load-bearing, not less.
- **No removal of the hosted path.** Until Class M shows LFM2.5 can drive the flagship flow, the hosted endpoint remains the release path. See the scope-cut order.

### The blocking dependency

Measuring any of this needs the model actually served — llama.cpp, LM Studio, or vLLM behind an OpenAI-compatible endpoint on a machine with the weights. That is a human/infrastructure step, recorded in `BLOCKERS.md`.

**Evidence:** `huggingface.co/LiquidAI/LFM2.5-2.6B` (card read 2026-08-05), `backend/vercel-agent/src/agent.ts`, `docs/EVAL-PROTOCOL.md` §8.

### Amendment C2 — explicit local primary profiles (2026-08-05)

The runtime policy is now modified-A: `MODEL_PROFILE=local` is the default and
selects `http://127.0.0.1:1234/v1` plus `LiquidAI/LFM2.5-2.6B`; loopback-only
overrides remain permitted. `web-demo` is an explicit one-line migration to the
pinned CKEY/deepseek path and requires its key. `test` blocks conversational LLM
provider construction. Unknown/blank profiles, mismatched endpoint pairs, and
stale hosted settings under local fail closed; profiles never fall back.

This is configuration policy, not proof that weights are installed, inference is
isolated, or LFM is fast, private, or good at Vietnamese/tool calls. Health now
separates profile/configuration from bounded endpoint reachability, so a fresh
default-local clone is degraded until `/models` answers. The separate FastAPI
caregiver summary remains CKEY-specific and accepts derived metrics only.

**Evidence:** C2 unit tests in `backend/vercel-agent/tests/model-config.test.ts`
and `eval-config.test.ts`; no live provider call or LFM run is asserted.

## DEC-026 — C3 durable single-coordinator hard cut (2026-08-06)

This decision supersedes the current-runtime portions of DEC-015 through
DEC-021 and DEC-016C without rewriting their historical record. C3 retains only
`care_cases` and `care_events`; `agent_runs`, `agent_tasks`, and `agent_events`
are legacy deletion cleanup. The active lifecycle is exactly `collecting`,
`awaiting_elder`, `awaiting_caregiver`, `ready_to_handoff`,
`awaiting_external`, `completed`, `failed`, and `cancelled`.

One coordinator has a maximum of eight decisions and no automatic retry. Create
only persists `collecting` and invokes no model or tool. DEC-027 amends this
decision with the constrained C4 route boundary. Stored data is strict-schema
validated, public output is redacted, and idempotency is operation-scoped.

Before the acceptance record below, this was local implementation evidence, not
a live Mongo, deployment, voice, appointment-execution, or model-quality claim.

### Acceptance record (2026-08-06)

A fresh Sol/high review returned **VERDICT: ship**. C3 is accepted locally and
C4 may begin. This accepts the checked local C3 kernel and its stated evidence;
it does not turn local acceptance into a live Mongo, distributed deletion,
deployment, voice, appointment-execution, or LFM-quality claim. The
process-local deletion limitation and BLK-011 remain open.

## DEC-027 — C4 honest appointment coordination boundary (2026-08-07)

**Status:** Accepted locally 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`; evidence is the focused 40/40 C3/C4 gate, root `npm test` (evidence 1, analytics 119, agent 154, frontend checks), root `npm run typecheck`, and `git diff --check` (line-ending warnings only).

C4 does not alter DEC-026's eight statuses, two collections, single coordinator,
eight-decision cap, CAS/envelope recovery, no-retry rule, or create-only
`POST /api/cases` behavior. It adds only deterministic, model/tool-free case
mutations: advance may prepare `awaiting_caregiver`; answer follows a strict
clarification/approval contract with caregiver-only approval; caregiver-only
acknowledge records a manual clinic-contact request; and caregiver-only complete requires
external evidence. Mutation bodies, authorization, headers, error mapping,
redaction, and operation-scoped idempotency remain strict. Changed input under the
same operation conflicts before a stale precondition; reusing a key across
operations remains valid.

This is family coordination evidence, not fulfilment. Every C4 result is
`booked: false`. The manual request is neither a booking nor a provider
appointment. C4 does not invoke a model or tool, create an `appointment_requests`
collection, contact a clinic/provider, query availability, book an appointment, or
imply clinic/provider acknowledgement or confirmation. Acknowledge returns only
configured caregiver-visible safe `https`/`tel` actions. New `handoff_executor` writes require system
provenance; legacy stored external-provenance handoff history remains readable.

Local evidence is the 40/40 focused C3/C4 gate, root `npm test` (evidence 1,
analytics 119, agent 154, frontend checks), root `npm run typecheck`, and `git diff
--check` (line-ending warnings only). The earlier Sol review found a durable-handoff
provenance/payload hybrid; the exact Terra correction closed it, verification was
rerun, and the fresh post-fix Sol/high review returned `VERDICT: ship`. It is not live
Mongo, distributed deletion, deployment, voice, appointment-fulfilment, release,
or LFM-quality evidence. BLK-011 and the process-local deletion limitation remain
open. C5 is not started or authorized.
