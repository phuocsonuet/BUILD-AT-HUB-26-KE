# TASK-401 report — freeze the evaluation protocol

**Date:** 2026-08-05
**Run:** `OPUS-SOLO-2026-08-04`
**Mode:** Deep protocol design → focused implementation → verification

## 1. Result

**Completed.** `docs/EVAL-PROTOCOL.md` v1.0 is frozen. Two decisions recorded: DEC-024 (the
protocol) and DEC-025 (the LFM2.5-2.6B model direction, which arrived during this task and shaped
it). One new blocker, BLK-011.

## 2. Files changed

- `docs/EVAL-PROTOCOL.md` (new) — protocol v1.0
- `docs/DOCS-INDEX.md` — canonical entry
- `docs/agent/DECISIONS.md` — DEC-024, DEC-025
- `docs/agent/BLOCKERS.md` — BLK-011
- `backend/vercel-agent/tests/agentic-e2e.test.ts` — emits `protocolVersion` and `evidenceOf`,
  asserted by the aggregate test
- `evidence/generated/agentic-e2e.json` — regenerated
- `docs/agent/MASTER-PLAN.md`

## 3. The decision that matters

The plan asked for scenario taxonomy, scoring rules, exclusions, sample sizes, and the
synthetic/real-speaker split. All of that is in the document. The load-bearing part is something the
plan did not name: **three evidence classes, and what a change invalidates.**

- **Class R (runtime)** — measured with an injected planner and extractor. Model-independent.
- **Class M (model quality)** — the real model. Per-configuration.
- **Class S (speech)** — the real STT/TTS stack.

A model change re-runs M and S and leaves R alone. Without that rule, swapping the model would
appear to invalidate every agentic number this project has, including the twelve runtime scenarios
that have nothing to do with which model is behind them. With it, the runtime evidence survives the
swap and only the model-quality evidence has to be re-earned.

The repository already had this instinct — `agentic-e2e.json` says "Injected planner and extractor.
Measures runtime behaviour, not model quality." The protocol turns that note into a rule, and the
aggregate test now fails if the protocol version is dropped from the output.

## 4. The model direction, and what it does not permit

`LiquidAI/LFM2.5-2.6B` is recorded as the direction (DEC-025). Card facts were read from the model
card on 2026-08-05 and are labelled as the vendor's claims: 2.69B parameters, 128K context,
Vietnamese among the listed languages, native Pythonic function calling with JSON as an override,
GGUF/ONNX/MLX exports, 220 tok/s on an Apple M5 Max and 113 tok/s on an AMD Ryzen CPU in under 2.5 GB.

**The card states no phone benchmark.** Its numbers are a Mac and a desktop CPU. That is recorded
explicitly, because "runs on a phone" is the claim most likely to end up in a pitch, and this project
does not repeat vendor numbers as its own measurements.

Three things are now measurable rather than assumable, and one is newly first-class:
`malformed-structured-output rate`. The runtime requires typed plans; the model's native call format
is Pythonic; a 2.6B model will fail the schema more often than the hosted model did. The runtime
already fails closed and retries within budget, so this is a usability number before it is a safety
one — but it is the number most likely to move, and it needed a name before the swap rather than
after.

**Nothing in the agentic architecture changes.** The runtime, the safety kernel, the typed contracts,
and the role allowlists are model-independent. A smaller model makes the deterministic kernel more
load-bearing, not less — which is an argument for the design, not a strain on it.

## 5. Assumptions — direct evidence vs inference

**Direct evidence:** `agentic-e2e.test.ts` injects `register(PLAN, EXTRACTION)` for every scenario —
read in source — so the Class R numbers genuinely do not touch the configured model. The claim that
they survive a model swap is structural, not hopeful.

**Direct evidence:** `src/agent.ts` requires `LLM_BASE_URL === CKEY_BASE_URL` and
`MODEL_ID === CKEY_MODEL_ID` exactly, so no local endpoint can be used without a source edit. That is
what makes TASK-402 a real task rather than an env-var change.

**Inference:** that a 2.6B model will produce more schema-rejected output than the hosted model. Not
measured — it is a prior, which is exactly why it became a metric instead of a statement.

## 6. Tests run

```text
npm run evidence:agentic   →  13 pass, agentic-e2e.json rewritten with protocolVersion v1.0
npm test (agent)           →  199 pass / 0 fail
npm test (root)            →  evidence, analytics, agent, frontend all pass
```

## 7. Known limitations

- **The protocol is not yet enforced by code for Class M and S.** §2 says a missing configuration
  field is a failed run; only Class R currently emits a protocol version, because Class R is the only
  class with a generator. The Class M and S harnesses (`track2_benchmark.ts`, `voice_harness.ts`)
  predate the protocol and still write their own headers. Aligning them is Phase 4 work.
- **Existing results are not retroactively labelled.** Runs in `docs/RESEARCH.md` keep their own
  stated methods. Backfilling a version number onto measurements taken under a different set of rules
  would be a fabrication.
- **The sample-size floors are judgement, not power calculations.** 20 per category and 5 speakers are
  chosen to stop single-example claims, not derived from an effect size. Stated as such in §7.
- **Nothing about LFM2.5 has been measured here.** Every statement is a card fact or a plan.

## 8. Risks introduced

Freezing a protocol before the harnesses conform to it creates a window where the document is
stricter than the code. The honest reading is that the document is the target and §7 names the gap;
the dishonest reading would be to cite the protocol as though the harnesses already enforce it.
Nothing in the evidence registry does that today.

## 9. Review decision

**Accept.** Verified the injected-planner claim by reading the test rather than trusting the note,
confirmed the regenerated evidence carries the version, and confirmed the aggregate test fails
without it.

## 10. Recommended next task

**TASK-402 — recognise a second model endpoint.** `src/agent.ts` is locked to one (base URL, model
id) pair. Widen it to a small allowlist and add LFM2.5-2.6B, keeping the lock so that a stray
environment variable cannot silently point an older person's conversation at an unknown model.
Configuration only — measurement stays blocked on BLK-011 until the weights are served.
