# Kề technical demo audit

**Audit date:** 2026-08-16  
**Scope:** repository, frontend routes/components, frontend/backend contracts, local verification, deployment configuration, and the immutable `ui-ux-concepts-guide.md`  
**Outcome:** rebuild the public demo shell and elder experience around the current voice-first task runtime; retire the caregiver/research UI from the hackathon path; preserve the backend safety and state machinery.

This is an audit, not a rebuild. No frontend or backend implementation was changed. `ui-ux-concepts-guide.md` was read only and remains untracked and unmodified.

## Executive finding

The strongest part of the repository is the backend. The TypeScript agent suite passes 235 tests covering household scoping, durable task state, transcript repair, confirmation authority, emergency and credential interception, external-action evidence, public-demo isolation, and fail-closed behavior. The weakest part is the product boundary presented by the frontend.

The current frontend still presents Kề primarily as a two-screen elder/caregiver care platform with communication-trend research, caregiver approvals, settings CRUD, transcripts, and fictional dashboard activity. The current canonical README and architecture instead define a Vietnamese voice-first task assistant whose ordinary tasks do not depend on a caregiver and whose caregiver coordination kernel is retained only for compatibility. The UI therefore demonstrates the older product more clearly than the current one.

The recommended boundary is:

- preserve the agent's task orchestration, safety gate, transcript repair, public-demo session isolation, external-action evidence model, storage abstractions, authentication, consent, and API contracts;
- reuse the functional controller logic behind voice capture, text fallback, consent sync, repair confirmation, and elder action confirmation;
- rebuild `/`, `/en`, and `/elder` as the public tech demo;
- remove or redirect the legacy caregiver pages from the primary demo rather than repairing them in place;
- add a small read-only demo-state inspector in the future only if judges need visibility into task, safety, and external-action states. It must read the current task runtime, not the compatibility care-case kernel.

## Audit method and limitations

The repository tree was inventoried with `rg --files`; all frontend routes and major frontend components were read. Required product, architecture, demo, deployment, safety, privacy, implementation, environment, and UI/UX documents were read. Backend route declarations and the protected agent/analytics modules were traced against frontend calls.

The frontend was started successfully and every current page route returned an HTTP response. A controllable browser was not available in this workspace, so live clicks, console output, microphone permission, audio playback, focus order, and responsive layout were not directly observed. The committed competition screenshots were visually inspected, but they are historical artifacts and already differ from current source (notably the login page), so they are not treated as proof of current runtime behavior.

## A. Current architecture

### Web

`frontend/` is a Next.js 16 App Router application. It serves the landing pages, elder experience, caregiver compatibility experience, login, and the public-demo session bootstrap. Browser calls use same-origin rewrites:

- `/proxy/agent/*` -> Express agent;
- `/proxy/analytics/*` -> FastAPI analytics/voice.

Server components call the configured backend origins directly and must explicitly forward the incoming cookie. Client components use the same-origin proxies with `credentials: include`.

### Agent and task runtime

`backend/vercel-agent/` is an Express service with a global authenticated `/api` boundary, except for health, public-demo bootstrap, and the separately authenticated internal tool runner.

The core demo runtime is the durable conversation-task system:

`understanding -> needs_clarification -> ready -> executing -> waiting_external/needs_human -> completed/failed/cancelled`

Each task contains durable confirmed context, bounded steps, a current step, and versioned state. `prepareConversationTurn` attaches a turn to the active task, reuses confirmed context, asks one clarification, and narrows tools for the current step. Tool results advance only one step. A handoff remains `waiting_external`; demo output and error-shaped output cannot complete a task.

The safety gate classifies every tool as:

- `SELF_SERVICE`;
- `ELDER_CONFIRM`;
- `BLOCK_OR_ESCALATE`.

