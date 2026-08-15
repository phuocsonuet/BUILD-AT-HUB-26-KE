# TASK-002 worker report — code-derived runtime baseline

## 1. Result

Completed the requested code-derived baseline at commit `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6` on `main`. Tests, typecheck, and the frontend build passed. Strict evidence validation failed. Health and demo verification were blocked because all three expected localhost services were unreachable. No failure was repaired.

## 2. Exact files changed

- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`

No source, manifest, lock, configuration, product-documentation, registry, TASK-001, deployment, or Git-index file was intentionally changed.

## 3. Behavior changed

No application or runtime behavior changed. This task added only a report and a generated evidence snapshot.

## 4. Assumptions

- The task packet refers to “ten known contradiction categories listed in the governing plan,” but `docs/agent/MASTER-PLAN.md` does not enumerate ten categories. The baseline therefore maps the packet’s ten explicit runtime topics to ten status rows: topology; commands/ports; web routes; API routes; Expo/mobile; provider configuration; tests; typecheck/build; strict evidence; and live health/demo.
- A command that ran but could not exercise its target because required local services were absent is reported as `blocked` with its actual nonzero exit code, not as a pass.
- Next.js reported that `.env.local` participated in the build. This task did not open, inspect, or record that file or any of its values.
- Test discovery counts files separately from runner-reported executed pass counts.

## 5. Commands and results

| Command | Exit | State | Duration | Result |
|---|---:|---|---:|---|
| `git branch --show-current` | 0 | pass | 0.5 s | `main` |
| `git rev-parse HEAD` | 0 | pass | 0.4 s | `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6` |
| `git status --short --branch` | 0 | pass | 0.5 s | `main` tracking `origin/main`; `docs/agent/` and `docs/medical/` were untracked at task start |
| `node --version` | 0 | pass | 0.5 s | `v24.18.0` |
| `npm --version` | 0 | pass | 1.3 s | `11.16.0` |
| `uv --version` | 0 | pass | 3.6 s | `uv 0.11.32` |
| `npm test` | 0 | pass | 50.8 s | Evidence 1/1, analytics 99/99, and agent 72/72 passed; all five frontend test scripts passed, but those scripts did not report a unified assertion count |

> **Correction (2026-08-04, DEC-013).** The `npm test` row above records one real run but is **not reproducible**. An independent rerun at the same commit produced analytics 98 passed / 1 failed — `tests/test_voice.py::test_speed_control_is_perceptible[vieneu]` is flaky. Do not cite "99/99" from this table. See `TASK-002B-report.md` §5 and BLK-007.
| `npm run typecheck` | 0 | pass | 8.4 s | Agent and frontend `tsc --noEmit` passed |
| `npm --prefix frontend run build` | 0 | pass | 16.1 s | Next.js 16.1.6 compiled and generated seven pages |
| `npm run validate:evidence:strict` | 1 | fail | 1.0 s | Rejected `claims[0]` as unverified, `claims[2]` as planned, and unresolved placeholders in four competition documents |
| `npm run health` | 1 | blocked | 1.2 s | Analytics, agent, and dashboard were all unreachable on localhost ports 8000, 3001, and 3002 |
| `npm run demo` | 1 | blocked | 1.4 s | Stopped in preflight with `ECONNREFUSED` for localhost port 8000 |
| `git diff --check` | 0 | pass | 0.4 s | No tracked diff whitespace errors; the two task outputs are untracked and outside this command’s tracked-diff coverage |
| `git diff --name-only` | 0 | pass | 0.7 s | Printed no tracked paths because the two task outputs are untracked; exact output paths are listed in field 2 |

Additional read-only discovery used `rg`, `Get-Content`, `npm ls --depth=0 --json`, `uv run --directory backend python --version`, and `uv tree --directory backend --depth 1`. The first sandboxed PowerShell launch failed with Windows error 1312, so required commands were rerun outside that failed sandbox under the approved task scope.

## 6. Evidence

The complete deterministic inventory is `evidence/generated/runtime-baseline.json`. Its paths are repository-relative and it contains no local secret values, home paths, cookies, credentials, personal data, or transcript content.

### Ten contradiction-category statuses

| Category | Status | Code-derived evidence |
|---|---|---|
| Service topology | verified | Three configured services: FastAPI analytics, Express agent, and Next.js web |
| Start commands and ports | verified | Root scripts use ports 8000, 3001, and 3002; `npm run dev` orchestrates all three |
| Web routes | verified | Six application routes were found and confirmed by the build: `/`, `/caregiver`, `/caregiver/settings`, `/caregiver/transcript`, `/elder`, `/login`; `/dashboard` was not found |
| API routes | verified | Source decorators register 34 analytics routes and Express registers 29 agent routes |
| Expo/mobile application | not found | No Expo/mobile directory, config, dependency, or script was found |
| LLM/provider configuration | verified | `.env.example` publicly defaults to CKEY’s OpenAI-compatible URL, `deepseek-v4-flash`, gipformer STT, and VieNeu TTS; secret values were not inspected |
| Tests | verified | 27 files discovered: 1 evidence, 5 analytics, 16 agent, 5 frontend; execution results remain separate in the command table |
| Typecheck/build | verified | Agent and frontend typechecks passed; the production frontend build passed |
| Strict evidence readiness | blocked | Strict validation exited 1 on two claim statuses and four placeholder-bearing competition documents |
| Live health/demo readiness | blocked | All three local services were down; demo could not get past analytics preflight |

### Configuration and dependency observations

- Public service defaults are analytics `http://localhost:8000`, agent `http://localhost:3001`, and web `http://localhost:3002`.
- The web proxy uses `AGENT_ORIGIN` and `ANALYTICS_ORIGIN`; the demo script instead reads `AGENT_URL` and `ANALYTICS_URL`.
- `.env.example` names `GMAIL_PASSWORD`, while the mail tool reads `GMAIL_APP_PASSWORD`.
- `.env.example` gives `FRONTEND_DASHBOARD_URL=http://localhost:3002/dashboard`, but the checked-out web route tree has no `/dashboard` route.
- `npm ls` found an extraneous installed `@ai-sdk/anthropic@1.2.12` in the agent dependency directory. It is absent from the agent manifest; the declared agent SDK is `@ai-sdk/openai` and runtime code locks the configured endpoint/model.

