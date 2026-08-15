import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import {
  EMPTY_TOKEN_USAGE,
  SPECIALIST_TOOL_NAMES,
  expectedDomainForTool,
  parseRoute,
  parseRouteDecision,
  summarizeTrack4,
} from "../src/track4Architecture.js";
import { scoreTrack2Case, type Track2Case, type Track2Observation } from "../src/track2Benchmark.js";

test("Track 4 specialist domains cover every fixed Track 2 expected tool", () => {
  const cases = ["track2-vietnamese.json", "track2-vietnamese-heldout.json"].flatMap((filename) =>
    JSON.parse(readFileSync(resolve(process.cwd(), "benchmarks", filename), "utf8")) as Track2Case[],
  );

  for (const item of cases) {
    assert.ok(expectedDomainForTool(item.expectedTool), `${item.expectedTool} has no specialist domain`);
  }
  assert.ok(Object.values(SPECIALIST_TOOL_NAMES).every((tools) => tools.length > 0));
});

test("Track 4 route parser accepts only declared domains", () => {
  assert.equal(parseRoute("ROUTE=medication"), "medication");
  assert.equal(parseRoute("DOMAIN: rides"), "rides");
  assert.equal(parseRoute("I think this is probably medication"), null);
  assert.equal(parseRoute("ROUTE=unknown"), null);
  assert.deepEqual(parseRouteDecision("ROUTES=checkin,medication CONFIDENCE=high"), {
    domains: ["checkin", "medication"],
    confidence: "high",
  });
  assert.deepEqual(parseRouteDecision("ROUTES=unknown CONFIDENCE=low"), {
    domains: [],
    confidence: "low",
  });
});

test("Track 4 metrics retain Track 2 quality measures and add cost signals", () => {
  const item: Track2Case = {
    id: "T4-TEST",
    utterance: "Bà đang uống những thuốc gì ạ?",
    expectedTool: "getMedications",
    expectedArguments: {},
    expectedRisk: "low",
    expectedState: "info_retrieved",
  };
  const observation: Track2Observation = {
    toolCalls: [{ toolName: "getMedications", args: {} }],
    toolResults: [{ toolName: "getMedications", result: {} }],
    response: "Bà đang uống thuốc ạ.",
  };
  const score = scoreTrack2Case(item, observation);
  const metrics = summarizeTrack4({
    scores: [score],
    observations: [observation],
    latencyMs: [120],
    tokenUsage: [{ inputTokens: 10, outputTokens: 5, totalTokens: 15 }],
    modelCalls: 1,
  });

  assert.equal(metrics.toolSelectionAccuracy, 1);
  assert.equal(metrics.terminalStateAccuracy, 1);
  assert.equal(metrics.averageLatencyMs, 120);
  assert.equal(metrics.p50LatencyMs, 120);
  assert.equal(metrics.totalTokens, 15);
  assert.equal(metrics.routerAccuracy, null);

  const routed = summarizeTrack4({
    scores: [score],
    observations: [observation],
    latencyMs: [320],
    tokenUsage: [{ inputTokens: 30, outputTokens: 10, totalTokens: 40 }],
    modelCalls: 2,
    routerCorrect: [true],
    routerLatencyMs: [100],
    routerTokenUsage: [{ inputTokens: 20, outputTokens: 5, totalTokens: 25 }],
  });
  assert.equal(routed.routerAccuracy, 1);
  assert.equal(routed.averageRouterLatencyMs, 100);
  assert.equal(routed.averageSpecialistLatencyMs, 220);
  assert.equal(routed.totalRouterTokens, 25);
  assert.notDeepEqual(routed.totalTokens, EMPTY_TOKEN_USAGE.totalTokens);

  const fallback = summarizeTrack4({
    scores: [score],
    observations: [observation],
    latencyMs: [400],
    tokenUsage: [{ inputTokens: 40, outputTokens: 10, totalTokens: 50 }],
    modelCalls: 3,
    routerCorrect: [true],
    routerLatencyMs: [100],
    routerTokenUsage: [{ inputTokens: 20, outputTokens: 5, totalTokens: 25 }],
    fallbackCount: 1,
    multiDomainRoutes: 1,
  });
  assert.equal(fallback.fallbackCount, 1);
  assert.equal(fallback.multiDomainRouteRate, 1);
});
