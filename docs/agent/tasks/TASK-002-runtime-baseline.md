# TASK-002 — Produce a code-derived runtime baseline

## Assigned model

Luna xHigh

## Objective

Record the actual checked-out service topology, routes, configuration names, commands, discovered tests, and verification results without repairing failures.

## Why this task exists

Phase 0 needs machine-checkable facts before Sol can resolve documentation contradictions or accept current-state claims.

## Authoritative inputs

- Root, frontend, agent, and Python manifests/locks.
- Current source route trees and server entrypoints.
- `scripts/health.mjs`, `scripts/demo.mjs`, and existing evidence validation tooling.
- `.env.example` variable names and comments; never read or record secret values from local environment files.
- Git state at task start.

## Files allowed to change

- `docs/agent/reports/TASK-002-report.md`
- `evidence/generated/runtime-baseline.json`

## Files that must not change

- All source code, manifests, lockfiles, configuration files, product documentation, existing evidence registries/artifacts, and TASK-001 outputs.

## Required behavior

1. Record branch, HEAD, dirty state, runtime/dependency versions, manifests, service start commands, service ports, current web routes, and API routes.
2. Record whether any Expo/mobile directory, configuration, dependency, or script exists.
3. Record LLM/provider environment variable names and configured public defaults without reading or exposing secret values.
4. Discover tests by framework/file and run the root test, typecheck, frontend build, strict evidence validation, health, and demo commands when their prerequisites are available.
5. Record exact command, exit code, pass/fail/blocked state, test counts when the runner reports them, duration when available, and a concise failure reason. Report failures; do not repair them.
6. Make the JSON deterministic, repository-relative, and free of home paths, transcripts, credentials, cookies, tokens, or personal data.

## Non-goals

- Do not edit code, configuration, dependencies, tests, docs, or registries.
- Do not start a persistent external side effect or contact any real service.
- Do not claim a health/demo result passed if required services or credentials are unavailable.

## Acceptance criteria

- The report answers all ten known contradiction categories listed in the governing plan with `verified`, `not found`, or `blocked` evidence.
- Test discovery is separate from executed pass counts.
- Build, typecheck, strict evidence, health, and demo results are explicit.
- JSON contains no secret values, absolute home paths, real transcript content, or personal data.
- The worker report follows the ten-field report contract.

## Verification commands

```powershell
git branch --show-current
git rev-parse HEAD
git status --short --branch
node --version
npm --version
uv --version
npm test
npm run typecheck
npm --prefix frontend run build
npm run validate:evidence:strict
npm run health
npm run demo
git diff --check
git diff --name-only
```

## Required report

Write `docs/agent/reports/TASK-002-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.