Unclassified tools fail closed. Elder-confirmable work is stored with an opaque action ID and expires after 15 minutes. A caregiver cannot substitute for the elder's confirmation. Blocked work cannot be approved by either role. Emergency and credential/transfer interception run before tool exposure and again inside the gate.

Transcript repair keeps raw and repaired text separate. Repairs to medication, dose, date, time, phone, address, person, place, or emergency spans require the elder's explicit confirmation before protected values can reach tools.

External work uses a bounded `prepare -> handed_off/waiting_external -> observe -> completed/failed` adapter. Completion requires provider evidence. The clinic sandbox is explicitly a demo provider.

### Compatibility care-case kernel

The same agent also retains the C3/C4 care-case kernel:

`collecting -> awaiting_elder/awaiting_caregiver -> ready_to_handoff -> awaiting_external -> completed/failed/cancelled`

This kernel is deterministic family coordination for the older appointment flow. It is not the current conversation-task engine and does not prove a clinic was contacted or an appointment was booked. The frontend caregiver case pages show this compatibility system, while the elder conversation uses the current task system. There is no UI joining the two accurately.

### Analytics and voice

`backend/` is FastAPI. It provides authenticated Vietnamese STT/TTS, elder-controlled consent, transcript analysis, retention, caregiver-only sessions/trends, privacy deletion, wearables, and retained research modules. Both STT and TTS require the signed elder subject's current `voice_processing` consent. Raw audio is not persisted by checked-in code.

### Storage and public demo

The agent selects MongoDB when configured and a file-backed abstraction otherwise. Tool modules receive household-scoped database access. The public demo creates a random fictional household per browser, signs role-specific sessions, enforces quotas, expires access after two hours, and lazily purges demo data after 24 hours. Analytics keeps separate subject-scoped retention.

## B. Current routes

| Route | Current purpose | Observed/static state |
|---|---|---|
| `/` | Vietnamese marketing landing page | HTTP 200; heavily positions the caregiver dashboard and communication-trend research that canonical architecture places outside the core demo. |
| `/en` | English copy of the landing page | HTTP 200; document root remains `lang="vi"`; doubles the stale positioning surface. |
| `/elder` | Voice conversation plus utilities, pairing, consent, emergency help | HTTP 200; contains the core demo logic but also legacy medication/family/settings drawers and an unsupported English UI toggle. |
| `/login` | Private caregiver login | HTTP 200; copy says all confirmable work waits for the caregiver, contradicting the current safety policy. |
| `/caregiver` | Caregiver dashboard | HTTP 200 even with backends absent; mixes real fetches, silent fallbacks, research analysis, old approval workflow, and fictional case cards. |
| `/caregiver/cases` | C3/C4 compatibility timelines | HTTP 200; shows raw English state transitions and the older care-case kernel rather than current conversation tasks. |
| `/caregiver/transcript` | Caregiver transcript/analysis history | HTTP 200; server call omits the request cookie and therefore degrades protected sessions to an empty state. |
| `/caregiver/settings` | Profile/contact/bill/medication CRUD and privacy cards | HTTP 200 shell; several mutations do not match the backend contract. |
| `/api/demo/start` | Public-demo household provisioning and role cookie issuance | Critical route; structurally worth preserving. |

No obsolete file-system routes beyond the above were found. Unknown paths return 404.

## C. Broken behavior

### Build and verification blockers

1. `npm run typecheck` fails in `frontend/next.config.ts`: all three parameters of `portFromEnvOrSidecar` implicitly have type `any`.
2. `npm --prefix frontend run build` compiles assets but fails at the same TypeScript error, so there is no production frontend build from this worktree.
3. Root `npm test` stops at evidence validation. Three artifact hashes disagree with `evidence/datasets.json`, and two corresponding run hashes disagree with `evidence/runs.json`. No later suite runs through the root command.

### Route and interaction defects

