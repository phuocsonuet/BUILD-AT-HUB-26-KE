import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Server } from "node:http";

const SECRET = "a".repeat(40);
const HOUSEHOLD = "household-action-status";
const dataDir = mkdtempSync(join(tmpdir(), "ke-action-status-"));

process.env.SESSION_SECRET = SECRET;
process.env.HOUSEHOLD_ID = HOUSEHOLD;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.VERCEL = "1";
delete process.env.MONGODB_CONNECTION_STRING;

const { default: app } = await import("../src/index.js");
const { getDb } = await import("../src/db.js");
const { logAction, withRequestContext } = await import("../src/safety.js");

let server: Server;
let baseUrl = "";

function session(role: "elder" | "caregiver"): string {
    const body = Buffer.from(JSON.stringify({
        v: 1,
        sub: role === "elder" ? "ba-lan" : "caregiver@example.com",
        household_id: HOUSEHOLD,
        role,
        exp: Math.floor(Date.now() / 1000) + 300,
    }));
    return `${body.toString("base64url")}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}

async function statusRequest(actionId: string, role?: "elder" | "caregiver") {
    return fetch(`${baseUrl}/api/actions/${encodeURIComponent(actionId)}/status`, {
        headers: role ? { Authorization: `Bearer ${session(role)}` } : {},
    });
}

async function actionLogRequest(role: "elder" | "caregiver") {
    return fetch(`${baseUrl}/api/action-log?limit=20`, {
        headers: { Authorization: `Bearer ${session(role)}` },
    });
}

before(async () => {
    await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
    await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
    });
    rmSync(dataDir, { recursive: true, force: true });
});

test("action status is authenticated, household-scoped, minimal, and terminal-monotonic", async () => {
    const db = await getDb();
    const log = db.collection("action_log");

    const unauthenticated = await statusRequest("AUTH01");
    assert.equal(unauthenticated.status, 401);

    await log.insertOne({
        actionId: "PEND01",
        household_id: HOUSEHOLD,
        state: "pending_caregiver",
        createdAt: "2026-07-30T01:00:00.000Z",
        proposedAction: { medication: "must-not-leak" },
        userRequest: "private transcript",
        toolName: "addMedication",
    });
    const pending = await statusRequest("PEND01", "elder");
    assert.equal(pending.status, 200);
    assert.deepEqual(await pending.json(), { actionId: "PEND01", state: "pending_caregiver" });

    await log.insertOne({
        actionId: "PEND01",
        household_id: HOUSEHOLD,
        state: "completed",
        createdAt: "2026-07-30T01:02:00.000Z",
        resolvedAt: "2026-07-30T01:02:00.000Z",
        result: { receipt: "safe-result" },
        proposedAction: { medication: "still-must-not-leak" },
        confirmedBy: "caregiver",
    });
    // Even a later intermediate row must not regress a completed action.
    await log.insertOne({
        actionId: "PEND01",
        household_id: HOUSEHOLD,
        state: "executing",
        createdAt: "2026-07-30T01:03:00.000Z",
        error: "must-not-leak",
    });
    const completed = await statusRequest("PEND01", "elder");
    assert.equal(completed.status, 200);
    assert.deepEqual(await completed.json(), {
        actionId: "PEND01",
        state: "completed",
        result: { receipt: "safe-result" },
    });

    await log.insertOne({
        actionId: "CLINIC1",
        household_id: HOUSEHOLD,
        state: "completed",
        toolName: "bookAppointment",
        createdAt: "2026-07-30T01:10:00.000Z",
        result: {
            bookingIsManual: true,
            booked: false,
            message: "A family caregiver must contact the clinic directly; no appointment has been arranged.",
            actions: [
                { provider: "clinic", name: "Clinic", kind: "open_app", url: "https://clinic.example/contact", audience: "caregiver" },
                { provider: "call", name: "Clinic", kind: "phone", url: "tel:0123 456 789", audience: "caregiver" },
                { provider: "unsafe", name: "Unsafe", kind: "open_app", url: "javascript:alert(1)", audience: "caregiver" },
                { provider: "general", name: "General", kind: "open_app", url: "https://help.example", audience: "both" },
            ],
        },
    });
    const elderClinic = await statusRequest("CLINIC1", "elder");
    assert.equal(elderClinic.status, 200);
    const elderClinicBody = await elderClinic.json() as { result: { actions: Array<{ provider: string }> } };
    assert.deepEqual(elderClinicBody.result.actions.map((action) => action.provider), ["general"], "caregiver clinic links never reach elder status");

    const caregiverClinic = await statusRequest("CLINIC1", "caregiver");
    assert.equal(caregiverClinic.status, 200);
    const caregiverClinicBody = await caregiverClinic.json() as { result: { actions: Array<{ provider: string }> } };
    assert.deepEqual(caregiverClinicBody.result.actions.map((action) => action.provider), ["clinic", "call", "general"], "valid handoff result is retained for the caregiver");

    const refreshedLog = await actionLogRequest("caregiver");
    assert.equal(refreshedLog.status, 200);
    const refreshedEntry = (await refreshedLog.json() as Array<{ actionId: string; result?: { actions?: Array<{ provider: string }> } }>)
        .find((entry) => entry.actionId === "CLINIC1");
    assert.deepEqual(refreshedEntry?.result?.actions?.map((action) => action.provider), ["clinic", "call", "general"], "the caregiver audit refresh retains safe completion handoffs");

    await log.insertOne({
        actionId: "STOP01",
        household_id: HOUSEHOLD,
        state: "pending_elder",
        createdAt: "2026-07-30T02:00:00.000Z",
    });
    await log.insertOne({
        actionId: "STOP01",
        household_id: HOUSEHOLD,
        state: "declined",
        createdAt: "2026-07-30T02:01:00.000Z",
    });
    const cancelled = await statusRequest("STOP01", "caregiver");
    assert.equal(cancelled.status, 200);
    assert.deepEqual(await cancelled.json(), { actionId: "STOP01", state: "cancelled" });

    await log.insertOne({
        actionId: "TERM01",
        household_id: HOUSEHOLD,
        state: "completed",
        createdAt: "2026-07-30T02:10:00.000Z",
        result: { obsolete: true },
    });
    await log.insertOne({
        actionId: "TERM01",
        household_id: HOUSEHOLD,
        state: "declined",
        createdAt: "2026-07-30T02:11:00.000Z",
    });
    await log.insertOne({
        actionId: "TERM01",
        household_id: HOUSEHOLD,
        state: "approved",
        createdAt: "2026-07-30T02:12:00.000Z",
    });
    const newestTerminal = await statusRequest("TERM01", "elder");
    assert.equal(newestTerminal.status, 200);
    assert.deepEqual(await newestTerminal.json(), { actionId: "TERM01", state: "cancelled" });

    await log.insertOne({
        actionId: "OTHER1",
        household_id: "another-household",
        state: "completed",
        createdAt: "2026-07-30T03:00:00.000Z",
        result: { secret: "other household" },
    });
    const crossHousehold = await statusRequest("OTHER1", "elder");
    const genuinelyMissing = await statusRequest("MISS01", "elder");
    assert.equal(crossHousehold.status, 404);
    assert.equal(genuinelyMissing.status, 404);
    assert.deepEqual(await crossHousehold.json(), await genuinelyMissing.json());

    const invalid = await statusRequest("bad", "elder");
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), { error: "Invalid action id." });

    const elderAuditAttempt = await fetch(`${baseUrl}/api/action-log`, {
        headers: { Authorization: `Bearer ${session("elder")}` },
    });
    assert.equal(elderAuditAttempt.status, 403, "caregiver audit log must remain caregiver-only");
});

test("action log never persists speech text and projects legacy rows through an allowlist", async () => {
    const db = await getDb();
    const log = db.collection("action_log");
    const safeAction = {
        provider: "clinic",
        name: "Clinic",
        kind: "phone",
        url: "tel:0123456789",
        audience: "caregiver",
    } as const;

    await withRequestContext(
        "Tôi muốn gửi lời nhắn riêng tư cho con gái.",
        () => logAction({
            actionId: "PRIVATE1",
            toolName: "sendEmail",
            risk: "medium",
            state: "pending_elder",
            confirmedBy: null,
            result: { actions: [safeAction], private_result: "must not persist" },
        }),
        {
            householdId: HOUSEHOLD,
            role: "elder",
            transcriptEvidence: {
                rawTranscript: "Tôi muốn gửi lời nhắn riêng tư cho con gái.",
                effectiveTranscript: "Tôi muốn gửi lời nhắn riêng tư cho con gái.",
                protectedSpanChanges: [],
                explicitlyConfirmed: true,
            },
        },
    );

    const persisted = await log.findOne({ actionId: "PRIVATE1" }) as Record<string, unknown>;
    assert.ok(persisted, "the minimum audit record should still be retained");
    for (const sensitiveField of ["userRequest", "rawTranscript", "repairedTranscript", "proposedAction", "error"]) {
        assert.equal(sensitiveField in persisted, false, `${sensitiveField} must not be persisted`);
    }
    assert.deepEqual(persisted.result, { actions: [safeAction] }, "only a vetted handoff action may remain in an audit result");

    await log.insertOne({
        actionId: "LEGACY1",
        household_id: HOUSEHOLD,
        toolName: "sendEmail",
        risk: "medium",
        state: "failed",
        confirmedBy: null,
        demoMode: false,
        createdAt: "2026-08-03T02:00:00.000Z",
        userRequest: "legacy private request",
        rawTranscript: "legacy raw transcript",
        repairedTranscript: "legacy repaired transcript",
        proposedAction: { recipient: "private@example.com" },
        error: "provider rejected private@example.com",
        household_secret: "must not return",
        result: { actions: [safeAction], private_result: "must not return" },
    });

    const response = await actionLogRequest("caregiver");
    assert.equal(response.status, 200);
    const entries = await response.json() as Array<Record<string, unknown>>;
    const legacy = entries.find((entry) => entry.actionId === "LEGACY1");
    assert.deepEqual(legacy, {
        actionId: "LEGACY1",
        toolName: "sendEmail",
        risk: "medium",
        state: "failed",
        confirmedBy: null,
        demoMode: false,
        createdAt: "2026-08-03T02:00:00.000Z",
        result: { actions: [safeAction] },
    }, "legacy rows must be returned only through the caregiver audit allowlist");
});
