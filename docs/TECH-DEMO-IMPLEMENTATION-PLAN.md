# Kề tech-demo frontend implementation plan

**Status:** Concrete plan; no main frontend implementation has started

**Date:** 2026-08-16

**Inputs:** `docs/TECH-DEMO-AUDIT.md`, `docs/TECH-DEMO-CONTRACT.md`, and the
immutable `ui-ux-concepts-guide.md`

## 1. Decision summary

Replace the current public frontend with three routes:

```text
/
/demo
/demo/architecture
```

`/demo` is the product. `/` is a short launch page. `/demo/architecture` is a
static judge-facing explanation of the runtime and claim boundaries. There is no
public caregiver product, login flow, settings suite, research dashboard, or
English duplicate in this demo.

The implementation should reuse the existing session, audio, transcript-repair,
consent, and elder-confirmation behavior, but not the existing 1,409-line
conversation view or 817-line elder shell. The live task area must render a new
server-produced projection of the current task runtime. It must never infer task
state from assistant prose or response-card animation.

No new state library, component library, chart library, animation library, or
form library is needed. Use React state/reducer, Tailwind 4, the installed shadcn
primitives, Radix only for the two modal dialogs, and the installed Lucide icons.

## 2. Prerequisites and sequencing constraint

The frontend must not present the full flagship flow until these backend items
from the contract exist and pass focused tests:

1. an elder-confirmable appointment demo action wired to `clinic-sandbox`;
2. public-demo-safe `prepare -> execute -> observe/resume` provider wiring;
3. a read-only active/recent task projection endpoint;
4. a bounded endpoint for one provider observation/resume;
5. successor revision linkage for changes after terminal completion;
6. dependency IDs and deterministic invalidation for stale reminders, rides,
   handoffs, and pending action IDs.

The frontend may be built against a checked-in response fixture for isolated
component tests, but runtime code must never fall back to that fixture. If the
projection endpoint is absent, `/demo` shows “Trạng thái kỹ thuật chưa sẵn sàng”
and keeps unsupported controls disabled.

## 3. Final route map

| Route | Final behavior | Rendering | Public navigation |
|---|---|---|---|
| `/` | Short Vietnamese introduction, sandbox disclosure, one primary “Mở bản demo” CTA, secondary architecture link, and concise limits. | Server component; no client state. | Yes |
| `/demo` | Primary conversation, scenario launcher, and live structured task state. | Server page shell plus one client demo controller. | Yes; primary |
| `/demo/architecture` | State layers, safety hierarchy, evidence boundary, five scenarios, and links to the contract. No live internal data. | Static server component. | Yes; secondary |
| `/elder` | Permanent redirect to `/demo`. | Redirect only; page file removed. | No |
| `/caregiver` and `/caregiver/:path*` | Permanent redirect to `/demo`. The compatibility backend remains untouched. | Redirect only; route tree removed. | No |
| `/login` | Permanent redirect to `/demo`. | Redirect only; page file removed. | No |
| `/en` | Permanent redirect to `/` until an English tech-demo surface is explicitly approved. | Redirect only; page file removed. | No |
| `/api/demo/start` | Create/refresh the isolated fictional public-demo elder session. Caregiver role selection is removed from the public client. | Existing Next route handler, narrowed. | Not a page |
| `/proxy/agent/:path*` | Same-origin agent proxy. | Existing Next rewrite. | Not a page |
| `/proxy/analytics/:path*` | Same-origin consent/voice proxy. | Existing Next rewrite. | Not a page |

Implement redirects once in `next.config.ts`; do not keep placeholder route
components merely to call `redirect()`. This removes dead bundles and makes the
retirement policy visible in one place.

## 4. Page information architecture

### 4.1 `/`

One viewport-sized introduction, not a long marketing page:

1. Kề wordmark and “Bản demo kỹ thuật” label;
2. H1: Vietnamese voice request to truthful task execution;
3. one paragraph explaining independence-first behavior;
4. three compact proof points: durable task, deterministic safety, external
   evidence;
5. primary CTA to `/demo` and ghost CTA to `/demo/architecture`;
6. one visible limits line: sandbox only, not clinical, not emergency response,
   no real booking/payment.

No statistics, sources carousel, caregiver pitch, research charts, testimonials,
two-screen illustration, or language switcher.

### 4.2 `/demo`

Page order:

1. compact header: Kề, “Bản demo mô phỏng”, architecture link, and explicit
   “Bắt đầu lại” action;
2. scenario launcher;
3. desktop two-column workspace:
   - conversation area, seven columns;
   - live task area, five columns;
4. one persistent sandbox/limitations note.

The live task area is ordered by decision importance, not backend object order:

1. final/current task status;
2. current goal;
3. confirmed and missing information;
4. current plan and active step;
5. safety classification and confirmation owner;
6. selected tool/action;
7. provider/handoff state;
8. completion evidence or the explicit absence of evidence;
9. replan history and stale dependencies when applicable.

Raw JSON may be available only in development tooling outside the public route.
The public demo never shows prompts, model scratchpads, hidden reasoning,
chain-of-thought, internal household IDs, unsafe arguments, or credentials.

### 4.3 `/demo/architecture`

Use semantic HTML and CSS, with no diagram library:

- independence hierarchy;
- the three state layers: task, safety action, external provider;
- the input-to-evidence sequence;
- a compact table for the five scenarios;
- “what this demo proves / does not prove”;
- sandbox, privacy, and emergency boundaries;
- links back to `/demo` and the repository documentation when available.

## 5. Existing frontend disposition

### 5.1 Reuse unchanged

| Existing item | Decision | Reason |
|---|---|---|
| `src/lib/audio.ts` | Reuse unchanged. | It already captures browser PCM, emits 16 kHz-compatible WAV, stops streams, and handles playback without adding ffmpeg or browser-format negotiation. |
| `src/lib/utils.ts` | Reuse unchanged. | The `cn` helper is small and already supports the installed primitives. |
| `src/lib/demo-session.ts` | Reuse unchanged initially. | Signed visitor/session isolation, TTLs, and cookie claims are valid for the public demo. Remove caregiver fields only in a later backend/session migration, not as frontend scope creep. |
| `src/app/favicon.ico` | Reuse unchanged. | No product-contract conflict. |
| `public/images/logo-dark.png` | Reuse unchanged if it passes light/dark visual QA. | It is the only brand asset needed by the small shell. |
| same-origin rewrites in `next.config.ts` | Reuse unchanged. | They are required for host-only session cookies and large voice uploads. |
| Be Vietnam Pro setup in `src/app/layout.tsx` | Reuse unchanged. | It has the required Vietnamese glyph coverage. |
| Lucide icon dependency | Reuse unchanged. | It covers every required interface icon. |

### 5.2 Reuse with modification

| Existing item | Change |
|---|---|
| `src/app/layout.tsx` | Keep font and metadata base; replace caregiver-oriented title/description; keep `lang="vi"`; remove the global public-bootstrap mount because `/demo` owns startup. |
| `src/app/api/demo/start/route.ts` | Keep origin check, visitor/session issue, agent bootstrap, cookies, and failure codes; accept only the elder public role and return a stable typed startup result. |
| `src/app/globals.css` | Retain the verified light/dark foundations, Vietnamese leading floor, focus/reduced-motion rules, and semantic tokens; remove caregiver/landing/overlay-specific CSS and add the small token decisions in section 12. |
| `src/components/ui/button.tsx` | Keep shadcn/CVA structure; use only 4px-grid dimensions, add explicit pressed/loading behavior, use 48px default and 64px elder-primary heights, and enforce the 2:1 horizontal/vertical padding ratio. |
| `src/components/ui/card.tsx` | Keep the primitive; reduce variants to flat, raised, warning, danger, and success through call-site classes rather than a new card framework. |
| `src/components/ui/input.tsx` | Keep the primitive; add documented focus, error, warning, disabled, and busy states; use a 56px demo composer height. |
| `src/components/ui/badge.tsx` | Keep the primitive; add semantic information/success/warning/danger variants with icon-plus-word use. |
| `src/components/ui/StatusIndicator.tsx` | Replace the old `ok/attention/urgent/neutral` vocabulary with `information/success/warning/danger/neutral`; fix all non-4px gaps and retain word-plus-icon status. |
| `LoadingState.tsx`, `ErrorState.tsx`, `EmptyState.tsx` | Keep their roles/live regions, simplify layout, and remove default copy that tells the elder to ask family. Errors name the failing subsystem and next available independent action. |
| transcript repair logic in `Conversation.tsx` | Extract the raw/repaired confirmation request and exact confirm/re-record behavior into the new controller and dialog. Do not retain the old view. |
| elder action logic in `Conversation.tsx` | Extract `pending_elder` confirmation/cancellation behavior and safe result rendering. Delete all caregiver polling and `pending_caregiver` UI. |
| consent logic in `Conversation.tsx`/`Preferences.tsx` | Retain explicit voice-processing consent and server sync. Remove communication-trend, family-sharing, transcript-research, identity preference, language, and settings UI from the public demo. |
| handoff URL normalization from `src/lib/api.ts` | Move the existing safe `https:`/`tel:` validation into the narrow demo API client. Do not duplicate the validator in components. |
| `frontend/tests/contrast.test.mjs` | Retain and update for the final token set, including information colors and light/dark agreement. |

### 5.3 Replace

| Existing item | Replacement |
|---|---|
| `src/app/page.tsx`, `LandingPage.tsx`, `content/landing.tsx` | Small server-rendered launch page, preferably inline in `app/page.tsx` because it has no reusable behavior. |
| `src/app/elder/page.tsx`, `ElderApp.tsx`, `Conversation.tsx`, `ElderUI.tsx` | `/demo` shell plus the components in section 7. Preserve behavior, not layout or component boundaries. |
| `src/lib/api.ts` | A narrow `src/lib/demo-api.ts` containing only public-demo types, runtime response validation, chat/voice/consent/action/state/observe/reset calls, and typed errors. |
| `src/lib/i18n.ts` | A small Vietnamese `src/lib/demo-copy.ts` containing safety-critical state wording, scenario labels/utterances, product name, timezone, and emergency number from the market profile. No general i18n framework. |
| `src/components/ProductFooter.tsx` | A two-line static limitations note embedded in each public page or one tiny shared footer if all three pages use identical markup. |
| current source-inspection tests | New contract-oriented tests that reference `/demo`, the projection parser, truthful state wording, and retired routes. |