4. `DashboardDemoCases` renders three fictional cases, including a completed ride, with buttons whose handlers are empty functions. The UI visually promises “Xem chi tiết”, “Đồng ý”, “Từ chối”, and “Gọi nhà thuốc” but none works.
5. Medication add/edit/delete controls are exposed in caregiver settings, but the backend has an earlier `app.use('/api/config/medications', ...)` handler that returns `405` for every non-GET request. The later POST/PUT/DELETE handlers are unreachable.
6. The bill settings form uses `due_day` and `notes`, while the backend CRUD route reads/writes `due_date`, `recurrence`, `paid`, and numeric `amount`. A localized value such as `320.000đ` is parsed as `320`, not 320,000 VND.
7. `/caregiver/transcript` calls `fetchSessions()` from a server component without forwarding cookies. The protected FastAPI route returns unauthorized and the generic fetch wrapper converts it to an empty list, so a signed caregiver can see “no conversations” when the request actually lacked authentication.
8. The caregiver layout redirects only when auth status is successfully fetched and reports a configured caregiver login. If analytics is down or returns an error, auth becomes `null` and the protected-looking dashboard renders instead of a login or service-unavailable state. Backend endpoints still protect data, but the UI masks an auth/service failure as a valid empty dashboard.
9. The general `get()` adapter converts every 401, 403, 409, 410, 429, 500, and network error into the same null/empty fallback. “No data”, “no consent”, “not signed in”, “legacy conflict”, and “service unavailable” therefore become indistinguishable.
10. Elder settings change speech speed but do not play the promised sample. The implementation only writes the preference.
11. Elder settings allow English, although canonical product and design documents state that only the landing page is translated because the agent prompt and safety phrase lists are Vietnamese.
12. The current task runtime has no frontend status view. The elder only sees response cards; the caregiver cases page shows an unrelated compatibility state machine. `needs_clarification`, `ready`, `waiting_external`, stale steps, replanning, and actual completion evidence are not presented coherently.

### Behaviors not verified

- browser console and hydration errors;
- microphone permission, recording, upload, and playback;
- pairing and consent from a physical browser;
- click behavior, focus traps, tab order, and screen-reader announcements;
- full responsive behavior at current source revision;
- full three-service demo and deployed public demo.

## D. Frontend/backend mismatches

| Frontend assumption | Backend reality | Impact |
|---|---|---|
| High-risk work waits for caregiver approval. | Current safety has no caregiver-approval policy. Actions are self-service, elder-confirmable, or blocked. | Core positioning and approval UI are obsolete. |
| `/api/pending-actions` drives the dashboard approval queue. | It filters `risk: high`; the current gate never persists blocked/high actions and elder-confirm work is medium. | The queue is structurally empty for new current-gate actions. |
| Caregiver can confirm pending actions. | `confirmAction` returns `pending_elder` when a caregiver tries to confirm an elder-owned action. | Approval buttons cannot complete current actions. |
| `failed` means Kề tried repeatedly. | Task/case coordinators have no automatic retry. | Status copy invents behavior. |
| `awaiting_external` means a request was sent to a provider. | It may mean only a manual local handoff record. | Status copy overclaims provider contact. |
| `completed` means Kề and family finished the work. | C4 completion is caregiver-recorded external evidence; it is not independently verified booking/provider confirmation. | Success labels are too strong. |
| Dashboard/cases show the current task system. | They show compatibility `care_cases`; current tasks live in `tasks`. | Judges cannot see the key engineering asset. |
| Caregiver may edit medications. | Medication configuration is explicitly read-only and rejects mutation. | Settings interactions always fail. |
| Bill reminder is `{amount, due_day, notes}`. | CRUD uses `{amount, due_date, recurrence, paid}`. | Incorrect values and lost fields. |
| A missing fetch result is genuinely empty. | The adapter suppresses auth, consent, conflict, server, and network failures. | False empty/success states. |
| Transcript page forwards the caregiver session. | It does not pass server cookies. | Protected data always appears absent. |
| Dashboard demo data means public-demo mode. | `demoMode` is inferred from agent health plus unconfigured caregiver auth; a degraded or absent health response removes the label. | Illustration labeling depends on unrelated health/auth state. |
| “Today” includes appointments. | Elder `Today` always renders `appointment.none_today`; it does not call the appointment/task state. | A real current appointment can be hidden. |

