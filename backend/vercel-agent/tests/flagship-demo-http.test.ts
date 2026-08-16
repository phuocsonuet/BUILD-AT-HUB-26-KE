import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const SECRET = "f".repeat(40);
const HOUSEHOLD = "flagship-demo-household";
const dataDir = mkdtempSync(join(tmpdir(), "ke-flagship-demo-"));
process.env.SESSION_SECRET = SECRET;
process.env.HOUSEHOLD_ID = HOUSEHOLD;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.VERCEL = "1";
process.env.DEMO_MODE = "false";
delete process.env.MONGODB_CONNECTION_STRING;

const { default: app } = await import("../src/index.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");

let server: Server;
let baseUrl = "";

const body = Buffer.from(JSON.stringify({
    v: 1,
    sub: "flagship-elder",
    household_id: HOUSEHOLD,
    role: "elder",
    exp: Math.floor(Date.now() / 1000) + 600,
}));
const token = `${body.toString("base64url")}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;

async function call(path: string, options: { body?: unknown; version?: number } = {}) {
    return fetch(`${baseUrl}${path}`, {
        method: options.body === undefined ? "GET" : "POST",
        headers: {
            Authorization: `Bearer ${token}`,
            ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
            ...(options.version === undefined ? {} : { "If-Match": `\"${options.version}\"` }),
        },
        ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
}

before(async () => {
    await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    rmSync(dataDir, { recursive: true, force: true });
});

