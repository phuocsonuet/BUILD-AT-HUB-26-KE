/** A measured run must explicitly select a real profile. */

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { configurationBlock, selectEvalModel, PROTOCOL_VERSION } from "../src/evalConfig.js";

const KEYS = [
    "MODEL_PROFILE", "LLM_BASE_URL", "MODEL_ID", "OPENAI_API_KEY",
    "TRACK2_MODEL_PROFILE", "TRACK2_LLM_BASE_URL", "TRACK2_MODEL_ID",
    "EVAL_QUANTIZATION", "EVAL_DEVICE", "EVAL_RUNTIME",
] as const;
const saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
    for (const key of KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
    }
});

const LOCAL = { modelId: "LiquidAI/LFM2.5-2.6B", baseUrl: "http://localhost:1234/v1", location: "local" } as const;
const FACTS = { scenarioSetVersion: "test/1", sampleCount: 20, evidenceClass: "measured_synthetic", limitations: ["synthetic"] } as const;

test("a track publishes its explicit local override as one coherent model group", () => {
    process.env.TRACK2_MODEL_PROFILE = "local";
    process.env.TRACK2_LLM_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.TRACK2_MODEL_ID = "lfm2.5-2.6b-q4_k_m.gguf";
    process.env.MODEL_PROFILE = "web-demo";
    process.env.LLM_BASE_URL = "https://ckey.vn/v1";
    process.env.MODEL_ID = "deepseek-v4-flash";

    assert.deepEqual(selectEvalModel("TRACK2"), {
        modelId: "lfm2.5-2.6b-q4_k_m.gguf",
        baseUrl: "http://127.0.0.1:8080/v1",
        location: "local",
    });
    assert.equal(process.env.MODEL_PROFILE, "local");
    assert.equal(process.env.MODEL_ID, "lfm2.5-2.6b-q4_k_m.gguf");
});

test("a track profile is atomic and takes local defaults instead of shared CKEY values", () => {
    process.env.MODEL_PROFILE = "web-demo";
    process.env.OPENAI_API_KEY = "k";
    process.env.LLM_BASE_URL = "https://ckey.vn/v1";
    process.env.MODEL_ID = "deepseek-v4-flash";
    process.env.TRACK2_MODEL_PROFILE = "local";
    delete process.env.TRACK2_LLM_BASE_URL;
    delete process.env.TRACK2_MODEL_ID;

    assert.deepEqual(selectEvalModel("TRACK2"), {
        modelId: "LiquidAI/LFM2.5-2.6B",
        baseUrl: "http://127.0.0.1:1234/v1",
        location: "local",
    });
});

test("a track web-demo profile is atomic and takes pinned hosted defaults over shared local values", () => {
    process.env.MODEL_PROFILE = "local";
    process.env.LLM_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.MODEL_ID = "lfm-q4";
    process.env.OPENAI_API_KEY = "k";
    process.env.TRACK2_MODEL_PROFILE = "web-demo";
    delete process.env.TRACK2_LLM_BASE_URL;
    delete process.env.TRACK2_MODEL_ID;

    assert.deepEqual(selectEvalModel("TRACK2"), {
        modelId: "deepseek-v4-flash",
        baseUrl: "https://ckey.vn/v1",
        location: "hosted",
    });
});

test("evaluations reject unset and test profiles", () => {
    delete process.env.MODEL_PROFILE;
    delete process.env.TRACK2_MODEL_PROFILE;
    assert.throws(() => selectEvalModel("TRACK2"), /must explicitly set/i);

    process.env.MODEL_PROFILE = "test";
    assert.throws(() => selectEvalModel("TRACK2"), /must explicitly set/i);
});

test("incompatible profile endpoint pairs stop a run", () => {
    process.env.MODEL_PROFILE = "local";
    process.env.LLM_BASE_URL = "https://ckey.vn/v1";
    process.env.MODEL_ID = "deepseek-v4-flash";
    assert.throws(() => selectEvalModel("TRACK2"), /no recognised local/i);

    process.env.MODEL_PROFILE = "web-demo";
    process.env.OPENAI_API_KEY = "k";
    process.env.LLM_BASE_URL = "http://localhost:1234/v1";
    process.env.MODEL_ID = "LiquidAI/LFM2.5-2.6B";
    assert.throws(() => selectEvalModel("TRACK2"), /no recognised web-demo/i);
});

test("a stray gateway key cannot win provider selection in a measured run", () => {
    process.env.ANTHROPIC_API_KEY = "leftover";
    process.env.MODEL_PROFILE = "local";
    selectEvalModel("TRACK2");
    assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
});

test("a local run must say what it ran as and where", () => {
    delete process.env.EVAL_QUANTIZATION;
    delete process.env.EVAL_DEVICE;
    assert.throws(() => configurationBlock(LOCAL, FACTS), /EVAL_QUANTIZATION/);
    process.env.EVAL_QUANTIZATION = "Q4_K_M";
    assert.throws(() => configurationBlock(LOCAL, FACTS), /EVAL_DEVICE/);
    process.env.EVAL_DEVICE = "Pixel 8";
    const block = configurationBlock(LOCAL, FACTS);
    assert.equal(block.protocolVersion, PROTOCOL_VERSION);
    assert.equal(block.modelId, LOCAL.modelId);
    assert.equal(block.modelLocation, "local");
    assert.equal(block.device, "Pixel 8");
    assert.equal(block.evidenceOf, "model_quality");
    assert.match(String(block.commit), /^[0-9a-f]{40}$|^unknown$/);
});

test("a result with no stated limitations is refused", () => {
    process.env.EVAL_QUANTIZATION = "Q4_K_M";
    process.env.EVAL_DEVICE = "Pixel 8";
    assert.throws(() => configurationBlock(LOCAL, { ...FACTS, limitations: [] }), /limitations/i);
});

test("a speech run remains labelled as speech", () => {
    const block = configurationBlock(
        { modelId: "deepseek-v4-flash", baseUrl: "https://ckey.vn/v1", location: "hosted" },
        { ...FACTS, speech: { tts: "vieneu" } },
    );
    assert.equal(block.evidenceOf, "speech");
    assert.deepEqual(block.speech, { tts: "vieneu" });
    assert.equal(block.quantization, "none");
    assert.equal(block.device, "vendor infrastructure");
});