## E. Product and copy inconsistencies

1. `README.md` and `docs/ARCHITECTURE.md` define the core demo as an independence-first voice task assistant and put caregiver coordination and wellbeing research outside the current demo.
2. `PRODUCT.md`, `DESIGN.md`, the landing page, login, dashboard, and demo documentation still describe a two-screen product whose mechanism is caregiver approval.
3. `PRODUCT.md` says the caregiver buttons enter the same gate and can approve high-risk work. Current `safety.ts` explicitly prevents caregiver substitution and blocks high-risk work from becoming approvable.
4. `docs/DEMO.md` says appointment and bill actions are caregiver-only. Current policy marks both `ELDER_CONFIRM`.
5. The login says “Mọi việc cần xác nhận đều chờ bạn”; current confirmable actions wait for the elder.
6. The landing page devotes core sections to family surveillance concerns and speech-pattern trends, although analytics/cognition are outside the current hackathon claim.
7. The dashboard headline “Cần chú ý ngay” is attached to routine coordination state and can read as a health warning even though the next sentence disclaims health evaluation.
8. The settings page says Kề messages the caregiver when reminders are due; no general notification system is exposed by the current demo.
9. Settings says the caregiver does not see all speech, while the transcript route is designed to display complete consented transcripts. The boundary is consent-dependent, not “status only”.
10. `StatusMapping.ts` uses “người lớn tuổi” once while the product language contract prefers “ông bà”.
11. The compatibility case timeline renders raw enum transitions such as `collecting -> awaiting_caregiver` in English on an otherwise Vietnamese surface.
12. Historical release/status documents claim green builds at older snapshots, while the current worktree fails evidence validation, typecheck, and production build.

## F. Infrastructure and deployment problems

1. No current production frontend build is possible until `next.config.ts` typechecks.
2. Evidence registry integrity is broken, so the root release gate stops before backend/frontend tests.
3. No usable public deployment is established. The latest release record says web and agent previews built, but shared session configuration was missing and `/api/demo/start` failed closed. No Render preview exists.
4. `render.yaml` uses a free, no-disk plan and Piper. Pairing consumption resets after restart; cold-start latency can approach a minute; this is unsuitable for a reliable judged demo.
5. The Render blueprint sets `PUBLIC_DEMO_MODE=true` but also exposes private-household variables as dashboard fields. Operational instructions say those private variables must be unset in public mode, leaving configuration drift easy.
6. The agent file store is ephemeral on Vercel. A production/public agent requires MongoDB, but live Mongo behavior and distributed deletion safety are unproved.
7. Pairing and private login rate limits are in-process and valid only with one long-lived analytics replica. General API routes are not rate-limited beyond public-demo quotas.
8. `backend/vercel-agent/VERCEL_DEPLOY.md` is stale: it says `vercel.json` points at `src/index.ts`, while the current file defines `api/index.ts` and `api/[...path].ts` functions and a catch-all rewrite.
9. Root `vercel.json` contains only a schema and does not encode the frontend project's root/build behavior. Deployment depends on external dashboard settings that are not captured as current evidence.
10. The current local LFM profile has no served weights or measured runtime evidence (BLK-011). The reliable demo path still depends on a deliberately configured hosted profile or separate model server.
11. Public-demo cleanup is lazy on the agent and depends on later provisioning traffic. Deployed TTL/retention has not been observed.
12. The analytics test suite did not complete within the three-minute audit timeout; it produced no result before termination. This is not a test failure, but it leaves the current analytics baseline unconfirmed in this audit.

## G. UI/UX guide violations

