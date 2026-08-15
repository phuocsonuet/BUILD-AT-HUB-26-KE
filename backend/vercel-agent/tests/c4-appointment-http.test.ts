import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import type { Server } from "node:http";

const dataDir = mkdtempSync(join(tmpdir(), "ke-c4-http-"));
const secret = "d".repeat(40);
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.SESSION_SECRET = secret;
process.env.HOUSEHOLD_ID = "c4-http";
process.env.VERCEL = "1";
process.env.DEMO_MODE = "false";
const { default: app } = await import("../src/index.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { transitionCase, getCareCase } = await import("../src/agents/store.js");

let server: Server;
let base = "";
const token = (role: "elder" | "caregiver", household = "c4-http") => {
    const body = Buffer.from(JSON.stringify({ v: 1, sub: role, household_id: household, role, exp: Math.floor(Date.now() / 1000) + 120 }));
    return `${body.toString("base64url")}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};
const call = (path: string, role: "elder" | "caregiver", init: RequestInit = {}, household?: string) => fetch(`${base}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token(role, household)}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
});
const key = (name: string) => `c4-${name}-abcdefgh`;
const mutation = (path: string, role: "elder" | "caregiver", version: number, name: string, body: unknown = {}, household?: string) => call(path, role, {
    method: "POST", headers: { "Idempotency-Key": key(name), "If-Match": `"${version}"` }, body: JSON.stringify(body),
}, household);
async function open(name: string) {
    const response = await call("/api/cases", "elder", { method: "POST", headers: { "Idempotency-Key": key(`open-${name}`) }, body: JSON.stringify({ utterance: `Need clinic support ${name}` }) });
    assert.equal(response.status, 201);
    return await response.json() as { caseId: string; version: number };
}

before(async () => {
    await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", () => {
            const address = server.address();
            base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
            resolve();
        });
    });
});
after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
});

test("C4 appointment path records only family coordination, never a booking", async () => {
    process.env.CLINIC_CONTACT_APP_URL = "https://clinic.example/contact";
    process.env.CLINIC_CONTACT_PHONE = "0123 456 789";
    const created = await open("happy");

    const advanced = await mutation(`/api/cases/${created.caseId}/advance`, "elder", 0, "advance");
    assert.equal(advanced.status, 200);
    const advanceBody = await advanced.json() as any;
    assert.equal(advanceBody.case.status, "awaiting_caregiver");
    assert.deepEqual(advanceBody.events.map((event: any) => event.to_status), ["collecting", "awaiting_caregiver"]);
    assert.equal(advanceBody.result.booked, false);
    assert.match(advanceBody.result.coordination, /no clinic was contacted or booked/i);

    const elderApproval = await mutation(`/api/cases/${created.caseId}/answer`, "elder", 1, "elder-approval", { kind: "approval", decision: "approve" });
    assert.equal(elderApproval.status, 403);
    const approval = await mutation(`/api/cases/${created.caseId}/answer`, "caregiver", 1, "approval", { kind: "approval", decision: "approve" });
    assert.equal(approval.status, 200);
    assert.equal((await approval.json() as any).case.status, "ready_to_handoff");

    const elderAcknowledge = await mutation(`/api/cases/${created.caseId}/acknowledge`, "elder", 2, "elder-ack");
    assert.equal(elderAcknowledge.status, 403);

    const acknowledged = await mutation(`/api/cases/${created.caseId}/acknowledge`, "caregiver", 2, "ack");
    assert.equal(acknowledged.status, 200);
    const acknowledgeBody = await acknowledged.json() as any;
    assert.equal(acknowledgeBody.case.status, "awaiting_external");
    assert.equal(acknowledgeBody.result.bookingIsManual, true);
    assert.equal(acknowledgeBody.result.booked, false);
    assert.equal(acknowledgeBody.result.clinicContacted, false);
    assert.equal(acknowledgeBody.result.appointmentConfirmed, false);
    assert.deepEqual(acknowledgeBody.result.actions.map((action: any) => action.url), ["https://clinic.example/contact", "tel:0123 456 789"]);
    assert.deepEqual(acknowledgeBody.events.map((event: any) => [event.actor, event.provenance, event.reason, event.to_status]), [
        ["system", "system", "created", "collecting"],
        ["coordinator", "system", "caregiver_review_needed", "awaiting_caregiver"],
        ["caregiver", "caregiver", "caregiver_approved", "ready_to_handoff"],
        ["handoff_executor", "system", "handoff_receipt", "awaiting_external"],
    ]);
    assert.equal(acknowledgeBody.events.at(-1).payload.receipt, "manual_clinic_contact");

    const elderDetail = await call(`/api/cases/${created.caseId}`, "elder");
    assert.equal(elderDetail.status, 200);
    assert.doesNotMatch(JSON.stringify(await elderDetail.json()), /clinic\.example|tel:/);
    const completed = await mutation(`/api/cases/${created.caseId}/complete`, "caregiver", 3, "complete", { externalEvidence: "Caregiver recorded the external follow-up." });
    assert.equal(completed.status, 200);
    const completeBody = await completed.json() as any;
    assert.equal(completeBody.case.status, "completed");
    assert.equal(completeBody.result.booked, false);
    assert.match(completeBody.result.coordination, /caregiver-recorded/i);
});

