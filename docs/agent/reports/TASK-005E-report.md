# TASK-005E report — rewrite privacy and data handling from evidence

**Opus mode:** Focused implementation, then verification, then review
**Run ID:** `OPUS-SOLO-2026-08-04`
**Commit:** `8a3e3d9f7fac42bb3e354f76b6169ada0480a4a6`
**Date:** 2026-08-04

## 1. Result

**Completed.** `docs/PRIVACY.md` was rewritten from auth, consent, storage, retention, deletion, media, and integration code. **Four stale claims that inverted the truth were removed**, one phantom environment variable was deleted, and the deletion and retention boundaries are now stated exactly rather than approximately.

## 2. Exact files changed

- `docs/PRIVACY.md`
- `docs/agent/reports/TASK-005E-report.md`

`git status --short --untracked-files=all` confirms no source, test, configuration, evidence, or consent record changed. Other modified paths belong to TASK-005A/B/C/D.

## 3. Behavior changed

None. Documentation only.

## 4. Stale claims removed

The previous document was actively misleading in four places. Each described the system as *worse* or *less complete* than it is, except the last, which described it as safer.

### 4.1 "The elder-facing endpoints are unauthenticated"

Previous text: *"`/voice/stt`, `/voice/tts`, `/api/voice-chat` and the check-in are open on the configured origins… Requiring a token the browser must hold would be security theatre for a web demo."*

**False.** Both FastAPI voice routes `Depends(require_session)`, and Express applies session middleware to all of `/api`. This was written before session auth landed and never updated. Removed, and replaced with the two defects that *are* current (§8.1, §8.2).

### 4.2 "No consent UI yet"

Previous text: *"The endpoints and enforcement exist; the elder-facing onboarding screens that collect consent are not built."*

**False.** `Conversation.tsx` contains a `VoiceConsent` dialog presenting all four permissions in Vietnamese, gating the microphone, mirroring choices to FastAPI, and showing a pending state when sync fails. Removed.

### 4.3 "No rate limiting"

Previous text: *"A caller on an allowed origin can hammer STT/TTS."*

**Half false, and the correction cuts both ways.** `check_attempt_limit()` exists — fixed-window, in-process, 5 attempts per 300s per (IP, route), bounded to 10,000 keys. But it is called from exactly two places in `auth_controller.py`: `login` and `pair-elder`. The original sentence's *conclusion* about STT/TTS is still true. Now stated precisely: limiter exists, covers two public identity routes, covers nothing else, and is per-process.

### 4.4 "Raw audio is never stored" as an absolute

Previous text presented `STORE_RAW_AUDIO=false` as a fact about the data flow. Packet requirement 4 asks that an intended default not be converted into an absolute guarantee if a setting could change it.

The accurate position is stronger than the old text *and* more precisely bounded: the flag is read in five places, **all of them reporting**, and no writer exists in either state. Setting it to `true` changes reported metadata and nothing else. Also flagged the misleading docstring in `voice/controller.py` that implies an opt-in recorder.

## 5. Phantom environment variable removed

The previous env reference listed `FAMILY_ID=default`. A repository-wide scan across `.py`, `.ts`, `.tsx`, `.mjs`, and `.example` files returns **zero occurrences**. It does not exist in code or in `.env.example`.

The S3 media prefix is not configurable at all — `_prefix()` derives it from authenticated session claims, which is precisely the fix for the presigning vulnerability the document describes. A configurable family id would reintroduce it. Removed, with a note so a reader who saw it elsewhere knows it was wrong.

## 6. Boundaries now stated exactly

**Deletion (§6).** `delete_everything()` touches `sessions.json` and `baselines.json` only. The document now enumerates what it does *not* delete: consent records and history, manual vitals, all eleven agent collections, S3 media, WHOOP tokens, pairing state, and browser `localStorage` — and states that no deletion request is issued to any external provider. Labelled analytics-only deletion, never full-platform erasure.

**Retention (§7).** `_apply_retention()` is called from `save_session()` and nowhere else. `list_sessions()` does not apply it; there is no scheduler. An account that stops producing sessions keeps old transcripts past 90 days until the next save. No other store has any retention policy. The accurate phrasing is recorded verbatim for reuse: *90-day transcript expiry, applied on a later session save, to the analytics store only.*