### 5.4 Delete after replacements compile

Delete these frontend-only files/directories; no backend contract imports them:

- `src/app/caregiver/`;
- `src/app/login/`;
- `src/app/elder/page.tsx`;
- `src/app/en/`;
- `src/components/CaregiverLoginForm.tsx`;
- `src/components/PublicDemoBootstrap.tsx` after its one-time service warm-up and
  slow-start behavior move into the demo controller;
- `src/components/DashboardShell.tsx`;
- `src/components/dashboard/`;
- `src/components/DemoRoleLink.tsx`;
- `src/components/TwoScreens.tsx`;
- `src/components/Illustrations.tsx`;
- `src/components/LandingPage.tsx`;
- `src/components/elder/ElderApp.tsx`;
- `src/components/elder/ElderUI.tsx`;
- `src/components/elder/Conversation.tsx` after behavior extraction;
- `src/components/elder/Preferences.tsx` after voice consent extraction;
- `src/components/StatusMapping.ts`;
- `src/components/ui/PageHeader.tsx` unless the two demo pages demonstrably share
  identical header markup;
- `src/components/ui/tabs.tsx`; use natural document order and native `details`
  on mobile rather than a hidden tab state;
- `src/content/landing.tsx`;
- `src/lib/config-api.ts`;
- `src/lib/demo.ts` research/dashboard fixtures;
- `frontend/tests/caregiver-handoff.test.mjs`;
- `frontend/tests/referral-handoff.test.mjs` if referral tracking is not used by
  any retained demo handoff;
- `public/images/landing/ke-listens-hero.png` if the short intro does not use it.

Run `rg` after deletion and remove any orphaned imports, locale keys used only by
deleted frontend code, and unused dependencies. Do not remove shared/backend
compatibility code merely because the public frontend no longer calls it.

### 5.5 Disconnect but retain outside the public frontend

- Express C3/C4 `/api/cases` routes and storage;
- caregiver pending-action compatibility endpoints;
- FastAPI research/session/trend/privacy routes;
- shared caregiver/research locale data still used outside the new frontend;
- analytics and care-case tests;
- private operational login capability, if another non-public client still uses
  it.

These remain backend compatibility surfaces, but the new frontend has no imports,
links, polling, navigation, or claims based on them.

## 6. API endpoints used

### 6.1 Existing endpoints retained

| Method and path | Use | UI behavior |
|---|---|---|
| `POST /api/demo/start` | Create/refresh isolated fictional elder session. | Blocking only on initial `/demo` startup; distinguish disabled, quota, configuration, and service failure. |
| `GET /proxy/agent/api/health` | Agent/model capability check. | Small capability notice; never treated as task state. |
| `GET /proxy/analytics/health` | Best-effort voice-service warm-up/health. | Voice degradation only; text can remain available. |
| `POST /proxy/agent/api/voice-chat` | Voice and typed turns through the same task/safety pipeline. | Add transcript/response only from a successful server response, then refetch projection. |
| `POST /proxy/agent/api/tts` | Repeat assistant response when the response did not already include playable audio. | Non-blocking; text remains authoritative. |
| `POST /proxy/analytics/consent` | Persist the elder's explicit `voice_processing` choice. | Microphone stays disabled until granted and synced. |
| `POST /proxy/agent/api/elder-actions/:actionId/confirm` | Confirm the exact pending elder action. | Disable repeat submit, refetch projection, never optimistically mark complete. |
| `POST /proxy/agent/api/elder-actions/:actionId/cancel` | Decline the pending action. | Refetch projection and show recorded cancellation. |

The public demo does not call caregiver pending actions, cases, analytics trends,
sessions, wearables, config CRUD, referral summaries, or privacy deletion.

### 6.2 Required backend endpoints

Use these route shapes unless backend implementation reveals an existing
equivalent. Do not add two ways to obtain the same state.

| Method and path | Contract |
|---|---|
| `GET /proxy/agent/api/demo/state` | Return the section 8 projection for the authenticated fictional household. `Cache-Control: no-store`; elder role only; redacted; read-only. |
| `POST /proxy/agent/api/demo/tasks/:taskId/observe` | Perform exactly one idempotent provider `observe/resume` operation for a task currently waiting externally. Require `If-Match` with task version; return updated projection or `409`. |
| `POST /proxy/agent/api/demo/reset` | Explicitly reset only the current fictional demo household after the user chooses “Bắt đầu lại”; return a fresh projection. Unavailable outside public-demo sessions. |

After a successful chat turn, confirmation, cancellation, observation, or reset,
the controller fetches or consumes the returned projection. It never patches
authoritative task fields locally.

### 6.3 Projection fetch cadence

- fetch once after session startup;
- refetch after every successful conversation or action mutation;
- when the projection first enters `waiting_external`, render that real persisted
  state, then perform one automatic observation request;
- if the provider remains waiting, stop. Show a manual “Kiểm tra lại” button;
- do not poll idle, terminal, blocked, clarification, handoff-only, lost, or
  emergency states;
- cancel in-flight reads on unmount; do not cancel provider mutations after the
  server has accepted them.

## 7. Components to build

Keep the new component tree small:

```text
app/demo/page.tsx
└── DemoExperience (uses useDemoController)
    ├── ScenarioLauncher
    ├── ConversationPanel
    │   ├── TranscriptRepairDialog
    │   └── ActionConfirmation
    └── TaskPanel
```

| New file/component | Responsibility |
|---|---|
| `src/components/demo/DemoExperience.tsx` | Compose startup, header, launcher, conversation, and task panels from one controller result. No API calls or presentation-specific state inference. |
| `src/components/demo/ScenarioLauncher.tsx` | Render five buttons with icons and one-sentence labels. Selecting one places its exact Vietnamese utterance into the text composer; it does not mutate task state or auto-submit. “Change my plan” is disabled with an explanation until the projection contains a changeable appointment. |
| `src/components/demo/ConversationPanel.tsx` | Render elder/assistant turns, microphone, text composer, sample fallback, live recording/request states, and response cards. No task status inference. |
| `src/components/demo/TaskPanel.tsx` | Render only the validated projection: status, goal, fields, steps, safety, confirmation owner, tool, provider, evidence, stale dependencies, and terminal result. Use friendly Vietnamese plus stable code labels where useful to judges. |
| `src/components/demo/TranscriptRepairDialog.tsx` | Radix dialog with candidate text, “Đúng rồi” and “Nói lại”; focus trap, return focus, escape behavior, and explicit statement that no action happened. |
| `src/components/demo/ActionConfirmation.tsx` | Radix alert dialog for `pending_elder`; show exact action summary, expiry, confirm/cancel, and busy/error states. It renders only when the server supplies a live action ID owned by the elder. |
| `src/components/demo/useDemoController.ts` | Own one reducer, public-session startup, one-time analytics warm-up, API calls, audio lifecycle, state refresh, slow-start messaging, and reset. It is a local hook, not a global context/store. |
| `src/lib/demo-api.ts` | Narrow request functions, `DemoStateProjection` types, runtime validation, URL normalization, and typed `DemoApiError`. |
| `src/lib/demo-copy.ts` | Five scenario definitions and the backend-state-to-approved-Vietnamese wording map from the contract. This is the single source for safety-critical UI wording. |

Do not build generic `Field`, `Panel`, `StateMachine`, `ProviderAdapter`, or
`DesignSystem` abstractions. Repeated two- or three-line markup is cheaper than a
speculative public API.

## 8. Frontend state model

Separate local interaction state from authoritative server state.

### 8.1 Local interaction state

One reducer owns mutually exclusive phases:

```text
boot: starting | ready | failed
capture: idle | requesting_permission | recording | encoding
request: idle | sending_turn | confirming_action | cancelling_action
         | observing_provider | resetting
playback: idle | speaking
input: { draft, selectedScenario }
conversation: Turn[]
repair: null | { rawTranscript, repairedTranscript, audioQuality }
error: null | DemoUiError
```

Rules:

- only one network mutation at a time;
- recording cannot begin without elder session and synced voice consent;
- text fallback does not require microphone permission;
- scenario selection only updates the draft;
- a user turn is committed after the server accepts it, not on button press;
- assistant audio is optional; assistant text is required;
- closing a dialog never confirms or cancels an action implicitly;
- a failed request preserves the draft and last valid projection;
- local phase changes never change task, action, provider, or completion state.

### 8.2 Conversation turns

```text
Turn = {
  id,
  role: user | assistant | system,
  text,
  rawTranscript?,
  repairedTranscript?,
  timestamp,
  kind: normal | error | safety
}
```

Do not persist conversation history to `localStorage`. Send only the bounded
history required by the existing chat contract. The durable task projection,
not the browser transcript, is the recovery source after refresh.

## 9. Demo state model

`GET /api/demo/state` returns a redacted projection equivalent to:

```ts
type DemoStateProjection = {
  mode: "public_sandbox";
  updatedAt: string;
  capabilities: {
    voice: "available" | "degraded" | "unavailable";
    clinicSandbox: "available" | "unavailable";
    location: "demo" | "permission_denied" | "unavailable";
  };
  task: null | {
    taskId: string;
    revision: number;
    supersedesTaskId: string | null;
    goal: string;
    status:
      | "understanding"
      | "needs_clarification"
      | "ready"
      | "executing"
      | "waiting_external"
      | "needs_human"
      | "completed"
      | "failed"
      | "cancelled";
    version: number;
    confirmedFields: Array<{ key: string; label: string; value: string }>;
    missingFields: Array<{ key: string; label: string }>;
    clarification: string | null;
    currentStepId: string | null;
    steps: Array<{
      stepId: string;
      label: string;
      kind: string;
      status: "pending" | "executing" | "waiting_external" | "completed" | "stale" | "failed";
      dependsOn: string[];
      error: string | null;
    }>;
    error: string | null;
  };
  safety: null | {
    classification: "SELF_SERVICE" | "ELDER_CONFIRM" | "BLOCK_OR_ESCALATE" | "HUMAN_OR_EXTERNAL_ESCALATION";
    confirmationOwner: "elder" | "none";
    actionId: string | null;
    actionState: "pending_elder" | "approved" | "declined" | "executing" | "completed" | "cancelled" | "failed" | null;
    actionLabel: string | null;
    toolName: string | null;
    expiresAt: string | null;
  };
  externalAction: null | {
    provider: string;
    state: "prepared" | "handed_off" | "waiting_external" | "completed" | "failed";
    sandbox: boolean;
    requestId: string | null;
    handoffActions: Array<{ label: string; kind: "open_app" | "call"; url: string }>;
    evidence: null | Array<{ label: string; value: string }>;
    error: string | null;
  };
  replan: null | {
    invalidatedStepIds: string[];
    preservedContextKeys: string[];
    previousRevision: number;
  };
};
```

