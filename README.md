# Kề

Kề is a Vietnamese voice-first care-coordination system for an older adult and
their family. It turns spoken check-ins and everyday requests into explicit
states that the family can review and act on.

Kề is not a diagnostic or treatment tool. It does not prescribe or change
medicine, establish that care was delivered, or replace clinicians, family, or
emergency services. See the [canonical documentation map](docs/DOCS-INDEX.md)
for the owner of each detailed claim.

## Repository at a glance

The checked-out product is web-only. There is no current Expo, React Native, or
native mobile application. Its runtime has three services; `shared/` is a code
module used across them, not another service.

| Service | Location | Purpose | Local port |
|---|---|---|---:|
| Web | `frontend/` | Next.js elder and caregiver experiences | `3002` |
| Agent | `backend/vercel-agent/` | Express conversation, tools, and action safety gates | `3001` |
| Analytics and voice | `backend/` | FastAPI speech, communication analysis, consent, and supporting data APIs | `8000` |

The six current application routes are `/`, `/elder`, `/login`, `/caregiver`,
`/caregiver/settings`, and `/caregiver/transcript`.

## Local setup

Prerequisites:

- Node.js 20 or newer.
- [`uv`](https://docs.astral.sh/uv/). The analytics manifest supports Python
  3.11 through 3.13, and `uv` manages that environment.

Install the root orchestrator and all service dependencies:

```sh
npm install
npm run setup
```

Use [`.env.example`](.env.example) as the public configuration-name reference.
Put only the variables needed by a service in `backend/.env`,
`backend/vercel-agent/.env`, or `frontend/.env.local`; keep credentials and
signing values out of source control.

Start all three services:

```sh
npm run dev
```

The root scripts also expose `npm run dev:analytics`, `npm run dev:agent`, and
`npm run dev:web` when only one service is needed. `npm run seed` loads the
configured demo household; it is not an install step.

## Configuration boundaries

The conversation path starts with an explicit `MODEL_PROFILE`. Runtime defaults
to `local`: loopback `http://127.0.0.1:1234/v1` and
`LiquidAI/LFM2.5-2.6B`; local overrides remain loopback-only. `web-demo` is the
intentional opt-in to the pinned CKEY `https://ckey.vn/v1` /
`deepseek-v4-flash` pair and requires its key. `test` blocks conversational LLM
provider construction. Profiles never fall back; unknown or mismatched settings
fail closed. `/api/health` distinguishes selection/configuration from actual
endpoint reachability, so a fresh default-local clone is degraded until a server
answers. This configuration does not prove loaded weights, isolation, privacy,
latency, memory, or model quality. No secret belongs in this README or in
browser-exposed variables.

These similar names serve different callers:

- `AGENT_ORIGIN` and `ANALYTICS_ORIGIN` are server-side Next.js proxy origins.
- `AGENT_URL` and `ANALYTICS_URL` select targets for the CLI demo script.
- `CAREGIVER_EMAIL` and `CAREGIVER_PASSWORD_HASH` configure caregiver login;
  the demo client reads `CAREGIVER_EMAIL` and `CAREGIVER_PASSWORD` to exercise
  that login without publishing either value.
- `SESSION_SECRET`, `HOUSEHOLD_ID`, `ELDER_ID`, and `ELDER_PAIRING_CODE` support
  the shared signed session and elder-pairing flow. For local plain HTTP,
  `COOKIE_SECURE` must be `false` so the browser may return the session cookie.
- Configured email sending reads `GMAIL_EMAIL` and `GMAIL_APP_PASSWORD`.
- Optional caregiver-only clinic handoffs read `CLINIC_CONTACT_PROVIDER_ID`,
  `CLINIC_CONTACT_NAME`, `CLINIC_CONTACT_APP_URL`, `CLINIC_CONTACT_URL`, and
  `CLINIC_CONTACT_PHONE`.
- `FRONTEND_DASHBOARD_URL`, when used for the WHOOP callback, must target the
  existing `/caregiver` route rather than `/dashboard`, which does not exist.

The full annotated template covers additional public names for locale, voice,
storage, consent, authentication, media, wearables, rides, and internal tool
routing. Do not add an environment name merely because it appears in legacy
documentation; runtime source and the public template are the authority.

## Verification commands

```sh
npm test
npm run typecheck
npm --prefix frontend run build

npm run validate:evidence
npm run validate:evidence:strict

npm run health
npm run demo
```

`npm run health` and `npm run demo` inspect running services, so start
`npm run dev` in another terminal first. The normal evidence validator checks
the registry contract. The strict validator is a release gate; a normal pass
does not imply that strict evidence, live demo, deployment, or release readiness
has been established. Current gate state belongs only in
[release status](docs/agent/RELEASE-STATUS.md).

## Action boundaries

Every service-action flow stops at coordination or a handoff unless a real
provider independently completes the action. In particular:

### C3 care-case kernel

The current local C3 kernel has one bounded coordinator and exactly eight case
states: `collecting`, `awaiting_elder`, `awaiting_caregiver`,
`ready_to_handoff`, `awaiting_external`, `completed`, `failed`, and
`cancelled`. It adds only `care_cases` and `care_events`. Creating a case only
persists `collecting`; it does not call a model or tool. C4 was accepted locally on
2026-08-09 after the post-correction fresh Sol/high review returned `VERDICT: ship`.
Its deterministic, model/tool-free case routes coordinate family approval and manual
contact evidence only. They never book an appointment or imply clinic/provider
confirmation. See
[Architecture](docs/ARCHITECTURE.md) for the public C3/C4 contract and limits.

- **Appointment:** availability and booking are unavailable. After caregiver
  approval, Kề records a manual clinic-contact request and may show a configured
  caregiver-only HTTPS or phone handoff. The result remains `booked: false`; it
  is not provider confirmation.
- **Ride:** prices are estimate- or demo-labelled. Confirmation produces app or
  phone handoff actions; it does not order a car or show that a ride occurred.
- **Pharmacy:** a refill request records that medicine is running low for the
  family and may expose a configured pharmacy phone handoff. It does not buy or
  order medicine, contact a pharmacy automatically, or prove fulfillment.
- **Bill:** marking a bill paid changes Kề's local reminder record only. Kề is
  not a payment rail, and that state does not prove a bill was paid externally.

## Canonical documentation

Start with [the documentation map](docs/DOCS-INDEX.md). Detailed topics have one
canonical owner:

- [Architecture](docs/ARCHITECTURE.md)
- [Safety](docs/SAFETY.md)
- [Privacy](docs/PRIVACY.md)
- [Implementation status](docs/IMPLEMENTATION-STATUS.md)
- [Demo runbook](docs/DEMO.md)
- [Evidence registry](evidence/README.md)
- [Research record](docs/RESEARCH.md)
- [Release status](docs/agent/RELEASE-STATUS.md)

Runbooks describe how to operate the repository; they do not prove deployment,
clinical validation, provider completion, or release readiness.
