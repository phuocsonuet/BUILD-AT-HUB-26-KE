# Deployment runbook

**Document status:** Canonical — procedural runbook
**Current local state:** C0–C4 implementation and focused evidence are accepted locally. This remains procedure and build evidence, not release, deployment, live-health, or workflow-execution proof.
**Snapshot date:** 2026-08-09
**Historical baseline evidence:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Owner:** Opus Lead Executor

> **This document describes how to deploy. It is not evidence that anything is deployed.**
>
> Protected Vercel previews have been built, but the public workflow is not
> configured end to end and no Render preview exists. Every hostname below is
> still a **placeholder**. `docs/agent/RELEASE-STATUS.md` is the only detailed
> record of current deployment evidence; no release candidate exists.
>
> **Human approval is required before** any remote deploy, seeding against a real database, DNS or project mutation, `git push`, tag, or public release. Nothing in this runbook authorises those.

---

## 1. Topology: three services, one public origin

The web app proxies both backends under its own domain (`/proxy/agent`, `/proxy/analytics` — see `frontend/next.config.ts`).

```text
        <web-host>                      ← the only public origin
         │  /proxy/agent/*     → agent      (serverless is fine)
         └  /proxy/analytics/* → analytics  (container host, required)
```

**Why same-origin is mandatory, not stylistic.** `ke_session` is an HttpOnly, host-only cookie minted by FastAPI. If the platform's domain is on the Public Suffix List (`*.vercel.app` is), no `COOKIE_DOMAIN` can be shared between the three projects. Called cross-origin the agent never receives the cookie, and the browser cannot read an HttpOnly cookie to forward it as a Bearer token — so **every protected route returns 401 regardless of `ALLOWED_ORIGINS`.** Same-origin fixes authentication and removes CORS from the picture.

---

## 2. Analytics cannot run on a 250MB serverless function

`sherpa-onnx` (STT) plus VieNeu (TTS) pull roughly **1GB** of model weights. Vercel functions cap at 250MB unzipped, so Vietnamese STT/TTS, consent-backed analysis, and urgent-language handling cannot deploy there at any configuration.

Host `backend/` on a persistent container — Render, Railway, Fly.io, or a VPS. `uv sync --extra vieneu` needs roughly 2GB disk and 1GB RAM. `npm run setup:analytics:light` (piper, ~140MB) fits a smaller instance.

`render.yaml` in the repository root is a working blueprint for this service. Note its own caveat: the free plan has no persistent disk, so it runs piper and **pairing state resets on restart — a consumed code becomes reusable after a redeploy.** Use a paid plan with a mounted disk when single-use pairing must be durable.

Two correctness properties follow from a long-lived container:

- **Pairing works.** `pairing_deployment_safe()` in `backend/auth.py` returns `False` whenever `VERCEL`, `AWS_LAMBDA_FUNCTION_NAME`, or `FUNCTIONS_WORKER_RUNTIME` is set — a per-instance filesystem cannot enforce one-time redemption, and `PAIRING_SINGLE_HOST` **cannot override a known serverless runtime**. On a single container it returns `True` and the file-backed state is correct.
- **Rate limiting means something.** The limiter in `auth.py` is in-process and per-instance. It covers only `login` and `pair-elder`; nothing else is limited anywhere.

Keep the instance at one replica (`AUTH_REPLICA_COUNT=1`) until pairing state moves to a transactional store.

---

## 3. Storage must be MongoDB for the agent

The agent reports `storage: files` and that is genuine, but a serverless filesystem is ephemeral: medication, contact, action-log, check-in, and pending-action writes vanish on the next cold start. `db.ts` switches backends on `MONGODB_CONNECTION_STRING` alone — no query changes.

**Seeding writes to a real database. Get human approval first**, and confirm you are pointed at the intended cluster:

```bash
MONGODB_CONNECTION_STRING=... HOUSEHOLD_ID=... npm run seed
```

---

## 4. Secrets

Generate `SESSION_SECRET` once. In private single-household mode, it and
`HOUSEHOLD_ID` **must be byte-identical** on the agent and analytics. In public
demo mode, `SESSION_SECRET` must instead be byte-identical on all three
services; `HOUSEHOLD_ID` is intentionally unset because the web app signs a
random household for each browser.

```bash
openssl rand -hex 32                                  # SESSION_SECRET
openssl rand -hex 32                                  # TOOLS_INTERNAL_SECRET (only with TOOLS_SERVERLESS_URL)
openssl rand -base64 24 | tr -d /=+ | cut -c1-22      # ELDER_PAIRING_CODE (>=16 chars)
uv run --directory backend python ../scripts/set-password.py   # CAREGIVER_PASSWORD_HASH
```

Never commit these. In `render.yaml` they are `sync: false`, meaning set in the dashboard.

---

## 5. Required variables per project

Only what each service needs to run. **`.env.example` is the exhaustive reference** — it is verified variable-by-variable against code reads.

