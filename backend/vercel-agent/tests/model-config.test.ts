/** Explicit model profiles are the endpoint trust boundary (DEC-025 amendment). */

import assert from "node:assert/strict";
import { test } from "node:test";

const {
    CKEY_BASE_URL,
    CKEY_MODEL_ID,
    LOCAL_API_KEY_PLACEHOLDER,
    LOCAL_BASE_URL,
    LOCAL_MODEL_ID,
    createModelForEnv,
    modelConfiguration,
    modelAbortSignal,
    probeModelInference,
    probeModelReachability,
    resolveModel,
    resolveModelProfile,
} = await import("../src/agent.js");

test("unset runtime profile selects deterministic local LFM defaults", () => {
    assert.equal(resolveModelProfile({}), "local");
    assert.deepEqual(resolveModel({}), {
        modelId: LOCAL_MODEL_ID,
        baseUrl: LOCAL_BASE_URL,
        location: "local",
    });
});

test("web-demo is explicit, pinned, and requires a key", () => {
    const hosted = { MODEL_PROFILE: "web-demo", OPENAI_API_KEY: "k" };
    assert.deepEqual(resolveModel(hosted), {
        modelId: CKEY_MODEL_ID,
        baseUrl: CKEY_BASE_URL,
        location: "hosted",
    });
    assert.equal(resolveModel({ ...hosted, LLM_BASE_URL: "https://api.example.com/v1" }), null);
    assert.equal(resolveModel({ ...hosted, MODEL_ID: "something-else" }), null);
    assert.equal(resolveModel({ MODEL_PROFILE: "web-demo" }), null);
});

test("unknown and explicitly blank profiles fail closed", () => {
    assert.equal(resolveModelProfile({ MODEL_PROFILE: "" }), null);
    assert.equal(resolveModelProfile({ MODEL_PROFILE: "  " }), null);
    assert.equal(resolveModelProfile({ MODEL_PROFILE: "hosted" }), null);
    assert.equal(resolveModel({ MODEL_PROFILE: "hosted", LLM_BASE_URL: CKEY_BASE_URL, MODEL_ID: CKEY_MODEL_ID, OPENAI_API_KEY: "k" }), null);
});

test("local allows only loopback and never infers a stale hosted choice", () => {
    assert.deepEqual(
        resolveModel({ MODEL_PROFILE: "local", LLM_BASE_URL: "http://localhost:8080/v1", MODEL_ID: "lfm-q4" }),
        { modelId: "lfm-q4", baseUrl: "http://localhost:8080/v1", location: "local" },
    );
    assert.equal(resolveModel({ LLM_BASE_URL: CKEY_BASE_URL, MODEL_ID: CKEY_MODEL_ID, OPENAI_API_KEY: "stale" }), null);
    assert.equal(resolveModel({ MODEL_PROFILE: "local", LLM_BASE_URL: "https://api.example.com/v1", MODEL_ID: LOCAL_MODEL_ID }), null);
});

test("local construction suppresses any hosted secret", () => {
    let options: { apiKey: string; baseURL: string } | undefined;
    const factory = (input: { apiKey: string; baseURL: string }) => {
        options = input;
        return ((_modelId: string) => ({}) as never);
    };
    createModelForEnv({ MODEL_PROFILE: "local", OPENAI_API_KEY: "hosted-secret" }, factory as never);
    assert.deepEqual(options, { apiKey: LOCAL_API_KEY_PLACEHOLDER, baseURL: LOCAL_BASE_URL });
});

test("test profile stops before any provider factory construction", () => {
    let calls = 0;
    const factory = () => {
        calls += 1;
        throw new Error("factory must not run");
    };
    assert.throws(() => createModelForEnv({ MODEL_PROFILE: "test" }, factory as never), /blocks LLM provider construction/i);
    assert.equal(calls, 0);
    assert.deepEqual(modelConfiguration({ MODEL_PROFILE: "test" }), { profile: "test", configured: false });
});

test("reachability probes only valid real profiles and uses profile credentials", async () => {
    let calls = 0;
    let authorization = "";
    const fetchStub = async (url: string | URL | Request, init?: RequestInit) => {
        calls += 1;
        assert.match(String(url), /\/v1\/models$/);
        authorization = new Headers(init?.headers).get("Authorization") ?? "";
        return new Response("{}", { status: 200 });
    };
    assert.equal(await probeModelReachability({ MODEL_PROFILE: "local", OPENAI_API_KEY: "do-not-send" }, fetchStub), true);
    assert.equal(authorization, `Bearer ${LOCAL_API_KEY_PLACEHOLDER}`);
    assert.equal(await probeModelReachability({ MODEL_PROFILE: "web-demo", OPENAI_API_KEY: "real-key" }, fetchStub), true);
    assert.equal(authorization, "Bearer real-key");
    assert.equal(await probeModelReachability({ MODEL_PROFILE: "test" }, fetchStub), false);
    assert.equal(await probeModelReachability({ MODEL_PROFILE: "bad" }, fetchStub), false);
    assert.equal(calls, 2, "test and invalid configurations must not fetch");
});

test("an unreachable valid endpoint is degraded", async () => {
    const fetchStub = async () => new Response("down", { status: 503 });
    assert.equal(await probeModelReachability({ MODEL_PROFILE: "local" }, fetchStub), false);
});

test("inference health posts a bounded completion using profile credentials", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const fetchStub = async (url: string | URL | Request, init?: RequestInit) => {
        requestUrl = String(url);
        requestInit = init;
        return new Response(JSON.stringify({ choices: [{ message: { content: "OK" } }] }), { status: 200 });
    };

    assert.equal(await probeModelInference({ MODEL_PROFILE: "local" }, fetchStub), true);
    assert.match(requestUrl, /\/v1\/chat\/completions$/);
    assert.equal(requestInit?.method, "POST");
    assert.equal(new Headers(requestInit?.headers).get("Authorization"), `Bearer ${LOCAL_API_KEY_PLACEHOLDER}`);
    assert.equal(JSON.parse(String(requestInit?.body)).model, LOCAL_MODEL_ID);
    assert.ok(requestInit?.signal, "health inference must be abortable");
});

test("model calls always receive a finite bounded deadline", () => {
    assert.equal(modelAbortSignal({ MODEL_TIMEOUT_MS: "250" }).aborted, false);
    assert.equal(modelAbortSignal({ MODEL_TIMEOUT_MS: "0" }).aborted, false);
    assert.equal(modelAbortSignal({ MODEL_TIMEOUT_MS: "999999" }).aborted, false);
});