## 7. Documentation impact

This report supplies TASK-003 with a code/test-derived current-state reference. It does not revise, endorse, or reclassify any canonical, competition, medical, privacy, architecture, or TASK-001 document.

## 8. Limitations

- The governing plan did not contain the referenced enumerated list of ten contradiction categories, so the mapping above is explicitly packet-derived.
- Health and demo behavior beyond connection preflight remains unverified because services were not already running. The task did not start them or use credentials.
- `.env.local` and all other local secret stores were not read. Therefore this report records template defaults and source-level names, not local override values.
- The frontend scripts report per-script PASS output but no unified assertion count.
- No remote service, deployment, real provider, or external credential path was exercised.

## 9. Risks

- The strict evidence gate is currently red; a release-ready evidence claim would be false.
- Live end-to-end behavior is unknown until the three local services can be started in an authorized verification context with non-production data and appropriate test credentials.
- Environment-name drift (`AGENT_ORIGIN` versus `AGENT_URL`, `ANALYTICS_ORIGIN` versus `ANALYTICS_URL`, and `GMAIL_PASSWORD` versus `GMAIL_APP_PASSWORD`) can make documented configuration ineffective.
- The configured `/dashboard` URL does not resolve to a checked-out web route.
- The extraneous Anthropic SDK means the installed agent dependency directory is not a clean manifest realization, even though it is not declared or selected by current runtime configuration.

## 10. Recommended next task

Run TASK-003 only after TASK-001 is complete: decide the documented contradictions against this runtime baseline, including the nonexistent mobile/Expo surface, the absent `/dashboard` route, environment-variable naming drift, strict-evidence failure, and unverified live demo state.
