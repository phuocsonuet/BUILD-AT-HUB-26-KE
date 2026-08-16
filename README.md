# Kề

**A Vietnamese voice-first task assistant that helps older adults stay in control.**

*Kề* means “close beside.” The project was built for **Build@Hub 2026**.

![Kề listens while an older adult speaks](frontend/public/images/landing/ke-listens-hero.png)

Kề turns a spoken goal into a durable task, asks only for missing information,
applies deterministic safety rules, and distinguishes preparation from real
completion. It is designed for an older adult to act independently—not for a
caregiver to monitor or control them.

## Why Kề

Most task apps assume small-text navigation, technical confidence, and a user
who can recover from ambiguous automation. Kề starts from a different premise:
the older adult speaks naturally in Vietnamese, sees one clear next step, and
keeps the final say over sensitive actions.

Three rules shape the product:

- **State is durable.** A task remembers its goal, known context, missing facts,
  revisions, and evidence.
- **Safety is deterministic.** Self-service, elder-confirmable, and blocked
  actions are decided outside the language-model prompt.
- **The interface tells the truth.** Prepared, handed off, waiting, and completed
  are different states. Kề never calls a simulated handoff “done.”

## Tech demo

The current hackathon path contains five scenarios backed by the same task and
safety state machine:

| Scenario | What it demonstrates |
|---|---|
| Make an appointment | Clarification, elder confirmation, sandbox handoff, and completion evidence |
| Change the plan | Preserved context and invalidated dependent steps |
| Lost outside | Location recovery without claiming that opening a map means arriving home |
| Suspicious request | Scam classification and blocked disclosure of sensitive information |
| Emergency | A clear 115 handoff without pretending Kề placed the call |

The demo supports Vietnamese text and voice input. Speech recognition and speech
synthesis run locally on CPU; potentially meaningful transcript repairs pause
for the elder to confirm what Kề heard.

## Run locally

### Prerequisites

- Node.js 20 or newer
- Python 3.11–3.13
- [`uv`](https://docs.astral.sh/uv/)

### First-time setup

```bash
git clone https://github.com/phuocsonuet/BUILD-AT-HUB-26-KE.git
cd BUILD-AT-HUB-26-KE
npm install
npm run setup
```

`npm run setup` installs the web app, agent, analytics service, and the full
VieNeu Vietnamese TTS extra. For a lighter install, replace it with:

```bash
npm run setup:analytics:light
npm run setup:agent
npm run setup:web
```

### Start the isolated demo

```bash
npm run demo:local
```

Then visit:

- `http://localhost:3002/` — project landing page
- `http://localhost:3002/demo` — interactive five-scenario demo
- `http://localhost:3002/demo/architecture` — state, safety, and evidence model

The launcher uses isolated file storage, starts all three services in public
sandbox mode, creates fictional browser-scoped data, runs signed checks, and
opens the app. No login or pairing code is needed. Press `Ctrl+C` to stop it;
the temporary data is removed. It does not need MongoDB, deployment
configuration, or real provider integrations.

### Language model behavior

The local launcher defaults to an OpenAI-compatible model endpoint at
`http://127.0.0.1:1234/v1` with model ID `LiquidAI/LFM2.5-2.6B`. Start that model
server before the demo for full conversational responses.

If the model is unavailable, Kề stays running in a clearly marked degraded
mode. The UI, task state, safety gate, authentication, storage, analytics, and
voice checks remain demonstrable; only model-dependent conversation is skipped.

## Architecture

Kề runs as three local services:

| Service | Location | Default port | Responsibility |
|---|---|---:|---|
| Web | `frontend/` | 3002 | Next.js demo, voice controls, task and evidence views |
| Agent | `backend/vercel-agent/` | 3001 | Conversation, task orchestration, tools, safety gate |
| Analytics & voice | `backend/` | 8000 | FastAPI speech, consent, transcript analysis |

```text
Vietnamese speech or text
          ↓
      Next.js UI
          ↓
 durable task state → deterministic safety gate → sandbox provider
          ↓                         ↓                    ↓
  clarification/replan       confirmation/block     evidence/waiting
```

The runtime is intentionally single-agent. Deterministic orchestration surrounds
the conversational model so safety, task state, and completion claims do not
depend on prompt compliance.

## Safety and privacy boundaries

Kề is a hackathon prototype, not a medical device or emergency service. It does
not diagnose, prescribe, pay bills, transfer money, contact a real clinic, book
a real ride, or automatically call 115.

- `DEMO_MODE=true` blocks real-world side effects.
- Raw audio is processed in memory; checked-in code does not write it to disk.
- Voice processing requires explicit consent.
- Personal-data endpoints fail closed when authentication is missing.
- Demo households and credentials are fictional and isolated.

See [Safety](docs/SAFETY.md), [Privacy](docs/PRIVACY.md), and the
[medical scope review](docs/medical/MEDICAL-SCOPE-REVIEW.md) for the precise
boundaries.

## Verify the project

```bash
npm run health
npm run test:demo-local
npm run typecheck
npm test
```

`npm run health` checks the three running services. The full suite covers the
web app, agent, analytics service, evidence registry, and local launcher.

## Repository map

```text
frontend/                 Next.js public demo
backend/vercel-agent/     TypeScript agent and deterministic tool gates
backend/                  Python analytics, consent, STT, and TTS
shared/                   Shared product contracts and Vietnamese locale data
scripts/                  Local launch, health, seed, and verification commands
docs/                     Architecture, safety, privacy, research, and runbooks
evidence/                 Reproducible claim registry
```

Start with the [demo runbook](docs/DEMO.md),
[architecture](docs/ARCHITECTURE.md), or full
[documentation map](docs/DOCS-INDEX.md).

## Project status

Kề is optimized for a **local technical demonstration**. The sandbox paths and
deterministic guarantees are implemented and testable; clinical effectiveness,
real provider execution, production deployment, and user-outcome claims are
outside the current scope.
