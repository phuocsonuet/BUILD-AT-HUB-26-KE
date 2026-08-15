# TASK-007 report — verify carried-forward Vietnamese copy and analysis behaviour

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `docs/SAFETY.md` §3–§4 and `docs/DEMO.md` §4 are now traced to source. Most carried-forward material held up. **Four defects were found, one of which was introduced by my own TASK-005D correction**, and a previously undocumented three-way vocabulary drift in the codebase was surfaced.

| Claim | Outcome |
|---|---|
| 9 urgent codes | **verified** — all match `URGENT_PATTERNS` |
| 8 concerning-symptom codes | **verified** — all match `CONCERN_PATTERNS`, escalate to `FOLLOW_UP` |
| 25-syllable quality gate | **verified** — `MIN_SYLLABLES = 25` |
| 7 sessions before judgement | **verified** — `MIN_SESSIONS_FOR_BASELINE = 7` |
| 60-session baseline window | **verified** — `BASELINE_WINDOW = 60` |
| 6 permitted labels | **verified** — code emits exactly those six |
| Limitations never empty | **verified** — seeded in `_limitations()`, asserted by test |
| 4 risk levels, one-way escalation | **verified** |
| "Confidence capped at 0.85" | **corrected** — true of the scored path only |
| Action-state list | **corrected twice** — see §4.1 |
| Medication card string | **corrected** — wrong string |
| Ride card state | **corrected** — shows a state the server never emits |

## 2. Exact files changed

- `docs/SAFETY.md`
- `docs/DEMO.md`
- `docs/agent/reports/TASK-007-report.md`
- `docs/agent/tasks/TASK-007-carried-copy-verification.md` (the packet, written at task start)
- `docs/agent/reports/TASK-005D-report.md` and `TASK-005F-report.md` — resolved limitation entries only

No source, test, locale, configuration, or evidence file changed. This was a verification task: documentation was corrected to match code, never the reverse.

## 3. Behavior changed

None. Documentation only.

## 4. Defects found

### 4.1 My own TASK-005D correction was wrong

TASK-005D §4.1 asserted that `request_prepared`, `user_confirmation_required`, and `caregiver_confirmation_required` "do not appear anywhere in the code" and were "documentation-only". **That is false.** All three exist as `action.state.*` keys in `shared/locales/vi.json`, and `Conversation.tsx` maps runtime states onto them.

What I had actually verified was the server-side `ActionState` union in `safety.ts`. I then generalised that to "the code", which was too strong. The original document was describing the **display layer**; I removed accurate content believing it fictional.

There are in fact **three vocabularies**:

| Layer | Source | Values |
|---|---|---|
| Server (authoritative wire values) | `safety.ts` | `info_retrieved`, `pending_elder`, `pending_caregiver`, `approved`, `declined`, `executing`, `completed`, `cancelled`, `failed` |
| Frontend type | `frontend/src/lib/api.ts` | same, **plus `request_prepared`**, **minus `declined`** |
| Elder-facing display | `shared/locales/vi.json` | `info_retrieved`, `request_prepared`, `user_confirmation_required`, `caregiver_confirmation_required`, `completed`, `cancelled`, `failed` |

`docs/SAFETY.md` §2 now presents all three with the mapping table and an explicit correction-history note, so the next reader does not "fix" it back.

**This is the second consecutive revision of that section to be wrong in a different direction, which is the argument for this task existing.** A verification pass that only re-reads the previous document inherits its framing; only tracing to source catches this class of error.

### 4.2 A codebase inconsistency the drift exposed

Not a documentation defect — a real inconsistency, now recorded in `docs/SAFETY.md` §2 as a known issue:

- The server never emits `request_prepared`; the frontend declares it and uses it only as a local default.
- The server **does** emit `declined` (from `cancelAction`), but the frontend type omits it, so a declined action has no typed client-side handling.
- The system prompt in `agent.ts:95` names `request_prepared` and `user_confirmation_required` to the model — states the server does not produce.

None breaks the gate; the §2 guarantees are enforced server-side regardless of naming. It is naming hygiene, and it should be resolved **before** Phase 2 adds a fourth vocabulary for runtime agents. No fix was applied — the packet forbids changing code.

### 4.3 Two wrong Vietnamese strings in `docs/DEMO.md`

**Medication card.** Document said *"Đã xác nhận uống thuốc"*. Actual `caregiver.medication_confirmed` is *"Đã tự xác nhận dùng thuốc"*. The difference is **tự** — "confirmed it themselves". That word is the entire claim the card makes, and dropping it changes an elder self-report into an unattributed confirmation. Corrected, with the full card set and negative states added.

**Ride card state.** Document showed *"Đã chuẩn bị, chờ xác nhận"* — the `request_prepared` string the server never emits. `requestRide` is medium risk, so the gate returns `pending_elder`, which maps to *"Chờ {{name}} xác nhận"*. Corrected, with a pointer to the §2 vocabulary table.

Both errors would have been read aloud during a judge demo.

### 4.4 The confidence cap was stated unconditionally

`_confidence()` does return `max(0.0, min(0.85, …))`. But two paths bypass it:

| Path | Confidence | Meaning |
|---|---|---|
| Urgent phrase detected | `1.0` | certainty the words were said, not a health conclusion |
| Concerning symptom below the quality gate | `0.0` | symptom reported, speech patterns not scored |

