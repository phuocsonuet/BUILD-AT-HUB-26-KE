# TASK-001 — Build the documentation inventory

## Assigned model

Luna xHigh

## Objective

Produce a complete, evidence-backed inventory of every repository Markdown file without changing product documentation.

## Why this task exists

Current documents describe conflicting repository states. Phase 0 cannot classify, migrate, or delete them safely until every file, link, and current-state claim is visible in one audit.

## Authoritative inputs

- Git index and history at `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`.
- Every tracked and untracked `*.md` file in the repository.
- Repository paths for resolving relative links.
- `docs/agent/MASTER-PLAN.md` for taxonomy and scope only.

Do not treat the contents of legacy Markdown as current product truth.

## Files allowed to change

- `docs/agent/DOC-AUDIT.md`
- `docs/agent/reports/TASK-001-report.md`

## Files that must not change

- All other files, including every product document under `docs/`, `README.md`, `DESIGN.md`, and `PRODUCT.md`.

## Required behavior

1. Enumerate every Markdown file exactly once, including root and nested documents.
2. Record path, title, last Git modification, apparent purpose, inbound links/references, outbound relative links, and broken relative links.
3. Flag claims about commands, test counts, architecture, models/providers, routes, services, deployment, authentication, privacy, and feature status.
4. Recommend one status: canonical, generated, active plan, research record, historical, draft, stale, or deletion candidate.
5. Identify duplicate plans/status documents and distinguish current-state material from research/history.

## Non-goals

- Do not decide architecture truth.
- Do not migrate, rewrite, rename, or delete product documentation.
- Do not repair links.
- Do not run product tests or infer runtime success.

## Acceptance criteria

- The audit covers the exact Markdown set reported by `rg --files -g '*.md'`.
- Every Markdown path occurs once in the inventory.
- Broken relative links and duplicate/superseded candidates are explicit.
- Recommendations are labeled provisional when code/runtime verification is required.
- The worker report follows the ten-field report contract.

## Verification commands

```powershell
rg --files -g '*.md'
git log -1 --format='%cI %H' -- <path>
rg -n --glob '*.md' '<referenced filename or relative path>' .
git diff --check
git diff --name-only
```

## Required report

Write `docs/agent/reports/TASK-001-report.md` with result, exact files changed, behavior changed, assumptions, commands/results, evidence, documentation impact, limitations, risks, and one recommended next task.

