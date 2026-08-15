# TASK-005H report — verify the cross-service deployment runbook

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `docs/DEPLOY.md` is now a procedural runbook that cannot be mistaken for evidence of a deployment. **A wrong repository name and a stale historical incident presented as a current instruction were removed**, all hostnames became placeholders, and the missing preflight, deploy-order, rollback, evidence-capture, and human-approval sections were added.

## 2. Exact files changed

- `docs/DEPLOY.md`
- `docs/agent/reports/TASK-005H-report.md`

No code, configuration, test, evidence, or other document changed. **No deployment, remote call, project mutation, or seed was performed.**

## 3. Behavior changed

None. Documentation only.

## 4. Defects corrected

### 4.1 The repository name was wrong

The runbook instructed the reader to *"Confirm the repository is connected to `truong-tt/build-hub26`."* The actual remote is **`truong-tt/build-at-hub-26`**.

An operator following that step would either fail to find the repository or, worse, confirm a *different* one. This is the most directly actionable defect found in this document.

### 4.2 A historical incident was written as a current instruction

Section 4 opened: *"Pushing `main` produced no build because the agent project's production branch was pointed at `agent-frontend`, a branch that no longer exists."*

That is a past incident report, not a procedure. Presented as a step, it tells the reader to expect a specific misconfiguration that may or may not still exist. Replaced with a generic three-point settings check plus a note recording what the old text said and why it was removed — so a reader who saw it elsewhere is not left guessing.

### 4.3 Every hostname was presented as a fact

`ke-elder-care-web.vercel.app`, `ke-elder-care-agent.vercel.app`, and `ke-analytics.onrender.com` appeared throughout, including in a `curl` command implying a live endpoint. None is independently verified, and `docs/agent/RELEASE-STATUS.md` states no deployment exists.

All replaced with `<web-host>`, `<agent-host>`, `<analytics-host>`. The `curl` example is explicitly labelled as not a live endpoint.

### 4.4 Model size overstated

"~1.2GB" corrected to roughly **1GB**, the figure in `backend/tests/test_voice.py`. Same correction already applied in `docs/DEMO.md`.

### 4.5 The serverless guard was incompletely described

The document named `VERCEL` and `AWS_LAMBDA_FUNCTION_NAME`. `pairing_deployment_safe()` also checks **`FUNCTIONS_WORKER_RUNTIME`**, and — more importantly — `PAIRING_SINGLE_HOST` **cannot override** a known serverless runtime; the function returns `False` before that variable is consulted. The old text left room to think the assertion was a general escape hatch. It is not.

## 5. Required sections that were entirely missing

Per packet requirements 5, 6, and 7, none of the following existed:

- **Deployment-is-unverified statement.** Now a header block: hostnames are placeholders, no deploy has been performed, `RELEASE-STATUS.md` alone owns live readiness.
- **Human-approval gate.** Named explicitly for remote deploy, seeding against a real database, DNS/project mutation, push, tag, and public release.
- **Preflight.** Full suite, typecheck, build, evidence validation, plus secret and shared-secret checks before any remote step.
- **Deploy order.** Analytics → agent → web → seed, derived from the dependency direction (analytics mints sessions).
- **Rollback table.** Six situations including the two that are *not* cleanly reversible: a seed written to the wrong database (stop and escalate), and a consumed pairing code (rotate, and do not reach for `PAIRING_REUSE_FOR_DEMO` on a real household).
- **Evidence capture.** Record the commit SHA and redacted `/api/health` response in `RELEASE-STATUS.md`, with the rule stated plainly: instructions and example URLs are not evidence; a captured response is.
- **§10 "What this runbook does not establish"** — including that the authenticated voice chain is currently broken (BLK-004) and voice-processing consent is unenforced (BLK-005), so a deployment cannot be described as delivering either.

Also added the `ANALYTICS_URL` versus `ANALYTICS_ORIGIN` warning carried from TASK-005G, and `render.yaml`'s own caveat that on a diskless free plan **pairing state resets on restart, making a consumed code reusable after a redeploy** — a security-relevant property that was in the blueprint's comments but not in the runbook.