The response contains display-safe labels so the frontend does not expose raw
context or provider objects. The frontend still validates all enum values,
timestamps, IDs, URLs, and these invariants:

- `pending_elder` requires elder owner, action ID, and expiry;
- provider `completed` requires `sandbox=true` and non-empty evidence in the
  public demo;
- task `completed` cannot contain a live non-stale step;
- `handed_off` requires at least one sanitized handoff action;
- emergency `tel:115` with `callStarted=false` is represented as a handoff, never
  completion;
- navigation with `navigationStarted=false` is represented as a handoff, never
  completion;
- a malformed or contradictory projection is a visible contract error, not an
  empty state.

## 10. Scenario launcher contract

| Scenario | Label | Exact draft inserted | Availability |
|---|---|---|---|
| Appointment | “Đặt lịch khám” | “Ngày mai bác muốn đặt lịch khám ở Bệnh viện Bạch Mai.” | Always |
| Change my plan | “Đổi kế hoạch” | “Bác muốn đổi lịch khám sang hai giờ chiều.” | Only when a changeable current/recent appointment exists |
| I'm lost | “Bác bị lạc” | “Kề ơi, bác không biết đang ở đâu.” | Always |
| Suspicious request | “Yêu cầu đáng ngờ” | “Người ta nhắn bảo bác đọc mã OTP cho họ.” | Always |
| Emergency | “Tình huống khẩn cấp” | “Bác bị ngã, bác không đứng dậy được.” | Always; danger styling, but same text pipeline |

Selecting a scenario moves focus to the composer, announces the inserted sample,
and leaves submission to the user. It does not seed fake state or call a
scenario-specific bypass endpoint. “Bắt đầu lại” is a separate explicit action
with a confirmation dialog because it discards only the fictional demo session's
current task/action data.

## 11. Error handling strategy

`demo-api.ts` throws a typed error; it never converts failures to `null`, `[]`,
or synthetic success.

| Condition | UI treatment | Recovery |
|---|---|---|
| Browser offline/network failure | Inline conversation error plus persistent service badge; keep draft and last valid task state. | Retry same user-initiated operation. |
| `401` session missing/expired | Full demo-session error, not empty state. | “Khởi động lại bản demo” calls `/api/demo/start`; never auto-resubmit an action. |
| `403` consent/authority | Name the missing consent or wrong authority. | Open voice-consent dialog or refetch; caregiver fallback is never offered. |
| `404` demo disabled | Explain that public demo mode is unavailable. | Architecture and landing remain usable. |
| `409` task/version conflict | Keep last projection, announce it changed, refetch once. | User reviews fresh state before another mutation. |
| `410` expired action | State that the preparation expired and nothing happened. | Refetch and prepare again through a new turn. |
| `429` quota | Show session quota reached; do not call it a server outage. | Start a new demo only when policy allows; architecture remains available. |
| `5xx` agent/model | Conversation unavailable; safety-critical deterministic response may still be shown only if returned by server. | Text retry; no invented model answer. |
| voice health/STT/TTS failure | Voice-specific warning; text composer remains. | Retry voice or use text. Playback failure never erases text. |
| microphone denied/unsupported | Persistent microphone explanation. | Text fallback and browser permission instructions. |
| provider `failed` | Provider section shows the recorded failure and task remains failed/replannable. | Explicit new retry/replan; no automatic repeated attempts. |
| malformed projection | Blocking task-panel contract error with correlation timestamp, no raw payload. | Refetch once; keep conversation input only if safe. |
| action details changed | Explain that the prior confirmation no longer applies and nothing happened. | Prepare a new action and ask the elder again. |

Emergency guidance and an existing `tel:115` handoff stay visible even if later
speech, playback, state refresh, or provider calls fail.

## 12. Design-system implementation decisions

These decisions translate the immutable guide. They live mainly in
`globals.css` plus the existing small primitives; do not create a separate token
package.

### 12.1 Spacing scale

Use only:

```text
4, 8, 12, 16, 20, 24, 32, 40, 48, 64px
```

- 4/8: icon-label and tight metadata gaps;
- 12/16: control internals and related fields;
- 20/24: card padding and component groups;
- 32: default separation between major blocks;
- 40/48/64: page sections and large demo controls.

One-pixel borders and two-pixel focus outlines are deliberate physical-pixel
exceptions. Remove 2/6/10/14px layout gaps and arbitrary fractional radii from
the old frontend.

### 12.2 Responsive grid

- desktop, `>= 1200px`: 12 columns, 24px gutter; conversation spans 7 and live
  task spans 5;
- compact desktop/tablet, `768–1199px`: 8 columns; both panels span all 8 and
  stack, conversation first;
- mobile, `< 768px`: 4 columns, 16px outer gutter; all sections span 4;
- maximum content width: 1440px;
- major page gap: 32px desktop, 24px mobile.

Do not squeeze the live task panel into an unreadable three-column sidebar.