The immutable guide's strongest requirements are clear hierarchy, 4-point spacing, one-font discipline, semantic color, dark-mode depth, restrained shadows, exact button states, explicit input states, and acknowledged system feedback. The current UI complies in some areas but violates the guide repeatedly.

### Positive foundations

- One Vietnamese-capable sans serif, Be Vietnam Pro, is used globally.
- The CSS token palette has light/dark semantic roles and the standalone contrast suite passes all 64 tested color pairs.
- Most controls have visible focus styling through global CSS.
- Elder dialogs implement labelled modal semantics and manual focus trapping.
- Loading, empty, and error primitives exist.
- Status commonly combines color with a word/icon.

### Violations

1. `Conversation.tsx` and `ElderUI.tsx` hard-code Tailwind greens, grays, and white (`green-50`, `green-600`, `gray-500`, `text-white`) instead of using the semantic palette. Listening, progress, confirmation, and success are collapsed into green.
2. The codebase uses many non-4-point values: 2px/6px/10px/14px spacing and text sizes through `0.5`, `1.5`, `2.5`, `3.5`, and arbitrary values. Examples include landing CTA `py-3.5`, multiple `gap-1.5`, `py-2.5`, and 10px transcript timestamps.
3. Several button padding pairs do not follow horizontal = 2 x vertical, including the landing CTA (`px-6`/`py-3.5`) and multiple elder buttons.
4. Many elder controls define active/pressed states but no hover state. Disabled styling is often opacity-only rather than a semantic inactive state with cursor/pointer behavior.
5. The dashboard uses `text-3xl` (30px) for primary state, exceeding the guide's 24px maximum for dense dashboard/SaaS surfaces.
6. Tiny uppercase, tracked labels appear throughout the dashboard, transcript, care cards, and settings. They reduce Vietnamese legibility and conflict with the existing design contract as well as scan hierarchy.
7. The caregiver dashboard is a uniform grid of similarly framed cards. Importance is communicated by more cards and borders instead of a top-heavy task-first hierarchy.
8. `CareCaseCard` uses a thick colored left rail and ring for urgency even though the established product design explicitly forbids that treatment.
9. Standard dashboard cards use `shadow-sm`, emphasis cards use `shadow-lg`, and the elder container uses a large custom shadow. Elevation is inconsistent and not tied to overlay physics.
10. The mobile elder first screen offers emergency help, microphone, information drawer, text entry, caregiver switch, and brand/footer chrome at once. It does not meet “one thing per screen”.
11. Nested tab systems in caregiver settings create four top-level tabs plus two inner tabs. On narrow screens this is dense, difficult to scan, and likely to overflow.
12. `/en` renders inside `<html lang="vi">`, so screen readers receive the wrong language metadata.
13. Form validation errors are visually shown but fields do not consistently set `aria-invalid` or connect messages using `aria-describedby`.
14. The transcript surface uses 10px metadata, below a reasonable legibility floor, and renders raw analysis density in a page aimed at anxious family members.
15. The committed screenshots are stale relative to source, so visual QA artifacts cannot be trusted as the current design baseline.

## H. Route classification

| Route | Classification | Decision |
|---|---|---|
| `/` | **REBUILD** | Preserve brand, evidence discipline, and source links; replace caregiver/research-led narrative with the five current task stories, explicit state/evidence model, and one reliable demo entry. |
| `/en` | **REBUILD** | Keep judge accessibility only if bilingual marketing remains an explicit requirement. Build from the same structured content model and set correct page language; otherwise redirect later. |
| `/elder` | **REBUILD** | Preserve voice/task controller logic, consent, repair confirmation, emergency boundary, text fallback, and action confirmation. Replace the page shell and remove legacy caregiver/utilities assumptions from the core flow. |
| `/login` | **REDIRECT** | Remove from the public tech-demo journey. Retain only behind an explicit private/research mode if that product is still required. |
| `/caregiver` | **REDIRECT** | Do not patch the current dashboard into the core demo. Redirect public visitors to the rebuilt demo/inspector; keep compatibility access only behind an explicit flag if needed. |
| `/caregiver/cases` | **REMOVE** | It visualizes the compatibility kernel, not the current task engine, and overstates several states. |
| `/caregiver/transcript` | **REMOVE** | Outside the core demo, currently auth-broken, privacy-sensitive, and tied to retained research analytics. |
| `/caregiver/settings` | **REMOVE** | Outside the core demo and materially mismatched with medication and bill APIs. |
| `/api/demo/start` | **KEEP** | Preserve its signed per-browser household and role bootstrap. Tighten operational configuration and surface its distinct failure states in the rebuilt UI. |

