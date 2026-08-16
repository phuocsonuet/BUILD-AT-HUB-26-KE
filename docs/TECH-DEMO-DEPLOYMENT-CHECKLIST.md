# Kề technical demo — public preview deployment checklist

> **Archived for the current hackathon path.** Kề is being demonstrated
> locally; deployment is not required. Use `npm run demo:local` and
> [`docs/DEMO.md`](DEMO.md). Keep this checklist only as a future public-preview
> reference.

**Scope:** public preview only. This checklist does not authorize or prove a
production deployment. Do not promote a preview to production until section 10
is approved.

The public browser uses one HTTPS web origin. Next.js proxies
`/proxy/agent/*` and `/proxy/analytics/*`; keep `ke_session` host-only and leave
`COOKIE_DOMAIN` blank. Public visitors enter through the existing
`PUBLIC_DEMO_MODE` flow and do not sign up or log in. `DEMO_MODE=true` is a
required second guard against real-world side effects.

## 1. MongoDB setup

- Create or select a MongoDB Atlas cluster and a database user dedicated to the
  preview agent. Store the Atlas URI only in Vercel.
- Allow network access from the agent deployment using the narrowest option the
  chosen Atlas/Vercel integration supports. Require TLS and a strong generated
  password.
- Set `MONGODB_DB_NAME=xyz` (or a dedicated preview database name). Do not point
  the preview at production data.
- Do **not** run `npm run seed` for public demo mode. Browser bootstrap creates
  fictional, household-scoped data.
- Confirm the Atlas user can read/write the preview database. The agent's
  existing `db.ts` adapter connects, pings Atlas, and returns the native Mongo
  `Db`; no Mongo query rewrite is required.
- After deployment, require agent health to report `storage: "mongodb"` and
  `checks.storage: true`. A Vercel agent without MongoDB now reports degraded.

## 2. Voice container setup

- Create the service from root `render.yaml` (service root `backend`). The
  checked-in preview blueprint uses Python, Piper, one starter instance, and a
  1GB persistent disk mounted at `/var/ke`.
- Confirm `XYZ_DATA_DIR=/var/ke/data` and
  `PAIRING_STATE_PATH=/var/ke/pairing_state.json`. Keep
  `AUTH_REPLICA_COUNT=1`.
- Keep `STORE_RAW_AUDIO=false`, `COOKIE_SECURE=true`, and `COOKIE_DOMAIN` blank.
- Keep `DEMO_MODE=true` and `PUBLIC_DEMO_MODE=true`.
- Set the shared `SESSION_SECRET` and the exact stable HTTPS web preview origin
  in `ALLOWED_ORIGINS`.
- Do not set `HOUSEHOLD_ID`, `CAREGIVER_EMAIL`,
  `CAREGIVER_PASSWORD_HASH`, `ELDER_ID`, or `ELDER_PAIRING_CODE` in public mode.
- Wait for `/health` and `/voice/health` before configuring the agent. A cold
  voice model may make the first real STT/TTS request slower than later calls.

## 3. Agent Vercel setup

- Create a separate Vercel project with root directory
  `backend/vercel-agent` and Framework Preset `Other`.
- Confirm `vercel.json` detects `api/index.ts` and `api/[...path].ts` with a
  120-second maximum duration. There is no catch-all rewrite.
- Configure the public-preview environment only; do not change or promote the
  production environment.
- Use `MODEL_PROFILE=web-demo` with its required key. Leave `LLM_BASE_URL` and
  `MODEL_ID` blank to use the profile's pinned defaults, unless the documented
  compatible pair is deliberately supplied.
- Point `ANALYTICS_URL` directly to the HTTPS voice container origin.
- Leave `TOOLS_SERVERLESS_URL` and `TOOLS_INTERNAL_SECRET` unset unless the
  optional internal tool hop is intentionally enabled.

## 4. Web Vercel setup

- Create a separate Vercel project with root directory `frontend` and the
  Next.js preset.
- Set `AGENT_ORIGIN` and `ANALYTICS_ORIGIN` to absolute HTTPS origins with no
  path, query, or fragment. The build now fails on Vercel when either is missing
  or insecure.
- Keep the existing same-origin rewrites. Do not expose secrets through
  `NEXT_PUBLIC_*` variables.
- Set `PUBLIC_DEMO_MODE=true` and the same `SESSION_SECRET` used by both
  backends.
- Use a stable preview/branch alias for the URL listed in both backends'
  `ALLOWED_ORIGINS`.

## 5. Environment variables per service

### Web (`frontend`)

| Variable | Preview value |
|---|---|
| `AGENT_ORIGIN` | `https://<agent-preview-host>` |
| `ANALYTICS_ORIGIN` | `https://<voice-preview-host>` |
| `PUBLIC_DEMO_MODE` | `true` |
| `SESSION_SECRET` | shared value, at least 32 characters |

### Agent (`backend/vercel-agent`)

| Variable | Preview value |
|---|---|
| `MODEL_PROFILE` | `web-demo` |
| `OPENAI_API_KEY` | preview secret |
| `MODEL_TIMEOUT_MS` | `20000` unless measured otherwise |
| `MONGODB_CONNECTION_STRING` | Atlas preview URI |
| `MONGODB_DB_NAME` | preview database name |
| `SESSION_SECRET` | shared value, at least 32 characters |
| `PUBLIC_DEMO_MODE` | `true` |
| `DEMO_MODE` | `true` |
| `ANALYTICS_URL` | `https://<voice-preview-host>` |
| `ALLOWED_ORIGINS` | exact stable web preview origin |

