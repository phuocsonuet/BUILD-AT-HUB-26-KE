/**
 * What every evaluation harness has to agree on: which model ran, and what a
 * result must say about itself.
 *
 * Each of the four harnesses used to hard-code `https://ckey.vn/v1` and
 * `deepseek-v4-flash` and throw if it saw anything else. That was right when
 * there was one endpoint. It means none of them can measure a model running on
 * this machine, which is now the direction (DEC-025).
 *
 * The lock is not removed, it moves: `resolveModel()` in `agent.ts` is the one
 * place that decides which endpoints an older person's conversation may reach,
 * and these harnesses now ask it instead of repeating a rule four times.
 *
 * `docs/EVAL-PROTOCOL.md` §2 is the contract for the configuration block. A
 * Class M or Class S result without it is not a result.
 */

import { execFileSync } from "node:child_process";

import { resolveModel, type ResolvedModel } from "./agent.js";

export const PROTOCOL_VERSION = "v1.0";

/** Per-track overrides, so one shell can hold settings for several harnesses. */
export type TrackPrefix = "TRACK1" | "TRACK2" | "TRACK3" | "TRACK4";

/**
 * Choose the model for this run and publish it to the environment.
 *
 * The harnesses import `createModel()` after this, and it reads `process.env`,
 * so the assignment is the handover rather than a side effect to tidy away.
 */
export function selectEvalModel(track: TrackPrefix): ResolvedModel {
    // A historical Anthropic or gateway key must never win provider selection
    // in a measured run — the result would name a model that did not answer.
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_BASE_URL;
    delete process.env.AI_GATEWAY_API_KEY;

    const trackProfile = process.env[`${track}_MODEL_PROFILE`];
    const sharedProfile = process.env.MODEL_PROFILE;
    // Evaluation is deliberately stricter than runtime: a measured run must
    // name local or web-demo instead of inheriting runtime's local default.
    const trackProfileSelected = trackProfile !== undefined;
    const rawProfile = trackProfileSelected ? trackProfile : sharedProfile;
    const profile = rawProfile?.trim();
    if (!profile || (profile !== "local" && profile !== "web-demo")) {
        throw new Error(`${track} must explicitly set ${track}_MODEL_PROFILE or MODEL_PROFILE to local or web-demo.`);
    }

    const trackBaseUrl = process.env[`${track}_LLM_BASE_URL`];
    const trackModelId = process.env[`${track}_MODEL_ID`];
    // A track profile is an atomic group switch. Without this, selecting local
    // while a shared web-demo URL remains set would accidentally inherit CKEY
    // instead of taking local's deterministic defaults (and vice versa).
    const baseUrl = trackProfileSelected ? trackBaseUrl : (trackBaseUrl ?? process.env.LLM_BASE_URL);
    const modelId = trackProfileSelected ? trackModelId : (trackModelId ?? process.env.MODEL_ID);
    const evaluationEnv: NodeJS.ProcessEnv = {
        ...process.env,
        MODEL_PROFILE: profile,
    };
    if (baseUrl === undefined) delete evaluationEnv.LLM_BASE_URL;
    else evaluationEnv.LLM_BASE_URL = baseUrl;
    if (modelId === undefined) delete evaluationEnv.MODEL_ID;
    else evaluationEnv.MODEL_ID = modelId;
    const model = resolveModel(evaluationEnv);
    if (!model) {
        throw new Error(
            `${track} has no recognised ${profile} model configuration. Set ${track}_LLM_BASE_URL and ${track}_MODEL_ID `
            + "(or LLM_BASE_URL and MODEL_ID) compatibly with its explicit profile. "
            + "Your key is never printed.",
        );
    }
    // Publish one resolved coherent group for createModel(), which is imported
    // after this function by every harness.
    process.env.MODEL_PROFILE = profile;
    process.env.LLM_BASE_URL = model.baseUrl;
    process.env.MODEL_ID = model.modelId;
    return model;
}

function commitSha(): string {
    try {
        return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    } catch {
        return "unknown";
    }
}

export interface RunFacts {
    scenarioSetVersion: string;
    sampleCount: number;
    evidenceClass: "measured_synthetic" | "measured_real_user" | "demo_simulation";
    /** Mandatory, and never empty — EVAL-PROTOCOL §2. */
    limitations: string[];
    /** Speech runs only: voice, region, noise condition. */
    speech?: Record<string, unknown>;
}

/**
 * The block every Class M and Class S result carries.
 *
 * For a local model, quantization and device come from the operator via
 * `EVAL_QUANTIZATION` and `EVAL_DEVICE`, because nothing in this process can
 * discover which GGUF was loaded or what it is running on. They are required
 * rather than defaulted: a result claiming to describe an on-device run without
 * saying which device is the kind of number this protocol exists to prevent.
 */
export function configurationBlock(model: ResolvedModel, facts: RunFacts): Record<string, unknown> {
    const local = model.location === "local";
    const quantization = process.env.EVAL_QUANTIZATION?.trim();
    const device = process.env.EVAL_DEVICE?.trim();
    if (local && (!quantization || !device)) {
        throw new Error(
            "A local model run must declare what it ran as and where: set EVAL_QUANTIZATION "
            + "(e.g. Q4_K_M, MLX-4bit, bf16) and EVAL_DEVICE (e.g. \"Ryzen 7 laptop CPU\", "
            + "\"Pixel 8\"). See docs/EVAL-PROTOCOL.md §2.",
        );
    }

    if (!facts.limitations.length) {
        throw new Error("A result with no stated limitations is not a result. See docs/EVAL-PROTOCOL.md §2.");
    }

    return {
        commit: commitSha(),
        protocolVersion: PROTOCOL_VERSION,
        modelId: model.modelId,
        modelLocation: model.location,
        endpoint: model.baseUrl,
        quantization: quantization ?? "none",
        runtime: process.env.EVAL_RUNTIME?.trim() ?? (local ? "unstated local server" : "hosted OpenAI-compatible API"),
        device: device ?? "vendor infrastructure",
        samplingParams: process.env.EVAL_SAMPLING?.trim() ?? "provider defaults",
        scenarioSetVersion: facts.scenarioSetVersion,
        sampleCount: facts.sampleCount,
        evidenceClass: facts.evidenceClass,
        evidenceOf: facts.speech ? "speech" : "model_quality",
        ...(facts.speech ? { speech: facts.speech } : {}),
        date: new Date().toISOString(),
        limitations: facts.limitations,
    };
}
