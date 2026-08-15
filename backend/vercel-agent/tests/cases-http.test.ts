import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Server } from "node:http";

const dataDir = mkdtempSync(join(tmpdir(), "ke-c3-http-"));
const secret = "c".repeat(40); process.env.XYZ_AGENT_DATA_DIR = dataDir; process.env.SESSION_SECRET = secret; process.env.HOUSEHOLD_ID = "c3-http"; process.env.VERCEL = "1"; process.env.DEMO_MODE = "false";
const { default: app } = await import("../src/index.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
let server: Server; let base = "";
const token = (role: "elder" | "caregiver", household = "c3-http") => { const body = Buffer.from(JSON.stringify({ v: 1, sub: role, household_id: household, role, exp: Math.floor(Date.now() / 1000) + 120 })); return `${body.toString("base64url")}.${createHmac("sha256", secret).update(body).digest("base64url")}`; };
const call = (path: string, role: "elder" | "caregiver", init: RequestInit = {}, household?: string) => fetch(`${base}${path}`, { ...init, headers: { Authorization: `Bearer ${token(role, household)}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
before(async () => { await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", () => { const address = server.address(); base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`; resolve(); }); }); });
after(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); rmSync(dataDir, { recursive: true, force: true }); });

test("C3 case HTTP routes enforce replay, preconditions, exact trail, and removed routes", async () => {
    const absent = await call("/api/cases", "elder", { method: "POST", body: JSON.stringify({ utterance: "Cần giúp" }) }); assert.equal(absent.status, 428);
    const badKey = await call("/api/cases", "elder", { method: "POST", headers: { "Idempotency-Key": "short" }, body: JSON.stringify({ utterance: "Cần giúp" }) }); assert.equal(badKey.status, 400);
    const headers = { "Idempotency-Key": "http-c3-key-abcdefgh" }; const opened = await call("/api/cases", "elder", { method: "POST", headers, body: JSON.stringify({ utterance: "Cần giúp" }) }); assert.equal(opened.status, 201); const body = await opened.json() as { caseId: string; status: string; version: number }; assert.deepEqual(Object.keys(body).sort(), ["caseId", "status", "version"]); assert.equal(body.status, "collecting");
    const replay = await call("/api/cases", "elder", { method: "POST", headers, body: JSON.stringify({ utterance: "Cần giúp" }) }); assert.deepEqual(await replay.json(), body);
    const conflict = await call("/api/cases", "elder", { method: "POST", headers, body: JSON.stringify({ utterance: "Khác" }) }); assert.equal(conflict.status, 409);
    const detail = await call(`/api/cases/${body.caseId}`, "elder"); assert.equal(detail.status, 200); const timeline = await detail.json() as any; assert.deepEqual(Object.keys(timeline).sort(), ["case", "events"]); assert.deepEqual(Object.keys(timeline.case).sort(), ["case_id","case_type","created_at","demo_mode","goal_text","schema_version","status","step_count","terminal_reason","updated_at","version"]); assert.ok(timeline.events.every((event: any) => !("_id" in event || "household_id" in event || "idempotency_key_hash" in event || "request_digest" in event)));
    const listed = await call("/api/cases", "caregiver"); assert.equal(listed.status, 200); const listedBody = await listed.json() as any[]; assert.equal(listedBody.length, 1); assert.deepEqual(Object.keys(listedBody[0]).sort(), Object.keys(timeline.case).sort());
    const noMatch = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-abcdefgh" }, body: "{}" }); assert.equal(noMatch.status, 428);
    const noKey = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "If-Match": "0" }, body: "{}" }); assert.equal(noKey.status, 428);
    const cancelled = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-abcdefgh", "If-Match": "\"0\"" }, body: JSON.stringify({ reason: "Không cần nữa" }) }); assert.equal(cancelled.status, 200);
    const cancelReplay = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-abcdefgh", "If-Match": "0" }, body: JSON.stringify({ reason: "Không cần nữa" }) }); assert.equal(cancelReplay.status, 200);
    const changedCancel = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-abcdefgh", "If-Match": "0" }, body: JSON.stringify({ reason: "Một lý do khác" }) }); assert.equal(changedCancel.status, 409);
    const stale = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-other", "If-Match": "0" }, body: "{}" }); assert.equal(stale.status, 412);
    const illegalTerminal = await call(`/api/cases/${body.caseId}/cancel`, "elder", { method: "POST", headers: { "Idempotency-Key": "cancel-c3-key-fresh", "If-Match": "1" }, body: "{}" }); assert.equal(illegalTerminal.status, 409);
    for (const route of ["answer", "acknowledge", "complete"]) assert.equal((await call(`/api/cases/${body.caseId}/${route}`, "caregiver", { method: "POST", body: "{}" })).status, 428);
});

test("C3 HTTP deletion is caregiver-only and clears new plus legacy collections", async () => {
    assert.equal((await call("/api/cases", "elder", { method: "DELETE" })).status, 403);
    await withTrustedRequestContext({ householdId: "c3-http", role: "caregiver" }, async () => {
        const db = await getScopedDb();
        await db.collection("care_cases").insertOne({ case_id: "legacy-http-c3", status: "old" });
        await db.collection("agent_runs").insertOne({ run_id: "old-run" });
        await db.collection("agent_tasks").insertOne({ task_id: "old-task" });
        await db.collection("agent_events").insertOne({ event_id: "old-event" });
    });
    assert.equal((await call("/api/cases", "caregiver")).status, 409);
    assert.equal((await call("/api/cases/legacy-http-c3", "caregiver")).status, 410);
    const deleted = await call("/api/cases", "caregiver", { method: "DELETE" }); assert.equal(deleted.status, 200);
    const receipt = await deleted.json() as { deleted: Record<string, number> };
    assert.equal(receipt.deleted.legacy_cases, 1); assert.equal(receipt.deleted.legacy_runs, 1); assert.equal(receipt.deleted.legacy_tasks, 1); assert.equal(receipt.deleted.legacy_events, 1);
    assert.ok(receipt.deleted.new_cases >= 1); assert.ok(receipt.deleted.new_events >= 1);
    const empty = await call("/api/cases", "caregiver"); assert.deepEqual(await empty.json(), []);
});

test("C3 case routes keep household boundaries indistinguishable", async () => {
    const response = await call("/api/cases/no-such-case", "elder", {}, "other-household"); assert.equal(response.status, 401);
    assert.equal((await fetch(`${base}/api/cases`)).status, 401);
});
