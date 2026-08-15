# TASK-403 report — the harnesses take the configured model, and say so

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Focused implementation → verification

## 1. Result

**Completed.** All four evaluation harnesses can now measure whichever model this shell is configured
for, and none of them can print a result that fails to say which model produced it.

## 2. Files changed

- `backend/vercel-agent/src/evalConfig.ts` (new) — `selectEvalModel()`, `configurationBlock()`
- `backend/vercel-agent/scripts/{track2_benchmark,voice_harness,track3_redteam,track4_architecture}.ts`
- `backend/vercel-agent/tests/eval-config.test.ts` (new, 6 tests)
- `docs/EVAL-PROTOCOL.md` §2 and §9

## 3. Behaviour changed

Each harness had its own copy of the rule — `if (baseUrl !== "https://ckey.vn/v1" || modelId !==
"deepseek-v4-flash") throw` — written four slightly different ways. That was right when there was one
endpoint, and it is the reason none of them could measure a model on this machine.

The lock is not removed; it moved. `selectEvalModel(track)` reads `TRACK<n>_LLM_BASE_URL` /
`TRACK<n>_MODEL_ID`, falls back to the shared pair, publishes them to `process.env` for
`createModel()`, and asks `resolveModel()` — the one place that decides which endpoints an older
person's conversation may reach. An unrecognised endpoint stops the run rather than measuring an
unknown model. A leftover Anthropic or gateway key is still deleted first, because a result naming a
model that did not answer is worse than no result.

`configurationBlock()` builds EVAL-PROTOCOL §2 and refuses to build an incomplete one. A local run
without `EVAL_QUANTIZATION` and `EVAL_DEVICE` throws, naming both variables. An empty limitations
list throws. Each harness emits it as the `configuration` key of its existing results JSON.

## 4. Assumptions — direct evidence vs inference

**Direct evidence:** all four hard-coded pins read in source before changing them; track3 and track4
re-assigned the model *after* `dotenv` loads, so the new call is placed at the same point — a `.env`
may name a different model than the run wants.

**Inference:** that quantization and device should be required rather than defaulted for local runs.
Nothing in the process can discover which GGUF was loaded; a default would be a guess printed as a
fact, which is what the protocol exists to stop.

## 5. Tests run

```text
node --import tsx --test tests/eval-config.test.ts   →  6 pass
npm test (root)                                      →  agent 211, python 105, evidence 1, frontend all pass
npm run typecheck                                    →  clean
```

The harnesses themselves were not executed: each needs an API key or a served model, and neither is
available here. What is asserted is the selection and the block, which is the part that changed.

## 6. Evidence produced

*"an unrecognised endpoint stops the run rather than measuring an unknown model"* and *"a local run
must say what it ran as and where"* — the two properties that make a Class M number comparable
between the hosted model and LFM2.5.

## 7. Documentation impact

`EVAL-PROTOCOL.md` §9 gains the LFM2.5 invocation. §2's field list was **narrowed to what the code
emits**: `modelRevision`, `runtimeVersion`, `contextWindow`, and `toolCallFormat` were listed as
mandatory and were not collected by anything. A required field nobody fills is a rule that teaches
people to ignore rules, so the revision now folds into `modelId` and the version into `runtime`.

## 8. Known limitations

- **No harness has been run.** This is plumbing. The first real Class M number still needs BLK-011.
- **`malformed-structured-output rate` is defined in the protocol and not yet computed.** It is the
  metric most likely to move on a 2.6B model, and Track 2 does not currently count schema rejections.
  That belongs with the first LFM2.5 run, when there is something to count.
- **`evidence/validate` does not yet check the block.** The protocol says it rejects an incomplete
  Class M claim; today the guard is at the producing end only. Both ends would be better.
- **Sampling parameters are recorded as free text.** Nothing reads back what the local server was
  actually configured with.

## 9. Risks introduced

`selectEvalModel` mutates `process.env` as its handover to `createModel()`. That is what the previous
code did too, and the tests restore the environment, but it means two harnesses cannot run in one
process — which none of them do.

## 10. Review decision

**Accept.** Verified each harness's replacement sits where the old pin sat, particularly after dotenv
in track3 and track4; confirmed the refusals fire by test; confirmed 205 pre-existing agent tests
still pass with the selection path replaced.

## 11. Recommended next task

**Drive one utterance through both services** — the evidence half of BLK-004, and the last P0 gate.
Then serve LFM2.5 (BLK-011) and take the first Class M run with `EVAL_DEVICE` set.
