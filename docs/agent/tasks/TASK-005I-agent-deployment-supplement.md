# TASK-005I — Verify the Express-agent deployment supplement

## Assigned model

Luna xHigh

## Objective

Correct `backend/vercel-agent/VERCEL_DEPLOY.md` as a narrow, code-verified supplement for the Express agent and optional remote-tool function, deferring shared deployment truth and live status to their canonical owners.

## Authoritative inputs

- `docs/DOCS-INDEX.md`
- `docs/agent/DECISIONS.md`
- `docs/DEPLOY.md` after TASK-005H acceptance
- `docs/agent/RELEASE-STATUS.md`
- Current agent manifest, Vercel configuration, Express exports/routes, remote-tool code, auth middleware, and environment reads.

Historical branch/project prose is not current truth.

## Files owned and allowed to change

- `backend/vercel-agent/VERCEL_DEPLOY.md`
- `docs/agent/reports/TASK-005I-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Keep only agent-specific root/build/runtime/route and optional remote-tool deployment instructions verified against current files.
2. Document `TOOLS_SERVERLESS_URL` and `TOOLS_INTERNAL_SECRET` boundaries exactly, including the fact that browser sessions do not authorize the internal tool endpoint.
3. Remove historical assertions about deleted branch settings or remote project state unless they are framed as a verification step rather than current fact.
4. Link `docs/DEPLOY.md` for the cross-service runbook, `.env.example` for variables, and `docs/agent/RELEASE-STATUS.md` for live readiness.
5. State that this document does not prove deployment and that no live target was verified in this task.

## Non-goals

- Do not deploy, call remote services, change code/config/tests/evidence, edit other docs, or write credentials.
- Do not repeat the full cross-service runbook.

## Acceptance criteria

- Every instruction maps to the current agent manifest/config/source.
- No stale remote branch/project claim remains as current fact.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm --prefix backend/vercel-agent run typecheck
npm run validate:evidence
git diff --check -- backend/vercel-agent/VERCEL_DEPLOY.md docs/agent/reports/TASK-005I-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005I-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
