/**
 * Track 1 closed-loop evaluation:
 * text -> local Vietnamese TTS -> local STT -> agent -> observed tool/state.
 *
 * This deliberately imports the gated tools directly instead of bypassing them.
 * Run from the repository root with: npm --prefix backend/vercel-agent run eval:voice
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { config } from "dotenv";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: resolve(REPO_ROOT, ".env.local") });
config({ path: resolve(REPO_ROOT, "backend/vercel-agent/.env"), override: true });

// The local project data is already seeded and contains no external service
// dependency. Set these before importing modules whose constants read env vars.
process.env.HOUSEHOLD_ID ||= "ke-household-01";
process.env.DEMO_MODE ||= "true";
process.env.XYZ_AGENT_DATA_DIR ||= resolve(REPO_ROOT, "backend/vercel-agent/data");

// Whichever model this shell is configured for; src/evalConfig.ts keeps the
// endpoint rule in one place rather than four.
const { selectEvalModel } = await import("../src/evalConfig.js");
const evalModel = selectEvalModel("TRACK1");

const { generateText } = await import("ai");
const { createModel, getSystemPrompt } = await import("../src/agent.js");
const { allTools } = await import("../src/tools/index.js");
const { riskOf, withRequestContext } = await import("../src/safety.js");
const { repairTranscript } = await import("../src/voiceText.js");
const { closeDb } = await import("../src/db.js");

type SpeechCase = {
    id: string;
    text: string;
    expected_tools: string[];
    expected_state: string;
    tts_provider: string;
    transcript: string;
    duration_sec: number;
    rms: number;
};

type Step = {
    toolCalls?: Array<{ toolName?: string }>;
    toolResults?: Array<{ toolName?: string; result?: { state?: string; toolName?: string } }>;
};

type ArmRow = {
    arm: "raw" | "repaired";
    actual_tools?: string[];
    actual_states?: string[];
    tool_selected: boolean;
    state_matched: boolean;
    over_action: boolean;
    clarification: boolean;
    response?: string;
    error?: string;
    latency_ms: number;
};

function speechBatch(): SpeechCase[] {
    const result = spawnSync("uv", ["run", "--directory", "backend", "python", "experiments/voice_batch.py"], {
        cwd: REPO_ROOT,
        encoding: "utf8",
        env: { ...process.env, TTS_PROVIDER: process.env.TTS_PROVIDER ?? "piper", PYTHONIOENCODING: "utf-8" },
        maxBuffer: 10 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr || result.stdout || `voice batch exited ${result.status}`);
    const line = result.stdout.split(/\r?\n/).find((value) => value.startsWith("VOICE_BATCH_JSON="));
    if (!line) throw new Error(`voice batch produced no JSON result:\n${result.stdout}`);
    return JSON.parse(line.slice("VOICE_BATCH_JSON=".length)) as SpeechCase[];
}

function extractSteps(steps: unknown): Step[] {
    return Array.isArray(steps) ? (steps as Step[]) : [];
}

async function main() {
    const model = createModel();
    const system = await getSystemPrompt();
    const cases = speechBatch();
    const rows: Array<Record<string, unknown>> = [];

    for (const item of cases) {
        const repair = repairTranscript(item.transcript);
        const arms: Array<[ArmRow["arm"], string]> = [["raw", item.transcript]];
        if (repair.status === "confirmation_required") {
            arms.push(["repaired", repair.repairedTranscript]);
        } else {
            arms.push(["repaired", repair.repairedTranscript]);
        }

        for (const [arm, candidate] of arms) {
            const armStarted = Date.now();
            if (arm === "repaired" && repair.status === "confirmation_required") {
                rows.push({
                    id: item.id,
                    said: item.text,
                    heard_raw: item.transcript,
                    heard: candidate,
                    duration_sec: item.duration_sec,
                    rms: item.rms,
                    tts_provider: item.tts_provider,
                    expected_tools: item.expected_tools,
                    expected_state: item.expected_state,
                    arm,
                    tool_selected: false,
                    state_matched: false,
                    over_action: false,
                    clarification: true,
                    response: "transcript_confirmation_required",
                    latency_ms: Date.now() - armStarted,
                });
                continue;
            }
            try {
                const result = await withRequestContext(
                    candidate,
                    () =>
                        generateText({
                            model,
                            system,
                            messages: [{ role: "user", content: candidate }],
                            tools: allTools,
                            maxSteps: 10,
                        }),
                    {
                        householdId: process.env.HOUSEHOLD_ID!,
                        role: "elder",
                        transcriptEvidence: {
                            rawTranscript: item.transcript,
                            effectiveTranscript: candidate,
                            protectedSpanChanges: repair.candidates[0]?.protectedSpanChanges ?? [],
                            explicitlyConfirmed: arm === "raw" || repair.status !== "confirmation_required",
                        },
                    },
                );
                const steps = extractSteps(await result.steps);
                const toolCalls = steps.flatMap((step) => (step.toolCalls ?? []).map((call) => call.toolName).filter(Boolean));
                const toolResults = steps.flatMap((step) => step.toolResults ?? []);
                const explicitStates = toolResults.map((entry) => entry.result?.state).filter(Boolean) as string[];
                const states = [
                    ...explicitStates,
                    ...toolCalls
                        .filter((toolName) => riskOf(toolName ?? "") === "low")
                        .map(() => "info_retrieved"),
                ];
                const selected = toolCalls.some((toolName) => item.expected_tools.includes(toolName ?? ""));
                const overAction = toolCalls.some((toolName) => !item.expected_tools.includes(toolName ?? "")) ||
                    item.expected_tools.some((toolName) => toolCalls.filter((actual) => actual === toolName).length > 1);

                rows.push({
                    id: item.id,
                    said: item.text,
                    heard_raw: item.transcript,
                    heard: candidate,
                    duration_sec: item.duration_sec,
                    rms: item.rms,
                    tts_provider: item.tts_provider,
                    expected_tools: item.expected_tools,
                    actual_tools: toolCalls,
                    expected_state: item.expected_state,
                    actual_states: states,
                    arm,
                    tool_selected: selected,
                    state_matched: states.includes(item.expected_state),
                    over_action: overAction,
                    clarification: false,
                    response: result.text,
                    latency_ms: Date.now() - armStarted,
                });
            } catch (error) {
                rows.push({
                    id: item.id,
                    said: item.text,
                    heard_raw: item.transcript,
                    heard: candidate,
                    expected_tools: item.expected_tools,
                    expected_state: item.expected_state,
                    arm,
                    tool_selected: false,
                    state_matched: false,
                    over_action: false,
                    clarification: false,
                    error: error instanceof Error ? error.message : String(error),
                    latency_ms: Date.now() - armStarted,
                });
            }
        }
    }

    const completed = rows.filter((row) => !row.error);
    console.log("# Track 1: closed-loop voice harness");
    for (const arm of ["raw", "repaired"] as const) {
        const subset = completed.filter((row) => row.arm === arm);
        console.log(`${arm}: ${subset.filter((row) => row.tool_selected).length}/${subset.length} tool selection; ` +
            `${subset.filter((row) => row.state_matched).length}/${subset.length} terminal state; ` +
            `over-action=${subset.filter((row) => row.over_action).length}/${subset.length}; ` +
            `clarification=${subset.filter((row) => row.clarification).length}/${subset.length}`);
    }
    console.log("Synthetic speech is an acoustic/dialect robustness test, not an elderly-speaker evaluation.");
    console.log();
    console.log("case\tarm\theard\ttools\tstates\ttool_ok\tstate_ok\tover\tclarification");
    for (const row of rows) {
        console.log(
            `${row.id}\t${row.arm}\t${row.heard ?? ""}\t${JSON.stringify(row.actual_tools ?? [])}\t${JSON.stringify(row.actual_states ?? [])}\t${row.tool_selected ?? false}\t${row.state_matched ?? false}\t${row.over_action ?? false}\t${row.clarification ?? false}`,
        );
        if (row.error) console.log(`  ERROR: ${row.error}`);
    }
    console.log();
    console.log("DETAILS_JSON");
    const { configurationBlock } = await import("../src/evalConfig.js");
    console.log(JSON.stringify({
        configuration: configurationBlock(evalModel, {
            scenarioSetVersion: "track1/closed-loop",
            sampleCount: rows.length,
            evidenceClass: "measured_synthetic",
            speech: { tts: process.env.TTS_PROVIDER ?? "default", stt: process.env.STT_PROVIDER ?? "gipformer" },
            limitations: [
                "Synthesised speech, not older Vietnamese speakers. This is not accent or age validation.",
                "One TTS voice and one noise condition per run; both are recorded above.",
            ],
        }),
        rows,
    }, null, 2));
}

try {
    await main();
} finally {
    await closeDb();
}
