# Kề Release Master Plan

**Document status:** Active plan  
**Run ID:** `OPUS-SOLO-2026-08-04` (supersedes the Sol–Luna run of 2026-08-03)  
**Started:** 2026-08-03; restarted under single-executor ownership 2026-08-04  
**Historical baseline commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Current reconciliation/acceptance record:** `docs/agent/COMPACT-STATUS.md`.
The active plan, decisions, blockers, and release record remain in this
directory. `KE_OPUS_SOLO_PLAN.md` is an intentional user deletion and is not an
in-repository governing specification.
**Release deadline:** 2026-08-14 18:00 Asia/Ho_Chi_Minh  
**Feature and safety freeze:** 2026-08-13 18:00 Asia/Ho_Chi_Minh

## Execution model

One Opus Lead Executor is planner, implementer, verifier, and reviewer, alternating explicitly between those four modes. There is no orchestrator and no separate worker. The roles "Sol", "Luna xHigh", and "Luna Max" are retired; every task below is owned by the Opus Lead Executor in the mode named.

One write-capable task is active at a time. Every task begins with a packet, stops before verification, and requires a separate review pass when it is deep or safety-critical.

## Governing objective

Ship a verified Vietnamese voice-first care-coordination release whose flagship appointment-support flow distinguishes request preparation, caregiver approval, handoff, acknowledgement, and completion without making diagnostic, treatment, partner, or booking claims that the evidence does not support.

## Source-of-truth order

1. Checked-out code and configuration.
2. Automated tests and generated runtime evidence.
3. Git history.
4. This plan and accepted decisions.
5. Canonical documents verified against the current release commit.
6. Historical, draft, or unverified documents.

## Active task status

