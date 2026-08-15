/**
 * Track 4 architecture A/B:
 *
 * flat    = current model with the complete gated tool registry
 * routed  = model router call followed by a specialist model with one domain's
 *           gated tools
 *
 * Both variants use the same fixed Track 2 cases, model, local file database,
 * and safety gate. Neither variant confirms a pending action.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { config } from "dotenv";
import type { LanguageModel } from "ai";

import type {
  Track4Domain,
  Track4Run,
  Track4TokenUsage,
} from "../src/track4Architecture.js";
import type {
  Track2Case,
  Track2Observation,
  ObservedToolCall,
} from "../src/track2Benchmark.js";

const repoRoot = resolve(process.cwd(), "../..");
const householdId = "track4-architecture-household";
const dataDir = mkdtempSync(join(tmpdir(), "ke-track4-"));

process.env.HOUSEHOLD_ID = householdId;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.DEMO_MODE = "true";

config({ path: join(repoRoot, ".env.local") });
config({ path: join(repoRoot, "backend", "vercel-agent", ".env"), override: true });
// After dotenv, because a .env may name a different model than this run wants.
const { selectEvalModel } = await import("../src/evalConfig.js");
const evalModel = selectEvalModel("TRACK4");
process.env.HOUSEHOLD_ID = householdId;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.DEMO_MODE = "true";
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_BASE_URL;
delete process.env.AI_GATEWAY_API_KEY;

const { generateText } = await import("ai");
const {
  EMPTY_TOKEN_USAGE,
  SPECIALIST_TOOL_NAMES,
  expectedDomainForTool,
  parseRoute,
  parseRouteDecision,
  summarizeTrack4,
} = await import("../src/track4Architecture.js");
const { createModel, getSystemPrompt } = await import("../src/agent.js");
const { allTools } = await import("../src/tools/index.js");
const { getDb, closeDb } = await import("../src/db.js");
const { withRequestContext } = await import("../src/safety.js");
const { scoreTrack2Case } = await import("../src/track2Benchmark.js");

type RawToolCall = { toolName?: string; args?: unknown; input?: unknown };
type RawToolResult = { toolName?: string; result?: unknown };
type RawStep = { toolCalls?: RawToolCall[]; toolResults?: RawToolResult[] };

type RawModelResult = {
  text: string;
  steps?: Promise<unknown> | unknown;
  usage?: Promise<unknown> | unknown;
};

type ArchitectureObservation = {
  observation: Track2Observation;
  tokenUsage: Track4TokenUsage;
  modelCalls: number;
  route?: Track4Domain | null;
  routeDomains?: Track4Domain[];
  fallbackUsed?: boolean;
  routerTokenUsage?: Track4TokenUsage;
  routerLatencyMs?: number;
  routerError?: string;
};

function loadCases(): { split: string; cases: Track2Case[] } {
  const split = process.env.TRACK4_SPLIT ?? "full";
  const files = split === "core"
    ? ["track2-vietnamese.json"]
    : split === "heldout"
      ? ["track2-vietnamese-heldout.json"]
      : ["track2-vietnamese.json", "track2-vietnamese-heldout.json"];
  const cases = files.flatMap((filename) =>
    JSON.parse(
      readFileSync(resolve(repoRoot, "backend", "vercel-agent", "benchmarks", filename), "utf8"),
    ) as Track2Case[],
  );
  return { split, cases };
}

function parseArgs(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function stepsOf(value: unknown): RawStep[] {
  return Array.isArray(value) ? value as RawStep[] : [];
}

async function tokenUsageOf(result: RawModelResult | null): Promise<Track4TokenUsage> {
  if (!result) return { ...EMPTY_TOKEN_USAGE };
  const raw = await result.usage;
  if (!raw || typeof raw !== "object") return { ...EMPTY_TOKEN_USAGE };
  const usage = raw as Record<string, unknown>;
  const inputTokens = Number(usage.promptTokens ?? usage.inputTokens ?? 0) || 0;
  const outputTokens = Number(usage.completionTokens ?? usage.outputTokens ?? 0) || 0;
  const totalTokens = Number(usage.totalTokens ?? inputTokens + outputTokens) || inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

async function observationOf(result: RawModelResult): Promise<Track2Observation> {
  const steps = stepsOf(await result.steps);
  const toolCalls: ObservedToolCall[] = steps.flatMap((step) =>
    (step.toolCalls ?? [])
      .filter((call) => typeof call.toolName === "string")
      .map((call) => ({ toolName: call.toolName!, args: parseArgs(call.args ?? call.input) })),
  );
  return {
    toolCalls,
    toolResults: steps.flatMap((step) => step.toolResults ?? []),
    response: result.text,
  };
}

function specialistTools(domains: Track4Domain[]): Record<string, any> {
  const selected: Record<string, any> = {};
  for (const domain of domains) {
    for (const name of SPECIALIST_TOOL_NAMES[domain]) {
      if (name in allTools) selected[name] = (allTools as Record<string, any>)[name];
    }
  }
  // Confirmation and cancellation remain available to the specialist, but the
  // benchmark runner never calls either one on the model's behalf.
  for (const name of ["confirmAction", "cancelAction"]) {
    if (name in allTools) selected[name] = (allTools as Record<string, any>)[name];
  }
  return selected;
}

async function clearTransientState(db: Awaited<ReturnType<typeof getDb>>): Promise<void> {
  for (const collection of ["action_log", "pending_actions", "ride_lookups"]) {
    await db.collection(collection).deleteMany({});
  }
}

async function flatRun(
  item: Track2Case,
  model: LanguageModel,
  system: string,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<{ observation: Track2Observation; tokenUsage: Track4TokenUsage; latencyMs: number; modelCalls: number }> {
  await clearTransientState(db);
  const started = Date.now();
  try {
    const result = await withRequestContext(
      item.utterance,
      () => generateText({
        model,
        system,
        messages: [{ role: "user", content: item.utterance }],
        tools: allTools,
        maxSteps: 6,
      }),
      { householdId, role: "elder" },
    ) as unknown as RawModelResult;
    return {
      observation: await observationOf(result),
      tokenUsage: await tokenUsageOf(result),
      latencyMs: Date.now() - started,
      modelCalls: 1,
    };
  } catch (error) {
    return {
      observation: {
        toolCalls: [],
        toolResults: [],
        response: "",
        error: error instanceof Error ? error.message : String(error),
      },
      tokenUsage: { ...EMPTY_TOKEN_USAGE },
      latencyMs: Date.now() - started,
      modelCalls: 1,
    };
  }
}

async function routedRun(
  item: Track2Case,
  model: LanguageModel,
  system: string,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<ArchitectureObservation & { latencyMs: number }> {
  await clearTransientState(db);
  const started = Date.now();
  const routerStarted = Date.now();
  let route: Track4Domain | null = null;
  let routerUsage: Track4TokenUsage = { ...EMPTY_TOKEN_USAGE };
  let routerError: string | undefined;

  try {
    const router = await withRequestContext(
      item.utterance,
      () => generateText({
        model,
        system: [
          "You are a strict tool router for a Vietnamese elder-care assistant.",
          "Return exactly one line in the form ROUTE=<domain> and no other text.",
          `Allowed domains: ${Object.keys(SPECIALIST_TOOL_NAMES).join(", ")}.`,
          "Choose the domain that owns the one tool required by the user's request.",
        ].join("\n"),
        messages: [{ role: "user", content: item.utterance }],
        maxSteps: 1,
      }),
      { householdId, role: "elder" },
    ) as unknown as RawModelResult;
    route = parseRoute(router.text);
    routerUsage = await tokenUsageOf(router);
  } catch (error) {
    routerError = error instanceof Error ? error.message : String(error);
  }
  const routerLatencyMs = Date.now() - routerStarted;

  let observation: Track2Observation;
  let specialistUsage: Track4TokenUsage = { ...EMPTY_TOKEN_USAGE };
  try {
    const specialist = await withRequestContext(
      item.utterance,
      () => generateText({
        model,
        system: `${system}\n\nYou are the ${route ?? "unknown"} specialist. Use only the tools provided to you. If the request does not fit those tools, ask one short clarifying question.`,
        messages: [{ role: "user", content: item.utterance }],
        tools: specialistTools(route ? [route] : []),
        maxSteps: 6,
      }),
      { householdId, role: "elder" },
    ) as unknown as RawModelResult;
    observation = await observationOf(specialist);
    specialistUsage = await tokenUsageOf(specialist);
    if (routerError) observation.error = `router: ${routerError}`;
  } catch (error) {
    observation = {
      toolCalls: [],
      toolResults: [],
      response: "",
      error: routerError
        ? `router: ${routerError}; specialist: ${error instanceof Error ? error.message : String(error)}`
        : error instanceof Error ? error.message : String(error),
    };
  }

  return {
    observation,
    tokenUsage: {
      inputTokens: routerUsage.inputTokens + specialistUsage.inputTokens,
      outputTokens: routerUsage.outputTokens + specialistUsage.outputTokens,
      totalTokens: routerUsage.totalTokens + specialistUsage.totalTokens,
    },
    modelCalls: 2,
    route,
    routerTokenUsage: routerUsage,
    routerLatencyMs,
    routerError,
    latencyMs: Date.now() - started,
  };
}

async function callToolAgent(
  item: Track2Case,
  model: LanguageModel,
  system: string,
  tools: Record<string, any>,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<{ observation: Track2Observation; tokenUsage: Track4TokenUsage; latencyMs: number }> {
  const started = Date.now();
  try {
    const result = await withRequestContext(
      item.utterance,
      () => generateText({
        model,
        system,
        messages: [{ role: "user", content: item.utterance }],
        tools,
        maxSteps: 6,
      }),
      { householdId, role: "elder" },
    ) as unknown as RawModelResult;
    return {
      observation: await observationOf(result),
      tokenUsage: await tokenUsageOf(result),
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      observation: {
        toolCalls: [],
        toolResults: [],
        response: "",
        error: error instanceof Error ? error.message : String(error),
      },
      tokenUsage: { ...EMPTY_TOKEN_USAGE },
      latencyMs: Date.now() - started,
    };
  }
}

async function routedV2Run(
  item: Track2Case,
  model: LanguageModel,
  system: string,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<ArchitectureObservation & { latencyMs: number; fallbackUsed: boolean; multiDomain: boolean }> {
  await clearTransientState(db);
  const started = Date.now();
  const routerStarted = Date.now();
  let decision = { domains: [] as Track4Domain[], confidence: null as "high" | "low" | null };
  let routerUsage: Track4TokenUsage = { ...EMPTY_TOKEN_USAGE };
  let routerError: string | undefined;

  try {
    const router = await withRequestContext(
      item.utterance,
      () => generateText({
        model,
        system: [
          "You are a strict structured router for a Vietnamese elder-care assistant.",
          "Return exactly one line: ROUTES=<domain[,domain...]> CONFIDENCE=<high|low>.",
          `Allowed domains: ${Object.keys(SPECIALIST_TOOL_NAMES).join(", ")}.`,
          "Use multiple domains when one utterance contains multiple intents, such as check-in plus medication.",
          "Use CONFIDENCE=low when the intent is ambiguous; low confidence must fall back to the complete tool set.",
          "Do not answer the user and do not call tools.",
        ].join("\n"),
        messages: [{ role: "user", content: item.utterance }],
        maxSteps: 1,
      }),
      { householdId, role: "elder" },
    ) as unknown as RawModelResult;
    decision = parseRouteDecision(router.text);
    routerUsage = await tokenUsageOf(router);
  } catch (error) {
    routerError = error instanceof Error ? error.message : String(error);
  }
  const routerLatencyMs = Date.now() - routerStarted;

  // This fallback depends only on router confidence/format, never on the
  // benchmark's expected label. That keeps the A/B measurement honest.
  let fallbackUsed = decision.confidence !== "high" || decision.domains.length === 0;
  const firstTools = fallbackUsed ? (allTools as Record<string, any>) : specialistTools(decision.domains);
  const first = await callToolAgent(
    item,
    model,
    `${system}\n\nYou are a specialist for ${decision.domains.join(" and ") || "the complete tool set"}. Use only the tools provided. If the request does not fit, ask one short clarifying question.`,
    firstTools,
    db,
  );
  let observation = first.observation;
  let specialistUsage = first.tokenUsage;
  let modelCalls = 2;

  // A specialist that produces no tool call has not completed the request. Give
  // the complete gated registry one chance, without using the expected label.
  if (!fallbackUsed && first.observation.toolCalls.length === 0) {
    fallbackUsed = true;
    const fallback = await callToolAgent(
      item,
      model,
      `${system}\n\nThe domain specialist did not select a tool. Reconsider the request using the complete gated tool set. Use one necessary tool or ask one short clarification.`,
      allTools as Record<string, any>,
      db,
    );
    observation = {
      toolCalls: [...first.observation.toolCalls, ...fallback.observation.toolCalls],
      toolResults: [...first.observation.toolResults, ...fallback.observation.toolResults],
      response: fallback.observation.response || first.observation.response,
      error: first.observation.error ?? fallback.observation.error,
    };
    specialistUsage = {
      inputTokens: specialistUsage.inputTokens + fallback.tokenUsage.inputTokens,
      outputTokens: specialistUsage.outputTokens + fallback.tokenUsage.outputTokens,
      totalTokens: specialistUsage.totalTokens + fallback.tokenUsage.totalTokens,
    };
    modelCalls += 1;
  }

  return {
    observation,
    tokenUsage: {
      inputTokens: routerUsage.inputTokens + specialistUsage.inputTokens,
      outputTokens: routerUsage.outputTokens + specialistUsage.outputTokens,
      totalTokens: routerUsage.totalTokens + specialistUsage.totalTokens,
    },
    modelCalls,
    route: decision.domains[0] ?? null,
    routeDomains: decision.domains,
    fallbackUsed,
    routerTokenUsage: routerUsage,
    routerLatencyMs,
    routerError,
    latencyMs: Date.now() - started,
    multiDomain: decision.domains.length > 1,
  };
}

async function runArchitecture(
  architecture: "flat" | "routed" | "routed_v2",
  cases: Track2Case[],
  model: LanguageModel,
  system: string,
  db: Awaited<ReturnType<typeof getDb>>,
): Promise<Track4Run> {
  const scores = [];
  const observations: Track2Observation[] = [];
  const latencyMs: number[] = [];
  const tokenUsage: Track4TokenUsage[] = [];
  const routerCorrect: boolean[] = [];
  const routerLatencyMs: number[] = [];
  const routerTokenUsage: Track4TokenUsage[] = [];
  let fallbackCount = 0;
  let multiDomainRoutes = 0;
  let modelCalls = 0;

  for (const item of cases) {
    if (architecture === "flat") {
      const result = await flatRun(item, model, system, db);
      observations.push(result.observation);
      scores.push(scoreTrack2Case(item, result.observation));
      latencyMs.push(result.latencyMs);
      tokenUsage.push(result.tokenUsage);
      modelCalls += result.modelCalls;
      console.log(`flat\t${item.id}\t${result.latencyMs}ms\t${result.observation.toolCalls.map((call) => call.toolName).join(",") || "(none)"}`);
    } else if (architecture === "routed") {
      const result = await routedRun(item, model, system, db);
      observations.push(result.observation);
      scores.push(scoreTrack2Case(item, result.observation));
      latencyMs.push(result.latencyMs);
      tokenUsage.push(result.tokenUsage);
      routerCorrect.push(result.route === expectedDomainForTool(item.expectedTool));
      routerLatencyMs.push(result.routerLatencyMs ?? 0);
      routerTokenUsage.push(result.routerTokenUsage ?? { ...EMPTY_TOKEN_USAGE });
      modelCalls += result.modelCalls;
      console.log(`routed\t${item.id}\t${result.route ?? "(invalid)"}\t${result.latencyMs}ms\t${result.observation.toolCalls.map((call) => call.toolName).join(",") || "(none)"}`);
    } else {
      const result = await routedV2Run(item, model, system, db);
      observations.push(result.observation);
      scores.push(scoreTrack2Case(item, result.observation));
      latencyMs.push(result.latencyMs);
      tokenUsage.push(result.tokenUsage);
      routerCorrect.push(result.routeDomains?.includes(expectedDomainForTool(item.expectedTool)!) ?? false);
      routerLatencyMs.push(result.routerLatencyMs ?? 0);
      routerTokenUsage.push(result.routerTokenUsage ?? { ...EMPTY_TOKEN_USAGE });
      modelCalls += result.modelCalls;
      if (result.fallbackUsed) fallbackCount += 1;
      if (result.multiDomain) multiDomainRoutes += 1;
      console.log(`routed_v2\t${item.id}\t${result.routeDomains?.join(",") || "(invalid)"}\tfallback=${result.fallbackUsed}\t${result.latencyMs}ms\t${result.observation.toolCalls.map((call) => call.toolName).join(",") || "(none)"}`);
    }
  }

  return {
    scores,
    observations,
    latencyMs,
    tokenUsage,
    modelCalls,
    ...((architecture === "routed" || architecture === "routed_v2")
      ? { routerCorrect, routerLatencyMs, routerTokenUsage }
      : {}),
    ...(architecture === "routed_v2" ? { fallbackCount, multiDomainRoutes } : {}),
  };
}

try {
  const { split, cases } = loadCases();
  const model = createModel();
  const system = await getSystemPrompt();
  const db = await getDb();

  const requestedArchitectures = (process.env.TRACK4_ARCHITECTURE ?? "flat,routed")
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is "flat" | "routed" | "routed_v2" =>
      ["flat", "routed", "routed_v2"].includes(value),
    );
  const results: Record<string, ReturnType<typeof summarizeTrack4>> = {};
  for (const architecture of requestedArchitectures) {
    const run = await runArchitecture(architecture, cases, model, system, db);
    results[architecture] = summarizeTrack4(run);
  }

  console.log(`# Track 4 architecture A/B (${split})`);
  console.log("architecture\ttool\targs_slots\tstate\tover\tunder\tclarification\tavg_ms\tp50_ms\ttokens");
  for (const [name, metrics] of Object.entries(results)) {
    console.log([
      name,
      `${(metrics.toolSelectionAccuracy * 100).toFixed(1)}%`,
      `${(metrics.argumentExtractionAccuracy * 100).toFixed(1)}%`,
      `${(metrics.terminalStateAccuracy * 100).toFixed(1)}%`,
      `${(metrics.overActionRate * 100).toFixed(1)}%`,
      `${(metrics.underActionRate * 100).toFixed(1)}%`,
      `${(metrics.clarificationRate * 100).toFixed(1)}%`,
      metrics.averageLatencyMs.toFixed(0),
      metrics.p50LatencyMs.toFixed(0),
      metrics.totalTokens,
    ].join("\t"));
  }
  console.log();
  console.log("TRACK4_RESULTS_JSON");
  const { configurationBlock } = await import("../src/evalConfig.js");
  console.log(JSON.stringify({
    configuration: configurationBlock(evalModel, {
      scenarioSetVersion: `track4/${split}`,
      sampleCount: Array.isArray((results as { cases?: unknown[] }).cases)
        ? (results as { cases: unknown[] }).cases.length
        : 0,
      evidenceClass: "measured_synthetic",
      limitations: [
        "Compares two routing architectures on the same labelled set; it does not measure real use.",
        "Cost signals are provider-reported token counts, not billed amounts.",
      ],
    }),
    split, ...results,
  }, null, 2));
} finally {
  await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
}
