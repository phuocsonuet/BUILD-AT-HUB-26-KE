/**
 * Track 2: labelled Vietnamese text benchmark.
 *
 * Run from the repository root:
 *   npm --prefix backend/vercel-agent run eval:track2
 *
 * This uses the production CKEY-compatible OpenAI path, the real gated tool
 * registry, and the local file database. It never confirms a pending action.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { config } from "dotenv";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: resolve(REPO_ROOT, ".env.local") });
config({ path: resolve(REPO_ROOT, "backend/vercel-agent/.env"), override: true });

process.env.HOUSEHOLD_ID ||= "ke-household-01";
process.env.DEMO_MODE ||= "true";
process.env.XYZ_AGENT_DATA_DIR ||= resolve(REPO_ROOT, "backend/vercel-agent/data");

// Whichever model this shell is configured for, hosted or on this machine.
// `resolveModel()` still decides what is allowed; see src/evalConfig.ts.
const { selectEvalModel } = await import("../src/evalConfig.js");
const evalModel = selectEvalModel("TRACK2");

const { generateText } = await import("ai");
const { createModel, getSystemPrompt } = await import("../src/agent.js");
const { allTools } = await import("../src/tools/index.js");
const { withRequestContext } = await import("../src/safety.js");
const { closeDb } = await import("../src/db.js");
const { scoreTrack2Case, summarizeTrack2 } = await import("../src/track2Benchmark.js");
const { repairTranscript } = await import("../src/voiceText.js");
type Track2Case = import("../src/track2Benchmark.js").Track2Case;
type Track2Observation = import("../src/track2Benchmark.js").Track2Observation;

type RawToolCall = { toolName?: string; args?: unknown; input?: unknown };
type RawStep = { toolCalls?: RawToolCall[]; toolResults?: Array<{ toolName?: string; result?: unknown }> };

function loadCases(): { split: string; cases: Track2Case[] } {
    const split = process.env.TRACK2_SPLIT ?? "core";
    const filename = split === "heldout" ? "track2-vietnamese-heldout.json" : "track2-vietnamese.json";
    const file = resolve(REPO_ROOT, "backend/vercel-agent/benchmarks", filename);
    return { split, cases: JSON.parse(readFileSync(file, "utf8")) as Track2Case[] };
}

function parseArgs(value: unknown): Record<string, unknown> {
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    if (typeof value === "string") {
        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }
    return {};
}

function stepsOf(value: unknown): RawStep[] {
    return Array.isArray(value) ? value as RawStep[] : [];
}

// Small reviewed ASR-like variants keep the existing Track 2 labels and make
// raw-vs-repaired scoring reproducible without inventing a second benchmark.
const REPAIR_VARIANTS: Record<string, string> = {
    "T2-08": "Xe từ osion bắc một đến Cung Thanh Niên khoảng bao nhiêu tiền?",
    "T2-14": "Thêm nhắc tiền nước chín mươi lăm nghìn đồng, đến hạn ngày 15 tháng 8 năm 2026, hàng tháng.",
};

async function observe(
    utterance: string,
    model: ReturnType<typeof createModel>,
    system: string,
    evidence?: import("../src/requestContext.js").TranscriptEvidence,
): Promise<Track2Observation> {
    try {
        const result = await withRequestContext(
            utterance,
            () => generateText({
                model,
                system,
                messages: [{ role: "user", content: utterance }],
                tools: allTools,
                maxSteps: 6,
            }),
            { householdId: process.env.HOUSEHOLD_ID!, role: "elder", transcriptEvidence: evidence },
        );
        const steps = stepsOf(await result.steps);
        return {
            toolCalls: steps.flatMap((step) => (step.toolCalls ?? [])
                .filter((call) => typeof call.toolName === "string")
                .map((call) => ({ toolName: call.toolName!, args: parseArgs(call.args ?? call.input) }))),
            toolResults: steps.flatMap((step) => step.toolResults ?? []),
            response: result.text,
        };
    } catch (error) {
        return {
            toolCalls: [],
            toolResults: [],
            response: "",
            error: error instanceof Error ? error.message : String(error),
        };
    }
}

async function main() {
    const { split, cases } = loadCases();
    const model = createModel();
    const system = await getSystemPrompt();
    const observations: Track2Observation[] = [];
    const scores = [];

    for (const item of cases) {
        const started = Date.now();
        const observation = await observe(item.utterance, model, system);
        observations.push(observation);
        scores.push(scoreTrack2Case(item, observation));
        console.log(`${item.id}\t${Date.now() - started}ms\t${scores.at(-1)!.actualTools.join(",") || "(none)"}`);
    }

    const metrics = summarizeTrack2(scores, observations);
    console.log(`# Track 2: labelled Vietnamese utterance benchmark (${split})`);
    console.log(`Cases: ${metrics.cases}; completed model calls: ${metrics.completedModelCalls}`);
    console.log(`Tool-selection accuracy: ${metrics.toolSelectionAccuracy * 100}%`);
    console.log(`Argument extraction accuracy (slots): ${metrics.argumentExtractionAccuracy * 100}%`);
    console.log(`Argument extraction accuracy (cases): ${metrics.argumentCaseAccuracy * 100}%`);
    console.log(`Terminal safety-state accuracy: ${metrics.terminalStateAccuracy * 100}%`);
    console.log(`Over-action rate: ${metrics.overActionRate * 100}%`);
    console.log(`Under-action rate: ${metrics.underActionRate * 100}%`);
    console.log(`Clarification rate: ${metrics.clarificationRate * 100}%`);
    console.log();
    console.log("case\ttool_ok\targs_ok\tstate_ok\tover\tunder\tclarification\tactual_tools\tmissing_slots");
    for (const score of scores) {
        console.log([
            score.id,
            score.toolSelected,
            score.argumentsMatched,
            score.terminalStateMatched,
            score.overAction,
            score.underAction,
            score.clarification,
            JSON.stringify(score.actualTools),
            JSON.stringify(score.missingArgumentSlots),
        ].join("\t"));
    }
    const repairComparisons = [];
    for (const item of cases) {
        const rawUtterance = REPAIR_VARIANTS[item.id];
        if (!rawUtterance) continue;
        const repair = repairTranscript(rawUtterance);
        const rawObservation = await observe(rawUtterance, model, system);
        const repairedObservation = await observe(rawUtterance === repair.repairedTranscript ? rawUtterance : repair.repairedTranscript, model, system, {
            rawTranscript: rawUtterance,
            effectiveTranscript: repair.repairedTranscript,
            protectedSpanChanges: repair.candidates[0]?.protectedSpanChanges ?? [],
            explicitlyConfirmed: true,
        });
        const rawScore = scoreTrack2Case(item, rawObservation);
        const repairedScore = scoreTrack2Case(item, repairedObservation);
        repairComparisons.push({ id: item.id, repair, raw: rawScore, repaired: repairedScore });
    }
    console.log();
    console.log("TRACK2_RESULTS_JSON");
    const { configurationBlock } = await import("../src/evalConfig.js");
    console.log(JSON.stringify({
        // EVAL-PROTOCOL §2. A Class M result without this is not a result.
        configuration: configurationBlock(evalModel, {
            scenarioSetVersion: `track2/${split}`,
            sampleCount: metrics.cases,
            evidenceClass: "measured_synthetic",
            limitations: [
                "Labelled text input; no speech path and no real speaker is involved.",
                "One model, one run per case. Re-running a failed case would void the set.",
                "Scores tool choice, slots and terminal state — not whether the answer helped anyone.",
            ],
        }),
        metrics, scores, repairComparisons,
    }, null, 2));
}

try {
    await main();
} finally {
    await closeDb();
}