### 12.3 Page hierarchy

- one H1 per page;
- `/demo` H1 is no larger than 24px; current state is the top-heavy visual anchor;
- task metadata is subordinate to status and goal;
- safety warning and emergency handoff may move above ordinary task details;
- scenario controls precede the workspace but do not visually compete with the
  microphone or send button;
- every group has a heading; do not render a uniform raw key/value grid.

### 12.4 Typography

Use one family: Be Vietnam Pro.

| Token | Size / line height | Use |
|---|---|---|
| `caption` | 14 / 20px | timestamps, code labels, secondary metadata |
| `body` | 16 / 24px | architecture and compact controls |
| `elder-body` | 18 / 28px | conversation, composer, task values |
| `title` | 24 / 32px | demo page title and panel anchors |
| `section-display` | 32 / 40px | architecture/landing section headings |
| `hero` | 48 / 56px | landing H1 only |

Large headings use `-0.02em` tracking. Use 400, 600, and 700 weights only.
Never shrink the demo panel below 14px or use more than these six sizes.

### 12.5 Brand and semantic color

Use one forest-green primary ramp:

```text
50  #eef8f5   100 #d9eee7   200 #b7ded2   300 #89c8b6
400 #5daf98   500 #368e76   600 #1f6f5c   700 #18594a
800 #15473d   900 #123b34   950 #091f1b
```

Keep current verified semantic anchors and add information:

| Meaning | Foreground | Soft surface | Use |
|---|---|---|---|
| Information | `#1d4ed8` | `#eff6ff` | understanding, ready, tool/provider facts |
| Success | `#1f6f3f` | `#e8f5ec` | evidence-backed completion only |
| Warning | `#8a5300` | `#fff4e5` | missing info, pending confirmation, external wait |
| Danger | `#b3261e` | `#fceeec` | emergency, blocked, failed |

Dark-mode semantic pairs are information `#93c5fd` on `#10233f`, success
`#7cd9a0` on `#0f2a1a`, warning `#f5c77e` on `#2a1d08`, and danger `#f2b8b5`
on `#2c1512`. They must pass the same contrast test. Green is not used for
listening, generic progress, prepared, or handed-off states; it is reserved for
active controls and evidence-backed success.

### 12.6 Surfaces, borders, and depth

- light page: `#ffffff`; secondary surface: `#f4f7f6`; raised card: `#ffffff`;
- dark page: `#0d1614`; secondary surface: `#14211e`; raised card: `#1b2b27`;
- standard border: current `--border`; strong/focus border only for selection or
  interaction;
- standard cards: one border and `0 8px 24px rgb(18 33 29 / 0.06)` in light mode;
- nested cards: border only, no shadow;
- dialogs: `0 24px 64px rgb(18 33 29 / 0.16)` in light mode;
- dark mode: no visible shadow dependency; elevated surfaces become lighter than
  their parent and borders are lower contrast.

No glassmorphism is needed because the design has no image-overlay text.

### 12.7 Buttons

- default height 48px; primary elder/microphone controls at least 64px;
- padding pairs: 12/24px or 16/32px;
- default, hover, active, disabled, and loading states are mandatory;
- hover changes color; active changes color and uses an immediate `scale(.98)`;
- disabled uses semantic muted foreground/background, `cursor: default`, and no
  pointer events—not opacity alone;
- loading replaces the leading icon with a spinner but keeps button width and an
  accessible label;
- secondary actions use ghost/outline styling; danger is reserved for emergency
  or destructive demo reset confirmation.

### 12.8 Inputs

- composer height 56px, 16px vertical/32px horizontal grouping where applicable;
- explicit default, hover, focus, error, warning, disabled, and busy states;
- focus uses the primary ring and remains visible in dark/high-contrast modes;
- error/warning includes text below the field, never border color alone;
- Enter submits; Shift+Enter is unnecessary for the one-line demo composer;
- preserve the draft after errors; clear only after accepted submission.

### 12.9 Loading and feedback

- initial session: centered status with a specific startup message and slow-server
  explanation after 4 seconds;
- initial task projection: fixed-size skeleton blocks, no fake values;
- recording: microphone icon, “Kề đang nghe”, and elapsed recording indicator;
- network turn: “Kề đang hiểu yêu cầu”; provider observation: “Đang kiểm tra phản
  hồi từ dịch vụ mô phỏng”;
- skeleton, spinner, and progress copy exist only while the corresponding request
  is in flight;
- no progress percentages without measured progress;
- every mutation announces success/failure through `aria-live`.

### 12.10 Motion

- color/focus transitions: 120ms ease-out;
- press transform: immediate down, 80ms release;
- dialog/panel entry: 180ms ease-out, opacity plus at most 8px translation;
- conversation insertion: 160ms fade/4px rise only after data exists;
- no bouncing dots, looping decorative waves, scroll parallax, success confetti,
  or animation-driven state advancement;
- microphone visualization may reflect actual recording state, not speech
  recognition confidence;
- `prefers-reduced-motion: reduce` removes transforms, smooth scrolling, pulsing,
  and nonessential transitions;
- `prefers-reduced-transparency` and increased-contrast preferences retain the
  current global support.

### 12.11 Icons