**Web** (root `frontend`)

| Variable | Value |
|---|---|
| `AGENT_ORIGIN` | `https://<agent-host>` |
| `ANALYTICS_ORIGIN` | `https://<analytics-host>` |
| `PUBLIC_DEMO_MODE` | `true` only for the no-login public demo |
| `SESSION_SECRET` | required for public demo; byte-identical on all three services |

**Agent** (root `backend/vercel-agent`)

| Variable | Value |
|---|---|
| `MODEL_PROFILE` | Runtime default `local`; `web-demo` is deliberate CKEY opt-in; `test` blocks conversational-provider construction |
| `OPENAI_API_KEY` | Required only for `web-demo`; local construction suppresses it in favor of a placeholder |
| `LLM_BASE_URL` | Optional: blank uses the selected profile default. Local default is `http://127.0.0.1:1234/v1`; local overrides must be loopback. `web-demo` accepts only `https://ckey.vn/v1` |
| `MODEL_ID` | Optional: blank uses the selected profile default. Local default is `LiquidAI/LFM2.5-2.6B`; `web-demo` accepts only `deepseek-v4-flash` |
| `MONGODB_CONNECTION_STRING` | Atlas URI |
| `SESSION_SECRET` | shared, byte-identical |
| `HOUSEHOLD_ID` | shared private-household id; unset for public demo |
| `PUBLIC_DEMO_MODE` | `true` only for the no-login public demo |
| `ANALYTICS_URL` | analytics host — the agent's STT/TTS calls go here directly, **not** through the web proxy |
| `ALLOWED_ORIGINS` | `https://<web-host>` |
| `DEMO_MODE` | `false` for a real household |

For a fresh `web-demo` setup, set `MODEL_PROFILE=web-demo` and
`OPENAI_API_KEY`, leaving the URL/model blank for that profile's pinned defaults.
An existing CKEY environment with its explicit CKEY pair/key migrates by adding
the profile. Neither form falls back from local.

**Analytics** (root `backend`)

| Variable | Value |
|---|---|
| `SESSION_SECRET` | shared, byte-identical |
| `HOUSEHOLD_ID` | shared private-household id; unset for public demo |
| `PUBLIC_DEMO_MODE` | `true` only for the no-login public demo |
| `CAREGIVER_EMAIL` | private mode only: the family's login |
| `CAREGIVER_PASSWORD_HASH` | private mode only: from `scripts/set-password.py` |
| `ELDER_ID` | private mode only: `default` unless a real record exists |
| `ELDER_PAIRING_CODE` | private mode only: >=16 chars, single-use |
| `COOKIE_SECURE` | `true` (also the code default) |
| `COOKIE_DOMAIN` | leave **blank** — the proxy makes the cookie first-party |
| `ALLOWED_ORIGINS` | `https://<web-host>` |
| `AUTH_REPLICA_COUNT` | `1` |

`ALLOWED_ORIGINS` is belt-and-braces once traffic is same-origin, but keep it set: it still governs any direct browser call.

`backend/analysis/ai_summary.py` does not use the agent profile defaults. Its
optional derived-metrics-only CKEY summary requires `OPENAI_API_KEY` plus an
explicit CKEY `LLM_BASE_URL` and `MODEL_ID` in the FastAPI environment; local or
blank pairs use its rule-based fallback.

> **`ANALYTICS_URL` is not `ANALYTICS_ORIGIN`.** The `*_ORIGIN` pair is read by the Next.js proxy; `ANALYTICS_URL` is read by the agent server and by `npm run demo` / `npm run health`. Setting one does not set the other.

### Public no-login demo

Set `PUBLIC_DEMO_MODE=true` on web, agent, and analytics, and give all three the
same strong `SESSION_SECRET`. Do not set `HOUSEHOLD_ID`, caregiver credentials,
`ELDER_ID`, or `ELDER_PAIRING_CODE`. The agent requires MongoDB when running on
Vercel so household data and quota decisions survive cold starts. Keep
`DEMO_MODE=true`; public-demo sessions enforce side-effect-free behavior even
if that deployment default is accidentally changed.

Opening the elder or caregiver experience provisions one fictional household
for that browser. A signed HttpOnly cookie—not the IP address—owns the identity,
so people sharing a network do not share records. The IP is stored only as an
HMAC hash and limits new households. Current fixed limits are:

| Limit | Value |
|---|---:|
| Browser session | 2 hours |
| Demo data lifetime | 24 hours |
| New households per IP per UTC day | 3 |
| New households globally per UTC day | 100 |
| Agent conversations per household | 15 |
| Standalone TTS calls per household | 10 |
| Agent writes per household | 60 |

Analytics additionally caps signed voice, analysis, and write operations. The
public path exposes no real WHOOP connection, family-media upload, ride provider,
clinic contact, booking, email, refill, or payment side effect. C4 uses only a
fictional `example.com` handoff and always reports `booked: false`,
`clinicContacted: false`, and `appointmentConfirmed: false`.

