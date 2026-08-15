# TASK-200A — Per-tier pending-action TTL (BLK-008)

## Opus mode

Focused implementation, then verification, then review.

## Objective

A caregiver-gated action stays confirmable long enough for a family member to actually answer it.
The elder's own fifteen-minute window is unchanged.

## Why this task exists

BLK-008, found by tracing the TASK-201 contract against source. `PENDING_TTL_MS = 15 * 60 * 1000`
applied to every risk tier. Three consequences, all in current code:

1. `/api/pending-actions` filters on `expiresAt: { $gt: now }` ([index.ts:353](backend/vercel-agent/src/index.ts#L353)),
   so after fifteen minutes the request **disappears from the caregiver's queue**.
2. `takePending` returns null past expiry ([safety.ts:272](backend/vercel-agent/src/safety.ts#L272)),
   so even a caregiver holding the actionId cannot confirm it.
3. The elder was told their family would be asked. Nobody could answer, and nothing said so.

The existing comment — "an elder who walks away should not book a ride an hour later" — is correct
reasoning for the tier it was written for. It was applied to a tier whose whole point is that the
approver is *not* in the room.

Phase 2's flagship flow pauses at `awaiting_caregiver` and resumes from the approval event. It cannot
work on a fifteen-minute window.

## Files allowed to change

- `backend/vercel-agent/src/safety.ts`
- `backend/vercel-agent/tests/safety.test.ts`
- `docs/agent/BLOCKERS.md`, `DECISIONS.md`, `MASTER-PLAN.md`, `reports/TASK-200A-report.md`

## Files that must not change

- `index.ts:353` — the expiry filter is correct; only the value it filters against was wrong.
- The risk classification table. This task changes *how long* a tier waits, never *which* tier a tool
  is in.
- Anything in Phase 2. The runtime does not exist yet.

## Required behavior

1. Medium risk stays at exactly 15 minutes.
2. High risk gets a window a real household can meet.
3. The gate must use the tier value, not a constant that merely sits beside one.
4. Expiry stays enforced. This task lengthens a window; it does not remove one.
5. A regression test fails if high is returned to a short window, with a diagnostic message.

## Non-goals

- No configurable environment variable. See the deviation note in the report.
- No change to elder-confirmable behaviour.
- No expiry sweep or eviction of the in-process fallback map.
- No UI work. The caregiver dashboard already receives `expiresAt`.

## Acceptance criteria

- `pendingTtlMs("medium")` is 15 minutes; `pendingTtlMs("high")` is at least 12 hours.
- A prepared high-risk action's `expiresAt` is at least 12 hours out, asserted through the real gate.
- Reverting high to 15 minutes fails the test.
- `npm test` and `npm run typecheck` pass.

## Verification commands

```bash
npx tsx --test tests/safety.test.ts     # from backend/vercel-agent
npm test
npm run typecheck
```
