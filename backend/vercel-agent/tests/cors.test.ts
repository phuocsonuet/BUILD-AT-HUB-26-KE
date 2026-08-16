/**
 * A rejected origin must be refused by omitting the CORS headers, not by
 * throwing — a throw in the origin callback answers the preflight with 500,
 * which reads as an outage rather than a misconfigured allow-list.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Server } from "node:http";

const ALLOWED = "https://ke-elder-care-web.vercel.app";
const dataDir = mkdtempSync(join(tmpdir(), "ke-cors-"));

process.env.ALLOWED_ORIGINS = `${ALLOWED},http://localhost:3002`;
process.env.SESSION_SECRET = "a".repeat(40);
process.env.HOUSEHOLD_ID = "household-cors";
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.VERCEL = "1";
delete process.env.MONGODB_CONNECTION_STRING;

const { default: app } = await import("../src/index.js");

let server: Server;
let baseUrl = "";

before(async () => {
    await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", () => {
            const address = server.address();
            baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
            resolve();
        });
    });
});

after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
});

function preflight(origin: string, requestedHeaders?: string) {
    return fetch(`${baseUrl}/api/health`, {
        method: "OPTIONS",
        headers: { Origin: origin, "Access-Control-Request-Method": "GET", ...(requestedHeaders ? { "Access-Control-Request-Headers": requestedHeaders } : {}) },
    });
}

test("a configured origin is allowed with credentials", async () => {
    const res = await preflight(ALLOWED);
    assert.equal(res.headers.get("access-control-allow-origin"), ALLOWED);
    assert.equal(res.headers.get("access-control-allow-credentials"), "true");
});

test("an unknown origin is refused without a server error", async () => {
    const res = await preflight("https://attacker.example");
    assert.ok(res.status < 500, `expected a non-5xx preflight, got ${res.status}`);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("C3 mutation preflight permits idempotency and version headers", async () => {
    const res = await preflight(ALLOWED, "Idempotency-Key, If-Match");
    const allowed = res.headers.get("access-control-allow-headers")?.toLowerCase() ?? "";
    assert.match(allowed, /idempotency-key/); assert.match(allowed, /if-match/);
});

test("health distinguishes a selected test profile from a reachable model", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json() as {
        status: string;
        checks: { configuration: boolean; llm: boolean; storage: boolean };
        configurationIssues: string[];
        llm: { profile: string; configured: boolean };
    };
    assert.equal(res.status, 503);
    assert.equal(body.status, "degraded");
    assert.equal(body.checks.llm, false);
    assert.equal(body.checks.configuration, false);
    assert.equal(body.checks.storage, false);
    assert.ok(body.configurationIssues.includes("vercel_requires_mongodb"));
    assert.ok(body.configurationIssues.includes("vercel_requires_https_analytics_url"));
    assert.ok(body.configurationIssues.includes("invalid_allowed_origins"));
    assert.deepEqual(body.llm, { profile: "test", configured: false });
});