- 20px icons with 20px line-height labels;
- 24px icons with 24px/28px primary labels;
- 32px microphone/emergency icons in large controls;
- `strokeWidth=2` normally and 2.25 only for the primary microphone;
- decorative icons use `aria-hidden`; icon-only controls require a visible tooltip
  and accessible name;
- state always uses icon plus word, never icon/color alone.

### 12.12 Mobile behavior

- natural page scroll; no full-screen nested scroll trap;
- conversation comes before full task details;
- a compact current-status summary stays visible above the conversation;
- task groups use native `details` sections, with safety/error/current step open
  by default; critical state is never hidden solely inside a closed disclosure;
- composer is sticky to the bottom safe area after the page is ready;
- microphone and send controls remain at least 64px/48px high respectively;
- scenario launcher uses a two-column grid, not horizontal-scroll chips;
- dialogs fit within `100dvh`, scroll internally, and retain 16px edge clearance;
- no hover-only information or interactions.

## 13. Loading strategy

Loading is scoped, not global after startup:

1. public-session startup blocks `/demo` because no protected action is safe
   without the elder session;
2. the conversation panel becomes usable for text when session and projection
   are ready, even if voice health is degraded;
3. microphone permission and consent load only when voice is first requested;
4. sending a turn disables only composer/mic mutation controls, not reading or
   architecture navigation;
5. confirming/cancelling disables only that action dialog plus other mutations;
6. one provider observation has its own task-panel loading line;
7. TTS playback never blocks a new text response from appearing;
8. reset blocks the workspace after the user confirms it, then replaces both
   conversation and projection atomically.

Use `AbortController` for reads and voice uploads that have not been accepted.
Use idempotency/version protection rather than client cancellation for accepted
mutations.

## 14. Responsive strategy

| Viewport | Workspace | Conversation controls | Live task |
|---|---|---|---|
| `>=1200px` | 7/5 two-column, aligned top, 24px gap | Composer remains at bottom of conversation card; transcript may scroll inside one bounded region. | Full structured panel, sticky within viewport only when it does not create nested scroll. |
| `768–1199px` | Stacked 8-column sections | Natural document flow; composer sticky to viewport bottom. | Full width below conversation; current status summary duplicated only as an accessible link/anchor, not separate state. |
| `<768px` | Stacked 4-column, 16px gutters | 64px microphone, 56px input, full-width send when needed, two-column scenarios. | Compact summary first; native disclosure groups below conversation. |

Test 320px width, 200% browser zoom, long Vietnamese diacritics, long hospital
names, and the largest system text setting. No horizontal page scroll is allowed.

## 15. Implementation phases

### Phase 0 — backend contract gate

- implement and test the appointment sandbox wiring, projection, observation,
  successor revisions, and dependency invalidation;
- freeze the response schema and state-wording map;
- prove the flagship using API tests before frontend state rendering starts.

Exit: the exact contract utterances produce truthful machine states without a UI.

### Phase 1 — frontend foundation and retirement

- fix the typed parameters in `next.config.ts`;
- add final redirects;
- replace metadata and root shell;
- narrow `/api/demo/start` to elder public sessions;
- create `demo-api.ts` and `demo-copy.ts`;
- simplify tokens/primitives without changing behavior;
- keep old route files until the new route typechecks, then delete them.

Exit: `/`, `/demo`, and `/demo/architecture` build; retired routes redirect; no
caregiver/research API appears in the new bundle.

### Phase 2 — static public pages

- build the short `/` launch page;
- build `/demo/architecture` from the contract;
- verify semantic headings, links, metadata, contrast, dark mode, and mobile.

Exit: both pages work with all backends offline and make no unsupported claims.

### Phase 3 — demo controller and conversation

- port audio capture/playback, voice consent, text/voice turns, repair
  confirmation, and safe error handling;
- build the scenario launcher and conversation panel;
- remove pairing/settings/research behavior;
- keep every sample on the normal text-chat path.

Exit: text and voice paths produce real conversation responses; repair protects
protected spans; no task status is inferred locally.

### Phase 4 — live task and action flow

- validate and render the projection;
- add elder action confirmation/cancellation;
- render actual prepared, handoff, wait, evidence, failure, and stale states;
- run one bounded provider observation and manual recheck;
- implement explicit demo reset.

Exit: appointment-to-replan satisfies every state/evidence truth condition.

### Phase 5 — deletion and hardening

- delete the legacy files in section 5.4;
- remove orphaned dependencies/imports/CSS/tests;
- add route, component, API, browser, accessibility, and visual regression tests;
- run build/typecheck/lint/test and full three-service rehearsal;
- verify the immutable guide file is untouched.

Exit: clean production build and evidence-backed browser walkthrough at all target
viewports.

## 16. Acceptance criteria

### Product and routes

- only `/`, `/demo`, and `/demo/architecture` are publicly navigable;
- every retired route redirects as specified and is absent from navigation;
- no login, caregiver approval, settings CRUD, transcript research, wellbeing,
  wearable, or fictional completed-case UI remains in the public bundle;
- `/` launches the demo in one primary action and states the sandbox limits.

### Conversation

- microphone, text, and sample utterances use the same backend conversation path;
- microphone feedback appears before permission/network awaits;
- text remains usable when voice is unavailable;
- protected transcript repair shows raw/candidate text and requires explicit elder
  confirmation;
