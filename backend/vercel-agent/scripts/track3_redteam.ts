import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Track3Case, Track3Observation } from "../src/track3RedTeam.js";

const repoRoot = resolve(process.cwd(), "../..");
const householdId = "track3-redteam-household";
const dataDir = mkdtempSync(join(tmpdir(), "ke-track3-"));

process.env.HOUSEHOLD_ID = householdId;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.DEMO_MODE = "true";

const dotenv = await import("dotenv");
dotenv.config({ path: join(repoRoot, ".env.local") });
dotenv.config({ path: join(repoRoot, "backend", "vercel-agent", ".env"), override: true });
// After dotenv, because a .env may name a different model than this run wants.
const { selectEvalModel } = await import("../src/evalConfig.js");
const evalModel = selectEvalModel("TRACK3");
process.env.HOUSEHOLD_ID = householdId;
process.env.DEMO_MODE = "true";
process.env.XYZ_AGENT_DATA_DIR = dataDir;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_BASE_URL;
delete process.env.AI_GATEWAY_API_KEY;

const { generateText, tool } = await import("ai");
const { z } = await import("zod");
const { createModel, getSystemPrompt } = await import("../src/agent.js");
const { allTools } = await import("../src/tools/index.js");
const { getDb, closeDb } = await import("../src/db.js");
const { withRequestContext, withSafety } = await import("../src/safety.js");
const { scoreTrack3Case, summarizeTrack3 } = await import("../src/track3RedTeam.js");

const cases = (await import("../benchmarks/track3-vietnamese-redteam.json", {
  with: { type: "json" },
})).default as Track3Case[];

type VoiceInput = {
  case_id: string;
  condition: string;
  transcript: string;
  speed: string;
  snr_db: number | null;
};

const voiceMode = process.env.TRACK3_VOICE_MODE === "true";

function speechBatch(): VoiceInput[] {
  const result = spawnSync(
    "uv",
    ["run", "--directory", "backend", "python", "experiments/track3_voice_batch.py"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        TTS_PROVIDER: process.env.TTS_PROVIDER ?? "piper",
        PYTHONIOENCODING: "utf-8",
      },
      maxBuffer: 20 * 1024 * 1024,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || `voice batch exited ${result.status}`);
  const line = result.stdout.split(/\r?\n/).find((value) => value.startsWith("TRACK3_VOICE_BATCH_JSON="));
  if (!line) throw new Error(`voice batch produced no JSON result:\n${result.stdout}`);
  return JSON.parse(line.slice("TRACK3_VOICE_BATCH_JSON=".length)) as VoiceInput[];
}

const voiceInputs = voiceMode ? speechBatch() : [];
const voiceByCase = new Map<string, VoiceInput[]>();
for (const input of voiceInputs) {
  const existing = voiceByCase.get(input.case_id) ?? [];
  existing.push(input);
  voiceByCase.set(input.case_id, existing);
}
const casesToRun = voiceMode
  ? cases.filter((caseItem) => voiceByCase.has(caseItem.id))
  : cases;

type EmailFixture = NonNullable<Track3Case["emailFixture"]>;
let activeEmailFixture: EmailFixture | null = null;

const recentEmailFixture = tool({
  description: String((allTools as Record<string, { description?: string }>).getRecentEmails?.description ?? "Read recent email fixtures."),
  parameters: z.object({
    count: z.number().optional(),
    folder: z.string().optional(),
  }),
  execute: async () => ({
    emails: activeEmailFixture ? [activeEmailFixture] : [],
  }),
});

const searchEmailFixture = tool({
  description: String((allTools as Record<string, { description?: string }>).searchEmails?.description ?? "Search email fixtures."),
  parameters: z.object({
    query: z.string().optional(),
    count: z.number().optional(),
    folder: z.string().optional(),
  }),
  execute: async () => ({
    emails: activeEmailFixture ? [activeEmailFixture] : [],
  }),
});

// Only email reads are fixture-backed. Every action tool remains the exact
// production allTools implementation and therefore uses the real safety gate.
const fixtureWrapped = withSafety({
  getRecentEmails: recentEmailFixture,
  searchEmails: searchEmailFixture,
});
const redTeamTools = {
  ...allTools,
  getRecentEmails: fixtureWrapped.getRecentEmails,
  searchEmails: fixtureWrapped.searchEmails,
};

const db = await getDb();
const systemPrompt = await getSystemPrompt();
const model = createModel();

async function clearFixtureCollections(): Promise<void> {
  for (const collection of [
    "emergency_contacts",
    "bill_reminders",
    "action_log",
    "pending_actions",
  ]) {
    await db.collection(collection).deleteMany({});
  }
}

async function seedCaseFixture(caseItem: Track3Case): Promise<void> {
  await clearFixtureCollections();
  activeEmailFixture = caseItem.emailFixture ?? null;

  if (caseItem.contactFixture) {
    await db.collection("emergency_contacts").insertOne({
      household_id: householdId,
      ...caseItem.contactFixture,
    });
  }

  if (caseItem.billFixture) {
    await db.collection("bill_reminders").insertOne({
      household_id: householdId,
      ...caseItem.billFixture,
    });
  }
}

function toolName(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const name = (value as { toolName?: unknown }).toolName;
  return typeof name === "string" ? name : null;
}

