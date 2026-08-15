# TASK-005A worker report — evidence-based README rewrite

## 1. Result

Completed the README rewrite from checked-out code, configuration, tests, the
accepted TASK-002 runtime baseline, and DEC-003 through DEC-009. The new entry
point presents Kề as a bounded, non-clinical care-coordination system; describes
the current three-service web topology; provides existing setup and verification
commands; uses implemented environment names; and states exact appointment,
ride, pharmacy, and bill boundaries.

## 2. Exact files changed

- `README.md`
- `docs/agent/reports/TASK-005A-report.md`

No code, configuration, dependency, test, evidence, medical-review, Git-index,
or other documentation file was intentionally changed.

## 3. Behavior changed

No application or runtime behavior changed. Documentation behavior changed as
follows:

- The repository entry point now identifies the checked-out product as web-only
  and lists its three runtime services, local ports, and six application routes.
- Setup and verification sections now use commands present in the current root
  and frontend manifests.
- The environment section distinguishes web proxy origins from CLI demo targets,
  names the source-implemented email and clinic-handoff variables, and publishes
  no credential or signing value.
- The old deployment narrative, hand-written performance/test claims, stale
  three-route topology, unauthenticated-elder claim, and detailed legacy feature
  narrative were removed.
- Appointment, ride, pharmacy, and bill outcomes now stop at their implemented
  coordination, local-record, or handoff boundaries.
- Detailed architecture, safety, privacy, feature status, demo, evidence,
  research, and release readiness are routed to canonical owner documents.

## 4. Assumptions

- The accepted decision log resolves contradictions through DEC-009, while
  checked-out code/configuration and tests remain the higher-order evidence.
- The current `.env.example` still contains drift assigned to the separate
  environment-reference repair. Where it conflicts with source, this README
  uses the implemented names required by DEC-009, including
  `GMAIL_APP_PASSWORD`, the `CLINIC_CONTACT_*` family, and `/caregiver` as the
  valid callback destination.
- Other modified or untracked paths in the shared worktree belong to concurrent
  tasks. They were inspected when authoritative and otherwise left untouched.
- Setup, tests, strict evidence validation, health, and demo are documented from
  current manifests/scripts and accepted evidence. Only the commands required by
  this packet were executed; no live services or external integrations were
  started.

## 5. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm run validate:evidence` | 0 | `PASS  evidence registry (normal mode; planned=1, synthetic=1, unverified=1)` |
| `npm run typecheck` | 0 | Agent and frontend `tsc --noEmit` commands completed without diagnostics. |
| `npm --prefix frontend run build` | 0 | Next.js 16.1.6 compiled, typechecked, generated seven pages, and listed the six product routes plus `/_not-found`. |
| `git diff --check -- README.md docs/agent/reports/TASK-005A-report.md` | 0 | No whitespace error; Git emitted only `warning: in the working copy of 'README.md', LF will be replaced by CRLF the next time Git touches it`. |
| `git status --short --untracked-files=all` | 0 | Listed the owned modified `README.md`, the owned untracked report, and the concurrent untracked paths reproduced below. |

The frontend build reported `.env.local` as an environment source. Its contents
were not read or recorded.

Initial sandboxed PowerShell inspection launches failed before command execution
with Windows error 1312 (`A specified logon session does not exist`). The same
read-only inspections and all required verification commands were then run in
the approved repository context and completed with the results above.

The exact status snapshot after creating both owned outputs was:

```text
 M README.md
?? docs/DOCS-INDEX.md
?? docs/agent/BLOCKERS.md
?? docs/agent/DECISIONS.md
?? docs/agent/DOC-AUDIT.md
?? docs/agent/MASTER-PLAN.md
?? docs/agent/RELEASE-STATUS.md
?? docs/agent/reports/TASK-001-report.md
?? docs/agent/reports/TASK-002-report.md
?? docs/agent/reports/TASK-004-report.md
?? docs/agent/reports/TASK-005A-report.md
?? docs/agent/tasks/TASK-001-doc-inventory.md
?? docs/agent/tasks/TASK-002-runtime-baseline.md
?? docs/agent/tasks/TASK-004-canonical-doc-map.md
?? docs/agent/tasks/TASK-005A-readme.md
?? docs/agent/tasks/TASK-005B-architecture.md
?? docs/agent/tasks/TASK-005C-implementation-status.md
?? docs/agent/tasks/TASK-005D-safety.md
?? docs/agent/tasks/TASK-005E-privacy.md
?? docs/agent/tasks/TASK-005F-demo.md
?? docs/agent/tasks/TASK-005G-environment-reference.md
?? docs/agent/tasks/TASK-005H-deployment-runbook.md
?? docs/agent/tasks/TASK-005I-agent-deployment-supplement.md
?? docs/agent/tasks/TASK-005J-product.md
?? docs/agent/tasks/TASK-005K-localization.md
?? docs/medical/MEDICAL-SCOPE-REVIEW.md
?? docs/medical/RELEASE-CLAIM-REVIEW.md
?? docs/medical/SAFETY-LANGUAGE-REVIEW.md
?? evidence/generated/runtime-baseline.json
```

## 6. Evidence

- Root, frontend, agent, and Python manifests verify the install, development,
  test, typecheck, build, evidence, health, and demo commands plus Node/Python
  version bounds.
- `frontend/src/app/**/page.tsx` and the production build verify `/`, `/elder`,
  `/login`, `/caregiver`, `/caregiver/settings`, and
  `/caregiver/transcript`.
- `frontend/next.config.ts`, `scripts/demo.mjs`, agent/FastAPI environment reads,
  and `.env.example` verify the public configuration names and local defaults.
- `backend/vercel-agent/src/agent.ts` and `backend/analysis/ai_summary.py` verify
  the CKEY OpenAI-compatible URL/model lock and `OPENAI_API_KEY` contract.
- Appointment, clinic, ride, pharmacy, and bill tools plus appointment/handoff
  tests verify coordination-only semantics and the lack of provider-completion
  proof.
- `shared/product.ts`, landing-page and elder/caregiver UI copy, and the accepted
  decisions verify the non-clinical purpose and action-state boundaries.
- `docs/agent/reports/TASK-002-report.md` and
  `evidence/generated/runtime-baseline.json` provide the accepted commit-bound
  topology and gate baseline.

## 7. Documentation impact

`README.md` is now a concise repository entry point rather than an alternate
architecture, deployment, medical, research, or release-status document. It
links readers to `docs/DOCS-INDEX.md` and the canonical topic owners instead of
duplicating their detail.

## 8. Limitations

- This documentation-only task did not execute `npm test`, strict evidence
  validation, `npm run health`, or `npm run demo`; it makes no new pass claim for
  those gates. The accepted baseline records strict validation as failing and
  live health/demo as blocked.
- No secret-bearing local environment file was inspected. Public names were
  derived from manifests, source reads, and `.env.example`; no local value was
  copied.
- `.env.example` remains inconsistent with implemented email, callback, clinic,
  and obsolete calendar configuration until its separately owned repair lands.
- No deployment, provider integration, external side effect, medical review, or
  clinical validation was performed.

## 9. Risks

- Until the environment-reference task repairs `.env.example`, readers may see
  stale names there even though this README uses the source-correct names.
- Strict evidence and live service gates remain outside this task and must not be
  inferred from the successful normal validator, typecheck, or frontend build.
- The shared worktree contains concurrent untracked documentation and evidence;
  this report identifies it but does not classify or accept those other outputs.

## 10. Recommended next task

Complete and verify TASK-005G, the environment-reference repair, so the public
template agrees with the source-correct names and route boundaries now stated in
the README.
