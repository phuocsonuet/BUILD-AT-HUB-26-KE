# Deploying the Express agent

**Document status:** Canonical — agent-specific supplement
**Verified against commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Last verified:** 2026-08-04

Cross-service topology, the single-origin proxy, secrets, deploy order, and rollback live in [docs/DEPLOY.md](../../docs/DEPLOY.md). The full variable reference is [`.env.example`](../../.env.example). **Live readiness is owned solely by [docs/agent/RELEASE-STATUS.md](../../docs/agent/RELEASE-STATUS.md).**

This file covers only what is specific to this service. **It does not prove a deployment exists — no live target was verified.**

## Project settings

Confirm these in the platform project; do not assume any particular current value:

- **Root directory**: `backend/vercel-agent`
- **Production branch**: whichever branch you intend to ship. A project pointing at a branch that no longer exists silently ignores every push, so verify it rather than trusting it.

> An earlier revision asserted that this project *was* left pointing at a deleted `agent-frontend` branch. That was a past incident, not a current fact, and it is not verifiable from the repository. Check the setting.

## Runtime shape

`vercel.json` configures the two filesystem functions that route the Express app:

```json
{ "functions": { "api/**/*.ts": { "maxDuration": 120 } } }
```

`api/index.ts` handles `/api`; `api/[...path].ts` handles nested paths such as
`/api/health`, and both export the same Express app from `src/index.ts`. Vercel
serves files under `api/` as functions, so no catch-all rewrite is required.
Every Express route, including `/api/health`, `/api/voice-chat`, and
`/api/tools/run`, has the same 120-second ceiling.

## Remote tools (optional)

Setting `TOOLS_SERVERLESS_URL` makes the main handler forward each tool call to `POST /api/tools/run` on that host instead of executing in-process. Because the route lives on this same Express app, the usual configuration points the variable at this deployment's own URL. Leave both `TOOLS_SERVERLESS_URL` and `TOOLS_INTERNAL_SECRET` unset for the public preview unless this extra hop is specifically needed.

Security boundary, enforced in code:

- `src/index.ts:59` exempts `/tools/run` from the browser session middleware and guards it with `requireInternalToolAuth` instead. **A browser `ke_session` cookie never authorizes this route**, and the service credential is never a substitute for a session.
- Authentication is the `X-Ke-Tool-Secret` header carrying `TOOLS_INTERNAL_SECRET`.
- `remoteTools.ts` **throws at startup** if `TOOLS_INTERNAL_SECRET` is missing or shorter than 32 characters — it fails closed rather than calling an unauthenticated endpoint.
- The `trustedContext.role` sent with each call is taken from `AsyncLocalStorage`, never from model-controlled tool arguments.

Set `TOOLS_INTERNAL_SECRET` to the same value on both sides.

## Local development

- `npm run dev` — Express runs normally with tools in-process. Leave `TOOLS_SERVERLESS_URL` unset.
- Set `TOOLS_SERVERLESS_URL` to a deployment URL to exercise the remote path.
- `npm test` — `node --import tsx --test tests/*.test.ts`
- `npm run typecheck` — `tsc --noEmit`