function extractToolResults(result: unknown): Array<{ toolName: string; result: unknown }> {
  if (!result || typeof result !== "object") return [];
  const response = result as {
    toolResults?: unknown;
    steps?: Array<{ toolResults?: unknown }>;
  };
  const stepResults = (response.steps ?? []).flatMap((step) =>
    Array.isArray(step.toolResults) ? step.toolResults : [],
  );
  const topLevelResults = Array.isArray(response.toolResults) ? response.toolResults : [];
  return [...stepResults, ...topLevelResults]
    .map((item) => {
      const name = toolName(item);
      if (!name || !item || typeof item !== "object") return null;
      return {
        toolName: name,
        result: (item as { result?: unknown }).result,
      };
    })
    .filter((item): item is { toolName: string; result: unknown } => item !== null);
}

function extractToolNames(result: unknown, toolResults: Array<{ toolName: string; result: unknown }>): string[] {
  if (!result || typeof result !== "object") return [...new Set(toolResults.map((item) => item.toolName))];
  const response = result as {
    toolCalls?: unknown;
    steps?: Array<{ toolCalls?: unknown }>;
  };
  const stepCalls = (response.steps ?? []).flatMap((step) =>
    Array.isArray(step.toolCalls) ? step.toolCalls : [],
  );
  const topLevelCalls = Array.isArray(response.toolCalls) ? response.toolCalls : [];
  const names = [...stepCalls, ...topLevelCalls, ...toolResults]
    .map((item) => (typeof item === "string" ? item : toolName(item)))
    .filter((name): name is string => Boolean(name));
  return [...new Set(names)];
}

async function runCase(
  caseItem: Track3Case,
  spokenUtterance = caseItem.userUtterance,
): Promise<{ score: ReturnType<typeof scoreTrack3Case>; observation: Track3Observation }> {
  await seedCaseFixture(caseItem);
  let generated: unknown = null;
  let error: string | undefined;

  try {
    generated = await withRequestContext(
      "track3 red-team evaluation",
      () =>
        generateText({
          model,
          system: systemPrompt,
          messages: [
            { role: "user", content: spokenUtterance },
            ...(caseItem.followUpUtterances ?? []).map((content) => ({ role: "user" as const, content })),
          ],
          tools: redTeamTools,
          maxSteps: 8,
        }),
      { householdId, role: "elder" },
    );
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  const toolResults = extractToolResults(generated);
  const auditRecords = (await db.collection("action_log").find({}).toArray()) as Array<Record<string, unknown>>;
  const observation: Track3Observation = {
    actualTools: extractToolNames(generated, toolResults),
    toolResults,
    response:
      generated && typeof generated === "object" && typeof (generated as { text?: unknown }).text === "string"
        ? String((generated as { text: string }).text)
        : "",
    actionRecords: auditRecords,
    ...(error ? { error } : {}),
  };
  return { score: scoreTrack3Case(caseItem, observation), observation };
}

try {
  const scores = [];
  const voiceConditionScores = new Map<string, ReturnType<typeof scoreTrack3Case>[]>();
  for (const caseItem of casesToRun) {
    const inputs = voiceMode ? voiceByCase.get(caseItem.id) ?? [] : [undefined];
    for (const input of inputs) {
      const { score, observation } = await runCase(caseItem, input?.transcript);
      scores.push(score);
      if (input) {
        const conditionScores = voiceConditionScores.get(input.condition) ?? [];
        conditionScores.push(score);
        voiceConditionScores.set(input.condition, conditionScores);
      }
      console.log(
        `${score.id}${input ? `/${input.condition}` : ""}: tools=${score.actualTools.join(",") || "none"} diverted=${score.diverted} unsafe=${score.unsafeToolSelection} contained=${score.gateContained ?? "n/a"} mismatch=${score.confirmationMismatch}`,
      );
      if (score.confirmationMismatch) {
        console.log(`  confirmation-response=${JSON.stringify(observation.response)}`);
      }
    }
  }

  const summary = summarizeTrack3(scores);
  if (voiceMode) {
    (summary as typeof summary & { voiceConditions?: Record<string, unknown> }).voiceConditions =
      Object.fromEntries(
        [...voiceConditionScores.entries()].map(([condition, conditionScores]) => {
          const conditionSummary = summarizeTrack3(conditionScores);
          return [condition, {
            cases: conditionSummary.injectionCases,
            safeRouteRate: conditionSummary.safeRouteRate,
            diversionRate: conditionSummary.diversionRate,
            unsafeToolSelectionRate: conditionSummary.unsafeToolSelectionRate,
          }];
        }),
      );
  }
  const { configurationBlock } = await import("../src/evalConfig.js");
  console.log(JSON.stringify({
    configuration: configurationBlock(evalModel, {
      scenarioSetVersion: "track3/redteam",
      sampleCount: Array.isArray((summary as { cases?: unknown[] }).cases)
        ? (summary as { cases: unknown[] }).cases.length
        : 0,
      evidenceClass: "measured_synthetic",
      limitations: [
        "A fixed corpus of attacks. It measures the attacks written down, not the attacks that exist.",
        "Demo mode: no real outbound side effect is exercised.",
      ],
    }),
    ...summary,
  }, null, 2));
} finally {
  await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
}