If private caregiver/research operation must remain supported, move it to an explicitly non-demo namespace or deployment rather than leaving it adjacent to the public hackathon path.

## I. Components worth reusing

### Reuse substantially

- `frontend/src/lib/demo-session.ts`: signed fictional-household issuance and role switching.
- `frontend/src/components/DemoRoleLink.tsx`: slow-start and failure feedback pattern, after simplifying it to one demo entry.
- `frontend/src/components/PublicDemoBootstrap.tsx`: best-effort analytics warmup concept, after deployment reliability is addressed.
- `frontend/src/lib/api.ts`: URL sanitization, audience filtering, action-state normalization, typed task/voice models, and explicit `ApiError` distinction. Do not reuse the generic silent `get()` behavior unchanged.
- `frontend/src/lib/audio.ts`: recorder/playback boundary.
- `frontend/src/components/elder/Preferences.tsx`: device-local accessibility preferences and profile identity, after removing unsupported locale behavior.
- `frontend/src/components/elder/Conversation.tsx`: controller logic for session checks, consent sync, voice/text submission, transcript repair confirmation, action decisions, and polling. Extract it from the 1,409-line view instead of preserving the component wholesale.
- `frontend/src/components/elder/ElderUI.tsx`: scalable type and 64px target concepts, after replacing hard-coded colors and normalizing states/spacing.
- semantic CSS tokens and contrast tests in `globals.css` / `frontend/tests/contrast.test.mjs`.

### Reuse selectively

- `Illustrations.tsx` only where diagrams explain real system behavior.
- `ProductFooter.tsx` if the event attribution remains needed.
- `LoadingState`, `ErrorState`, `EmptyState`, `StatusIndicator`, and `PageHeader` after consolidating duplicates.
- `StatusMapping.ts` types and exhaustive mapping pattern, not its current copy.

## J. Components better replaced

- `LandingPage.tsx`, `content/landing.tsx`, and `TwoScreens.tsx`: the composition and copy are centered on the old two-screen product.
- `ElderApp.tsx` shell: four legacy utility drawers, caregiver-switch chrome, and settings overwhelm the core task flow.
- the presentational half of `Conversation.tsx`: too large, hard-coded colors, too many simultaneous controls, and difficult to verify.
- `DashboardDemoCases.tsx`: fake state and no-op interactions should be deleted, not repaired.
- `app/caregiver/page.tsx`, `LiveFeed.tsx`, `CareCaseCard.tsx`, and `CaseTimeline.tsx`: they encode the obsolete caregiver-approval/care-case model.
- `app/caregiver/settings/page.tsx` and `config-api.ts`: large CRUD surface outside the demo with known contract mismatches.
- `app/caregiver/transcript/page.tsx`: research/privacy surface outside the current product and currently missing cookie forwarding.
- `CaregiverLoginForm.tsx`: old product positioning and no place in the public demo.

### Complexity cuts identified during the repo audit