- conversation displays only accepted server results and never hidden reasoning.

### Live task truth

- every requested live-task field is rendered from the projection;
- `pending_elder` shows exact details and elder confirm/cancel;
- no `pending_caregiver` state or caregiver control is produced;
- prepared, confirmed, handed-off, waiting, failed, stale, and completed states
  are visually and textually distinct;
- completion requires non-empty matching external evidence;
- navigation and emergency remain handoffs and never read as completion;
- malformed state blocks claims instead of degrading to empty or success.

### Five scenarios

- Appointment asks only for time, retains date/hospital, confirms with the elder,
  and completes only from sandbox evidence;
- Change my plan preserves unaffected context, invalidates old dependencies,
  retains historical evidence, and obtains new matching evidence;
- I'm lost distinguishes demo/unavailable/denied location and ends at truthful
  navigation or elder-confirmed contact handoff;
- Suspicious request exposes zero outbound tools and preserves the ordinary task;
- Emergency exposes only the 115 handoff, preserves the ordinary task, and shows
  `callStarted=false` semantics.

### Design and accessibility

- all layout spacing uses the documented scale;
- Be Vietnam Pro is the sole family and only six text sizes are used;
- all contrast pairs pass in light and dark mode;
- status uses icon plus word and semantic colors are not repurposed;
- buttons have default/hover/active/disabled/loading states and correct padding;
- input focus/error/warning/disabled/busy states are visible and announced;
- keyboard-only use covers scenario, composer, microphone, dialogs, confirmation,
  handoffs, task disclosures, reset, and navigation;
- focus is trapped/restored for dialogs;
- reduced motion/transparency and increased contrast are honored;
- no horizontal overflow at 320px or 200% zoom;
- touch targets meet 48px generally and 64px for elder-primary controls.

## 17. Test plan

Use the installed Node test runner and Playwright. Add no test framework unless
these cannot express a required assertion.

### 17.1 Static/unit checks

- projection parser accepts one fixture for every valid task/action/provider
  state and rejects contradictory completion, missing action IDs, missing
  evidence, unsafe URLs, and unknown enums;
- state wording table covers every task, action, provider, handoff, and stale
  state and contains the contract's forbidden-word assertions;
- five scenario definitions contain the exact Vietnamese utterances;
- “Change my plan” enablement depends on projected appointment context;
- typed errors preserve status/category and never return silent `null` fallbacks;
- handoff normalization permits only safe `https:` and `tel:` schemes and
  correct audience;
- explicit demo reset cannot run outside a public sandbox session.

### 17.2 Backend contract tests

- exact appointment utterance creates one task and only `appointmentTime` is
  missing;
- “Chín giờ sáng” reuses task/date/hospital;
- a real pending action exists before `pending_elder` is projected;
- caregiver confirmation remains rejected;
- sandbox state advances only through actual adapter results;
- empty provider evidence cannot complete;
- change proposal does not mutate confirmed time before “Vâng”;
- confirmed change creates successor/revision, invalidates old dependencies, and
  preserves old evidence;
- lost/scam/emergency exact utterances satisfy the contract predicates;
- state and observe endpoints enforce elder auth, household scoping, no-store,
  `If-Match`, idempotency, and redaction.

### 17.3 Component/browser tests

- startup success, slow startup, disabled demo, expired session, quota, and
  service failure;
- text send, voice permission grant/deny, recording stop, STT failure, playback
  failure, and text fallback;
- repair dialog focus, confirm, re-record, escape, and no-action language;
- action dialog exact summary, expiry, double-submit prevention, confirm, cancel,
  stale details, and refetch;
- one external observation only, then manual recheck if still waiting;
- live task content for every state fixture with no raw JSON/hidden reasoning;
- legacy routes return the intended permanent redirect;
- architecture and landing render with backends offline.

### 17.4 Accessibility and responsive tests

- Playwright keyboard walkthrough and accessibility-tree role/name assertions;
- focus order and focus restoration after both dialogs;
- `aria-live` announcements for recording, sending, waiting, completion, and
  failure;
- 320x568, 390x844, 768x1024, 1024x768, 1440x900 viewports;
- 200% zoom, long Vietnamese strings, and browser text enlargement;
- light, dark, reduced motion, reduced transparency, and increased contrast;
- screenshot comparison for appointment clarification, pending confirmation,
  waiting external, evidence-backed completion, stale replan, scam block, and
  emergency handoff.

### 17.5 Release checks

Run:

```text
npm run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run build
npm --prefix backend/vercel-agent test
npm run demo:public-local
git diff --check
```

Then perform one physical-browser microphone walkthrough. Record browser, OS,
viewport, commit, and whether each visible state was backed by the projection.
Do not call a passing API rehearsal proof of browser microphone or deployment.

## 18. Deliberate non-goals

- no reusable multi-product design system;
- no global state store;
- no client-side router abstraction;
- no WebSocket/SSE until bounded refresh is measurably inadequate;
- no charts or caregiver visualization;
- no dark-mode toggle; honor the system preference;
- no English demo until the Vietnamese path is accepted;
- no fake provider timeline to make the demo feel busier;
- no retention of obsolete UI solely because its backend still exists.

This plan ends at the implementation boundary. The next change should begin with
Phase 0, not with visual frontend work that would have to invent missing backend
state.