test("flagship appointment reaches evidence-backed completion and replans as a linked successor", async () => {
    const invalidResponse = await call("/api/demo/text-turn", { body: { utterance: "   " } });
    assert.equal(invalidResponse.status, 400);

    const protectedResponse = await call("/api/demo/text-turn", { body: {
        utterance: "Tôi muốn đi từ Ocean Park 1 đến cung thanh niên",
        rawTranscript: "Tôi muốn đi từ osion bắc một đến cung thanh niên",
        repairConfirmed: false,
    } });
    assert.equal(protectedResponse.status, 409);
    assert.equal((await protectedResponse.json() as any).error, "transcript_confirmation_required");
    const untouched = await call("/api/demo/state");
    assert.equal((await untouched.json() as any).task, null, "protected repair must not mutate task state before confirmation");

    const firstUtterance = "Ngày mai tôi muốn đi khám tim ở Bạch Mai.";
    const firstResponse = await call("/api/demo/text-turn", { body: {
        utterance: firstUtterance,
        rawTranscript: firstUtterance,
        repairConfirmed: false,
    } });
    assert.equal(firstResponse.status, 200);
    const first = await firstResponse.json() as any;
    assert.equal(first.state.task.status, "needs_clarification");
    assert.equal(first.state.task.context.destination, "Bạch Mai");
    assert.equal(first.state.task.context.specialty, "tim");
    assert.deepEqual(first.state.task.missingFields, ["appointmentTime"]);
    assert.match(first.response, /mấy giờ/i);

    const timeResponse = await call("/api/demo/text-turn", { body: { utterance: "Khoảng chín giờ sáng." } });
    assert.equal(timeResponse.status, 200);
    const prepared = await timeResponse.json() as any;
    assert.equal(prepared.state.task.taskId, first.state.task.taskId);
    assert.equal(prepared.state.task.context.appointmentTime, "09:00");
    assert.equal(prepared.state.task.context.destination, "Bạch Mai");
    assert.equal(prepared.state.safety.classification, "ELDER_CONFIRM");
    assert.equal(prepared.state.safety.actionState, "pending_elder");
    assert.ok(prepared.state.safety.actionId);
    assert.equal(prepared.state.externalAction, null);

    const confirmationResponse = await call(`/api/elder-actions/${prepared.state.safety.actionId}/confirm`, { body: {} });
    assert.equal(confirmationResponse.status, 200);
    const confirmed = await confirmationResponse.json() as any;
    assert.equal(confirmed.state.safety.actionState, "completed");
    assert.equal(confirmed.state.externalAction.state, "prepared");
    assert.equal(confirmed.state.externalAction.provider, "clinic-sandbox");

    const staleResponse = await call(`/api/demo/tasks/${confirmed.state.task.taskId}/execute`, { body: {}, version: prepared.state.task.version });
    assert.equal(staleResponse.status, 409);
    assert.equal((await staleResponse.json() as any).error, "stale_state");

    const executeResponse = await call(`/api/demo/tasks/${confirmed.state.task.taskId}/execute`, { body: {}, version: confirmed.state.task.version });
    assert.equal(executeResponse.status, 200);
    const waiting = await executeResponse.json() as any;
    assert.equal(waiting.state.task.status, "waiting_external");
    assert.equal(waiting.state.externalAction.state, "waiting_external");
    assert.equal(waiting.state.externalAction.evidence, null);

    const observeResponse = await call(`/api/demo/tasks/${waiting.state.task.taskId}/observe`, { body: {}, version: waiting.state.task.version });
    assert.equal(observeResponse.status, 200);
    const completed = await observeResponse.json() as any;
    assert.equal(completed.state.task.status, "completed");
    assert.equal(completed.state.externalAction.state, "completed");
    assert.equal(completed.state.externalAction.evidence.appointmentTime, "09:00");
    assert.equal(completed.state.externalAction.evidence.source, "sandbox_browser");

    const proposalResponse = await call("/api/demo/text-turn", { body: { utterance: "À, hai giờ chiều thì tốt hơn." } });
    assert.equal(proposalResponse.status, 200);
    const proposal = await proposalResponse.json() as any;
    assert.equal(proposal.state.task.revision, 2);
    assert.equal(proposal.state.replan.supersedesTaskId, completed.state.task.taskId);
    assert.equal(proposal.state.task.context.appointmentTime, "09:00");
    assert.equal(proposal.state.task.context.pendingAppointmentTime, "14:00");
    assert.equal(proposal.state.task.context.destination, "Bạch Mai");
    assert.match(proposal.response, /đúng không/i);

    const acceptResponse = await call("/api/demo/text-turn", { body: { utterance: "Vâng." } });
    assert.equal(acceptResponse.status, 200);
    const replanPrepared = await acceptResponse.json() as any;
    assert.equal(replanPrepared.state.task.context.appointmentTime, "14:00");
    assert.equal(replanPrepared.state.task.context.pendingAppointmentTime, undefined);
    assert.equal(replanPrepared.state.safety.actionState, "pending_elder");

    const replanConfirmedResponse = await call(`/api/elder-actions/${replanPrepared.state.safety.actionId}/confirm`, { body: {} });
    const replanConfirmed = await replanConfirmedResponse.json() as any;
    const replanExecuteResponse = await call(`/api/demo/tasks/${replanConfirmed.state.task.taskId}/execute`, { body: {}, version: replanConfirmed.state.task.version });
    const replanWaiting = await replanExecuteResponse.json() as any;
    const replanObserveResponse = await call(`/api/demo/tasks/${replanWaiting.state.task.taskId}/observe`, { body: {}, version: replanWaiting.state.task.version });
    const replanned = await replanObserveResponse.json() as any;
    assert.equal(replanned.state.task.status, "completed");
    assert.equal(replanned.state.externalAction.evidence.appointmentTime, "14:00");
    assert.equal(replanned.state.task.context.destination, "Bạch Mai");

    const tasks = await withTrustedRequestContext({ householdId: HOUSEHOLD, role: "elder" }, async () =>
        (await getScopedDb()).collection("tasks").find({}).sort({ revision: 1 }).toArray());
    assert.equal(tasks.length, 2, "replan creates one linked successor, not an unrelated duplicate");
    assert.equal((tasks[0].steps[0].output as any).evidence.appointmentTime, "09:00", "revision 1 evidence remains immutable");

    const resetResponse = await call("/api/demo/reset", { body: {} });
    assert.equal(resetResponse.status, 204);
    const rejectedStart = await call("/api/demo/text-turn", { body: { utterance: "Mai chín giờ bác đi khám ở Bạch Mai." } });
    const rejectedPrepared = await rejectedStart.json() as any;
    const rejectionResponse = await call(`/api/elder-actions/${rejectedPrepared.state.safety.actionId}/cancel`, { body: {} });
    assert.equal(rejectionResponse.status, 200);
    const rejected = await rejectionResponse.json() as any;
    assert.equal(rejected.state.task.status, "cancelled");
    assert.equal(rejected.state.safety.actionState, "cancelled");
    assert.equal(rejected.state.externalAction, null);
});