test("C4 rejects false claims and closes idempotency per public evidence operation", async () => {
    const created = await open("strict");
    assert.equal((await call(`/api/cases/${created.caseId}/advance`, "elder", { method: "POST", body: JSON.stringify({}) })).status, 428);
    assert.equal((await call(`/api/cases/${created.caseId}/advance`, "elder", {
        method: "POST", headers: { "Idempotency-Key": key("malformed-if-match"), "If-Match": "malformed" }, body: JSON.stringify({}),
    })).status, 400);
    for (const body of [{ booked: true }, { providerConfirmationId: "fake" }, { clinicContacted: true }, { raw: { output: "fake" } }]) {
        const response = await mutation(`/api/cases/${created.caseId}/advance`, "elder", 0, `bad-${Object.keys(body)[0]}`, body);
        assert.equal(response.status, 400);
    }
    assert.equal((await mutation(`/api/cases/${created.caseId}/advance`, "elder", 0, "strict-advance")).status, 200);
    assert.equal((await mutation(`/api/cases/${created.caseId}/advance`, "elder", 0, "stale-advance")).status, 412);
    assert.equal((await mutation(`/api/cases/${created.caseId}/answer`, "caregiver", 1, "approval-reused", { kind: "approval", decision: "approve" })).status, 200);
    const replay = await mutation(`/api/cases/${created.caseId}/answer`, "caregiver", 1, "approval-reused", { kind: "approval", decision: "approve" });
    assert.equal(replay.status, 200);
    // A key is scoped to the public operation, so reuse for acknowledgement is valid.
    assert.equal((await mutation(`/api/cases/${created.caseId}/acknowledge`, "caregiver", 2, "approval-reused")).status, 200);
    assert.equal((await mutation(`/api/cases/${created.caseId}/complete`, "caregiver", 3, "approval-reused", { externalEvidence: "Family recorded outcome." })).status, 200);
    assert.equal((await mutation(`/api/cases/${created.caseId}/complete`, "caregiver", 3, "approval-reused", { externalEvidence: "Changed evidence." })).status, 409);

    const invalidComplete = await open("missing-evidence");
    assert.equal((await mutation(`/api/cases/${invalidComplete.caseId}/advance`, "elder", 0, "missing-advance")).status, 200);
    assert.equal((await mutation(`/api/cases/${invalidComplete.caseId}/answer`, "caregiver", 1, "missing-approval", { kind: "approval", decision: "approve" })).status, 200);
    assert.equal((await mutation(`/api/cases/${invalidComplete.caseId}/acknowledge`, "caregiver", 2, "missing-ack")).status, 200);
    assert.equal((await mutation(`/api/cases/${invalidComplete.caseId}/complete`, "caregiver", 3, "missing-complete", {})).status, 400);
    assert.equal((await mutation(`/api/cases/${invalidComplete.caseId}/complete`, "elder", 3, "elder-complete", { externalEvidence: "no" })).status, 403);
});

test("C4 public compare-and-swap permits exactly one concurrent caregiver approval", async () => {
    const created = await open("concurrent-approval");
    assert.equal((await mutation(`/api/cases/${created.caseId}/advance`, "elder", 0, "concurrent-advance")).status, 200);
    const concurrent = await Promise.all([
        mutation(`/api/cases/${created.caseId}/answer`, "caregiver", 1, "concurrent-a", { kind: "approval", decision: "approve" }),
        mutation(`/api/cases/${created.caseId}/answer`, "caregiver", 1, "concurrent-b", { kind: "approval", decision: "approve" }),
    ]);
    assert.equal(concurrent.filter((response) => response.status === 200).length, 1);
    assert.equal(concurrent.filter((response) => response.status !== 200).length, 1);
    const detail = await call(`/api/cases/${created.caseId}`, "caregiver");
    assert.equal(detail.status, 200);
    assert.equal((await detail.json() as any).case.status, "ready_to_handoff");
});

test("C4 supports clarification only from prepared awaiting_elder history and keeps households opaque", async () => {
    const created = await open("clarification");
    await withTrustedRequestContext({ householdId: "c4-http", role: "caregiver" }, () => transitionCase({
        caseId: created.caseId, expectedVersion: 0, idempotencyKey: key("internal-elder"), actor: "coordinator", operation: "advance", provenance: "system",
        to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Please clarify the requested clinic." }, coordinatorStep: true,
    }));
    const answered = await mutation(`/api/cases/${created.caseId}/answer`, "elder", 1, "clarification", { kind: "clarification", answer: "Please ask about Tuesday." });
    assert.equal(answered.status, 200);
    assert.equal((await answered.json() as any).case.status, "collecting");
    assert.equal((await mutation(`/api/cases/${created.caseId}/advance`, "elder", 2, "readvance")).status, 200);
    const after = await withTrustedRequestContext({ householdId: "c4-http", role: "elder" }, () => getCareCase(created.caseId));
    assert.equal(after?.status, "awaiting_caregiver", "the public advance is fixed and never creates awaiting_elder");

    const foreign = await mutation(`/api/cases/${created.caseId}/advance`, "elder", 3, "foreign", {}, "other-household");
    assert.equal(foreign.status, 401, "the configured-household authentication gate rejects foreign signed sessions before case lookup");
});