Leave `HOUSEHOLD_ID`, provider credentials, Gmail credentials, clinic contact
details, and taxi fallback blank. The checked-in demo safety context prevents
side effects even if a future deployment default drifts; `DEMO_MODE=true`
remains mandatory defense in depth.

### Voice/analytics (`backend`)

| Variable | Preview value |
|---|---|
| `SESSION_SECRET` | shared value, at least 32 characters |
| `PUBLIC_DEMO_MODE` | `true` |
| `DEMO_MODE` | `true` |
| `ALLOWED_ORIGINS` | exact stable web preview origin |
| `COOKIE_SECURE` | `true` |
| `COOKIE_DOMAIN` | blank |
| `AUTH_REPLICA_COUNT` | `1` |
| `XYZ_DATA_DIR` | `/var/ke/data` |
| `PAIRING_STATE_PATH` | `/var/ke/pairing_state.json` |
| `TTS_PROVIDER` | `piper` |
| `STORE_RAW_AUDIO` | `false` |

The blueprint supplies the non-secret values. Set `SESSION_SECRET` and
`ALLOWED_ORIGINS` in the host dashboard. Do not set private-household identity
or caregiver-login variables.

## 6. Deployment order

1. Prepare Atlas and record the preview-only URI.
2. Create the voice container and verify both health endpoints.
3. Create the agent preview with Atlas and the voice origin; verify agent health.
4. Create the web preview with both upstream origins.
5. If the final stable web preview alias differs from the planned value, update
   `ALLOWED_ORIGINS` on agent and voice, then redeploy those two services.
6. Run the end-to-end preview verification below. Stop at preview; do not promote.

## 7. Health checks

All checks use HTTPS and must return current JSON, not a cached screenshot.

- Web: `GET https://<web>/api/health` -> HTTP 200, `status: "ok"`, all four
  configuration checks `true`.
- Voice: `GET https://<voice>/health` -> HTTP 200, `ok: true`,
  `auth_configured: true`, and an empty `configuration_issues` array.
- Voice capability: `GET https://<voice>/voice/health` -> HTTP 200 with STT and
  TTS provider metadata.
- Agent: `GET https://<agent>/api/health` -> HTTP 200, `status: "ok"`, all
  checks including `configuration`, `llm`, `storage`, and `voice` true,
  `storage: "mongodb"`, `authConfigured: true`, and an empty
  `configurationIssues` array.
- A 503 is a failed preview gate. Read the named check; do not hide it by
  changing the health endpoint or marking the deployment successful.

## 8. Preview verification

- Open the stable web preview in a new private browser window. Confirm no signup
  or login is requested and a fictional elder session is created.
- Confirm `/proxy/agent/api/health` and `/proxy/analytics/voice/health` work from
  the web origin and that the `ke_session` cookie is HttpOnly, Secure,
  SameSite=Lax, host-only, and never exposed to client JavaScript.
- Exercise text first: one supported task, clarification, elder confirmation,
  and the honest external waiting/completion state. Confirm no UI claims a real
  booking, call, payment, refill, email, or provider contact.
- Exercise microphone on the HTTPS preview. Confirm consent is requested before
  STT/TTS, permission denial leaves text usable, and voice outage/timeout leaves
  text usable without claiming completion.
- Refresh and repeat a task to verify Mongo-backed state survives a serverless
  cold start. Inspect Atlas to confirm records are scoped to the generated
  `demo_<id>` household and no agent data files are relied upon.
- Confirm a second private window receives a different household. Confirm an
  expired test household's `tasks` and seeded records are purged together.
- Check browser console/network logs for mixed content, CORS, cookie, rewrite,
  timeout, and 5xx errors. Test a mobile viewport and microphone permission on a
  real HTTPS-capable device if available.
- Record the commit SHA, hostnames, redacted health payloads, date, and tester in
  the release evidence document. Do not record secrets or full Mongo URIs.

## 9. Rollback

- Keep the previous Vercel preview deployments and previous voice image/revision
  available until verification passes.
- Roll back only the failing service first. Restore the previous shared
  `SESSION_SECRET` on all three services if a secret rotation broke sessions.
- If the voice revision fails, restore the previous container revision while
  leaving the persistent disk attached.
- If the agent revision fails, redeploy the previous agent commit; do not switch
  it to file storage.
- Do not delete or manually rewrite Atlas data during rollback. If the wrong
  database was targeted, disable preview traffic and escalate before any data
  mutation.

## 10. Production promotion gate

Production promotion remains blocked until all of the following are explicit:

- the exact test commands in this checklist's parent task pass on the candidate
  commit, with failures documented rather than waived;
- preview health and browser verification pass, including real HTTPS microphone
  behavior and voice-unavailable text fallback;
- Mongo retention/purge behavior and the persistent voice disk have been
  observed across restart/cold-start conditions;
- secrets, Atlas access, quotas, logs, abuse controls, privacy copy, and rollback
  ownership have been reviewed;
- real-world side effects remain disabled and all provider-facing claims are
  honest;
- a human owner explicitly approves production deployment and promotion.

Until then, the repository is only preview-deployment ready; it is not deployed
or production-ready.