**Store inventory (§5).** Separated into durable JSON files (4), durable agent collections (11, enumerated), object storage and integrations, ephemeral in-process state (pending actions with a 15-minute TTL lost on restart; the per-worker limiter table), and browser storage that server-side deletion does not clear.

## 7. Assumptions

- Direct evidence: consent enforcement points were located by scanning consumers of the derived permissions, not by reading prose. Three are enforced at named lines in `server.py`; `may_process_voice` has zero consumers.
- Direct evidence: the eleven agent collections were extracted from `collection("…")` call sites, not listed by hand.
- Direct evidence: limiter call sites were enumerated by grep; only `auth_controller.py` calls it.
- Inference: the S3 hardening narrative (UUID keys, allowlisted content types, `..` checks) is carried from the previous document and corroborated by reading `_prefix()` and the presign handlers, but the full media path was not exhaustively re-traced.
- No regulatory, compliance, encryption, or provider-retention guarantee is asserted anywhere.

## 8. Commands and results

| Command | Exit | Result |
|---|---:|---|
| `pytest -q --ignore=tests/test_voice.py` | 0 | **86 passed** — voice tests excluded only to route around BLK-007's flake; the excluded file is unrelated to this document |
| `npm run typecheck` | 0 | agent and frontend clean |
| `npm run validate:evidence` | 0 | PASS (planned=1, synthetic=1, unverified=1) |
| `git status --short --untracked-files=all` | 0 | only the two owned files plus pre-existing TASK-005A–D changes |
| Path check, 9 cited source files | — | **9/9 resolve** |
| Env-var check against `.env.example` | — | 9/10 present; the tenth (`FAMILY_ID`) was the phantom, now removed |

`npm test` was again not used as the gate — BLK-007 aborts it before later suites. The Python suite was run directly with the flaky file excluded, and the exclusion is recorded rather than hidden.

## 9. Evidence

- `backend/auth.py` — session minting, fail-closed `require_session`, `check_attempt_limit`
- `backend/auth_controller.py` — the only two limiter call sites
- `backend/consent.py` — four keys, false defaults, 200-entry history, derived permissions
- `backend/server.py` — enforcement at lines 109, 167, 211; `/privacy/delete`; `/privacy/summary`
- `backend/analysis/store.py` — `_apply_retention`, `delete_transcripts`, `delete_everything`, the four JSON files
- `backend/voice/controller.py`, `backend/voice/stt.py` — raw-audio behaviour
- `backend/companionship/controller.py` — `_prefix()` and the presign hardening
- `frontend/src/components/elder/Conversation.tsx` — the `VoiceConsent` dialog
- DEC-006, DEC-007, DEC-011, DEC-012, DEC-014; BLK-004, BLK-005

## 10. Known limitations

- The S3 hardening narrative in §5 is corroborated but not exhaustively re-traced (§7).
- The WHOOP integration is described at the level of "a stored refresh token"; its full token lifecycle was not audited.
- No local service was started; no live privacy behaviour was exercised.
- Multi-household isolation is described as **not validated**, which is a statement about missing tests, not a claim that isolation works.
- No human privacy, legal, or medical reviewer has seen this. MR-001 is open.

## 11. Risks introduced

- §4 now says plainly that voice-processing consent is unenforced server-side. That is required by the packet and by DEC-014, but it means this document should not go to an outside audience before MR-003 decides how the gap is described publicly. The same caution applies to `docs/SAFETY.md` §6.
- Correcting four claims in the *reassuring* direction (auth exists, consent UI exists, a limiter exists) could read as the system being more complete than it is. Mitigated by keeping §8's open-items list explicit and by stating the limiter's narrowness in the same breath as its existence.

## 12. Review decision

**Accept.** Implementation and verification were separate passes. Every enforcement claim was traced to a consumer scan rather than to prose; the collection list and limiter call sites were extracted mechanically; the phantom variable was caught by checking the env reference against `.env.example` rather than trusting the inherited block. The four inverted claims each map to a specific code fact recorded above.

## 13. Recommended next task

**TASK-005F — rewrite `docs/DEMO.md` from evidence.** It is the next unblocked packet, and the demo script is what a judge sees; DEC-008's service-action boundaries and the demo/real separation both need to hold there. Note that MR-001 (2026-08-06) now has both its inputs — `docs/SAFETY.md` and `docs/PRIVACY.md` — drafted and internally verified, so the medical gate is no longer waiting on documentation.