"Capped at 0.85" is therefore true of the statistical path only. `docs/SAFETY.md` §4 now says so with the table, since an unqualified cap claim is exactly the kind of thing a medical reviewer would reasonably challenge.

## 5. Improvements beyond corrections

- The urgent-phrase table now includes `bleeding` and `stroke_signs` as rows rather than a trailing sentence, and states that **each row is one example of a multi-alternative regex** — `fall` also matches `bị ngã`, `trượt chân`, `té`. The previous presentation invited a false claim of coverage for a specific phrasing.
- Matching is noted as running against NFC-normalised, case-folded text.
- Threshold constants are named (`MIN_SYLLABLES`, `MIN_SESSIONS_FOR_BASELINE`, `BASELINE_WINDOW`) so a reviewer can grep them.
- The non-empty limitations guarantee now cites `_limitations()`'s seed pair and its docstring rationale, plus the asserting test.
- Two namespaced strings outside the `label.` prefix (`communication.baseline_building`, `communication.not_a_diagnosis`) are recorded so the six-label list is not read as the complete string inventory.

## 6. Assumptions

- Direct evidence: every phrase code, threshold, and label was extracted from source by grep or by reading the defining module. No value was copied from the previous document.
- Direct evidence: Vietnamese strings were read from `shared/locales/vi.json` and `Primitives.tsx`, and the state mapping from `Conversation.tsx`.
- Direct evidence: the four dashboard source badges (`Số đo từ thiết bị`, `Tự ghi`, `Số liệu minh hoạ`, `Chưa có dữ liệu`) were confirmed in `Primitives.tsx:237-240`.
- Inference: `docs/DEMO.md` scenario *dialogue* (what Kề says to bà Lan) is model-generated at runtime and cannot be verified as a literal string. It is illustrative, and remains so.

## 7. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `pytest -q --ignore=tests/test_voice.py` | 0 | **86 passed** |
| `npm --prefix backend/vercel-agent test` | 0 | **72 tests, 72 pass, 0 fail** |
| `npm run typecheck` | 0 | clean |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git status --short --untracked-files=all` | 0 | only allowed files plus pre-existing TASK-005A–F changes |

`npm test` excluded per the packet — BLK-007. Fifth consecutive task requiring this workaround.

## 8. Evidence

- `backend/analysis/vi_text.py` — `URGENT_PATTERNS` (9), `CONCERN_PATTERNS` (8), `find_urgent()`, `find_concerns()`, `normalize()`
- `backend/analysis/vi_analysis.py` — `MIN_SYLLABLES`, risk constants, `_confidence()`, `_limitations()`, label emission, urgent path `confidence=1.0`
- `backend/analysis/baseline.py` — `MIN_SESSIONS_FOR_BASELINE`, `BASELINE_WINDOW`
- `backend/tests/test_vi_analysis.py:249` — *"limitations must never be empty"*
- `shared/locales/vi.json` — `action.state.*`, `caregiver.*`, `action.not_done_yet`
- `frontend/src/components/elder/Conversation.tsx:101-103` — the state→locale mapping
- `frontend/src/components/dashboard/Primitives.tsx:237-240` — source badges
- `frontend/src/lib/api.ts:608-616` — the frontend `ActionState` type
- `backend/vercel-agent/src/agent.ts:95` — prompt-level state names

## 9. Known limitations

- Scenario **dialogue** in `docs/DEMO.md` is model-generated and unverifiable as literal text; it remains illustrative by nature.
- The caregiver dashboard was verified at the string-catalogue level, not by rendering the UI. A string can exist and still be wired to the wrong card; that would need a live run or a component test.
- `en.json` was not audited for parity with `vi.json`.
- The three-way state drift (§4.2) is documented, not fixed.
- No human medical reviewer has seen any of this. MR-002 remains open.

## 10. Risks introduced

- `docs/SAFETY.md` §2 is now longer and carries a correction-history note. That note is load-bearing — without it a future editor is likely to "simplify" the three vocabularies back into one and reintroduce exactly this defect for a third time.
- Recording that my own prior correction was wrong reduces the apparent reliability of the accepted TASK-005D report. That is the correct trade: an accurate record beats a confident one, and the report now points at this one.

## 11. Review decision

**Accept.** Implementation and verification were separate passes. Every claim was traced to a named source location, and the two `docs/DEMO.md` string errors plus the §2 vocabulary error were each caught by reading source rather than re-reading prose — which is precisely what the previous two passes failed to do.

The uncomfortable finding is the valuable one: a documentation sweep that verifies *against the previous document* will reproduce its framing. TASK-005D's §4.1 was confidently wrong because it checked one layer and generalised. Future canonical rewrites should trace user-facing strings to the catalogue that renders them, not to the document that quoted them.

## 12. Recommended next task

**Fix BLK-007.** It has forced a documented workaround in five consecutive tasks, and it will fail the 2026-08-13 freeze gate for reasons unrelated to whatever is being frozen. The fix is small and the options are recorded in `reports/TASK-002B-report.md` §5 — measure synthesis duration from the WAV rather than round-tripping through the STT model, which removes one nondeterministic stage while preserving the accessibility threshold the assertion exists to defend. It needs a human decision only if the 1.40 ratio itself is to change.

After that, resume the canonical sweep at **TASK-005G** (environment reference), which DEC-009 already flags as carrying configuration drift.