| Task | Mode | Dependency | Status |
|---|---|---|---|
| TASK-R001 capture untouched repository state | Focused | none | **completed and accepted 2026-08-04** → `RESTART-BASELINE.md` |
| TASK-R002 triage the prior run | Deep read-only | TASK-R001 | **completed and accepted 2026-08-04** → `LEGACY-RUN-TRIAGE.md` |
| TASK-R003 restart decision | Planning + review | TASK-R002 | **completed and accepted 2026-08-04** → DEC-013, DEC-014, BLK-006 closed, BLK-007 opened |
| TASK-001 documentation inventory | Focused | none | legacy-completed; artifact verified as usable, retained |
| TASK-002 runtime baseline | Focused | none | legacy-completed; **re-run 2026-08-04**, corrected by DEC-013 (analytics 98–99/99, not 99/99) |
| TASK-002B verify the three P0 leads | Deep read-only | TASK-002 | **completed and accepted 2026-08-04** → `reports/TASK-002B-report.md`; all three confirmed |
| TASK-003 contradiction decisions | Deep | TASK-001, TASK-002 | legacy-completed; DEC-003/010/011/012 reconfirmed, DEC-004/008/009 still unverified |
| TASK-004 canonical documentation map | Focused | TASK-003 | legacy-completed; `docs/DOCS-INDEX.md` exists but is stale about 005A/005B/005C — refresh at TASK-005 close |
| TASK-005A README rewrite | Focused | TASK-004 | **accepted 2026-08-04** — re-inspected, cites no test count, no change needed |
| TASK-005B architecture rewrite | Focused | TASK-004 | **accepted with fixes 2026-08-04** → `reports/TASK-005BC-verification-report.md` |
| TASK-005C implementation-status rewrite | Focused | TASK-004 | **accepted with fixes 2026-08-04** → `reports/TASK-005BC-verification-report.md` |
| TASK-005D safety rewrite | Focused | TASK-004 | **accepted 2026-08-04** → `reports/TASK-005D-report.md`; 4 defects corrected, injection weakness and appointment-lifecycle gap now documented |
| TASK-005E privacy rewrite | Focused | TASK-004 | **accepted 2026-08-04** → `reports/TASK-005E-report.md`; 4 inverted claims and 1 phantom env var removed |
| TASK-005F demo runbook rewrite | Focused | TASK-004 | **accepted 2026-08-04** → `reports/TASK-005F-report.md`; nonexistent command and contradictory judge step removed |
| TASK-005G environment reference | Focused | TASK-004 | **accepted 2026-08-04** → `reports/TASK-005G-report.md`; 72 declared = 72 readers, 6 dead vars removed, 13 added, `COOKIE_SECURE` default corrected in PRIVACY |
| TASK-005H deployment runbook | Focused | TASK-004 | **accepted 2026-08-04** → `reports/TASK-005H-report.md`; wrong repo name and stale incident removed, hostnames now placeholders, rollback/preflight/approval sections added |
| TASK-005I agent deployment supplement | Focused | TASK-005H | **accepted 2026-08-04** → `reports/TASK-005I-report.md`; documented a serverless file that does not exist; same stale branch claim removed |
| TASK-005J–005N remaining canonical rewrites | Focused, one document per task | TASK-004 | packets written, **never executed** |
| TASK-007 carried-copy verification | Focused | TASK-005D, TASK-005F | **accepted 2026-08-04** → `reports/TASK-007-report.md`; §3–§4 of SAFETY and §4 of DEMO now traced to source; corrected a wrong TASK-005D correction |
| TASK-008 fix the flaky speed test | Focused | none | **accepted 2026-08-04** → `reports/TASK-008-report.md`; **BLK-007 closed**, `npm test` green end to end, no product code changed, accessibility floor unchanged |
| TASK-006 stale-document migration/deletion | Focused | TASK-004, TASK-005 | **accepted 2026-08-04** → `reports/TASK-006-report.md`; 16 files deleted, strict evidence 6 errors → 2, two code dependencies on deleted text repaired |
| MR-001/002/003 medical reviews | Human gate | — | **deferred to after the hackathon** (human owner, 2026-08-04). No longer gate technical work or the release candidate. Records stay `not reviewed`; no claim may be upgraded on the basis of deferral. |
| TASK-201 runtime-agent and appointment lifecycle contract | Deep | Phase 0 | **accepted with fixes 2026-08-04** → DEC-015…DEC-021 plus amendments 016A/016B/018A/019A/019B, `reports/TASK-201-report.md`; two review passes found and closed five contract defects; opened BLK-008, BLK-009, BLK-010 |
| TASK-200A per-tier pending-action TTL (BLK-008) | Focused | TASK-201 | **accepted 2026-08-04** → `reports/TASK-200A-report.md`; **BLK-008 closed**, regression reproduced before acceptance, `npm test` green, DEC-021A records the constant-vs-configurable deviation |
| TASK-200B resolve the action-state vocabulary drift (BLK-009) | Focused | TASK-201 | **accepted 2026-08-04** → `reports/TASK-200B-report.md`; **BLK-009 closed**, six vocabularies reduced to one, regression reproduced before acceptance |
| TASK-202 persistent agent runtime | Deep | TASK-201, TASK-200A, TASK-200B | **accepted with fixes 2026-08-04** → `reports/TASK-202-report.md`; 4 collections, bounded loop, 20 tests; second review pass found and fixed a reachable abort on re-pause |
| TASK-203 Care Coordinator agent | Deep | TASK-202 | **accepted with fixes 2026-08-04** → `reports/TASK-203-report.md`; goal → case → typed plan → delegated tasks, 13 tests; second pass fixed a plan-cap off-by-one and a loop-ordering defect in TASK-202 |
| TASK-204 Appointment Navigator | Deep | TASK-203 | **accepted with fixes 2026-08-04** → `reports/TASK-204-report.md`; candidate-array extraction with deterministic classification, urgent redirect, 18 tests; second pass fixed a coordinator→navigator integration gap; DEC-017B records the new `redirected` status |
| TASK-205 Family Liaison and approval event | Deep | TASK-204 | **accepted with fixes 2026-08-04** → `reports/TASK-205-report.md`; deterministic review packet, caregiver-gated preparation, idempotent `resolveApproval`, 17 tests; second pass made the consent fingerprint enforced rather than decorative |
| TASK-206 Follow-up/Status agent and one honest handoff | Deep | TASK-205 | **accepted with fixes 2026-08-04** → `reports/TASK-206-report.md`; `approved` → `handed_off` and no further, human-only acknowledgement/completion, stale-case surfacing, 11 tests; second pass fixed a crash when a case was still awaiting a caregiver |
| TASK-207A care-case routes and wiring | Focused | TASK-206 | **accepted with fixes 2026-08-04** → `reports/TASK-207A-report.md`; 5 routes, decision-route resume, transcript guard, 8 HTTP tests; second pass found the approved case never reached its handoff |
| TASK-207B caregiver agent-run timeline UI | Focused | TASK-207A | **accepted with fixes 2026-08-04** → `reports/TASK-207B-report.md`; `/caregiver/cases`, new `care.*` locale namespace with completeness tests; second pass fixed two meanings carried by colour alone |
| TASK-207C canonical documents for the runtime | Focused | TASK-207B | **accepted with fixes 2026-08-04** → `reports/TASK-207C-report.md`; SAFETY/ARCHITECTURE/PRIVACY updated, §6.2 rewritten, PRIVACY §8.9 discloses BLK-010; second pass found DEC-022 had missed three more stale TTL statements → DEC-022A |
| TASK-209 care-case deletion (BLK-010) | Focused | TASK-208 | **accepted with fixes 2026-08-04** → `reports/TASK-209-report.md`; **BLK-010 closed**, `DELETE /api/cases` with a receipt; second pass found a latent action-id defect rejecting ~1 in 32 status lookups |
| TASK-208 agentic end-to-end tests and metrics | Focused | TASK-207C | **accepted with fixes 2026-08-04** → `reports/TASK-208-report.md`; 12 plan-mandated scenarios + aggregate, `npm run evidence:agentic`; writing them exposed a missing capability — nothing resumed a case after clarification |
| TASK-301/302 untrusted-content threat model and mitigation | Deep | Phase 2 | **accepted with fixes 2026-08-04** → `reports/TASK-301-report.md`; DEC-023, per-request provenance, contextual escalation, recipient allowlist; `SAFETY.md` §6.1 closed. Second pass found `$regex` is unsupported by the file store, so contact-by-name lookup had never worked there |
| TASK-303 approval binds to resolved values | Deep | TASK-302 | **accepted 2026-08-04** → `reports/TASK-303-report.md`; `summarize()` resolves and freezes at preparation, execution refuses on drift, 7 tests. The named goal — deterministic body — is explicitly **not** met and is recorded as open in `SAFETY.md` §6.1 |
| TASK-305 adversarial suite | Focused | TASK-303 | **accepted 2026-08-05** → `reports/TASK-305-report.md`; `tests/adversarial.test.ts` maps all fourteen plan-mandated attacks to the tests that block them and fails if one is renamed away. Twelve were already covered; two — an email asking for medications and contacts, and external text claiming to be an administrator — had no test anywhere and are written there |
| TASK-306 independent safety review | Review | TASK-305 | **accept with fixes 2026-08-05** → `reports/TASK-306-report.md`; the gate-side work holds, but two load-bearing assumptions outside the diff do not: the caregiver approval card renders only a tool name (`summary` and `influencedBy` reach the browser and are never shown), and the recipient allowlist is writable by `updateEmergencyContact` at tier `medium`. Disclosed as `SAFETY.md` §6.7 |
| TASK-307 show the caregiver the decision, and close the allowlist | Focused | TASK-306 | **accepted 2026-08-05** → `reports/TASK-307-report.md`; the approval card renders the frozen `summary` and warns when `influencedBy` is set, contact writes escalate through `TRUST_EXTENDING_TOOLS`, contact names must identify one person. 199 agent tests. **Phase 3 complete** |
| TASK-401 freeze the evaluation protocol | Deep protocol | Phase 3 | **accepted 2026-08-05** → `reports/TASK-401-report.md`; `docs/EVAL-PROTOCOL.md` v1.0, DEC-024. Three evidence classes — runtime (model-independent, injected planner), model quality, speech — so a model change re-runs M and S and leaves R standing. DEC-025 records the LFM2.5-2.6B direction; BLK-011 records what measuring it needs |
| TASK-402 recognise a model running on this machine | Focused | TASK-401 | **accepted 2026-08-05** → `reports/TASK-402-report.md`; historical predecessor: it accepted pinned hosted or loopback endpoint shape but did not establish C2 profiles. |
| TASK-404 forward the session to FastAPI STT/TTS (BLK-004) | Deep | Phase 3 | **accepted 2026-08-05** → `reports/TASK-404-405-report.md`; the caller's own `ke_session` travels to `/voice/stt` and `/voice/tts`, and no audio is sent without one. Helpers extracted to `src/voice.ts` to be testable. **2026-08-09 amendment:** the isolated local public rehearsal passed synthetic-audio STT → hosted agent → local TTS; browser microphone and deployed voice remain the P0 evidence gap. |
| TASK-405 enforce voice-processing consent (BLK-005) | Deep | TASK-404 | Historical acceptance → `reports/TASK-404-405-report.md`. **C1 amendment, locally complete 2026-08-05:** both `/voice/stt` and `/voice/tts` require verified elder claims and the signed subject's current grant before either backend runs. **2026-08-09 evidence:** analytics 121/121 and the signed three-service synthetic-audio chain passed after elder consent. This is not browser-microphone or deployed voice evidence. |
| TASK-403 evaluation harnesses take the configured model | Focused | TASK-402 | **accepted 2026-08-05** → `reports/TASK-403-report.md`; `src/evalConfig.ts` replaces four copies of the endpoint rule with `selectEvalModel()`, and `configurationBlock()` refuses to print a result that does not say which model, quantization and device produced it. 6 tests. EVAL-PROTOCOL §2 narrowed to the fields actually collected |
| C2 — LFM primary profile policy | Focused | C1 | **locally implemented 2026-08-05**; explicit local/web-demo/test profiles, reachability-aware health, explicit evaluation selection, and no-provider test suite. No LFM run evidence; BLK-011 remains open. |
| Public-demo hardening slice (outside C5) | Focused | C4 | **implemented and locally rehearsed 2026-08-09 under direct human authorization without Sol**; signed per-browser fictional households, role switching without credentials, durable caps, side-effect-free providers, expiry cleanup, two-household isolation, signed synthetic-audio STT → hosted agent → local TTS, caregiver approval, and C4 manual handoff all passed. Browser/microphone and deployment evidence remain pending. |
| Phase 4 remainder — measured runs against LFM2.5 | Focused | C2, TASK-403, BLK-011 | blocked on BLK-011 |
| Phase 5 judge pack and release candidate | Focused + final review | accepted prior phases, MR-003 | pending |

