# TASK-005G — Align the environment reference with runtime reads

## Assigned model

Luna xHigh

## Objective

Correct `.env.example` so every documented variable and default matches current runtime or script reads, while clearly separating service-specific settings and never including credentials.

## Authoritative inputs

- `docs/agent/DECISIONS.md`, especially DEC-009
- `docs/agent/reports/TASK-002-report.md`
- Current source-level `process.env`/`os.environ` reads, root and service scripts, and configuration tests.

Existing comments in `.env.example` are not authoritative when code disagrees.

## Files owned and allowed to change

- `.env.example`
- `docs/agent/reports/TASK-005G-report.md`

You are not alone in the repository. Other agents are editing disjoint files. Do not revert, overwrite, stage, or reformat their work; accommodate concurrent changes and edit only the files above.

## Required behavior

1. Inventory environment reads in current Python, TypeScript, JavaScript, and Next.js configuration before editing.
2. Replace the stale Gmail password name with `GMAIL_APP_PASSWORD` and remove `CAL_API_KEY` unless a current read proves it active.
3. Add the current `CLINIC_CONTACT_*` variables with wording that describes optional provider-contact handoff, never booking.
4. Distinguish web runtime origins (`AGENT_ORIGIN`, `ANALYTICS_ORIGIN`) from demo/health script targets (`AGENT_URL`, `ANALYTICS_URL`).
5. Correct `FRONTEND_DASHBOARD_URL` to an existing caregiver route or state the current code-default limitation exactly.
6. Preserve the CKEY OpenAI-compatible configuration and configured model; do not add inactive provider variables.
7. Audit comments for false mock, booking, purchase, payment, authentication, consent, storage, or deployment implications and correct only what code evidence supports.
8. Keep all values empty, local, reserved, or non-secret examples.

## Non-goals

- Do not change runtime code, dependencies, tests, local `.env` files, credentials, other docs, or deployment state.
- Do not make live network calls or infer secret values.

## Acceptance criteria

- Every retained variable has a current reader or an explicit documented operational purpose.
- Every known DEC-009 mismatch is corrected or explicitly recorded as a code-default limitation.
- No secrets or real household/contact values are introduced.
- No file outside the two allowed outputs changes because of this task.
- The report uses the ten-field worker contract.

## Verification commands

```powershell
npm test
npm run typecheck
npm run validate:evidence
git diff --check -- .env.example docs/agent/reports/TASK-005G-report.md
git status --short --untracked-files=all
```

## Required report

Write `docs/agent/reports/TASK-005G-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.
