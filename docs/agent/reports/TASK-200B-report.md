# TASK-200B report — one action-state vocabulary (BLK-009)

**Date:** 2026-08-04
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification → review

## 1. Result

**Completed and accepted.** BLK-009 is closed. The vocabulary now exists in one place; every other
layer either uses those names or maps onto them at a single, documented boundary.

## 2. Files changed

**Code**

- `shared/locales/vi.json`, `en.json` — `action.state.*` rekeyed to the gate's own names; `approved`,
  `executing`, `declined` added
- `shared/product.ts`, `shared/product.py` — dead `ACTION_STATE` / seven legacy constants deleted
- `frontend/src/lib/api.ts` — `request_prepared` removed from the type and the accepted set
- `frontend/src/components/dashboard/LiveFeed.tsx` — inline `STATE_LABELS` deleted; tones added for
  `approved` and `executing`
- `frontend/src/components/elder/Conversation.tsx` — inline Vietnamese labels replaced with locale
  keys; `request_prepared` default removed
- `backend/vercel-agent/src/agent.ts` — the system prompt now names states the server actually emits
- `backend/vercel-agent/src/tools/vietnamRides.ts` — stale state name in a comment
- `frontend/tests/usability.test.mjs` — regression test

**Documentation**

- `docs/SAFETY.md` §2 rewritten; `docs/DEMO.md`, `docs/VIETNAM-LOCALIZATION.md` corrected
- `docs/agent/BLOCKERS.md`, `DECISIONS.md`, `MASTER-PLAN.md`, this report, the task packet

## 3. Behavior changed

A caregiver watching an action move through `approved` and `executing` now reads "Người thân đã đồng
ý" and "Đang thực hiện" instead of the generic "Đã cập nhật". A declined action reads "Đã từ chối"
from the locale rather than from a hardcoded string in one component. Nothing about the gate, the
risk tiers, or who may confirm changed.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** all six sites and the two component-inline label sets were read in source. The
claim that `shared/product.ts`/`product.py` had no importers was verified by searching for every
import form, not assumed from the absence of an obvious caller.

**Inference:** the English strings for `approved`, `executing`, and `declined`. Vietnamese is the
product language and those three came from the existing inline strings; the English is my
translation and has had no native review. Low risk — `en.json` is not the demo locale.

## 5. Tests run

```text
npm test              →  evidence 1/1; analytics 101 passed; agent 73 pass / 0 fail; web suites pass
npm run typecheck     →  clean
npm run validate:evidence →  PASS (normal mode)
```

**The regression test was seen to fail.** Removing the `approved` key from `vi.json` produces
`no Vietnamese label for gate state approved`. Restored, it passes.

## 6. Evidence produced

The test asserts three properties rather than three strings: every gate state has a label in both
locales, the two locales have identical key sets, and no component reintroduces an inline label map
or names `request_prepared`. Pinning behaviour rather than text is what stops this drifting back —
the previous test pinned the exact inline string `declined: "Đã từ chối"`, which locked the defect in
place instead of preventing it.

## 7. Documentation impact

`docs/SAFETY.md` §2 previously documented the drift accurately and said it should be fixed before
Phase 2. It now documents one vocabulary and the two deliberate translations, with the correction
history kept. `docs/DEMO.md` and `docs/VIETNAM-LOCALIZATION.md` each quoted `request_prepared` as a
live state; both corrected.

Historical reports (TASK-005D, TASK-007) still name the old keys. That is correct — they record what
was true when written, and rewriting them would destroy the audit trail.

## 8. Known limitations

- The legacy alias map in `api.ts` stays, and should. `cancelAction` still writes `declined`, and the
  action log is append-only, so rows under the older Python naming remain readable.
- `info_retrieved` has a label but no UI path renders it; low-risk reads produce cards, not status
  badges. Harmless, and cheaper to keep than to special-case.
- The English strings are untranslated by a native speaker.

## 9. Risks introduced

Low, and the shape of the risk is worth naming: this touched display strings across two locales and
three components, so a mistake would surface as a missing or wrong Vietnamese label rather than as a
safety failure. The gate, the risk tiers, and the confirmation path were not modified. The new test
covers exactly the failure mode the change could introduce.

## 10. Review decision

**Accept.** Read-only pass over the complete diff.

Checked: the nine names in both locales match `ActionState` in `safety.ts` exactly; `actionStatus.ts`
still folds `declined` into `cancelled` and was not touched; the alias map still handles the two
Python-era names, asserted by an existing test; deleting `ACTION_STATE` broke no import in either
language; `Conversation.tsx` no longer defaults a missing state to a fabricated one; and the
`agent.ts` prompt now names two states the model will actually see, which it never did before.

One thing deliberately not done: `declined` was **not** added to the frontend `ActionState` type.
It is normalised to `cancelled` at the network boundary, so a component can never receive it, and
adding it would have created a state with no reachable code path — a seventh vocabulary by a
different route.

## 11. Recommended next task

**TASK-202 — implement the persistent agent runtime.** Both prerequisites are closed. The remaining
open item, BLK-010, is a privacy decision for the human owner and does not block building.