**Plan-to-repository task mapping.** The plan's §17 TASK-303 is *separate read and act turns*; this repository used TASK-303 for approval-binding and implemented the plan's TASK-304 (contextual escalation) inside TASK-301. Read/act separation is therefore **not implemented** — the substitute is a caregiver decision, a higher bar than a second elder turn. Recorded here rather than left implicit (TASK-306, F5).

**Phase 0 is complete** as of 2026-08-04. Canonical documents are rewritten and verified against one commit, stale documents are deleted, links are repaired, `npm test` is green, and strict evidence fails only on legitimate claim states awaiting Phase 1.

**Current task:** C0–C3 were accepted locally on 2026-08-06. C4 appointment coordination was accepted locally on 2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`.
The subsequent public-demo hardening slice was directly authorized without Sol;
it does not start C5 and does not change the LFM deferral.
**Current authority:** C4 preserves the strict durable single-coordinator kernel: eight states, only `care_cases`/`care_events`, maximum eight decisions, and no automatic retry. Its routes are deterministic and model/tool-free: caregiver approval, a manual clinic-contact request record, and caregiver-recorded external outcome only; no booking, provider contact, availability, confirmation, or third collection. The earlier Sol review found a durable-handoff provenance/payload hybrid; the exact Terra correction closed it, verification was rerun, and the fresh post-fix Sol/high review shipped it. BLK-011 remains a parallel human/infrastructure blocker for LFM Class M/S evidence; no local C3/C4 claim supplies live-model, live-Mongo, deployed-voice, appointment-fulfilment, or release evidence. C5 is not started or authorized.

## Superseded runtime snapshot (historical, not current architecture)

The paragraphs below preserve the 2026-08-04 Phase 2 record. They describe the
deleted multi-agent/four-collection runtime and former case routes. DEC-026 and
DEC-027 supersede them for current behavior; the Current task and Current authority
above are authoritative.

**`docs/SAFETY.md` §6.1 is closed** as of 2026-08-05. The path is constrained rather than detected: reading stays free, an outbound action or a contact write after a read needs a caregiver, recipients are allowlisted to saved contacts, and the caregiver is shown the resolved values they are deciding on. TASK-306 found that last part missing and TASK-307 supplied it; §6.7 keeps the record.

**Historical Phase 2 status (2026-08-04):** the former flagship path ran end to end from an HTTP route, a caregiver could read its trail, and twelve scenarios measured that old runtime.

**Historical BLK-010 disposition:** TASK-209 closed the prior deletion gap for the then-four care-case collections. C3 replaces that runtime with `care_cases` and `care_events`; old `agent_runs`, `agent_tasks`, and `agent_events` are deletion cleanup only. The current deletion boundary is in `docs/PRIVACY.md`.

TASK-207 was split into 207A (routes, accepted), 207B (UI), and 207C (canonical documents) because it was three tasks under one number.

**Historical TASK-201/202–209 snapshot:** these accepted tasks established a four-role runtime, five former case routes, and the `handed_off` lifecycle for the 2026-08-04 architecture. Their facts and test counts are retained as history only. DEC-026 and DEC-027 supersede their runtime contract; no active plan claim relies on the old roles, routes, or lifecycle.

**Deferred to after the runtime exists:** TASK-005J–N (`PRODUCT.md`, `DESIGN.md`, `VIETNAM-LOCALIZATION.md`, `TRANSCRIPT-REPAIR.md`, `RESEARCH.md`). All are retained reference documents with no known contradictions.

**`npm test` is a usable gate again** as of TASK-008. All acceptance gates may use it directly; the per-suite workaround recorded in TASK-005D through TASK-007 is no longer needed.

**Method note, reinforced twice.** Verifying a document against the *previous document* reproduces its errors. TASK-007 caught a wrong TASK-005D correction; TASK-005G caught a backwards `COOKIE_SECURE` default that TASK-005E had carried forward into `docs/PRIVACY.md`. Both survived because prose was re-read instead of traced. **Trace every factual claim to the source that implements it.**

**Method note for remaining 005 tasks.** TASK-007 established that verifying a document *against the previous document* reproduces its framing — TASK-005D's action-state correction was confidently wrong because it checked one layer and generalised. Trace user-facing strings to the catalogue that renders them, not to the document that quoted them.

**MR-001 readiness:** both inputs the medical gate needs — `docs/SAFETY.md` and `docs/PRIVACY.md` — are drafted and internally verified as of 2026-08-04. The 2026-08-06 gate is no longer waiting on documentation; it is waiting on the human reviewers.

## Phase gates

Phase 0 blocks feature work until every Markdown file is classified, contradictions are decided from code/test evidence, useful content and links are migrated, stale active documents are deleted, and canonical documents agree on the same commit.

MR-001, MR-002, and MR-003 are human gates. Agents may prepare their packets and implement recorded decisions but may not approve medical scope, wording, scenarios, or release claims on a reviewer’s behalf.

## Scope cuts

Deferred unless they block the flagship workflow: broad privacy/export completion, full accessibility program, multi-household production migration, Southeast Asia adapters, additional service categories, wearables expansion, mental-health expansion, and mobile rewrites.

## Release controls

- No push, deploy, remote tag, real external side effect, participant recruitment, or public claim without human approval.
- Keep demo and real behavior visibly distinct in storage, APIs, UI, and evidence.
- Run task-specific tests after every accepted task, then relevant integration gates.
- Preserve `main` until Phase 0 evidence supports any branch decision. Prepare release/hackathon branches only with human authorization.