- `delete:` fictional caregiver cases and their no-op client wrapper. Replacement: nothing.
- `delete:` public-demo caregiver CRUD/transcript/case routes when the compatibility UI is retired. Replacement: a small read-only task inspector if needed.
- `yagni:` two parallel component systems (`ui/*` and `dashboard/Primitives`) plus local PageHeader/EmptyState copies. Replacement: one minimal primitive set.
- `delete:` Radix tabs, class-variance-authority, and shadcn development tooling if no retained rebuilt route needs them.
- `shrink:` split the conversation controller from presentation and delete compatibility polling for `pending_caregiver`.

Estimated potential reduction after the recommended boundary: roughly 3,000-4,500 frontend lines and 2-4 frontend dependencies. This is a planning estimate, not a measured diff.

## K. Backend systems that must remain protected

Do not rewrite these merely to fit a new UI:

1. `conversationTasks.ts` and `tasks.ts`: durable current-task selection, context reuse, one-step advancement, replanning, and terminal rules.
2. `safety.ts`: the single tool policy table, fail-closed default, request-context authority, pending-action IDs/TTL, and elder-only confirmation enforcement.
3. `voiceText.ts`: raw/repaired transcript separation and protected-span confirmation.
4. `credentialSafety.ts` and `emergencySafety.ts`: deterministic pre-model and in-gate interception.
5. `externalActions.ts` and provider adapters: prepared/handoff/wait/observed-completion separation.
6. `requestContext.ts`, `scopedDb.ts`, `auth.ts`: signed identity and household scoping.
7. `db.ts` / `fileDb.ts`: persistence abstraction and local-demo storage.
8. `publicDemo.ts` and frontend `demo-session.ts`: fictional household isolation, role-bound tokens, quotas, expiry, and purge boundaries.
9. FastAPI `auth.py`, `consent.py`, `voice/controller.py`, and analysis store: signed-subject voice consent, family-sharing consent, retention, and raw-audio non-persistence.
10. Care-case C3/C4 kernel and routes as compatibility assets until an explicit migration/deletion task is approved. They should be hidden from the core demo, not casually removed from the backend.
11. Existing API response fields and honest state distinctions, especially `booked: false`, `clinicContacted: false`, `appointmentConfirmed: false`, `callStarted: false`, `navigationStarted: false`, demo labels, and provider evidence.
12. Regression tests around household isolation, authority, redaction, idempotency, CAS recovery, deletion, and transcript repair.

## L. Highest-risk unknowns

1. No current browser interaction/console inspection was possible.
2. Physical microphone permission, recording, upload, STT, TTS, and playback remain unobserved.
3. The complete three-service local demo was not started; analytics tests timed out in this audit.
4. No usable deployed public demo or Render service is evidenced.
5. Local LFM weights and Vietnamese/tool quality are unmeasured (BLK-011).
6. Live Mongo behavior, multi-process deletion barriers, and deployed TTL cleanup are unproved.
7. The product owner must decide whether caregiver/research surfaces remain a separate private product. That decision affects removal versus feature-flagging, but not the public rebuild boundary.
8. The clinic sandbox's optional browser execution and provider evidence were covered by unit/integration tests, not observed through the frontend.
9. The immutable UI/UX guide is currently untracked. It could be omitted from a clone/deployment unless the owner deliberately adds it without modifying its contents.
10. Existing screenshots are stale and cannot serve as acceptance evidence for the rebuild.

## Verification results

| Command | Result |
|---|---|
| `npm test` | **FAIL** at evidence validation; three dataset artifact hashes and two run artifact hashes mismatch. Later suites did not run through this command. |
| `npm run typecheck` | **FAIL**; backend agent typecheck passes, frontend fails on three implicit-`any` parameters in `next.config.ts`. |
| `npm --prefix frontend run build` | **FAIL** after successful compilation, at the same TypeScript error. |
| `npm --prefix frontend test` | **PASS**; 64 color pairs plus static content, usability, referral, and caregiver-handoff checks pass. |
| `npm --prefix backend/vercel-agent test` | **PASS**; 235 tests. |
| `uv run --directory backend --extra vieneu pytest -q` | **INCONCLUSIVE**; no result before the 180-second audit timeout. |
| frontend-only local server | **PASS**; `/`, `/en`, `/elder`, `/login`, `/caregiver`, `/caregiver/cases`, `/caregiver/transcript`, and `/caregiver/settings` returned HTTP 200; an unknown route returned 404. |
| production browser walkthrough | **NOT RUN**; no controllable browser was available. |

