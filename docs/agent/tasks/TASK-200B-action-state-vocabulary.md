# TASK-200B — One action-state vocabulary (BLK-009)

## Opus mode

Focused implementation, then verification, then review.

## Objective

The action-state vocabulary exists in one place. Every other layer either uses those names or maps
onto them at a single, documented boundary — and a test prevents a new copy growing back.

## Why this task exists

BLK-009. At its widest the vocabulary existed in **six** places that did not agree:

| Site | What it held |
|---|---|
| `safety.ts:49-58` | 9 authoritative wire values |
| `actionStatus.ts:4-12` | 7 public values; folds `declined` into `cancelled` |
| `frontend/src/lib/api.ts:608-645` | 9; added `request_prepared`, dropped `declined` |
| `shared/locales/{vi,en}.json` | 7 legacy display keys |
| `shared/product.{ts,py}` | 7 legacy constants, **imported by nothing** |
| `LiveFeed.tsx:52-56` | an inline Vietnamese map of 3 |

Plus inline Vietnamese labels in `Conversation.tsx:104-105`, and a system prompt at `agent.ts:95`
naming two states the server never emits.

The visible consequence: `approved` and `executing` had no entry in the locale, so a caregiver
watching their own approval go through was told the generic "Đã cập nhật" — *updated*. Nothing
crashed, which is why no test caught it.

Phase 2 adds `case.status.*`. Adding it on top of six disagreeing vocabularies makes a seventh.

## Files allowed to change

- `shared/locales/vi.json`, `shared/locales/en.json`
- `shared/product.ts`, `shared/product.py`
- `frontend/src/lib/api.ts`, `LiveFeed.tsx`, `Conversation.tsx`
- `backend/vercel-agent/src/agent.ts` (system prompt state names), `tools/vietnamRides.ts` (comment)
- `frontend/tests/usability.test.mjs`
- `docs/SAFETY.md`, `docs/DEMO.md`, `docs/VIETNAM-LOCALIZATION.md`, and the agent records

## Files that must not change

- `backend/vercel-agent/src/safety.ts` — it **is** the canonical vocabulary. Renaming a state here
  would rewrite the meaning of an append-only audit trail.
- `actionStatus.ts` — the `declined` → `cancelled` projection is deliberate and documented.
- Risk tiers, the confirmation path, and who may confirm.

## Required behavior

1. `shared/locales/{vi,en}.json` carry one label per state the gate emits, keyed by the state name.
2. No component holds an inline action-state label map.
3. `request_prepared` is gone from every runtime path — it was never emitted.
4. The legacy alias map in `api.ts` **stays**: `cancelAction` still writes `declined`, and the action
   log is append-only, so old rows remain readable.
5. The system prompt names states the model will actually see.
6. Dead vocabulary is deleted, not migrated.
7. A test asserts the properties — completeness, locale parity, no inline maps — not the strings.

## Non-goals

- No rename of any state in `safety.ts`.
- No change to `actionStatus.ts`'s public projection.
- No `case.status.*` work. That is TASK-202 and must not be started here.
- No rewriting of historical task reports that name the old keys; they record what was true.

## Acceptance criteria

- Every one of the nine gate states has a Vietnamese and English label.
- Both locales have identical key sets.
- Removing any label fails the test with a diagnostic message.
- `npm test`, `npm run typecheck`, and `npm run validate:evidence` pass.

## Verification commands

```bash
npm test
npm run typecheck
npm run validate:evidence
node --test frontend/tests/usability.test.mjs   # after deleting one locale key, to see it fail
```