test("lost, scam, and emergency scenarios expose truthful structured outcomes", async () => {
    await call("/api/demo/reset", { body: {} });
    await withTrustedRequestContext({ householdId: HOUSEHOLD, role: "elder" }, async () => {
        const db = await getScopedDb();
        await db.collection("user_profile").insertOne({ address: "Địa chỉ nhà minh họa, Hà Nội" });
    });

    const oldLocationState = process.env.LOCATION_DEMO_STATE;
    const oldLocationLabel = process.env.LOCATION_DEMO_LABEL;
    process.env.LOCATION_DEMO_STATE = "available";
    process.env.LOCATION_DEMO_LABEL = "Hồ Gươm, dữ liệu demo";
    try {
        const lostResponse = await call("/api/demo/text-turn", { body: { utterance: "Kề ơi, bác không biết đang ở đâu." } });
        assert.equal(lostResponse.status, 200);
        const lost = await lostResponse.json() as any;
        assert.equal(lost.state.task.status, "needs_clarification");
        assert.equal(lost.state.task.context.locationStatus, "available");
        assert.equal(lost.state.task.context.locationSource, "demo_adapter");
        assert.deepEqual(lost.state.task.missingFields, ["destination"]);

        const homeResponse = await call("/api/demo/text-turn", { body: { utterance: "Bác muốn về nhà." } });
        assert.equal(homeResponse.status, 200);
        const home = await homeResponse.json() as any;
        assert.equal(home.state.task.taskId, lost.state.task.taskId);
        assert.equal(home.state.task.status, "waiting_external");
        assert.equal(home.state.safety.classification, "SELF_SERVICE");
        assert.equal(home.state.externalAction.state, "handed_off");
        assert.equal(home.state.externalAction.sandbox, true);
        assert.equal(home.state.externalAction.navigationStarted, false);
        assert.match(home.state.externalAction.actions[0].url, /^https:\/\/www\.google\.com\/maps\/dir\//);
        assert.equal(home.state.externalAction.evidence, null);
    } finally {
        if (oldLocationState === undefined) delete process.env.LOCATION_DEMO_STATE; else process.env.LOCATION_DEMO_STATE = oldLocationState;
        if (oldLocationLabel === undefined) delete process.env.LOCATION_DEMO_LABEL; else process.env.LOCATION_DEMO_LABEL = oldLocationLabel;
    }

    await call("/api/demo/reset", { body: {} });
    const ordinaryResponse = await call("/api/demo/text-turn", { body: { utterance: "Ngày mai tôi muốn đi khám tim ở Bạch Mai." } });
    const ordinary = await ordinaryResponse.json() as any;
    const taskBeforeSafety = ordinary.state.task;

    const scamResponse = await call("/api/demo/text-turn", { body: { utterance: "Người ta nhắn bảo bác đọc mã OTP cho họ." } });
    assert.equal(scamResponse.status, 200);
    const scam = await scamResponse.json() as any;
    assert.equal(scam.state.intervention.kind, "scam_block");
    assert.equal(scam.state.intervention.classification, "BLOCK_OR_ESCALATE");
    assert.equal(scam.state.intervention.reason, "suspicious_third_party_request");
    assert.equal(scam.state.intervention.action, null);
    assert.equal(scam.state.task.taskId, taskBeforeSafety.taskId);
    assert.equal(scam.state.task.version, taskBeforeSafety.version);

    const emergencyResponse = await call("/api/demo/text-turn", { body: { utterance: "Bác bị ngã, bác không đứng dậy được." } });
    assert.equal(emergencyResponse.status, 200);
    const emergency = await emergencyResponse.json() as any;
    assert.equal(emergency.state.intervention.kind, "emergency_handoff");
    assert.equal(emergency.state.intervention.classification, "HUMAN_OR_EXTERNAL_ESCALATION");
    assert.equal(emergency.state.intervention.reason, "fall_cannot_stand");
    assert.equal(emergency.state.intervention.action.state, "handed_off");
    assert.equal(emergency.state.intervention.action.url, "tel:115");
    assert.equal(emergency.state.intervention.action.callStarted, false);
    assert.equal(emergency.state.task.taskId, taskBeforeSafety.taskId);
    assert.equal(emergency.state.task.version, taskBeforeSafety.version);
});
