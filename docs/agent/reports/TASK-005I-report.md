# TASK-005I report — verify the Express-agent deployment supplement

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `backend/vercel-agent/VERCEL_DEPLOY.md` now matches the deployment artefacts. **It described a serverless function file that does not exist**, and carried the same stale deleted-branch assertion TASK-005H removed from the cross-service runbook. The security boundary around the internal tool endpoint — the one genuinely valuable thing in the file — was correct and is now stated with its enforcement points.

TASK-005H predicted this file would carry the same class of defect. It did, plus a worse one.

## 2. Exact files changed

- `backend/vercel-agent/VERCEL_DEPLOY.md`
- `docs/agent/reports/TASK-005I-report.md`

No code, configuration, test, evidence, or other document changed. No deployment or remote call was made.

## 3. Behavior changed

None. Documentation only.

## 4. Defects corrected

### 4.1 A serverless function file that does not exist

The document stated:

> **Tools**: `api/tools/run.ts` is a separate serverless function with a long timeout. The main app calls it only when `TOOLS_SERVERLESS_URL` is set.

**There is no `api/` directory in `backend/vercel-agent`, and no `api/tools/run.ts`.** `vercel.json` declares exactly one function:

```json
{ "version": 2, "functions": { "src/index.ts": { "maxDuration": 120 } } }
```

`/api/tools/run` is a route on the same Express app (`src/index.ts:63`), and the "long timeout" is that single `maxDuration: 120`.

This mattered operationally: it described a two-function deployment where one exists. Anyone configuring per-function timeouts, or debugging why the tool endpoint shared the main app's limits, would have been working from a false model.

**Related, out of scope:** `src/toolRunner.ts:2` carries a comment referring to "the serverless endpoint api/tools/run.ts" — the same nonexistent file. That is code and the packet forbids changing it; it is recorded in the document and here so it can be cleaned up when that file is next touched.

### 4.2 The stale deleted-branch assertion, again

Line 7-8 read: *"See DEPLOY.md §4 — a project left pointing at the deleted `agent-frontend` branch ignores every push."*

Same defect TASK-005H removed from `docs/DEPLOY.md` §4, and this file is where that instruction originally lived. Reframed as a verification step: check the production branch, because a project pointing at a nonexistent branch silently ignores pushes — with a note that the specific historical claim was not verifiable from the repository.

The cross-reference was also stale: the old `docs/DEPLOY.md` §4 is now §7 after the TASK-005H rewrite. Replaced with a section-free link.

### 4.3 Missing status framing

Per packet requirements 4 and 5, the file now carries commit-bound verification metadata, defers live readiness explicitly to `docs/agent/RELEASE-STATUS.md`, points at `.env.example` for variables, and states plainly that it does not prove a deployment exists and that no live target was verified.

## 5. Claims verified as correct

The security boundary was accurate and is now traceable:

| Claim | Source | Result |
|---|---|---|
| Browser `ke_session` never authorizes `/api/tools/run` | `src/index.ts:59` — path exempted from session middleware, guarded by `requireInternalToolAuth` | verified |
| Authentication is `X-Ke-Tool-Secret` | `tools/remoteTools.ts:31` | verified |
| `TOOLS_INTERNAL_SECRET` must be >=32 chars | `remoteTools.ts:13-16` | verified — and **throws** rather than degrading, so it fails closed |
| `trustedContext.role` is service-generated | `remoteTools.ts` reads `currentRequestContext()`, not tool args | verified |
| Express is the default export | `src/index.ts:1365` | verified |
| Root directory `backend/vercel-agent` | manifest layout | verified |

The fail-closed behaviour of the secret-length check was not stated in the old document and is now recorded — it is the property that prevents an unauthenticated tool endpoint from ever being reached.

## 6. Assumptions

- Direct evidence: every claim was read in `vercel.json`, `package.json`, `src/index.ts`, `src/tools/remoteTools.ts`, or the directory listing. Nothing was carried from the previous document without checking.
- Direct evidence: the absence of `api/` was confirmed by listing the directory, not inferred.
- Inference: that the usual `TOOLS_SERVERLESS_URL` configuration points at this deployment's own URL. That follows from the route living on the same app, and matches the previous document, but no deployed configuration was observed.
- No claim is made that any instruction here has been executed against a platform.

## 7. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm --prefix backend/vercel-agent run typecheck` | 0 | clean |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git diff --check` on the owned file | 0 | no whitespace defects |
| Relative-link check, 3 targets | — | **3/3 resolve** |
| `ls api/` | — | no such directory — confirms §4.1 |

## 8. Evidence

- `backend/vercel-agent/vercel.json` — the single declared function
- `backend/vercel-agent/src/index.ts:59, 63, 1365` — middleware exemption, the route, the default export
- `backend/vercel-agent/src/tools/remoteTools.ts:10-35` — path, secret length guard, header, trusted role
- `backend/vercel-agent/src/toolRunner.ts:2` — the stale code comment
- `backend/vercel-agent/package.json` — test and typecheck commands
- `docs/DEPLOY.md` as rewritten by TASK-005H

## 9. Known limitations

- Nothing was validated against a live platform; all claims derive from repository artefacts.
- The `maxDuration: 120` ceiling is read from `vercel.json`; whether the hosting plan actually permits it was not checked.
- `src/toolRunner.ts:2` remains wrong. Documented, not fixed.
- The remote-tools path was not exercised — no deployment exists to point `TOOLS_SERVERLESS_URL` at.

## 10. Risks introduced

- The document now carries two "an earlier revision said X" notes. They are load-bearing: without them, someone who saw the old text is likely to reinstate `api/tools/run.ts` as a real file. But they add length to a deliberately short supplement.
- Describing the tool endpoint's auth boundary in more detail slightly increases what an attacker learns from the repository. The repository is private to the team and the boundary is enforced in code regardless; documenting it is worth more to an operator than it costs.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. The nonexistent-file claim was caught by listing the directory rather than trusting the prose — the same method that caught the wrong repository name in TASK-005H and the backwards `COOKIE_SECURE` default in TASK-005G. Three consecutive tasks have now found a defect that only source inspection would surface.

## 12. Recommended next task

**TASK-005J — `PRODUCT.md`.** It is the next packet in sequence. Unlike the documents completed so far it owns product intent rather than implementation state, so the verification question changes: the risk is not stale commands but claims about what Kề *does* that the implementation does not support. DEC-008's service-action boundaries and `docs/SAFETY.md` §1 are the constraints it must not exceed.

Standing items unchanged: **MR-001 is due 2026-08-06**, waiting only on human reviewers; and a declared-versus-read parity test for `.env.example` would prevent the drift TASK-005G cleaned up.