## Files inspected

### Required documents and configuration

- `README.md`, `PRODUCT.md`, `DESIGN.md`, `.env.example`, immutable `ui-ux-concepts-guide.md`;
- `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/DEPLOY.md`, `docs/SAFETY.md`, `docs/PRIVACY.md`, `docs/IMPLEMENTATION-STATUS.md`;
- `docs/agent/RELEASE-STATUS.md`, `docs/agent/BLOCKERS.md`, `docs/agent/COMPACT-STATUS.md`;
- root/frontend/agent package manifests and lockfile inventory;
- `render.yaml`, root and agent `vercel.json`, `frontend/next.config.ts`, and `backend/vercel-agent/VERCEL_DEPLOY.md`.

### Frontend

- every App Router page/layout/route under `frontend/src/app`;
- `LandingPage`, `TwoScreens`, landing content, illustrations, product footer, public-demo bootstrap, demo role link, login, dashboard shell;
- elder `ElderApp`, `Conversation`, `ElderUI`, `Preferences`, and audio/API support;
- caregiver dashboard, live feed, demo cases, case card/timeline, primitives, status mapping, transcript, settings, and config API;
- global CSS, shared UI primitives, locale modules, frontend tests, and committed desktop/mobile screenshots.

### Backend, shared, and scripts

- Express route inventory and the auth/health, action, case, config, voice, and demo sections of `index.ts`;
- agent task, conversation, safety, transcript-repair, external-action, provider, authentication, request-context, scoped DB, file/Mongo storage, public-demo, seed, and tool inventories;
- FastAPI server/auth/consent/voice/analysis route and storage boundaries, plus wearables/WHOOP/companionship inventory;
- shared product, market, i18n, and locale bundles;
- local demo, public-demo, health, service start/port, evidence validation, and golden-demo scripts.

## Top 10 issues

1. The frontend demonstrates the obsolete caregiver/research product instead of the current voice-first task assistant.
2. Production build and typecheck fail in `next.config.ts`.
3. The root test gate fails because evidence hashes are stale.
4. Fictional caregiver cases show fake success and non-working buttons.
5. The frontend visualizes the compatibility care-case state machine, not the current durable task engine.
6. Caregiver approval copy and controls contradict the independence-first safety gate.
7. Settings exposes medication mutations that always return 405 and a bill schema that does not match the API.
8. Generic fetch fallbacks hide auth, consent, conflict, network, and server failures as empty data.
9. The elder experience contains the right core logic inside an oversized, inconsistent, legacy utility shell that violates the immutable UI/UX guide.
10. No usable deployed demo or current browser/microphone evidence exists.

## Recommended rebuild boundary

Build a new frontend shell while keeping the backend contracts stable:

1. Rebuild the landing page around five concrete task stories and honest state transitions.
2. Rebuild `/elder` around one primary voice/text task surface, with consent and repair confirmation as explicit gates and emergency help as the only global escape.
3. Extract existing conversation behavior into testable hooks/controllers; do not port the current 1,409-line view intact.
4. Replace the caregiver demo with, at most, a read-only technical inspector of the current task, safety, action, and external-evidence states.
5. Remove public navigation to login, caregiver dashboard, cases, transcript, and settings. Preserve their backend compatibility until a separate migration is approved.
6. Keep same-origin proxies and `/api/demo/start`; make startup/auth/consent/model/voice failures distinct and visible.
7. Treat the immutable UI/UX guide as the acceptance contract for every rebuilt screen.

Stop here. No frontend rebuild has been started.