Rehearse this topology locally before any deploy:

```bash
npm run demo:public-local
```

That command uses temporary file stores and cleans them on exit. It is local
evidence only; it neither configures nor proves a deployment.

---

## 6. Deploy order

Dependencies run backwards from the browser, so deploy inwards-out:

1. **Analytics** (container host). It mints sessions; nothing else works without it.
2. **Agent**, with `ANALYTICS_URL` pointing at step 1.
3. **Web**, with `AGENT_ORIGIN` and `ANALYTICS_ORIGIN` pointing at steps 2 and 1.
4. **Seed private mode only** — human approval required (§3). Public demo
   households provision themselves and must not run the fixed-household seed.

### Preflight, before any remote step

```bash
npm test                      # full suite, must be green
npm run typecheck
npm --prefix frontend run build
npm run validate:evidence
```

Confirm also: no secret is committed, `SESSION_SECRET`/`HOUSEHOLD_ID` match across both services, and the target project's production branch and root directory are what you expect.

---

## 7. Git-connected deployment

For each platform project, confirm in its Git settings:

1. The repository is the intended one. The current `origin` remote is `truong-tt/build-at-hub-26`.
2. **Production branch** is the branch you mean to ship.
3. **Root directory** — `frontend` for the web project, `backend/vercel-agent` for the agent.

> A previous revision of this document recorded a specific historical incident (a production branch pointed at a deleted `agent-frontend` branch) as if it were a current instruction, and named the repository as `truong-tt/build-hub26`, which does not match the actual remote. Both were removed. Verify the settings against the platform; do not assume a past misconfiguration is still present, or that it is not.

---

## 8. Verify

Against your own deployed hosts — the URLs below are placeholders and are not live endpoints:

```bash
curl -s https://<agent-host>/api/health | jq
```

`GET /api/health` returns, per `index.ts`:

| Field | Expected for a healthy production deploy |
|---|---|
| `status` | `"ok"` (`"degraded"` with HTTP **503** if any check fails) |
| `checks.llm` | `true` |
| `checks.storage` | `true` |
| `checks.voice` | `true` |
| `storage` | `"mongodb"` |
| `authConfigured` | `true` |
| `demoMode` | `false` for a real household |
| `corsOrigins` | your web host |

A 503 is the endpoint doing its job — read `checks` to see which dependency is down.

Then, in a browser against the web host:

- `/login` with the caregiver credentials → lands on `/caregiver` with real data
- `/elder` pairs with `ELDER_PAIRING_CODE`, **once**
- the flagship appointment flow in `docs/DEMO.md` §4 completes without any card claiming a booking

### Capture evidence

Record, in `docs/agent/RELEASE-STATUS.md` and nowhere else: the deployed commit SHA, the `/api/health` response with secrets redacted, which checks passed, the date, and any degraded field. **Instructions and example URLs are not evidence; a captured response is.**

---

## 9. Rollback

| Situation | Action |
|---|---|
| Health degraded after deploy | Redeploy the previous known-good commit on the affected project only. Services are independently deployable. |
| Auth breaks after a secret rotation | Restore the previous `SESSION_SECRET`/`HOUSEHOLD_ID` on **both** services. A mismatch on one side rejects every token. |
| Seed written to the wrong database | Stop. This is not automatically reversible. Escalate to the human owner before further writes. |
| Pairing code consumed unintentionally | Rotate `ELDER_PAIRING_CODE` and redeploy analytics. Do **not** set `PAIRING_REUSE_FOR_DEMO=true` on a real household. |
| Free-tier restart reset pairing state | Expected on a plan with no persistent disk (§2). Move to a mounted disk before treating single-use pairing as durable. |

Keep the previous deployment available until §8 passes.

---

## 10. What this runbook does not establish

- That any deployment exists. See `docs/agent/RELEASE-STATUS.md`.
- That the flagship workflow has been exercised against a real provider. It has not.
- That the authenticated voice chain works end to end. The credential forwarding it needs was fixed in TASK-404 and is covered by tests, but no run has driven both services together (BLK-004).
- Voice-processing consent is enforced server-side as of C1: both `/voice/stt` and `/voice/tts` require a real signed elder session and that signed subject's current recorded grant. Nothing here has been exercised against a running pair of services (BLK-005).
- Any clinical, medical, partner, or real-user claim.

---

## 11. Related documents

- `docs/agent/RELEASE-STATUS.md` — **the only record of live readiness**
- `.env.example` — exhaustive, code-verified variable reference
- `backend/vercel-agent/VERCEL_DEPLOY.md` — agent-specific supplement
- `render.yaml` — analytics blueprint
- `docs/PRIVACY.md`, `docs/SAFETY.md` — the boundaries a deployment must not overstate
