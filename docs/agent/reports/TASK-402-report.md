# TASK-402 report — recognise a model running on this machine

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification
**Enables:** DEC-025 (LFM2.5-2.6B). Does not complete it — see §7.

## 1. Result

**Completed.** `LiquidAI/LFM2.5-2.6B` can now be pointed at from configuration alone. Before this,
using any model other than the one hosted endpoint required editing `src/agent.ts`.

## 2. Files changed

- `backend/vercel-agent/src/agent.ts` — `resolveModel()`, `ResolvedModel`, loopback check;
  `isModelConfigured()` and `createModel()` now go through it
- `backend/vercel-agent/tests/model-config.test.ts` (new, 3 tests)
- `docs/ARCHITECTURE.md` — "CKEY model contract" → "Model contract", two endpoint kinds
- `docs/DEPLOY.md`, `README.md` — environment tables and configuration prose

## 3. The rule

The trust boundary is the **endpoint**, not the model name. Two kinds are accepted:

- the hosted endpoint `https://ckey.vn/v1`, pinned to `deepseek-v4-flash`, requiring a key;
- any loopback address — `localhost`, `127.0.0.1`, `::1` — with `MODEL_ID` naming whatever weights
  the loader has.

Anything else resolves to `null`, `isModelConfigured()` returns false, and `/api/health` reports the
LLM degraded. A mistyped `LLM_BASE_URL` cannot send an older person's talk about medication and
family to a host nobody in the household chose.

**On a loopback endpoint the model id is recorded, not policed.** llama.cpp, LM Studio, vLLM and MLX
each name the same weights differently — `LiquidAI/LFM2.5-2.6B`, `lfm2.5-2.6b-q4_k_m.gguf`, whatever
the user typed — and only the person who loaded them knows what they loaded. Enforcing a name list
would put us straight back to editing source, which is the problem being fixed. The id is carried
into evidence (`EVAL-PROTOCOL.md` §2), where a wrong value is visible rather than silently accepted.

No key is required for a local server. The SDK needs a string, so a placeholder is passed; it never
leaves the machine.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** the previous `isModelConfigured()` required `LLM_BASE_URL === CKEY_BASE_URL` and
`MODEL_ID === CKEY_MODEL_ID` by exact equality, so no local endpoint was reachable without a source
edit. Read in source before changing it.

**Inference:** that loopback is a sufficient boundary for the local case. It is, for the threat this
guards — configuration error sending a transcript to a stranger. It is not a defence against someone
who already runs code on the machine, and nothing here claims to be.

## 5. Tests run

```text
node --import tsx --test tests/model-config.test.ts   →  3 pass
npm test (agent)                                      →  202 pass / 0 fail (was 199)
npm run typecheck                                     →  clean
npm test (root)                                       →  all suites pass
```

The test that matters is *"an unknown remote host is refused however plausible the model name"* —
including `http://localhost.attacker.example/v1` and `https://ckey.vn.attacker.example/v1`, both of
which a substring check would have admitted.

## 6. Documentation impact

`ARCHITECTURE.md` §"Model contract" describes both endpoint kinds and states plainly that local
inference is a supported configuration and not a shipped claim. `DEPLOY.md` and `README.md` follow.
`backend/analysis/ai_summary.py` is untouched and still requires the hosted triple — it receives
precomputed analysis values, never the elder's transcript.

## 7. Known limitations

- **Nothing has been run against LFM2.5.** This is configuration. Whether a 2.6B model produces the
  typed plans the runtime requires is unmeasured and blocked on BLK-011 — the weights have to be
  served somewhere first.
- **No privacy claim moves.** The shipped path is still the hosted endpoint. `PRIVACY.md` is
  unchanged and the on-device claim stays `planned`.
- **The evaluation harnesses still hard-code the hosted pair.** `track2_benchmark.ts`,
  `track3_redteam.ts`, `track4_architecture.ts`, and `voice_harness.ts` each pin
  `deepseek-v4-flash` in their own env handling. They need the same treatment before a Class M run
  against LFM2.5 is possible; that is the next task.
- **`wallClockMs` is unchanged** at 120s. A slower device may need a different value. Changing it is a
  recorded decision, not a quiet edit (EVAL-PROTOCOL §8).

## 8. Risks introduced

`isModelConfigured()` now returns true for a loopback endpoint that may not have a server behind it.
The failure moves from "refuses to start" to "starts and fails on first call", which the health
endpoint reports and the runtime already handles — a planner outage fails the case instead of
inventing a care plan (`coordinator.test.ts`). Acceptable, and the alternative is probing an
endpoint at startup for a configuration the user just typed.

## 9. Review decision

**Accept.** Verified the refusal cases by test rather than by reading, confirmed the two lookalike
hosts fail, and confirmed the 199 pre-existing tests still pass with the resolution path replaced.

## 10. Recommended next task

**TASK-403 — let the evaluation harnesses take the configured model.** The four scripts under
`backend/vercel-agent/scripts/` each pin the hosted model in their own way. Route them through
`resolveModel()` and have every result emit the EVAL-PROTOCOL §2 configuration block. That is what
makes a Class M run against LFM2.5 produce a comparable number rather than an anecdote.
