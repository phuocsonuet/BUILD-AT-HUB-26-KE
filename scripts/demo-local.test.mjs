import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";

import {
    buildDemoEnvironment,
    generateDemoCredentials,
    isSafeTemporaryRoot,
} from "./demo-local.mjs";

test("local demo credentials are temporary, strong, and easy to identify", () => {
    const first = generateDemoCredentials();
    const second = generateDemoCredentials();

    assert.equal(first.email, "demo-caregiver@example.com");
    assert.ok(first.password.length >= 12);
    assert.ok(first.pairingCode.length >= 16);
    assert.ok(first.sessionSecret.length >= 64);
    assert.notEqual(first.password, second.password);
    assert.notEqual(first.pairingCode, second.pairingCode);
    assert.notEqual(first.sessionSecret, second.sessionSecret);
});

test("local demo environment is isolated and cannot inherit production storage", () => {
    const paths = {
        agentData: join("C:\\Temp", "buildhub-local-demo-test", "agent"),
        analyticsData: join("C:\\Temp", "buildhub-local-demo-test", "analytics"),
    };
    const credentials = {
        email: "demo-caregiver@example.com",
        password: "Demo-password-123!",
        pairingCode: "pairing-code-123456",
        sessionSecret: "s".repeat(64),
    };
    const env = buildDemoEnvironment({
        MONGODB_CONNECTION_STRING: "production",
        VERCEL: "1",
        OPENAI_API_KEY: "preserved",
    }, paths, credentials, "scrypt$salt$digest");

    assert.equal(env.DEMO_MODE, "true");
    assert.equal(env.COOKIE_SECURE, "false");
    assert.equal(env.PAIRING_REUSE_FOR_DEMO, "true");
    assert.equal(env.HOUSEHOLD_ID, "demo-household");
    assert.equal(env.MODEL_PROFILE, "local");
    assert.equal(env.LLM_BASE_URL, "");
    assert.equal(env.MODEL_ID, "");
    assert.equal(env.OPENAI_API_KEY, "preserved");
    assert.equal(env.MONGODB_CONNECTION_STRING, undefined);
    assert.equal(env.VERCEL, undefined);
    assert.equal(env.XYZ_AGENT_DATA_DIR, paths.agentData);
    assert.equal(env.XYZ_DATA_DIR, paths.analyticsData);
});

test("local demo model settings require an explicit override", () => {
    const env = buildDemoEnvironment({
        BUILDHUB_DEMO_MODEL_PROFILE: "web-demo",
        BUILDHUB_DEMO_LLM_BASE_URL: "https://example.test/v1",
        BUILDHUB_DEMO_MODEL_ID: "demo-model",
    }, {
        agentData: join("C:\\Temp", "buildhub-local-demo-test", "agent"),
        analyticsData: join("C:\\Temp", "buildhub-local-demo-test", "analytics"),
    }, {
        email: "demo-caregiver@example.com",
        password: "Demo-password-123!",
        pairingCode: "pairing-code-123456",
        sessionSecret: "s".repeat(64),
    }, "scrypt$salt$digest");

    assert.equal(env.MODEL_PROFILE, "web-demo");
    assert.equal(env.LLM_BASE_URL, "https://example.test/v1");
    assert.equal(env.MODEL_ID, "demo-model");
});

test("cleanup guard accepts only paths below the OS temporary directory", () => {
    assert.equal(isSafeTemporaryRoot(join(process.env.TEMP, "buildhub-local-demo-safe")), true);
    assert.equal(isSafeTemporaryRoot(process.cwd()), false);
});