## 6. Claims verified against code

| Claim | Source | Result |
|---|---|---|
| Same-origin proxy at `/proxy/agent`, `/proxy/analytics` | `frontend/next.config.ts` | verified |
| Serverless fails closed for pairing | `auth.py:94-108` | verified, and found more complete than documented (§4.5) |
| Rate limiter is in-process, login/pair-elder only | `auth.py`, `auth_controller.py` | verified |
| Storage switches on `MONGODB_CONNECTION_STRING` alone | `db.ts` | verified |
| Agent reaches FastAPI via `ANALYTICS_URL` | `index.ts:109` | verified |
| Health returns 503 when degraded | `index.ts:191-214` | verified |
| Health field names and shape | `index.ts:194-213` | verified — the §8 table matches the emitted keys exactly |
| `COOKIE_SECURE` default is `true` | `auth.py:381` | verified (corrected elsewhere in TASK-005G) |
| Analytics blueprint, free-plan caveats | `render.yaml` | verified |
| Six frontend routes | build output | verified |

## 7. Assumptions

- Direct evidence: every technical constraint above was read in source, not carried from the previous document.
- Direct evidence: the remote name came from `git remote get-url origin`.
- Inference: deploy order is derived from dependency direction, not from an observed deployment.
- Inference: the 250MB Vercel function cap is a platform fact taken from the previous document and `render.yaml`'s comment; it is a vendor limit, not a repository fact, and was not independently confirmed against vendor documentation.
- No claim is made that any command in this runbook has been executed remotely.

## 8. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `npm run typecheck` | 0 | clean |
| `npm --prefix frontend run build` | 0 | production build |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git diff --check -- docs/DEPLOY.md` | 0 | no whitespace defects |
| `git remote get-url origin` | 0 | `truong-tt/build-at-hub-26` — confirms §4.1 |
| Stale-name scan | — | no live project name remains; the only occurrence of `build-hub26` is inside the corrective note, intentionally |

`npm test` was run green earlier in this session for TASK-005G at the same commit; this task changed only Markdown.

## 9. Known limitations

- **Nothing here is validated against a real platform.** Every step is derived from code and configuration; none has been executed remotely.
- Vendor limits (the 250MB function cap, Render free-plan resources) are taken from existing comments, not re-confirmed against vendor documentation.
- `backend/vercel-agent/VERCEL_DEPLOY.md` is referenced but was **not** audited by this task — TASK-005I owns it, and it is where the deleted-branch instruction originally lived, so it likely carries the same defect.
- The rollback table covers foreseeable cases; it has not been rehearsed. Phase 5 requires failure rehearsals, which remain outstanding.

## 10. Risks introduced

- Replacing concrete hostnames with placeholders makes the runbook less copy-pasteable. That is the intended trade: concrete names in an unverified runbook read as confirmation that those deployments exist.
- §10 states the two open security defects in a deployment document. Correct internally, but this file should not go to an outside audience before MR-003.
- The corrective notes in §7 preserve the wrong repository name in quoted form. Kept deliberately so the correction is legible, but it means a careless grep still finds the string.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. Every technical constraint was traced to a named source location, the health-response table was checked field-by-field against the emitting code, and the repository name was confirmed against the live remote rather than the document. The two defects that would actually have misled an operator — a wrong repository and a past incident dressed as a step — were both found by checking claims against the system rather than re-reading the prose.

## 12. Recommended next task

**TASK-005I — `backend/vercel-agent/VERCEL_DEPLOY.md`.** It is the agent-specific supplement this runbook now defers to, and §9 flags it as the original home of the deleted-branch instruction, so it likely carries the same class of defect. Verifying it immediately keeps the two deployment documents consistent while the topology is fresh.

Standing items unchanged: **MR-001 is due 2026-08-06** and waits only on human reviewers; a declared-versus-read parity test for `.env.example` would prevent the drift TASK-005G just cleaned up.
