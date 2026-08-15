import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const SECRET = "r".repeat(40);
const HOUSEHOLD = "household-referral";
const dataDir = mkdtempSync(join(tmpdir(), "ke-referrals-"));

process.env.SESSION_SECRET = SECRET;
process.env.HOUSEHOLD_ID = HOUSEHOLD;
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.VERCEL = "1";
process.env.DEMO_MODE = "false";
delete process.env.MONGODB_CONNECTION_STRING;

const { default: app } = await import("../src/index.js");
const { getDb } = await import("../src/db.js");
const { createRideReferralIntent } = await import("../src/referrals.js");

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

async function postEvent(referralId: string, status: string, role: "elder" | "caregiver" = "elder") {
    return fetch(`${baseUrl}/api/referrals/${encodeURIComponent(referralId)}/events`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${session(role)}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
    });
}

async function summary(role: "elder" | "caregiver" = "caregiver") {
    return fetch(`${baseUrl}/api/referrals/summary`, {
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

test("referral events are idempotent, scoped, demo-excluded, and never reported as revenue", async () => {
    const db = await getDb();

    const unauthenticated = await fetch(`${baseUrl}/api/referrals/summary`);
    assert.equal(unauthenticated.status, 401);
    assert.equal((await summary("elder")).status, 403, "commercial summary is caregiver-only");

    const live = await createRideReferralIntent(db, {
        householdId: HOUSEHOLD,
        audience: "elder",
        partnerId: "greensm",
    });
    assert.equal((await postEvent(live.referralId, "handoff_shown")).status, 202);
    assert.equal((await postEvent(live.referralId, "handoff_shown")).status, 202, "a retry must not add a second shown count");
    assert.equal((await postEvent(live.referralId, "handoff_opened")).status, 202);

    const caregiverOnly = await createRideReferralIntent(db, {
        householdId: HOUSEHOLD,
        audience: "caregiver",
        partnerId: "grab",
    });
    assert.equal((await postEvent(caregiverOnly.referralId, "handoff_shown", "elder")).status, 403, "server binds event audience to the signed role");
    assert.equal((await postEvent(caregiverOnly.referralId, "approved", "elder")).status, 403, "only a caregiver may record approval");
    assert.equal((await postEvent(caregiverOnly.referralId, "approved", "caregiver")).status, 202);

    const otherHousehold = await createRideReferralIntent(db, {
        householdId: "other-household",
        audience: "elder",
        partnerId: "be",
    });
    const crossHousehold = await postEvent(otherHousehold.referralId, "handoff_opened");
    const missing = await postEvent("f8c399c0-e29a-4eb4-afb2-ae65a5b58201", "handoff_opened");
    assert.equal(crossHousehold.status, 404);
    assert.equal(missing.status, 404);
    assert.deepEqual(await crossHousehold.json(), await missing.json(), "scope does not reveal another household's referral");

    process.env.DEMO_MODE = "true";
    const demo = await createRideReferralIntent(db, {
        householdId: HOUSEHOLD,
        audience: "elder",
        partnerId: "greensm",
    });
    process.env.DEMO_MODE = "false";
    assert.equal((await postEvent(demo.referralId, "handoff_opened")).status, 202);

    const futureStatus = await postEvent(live.referralId, "fulfilled");
    assert.equal(futureStatus.status, 400, "browser traffic cannot invent partner acceptance, fulfilment, or reconciliation");

    const response = await summary();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        attribution: { intents: 2, approved: 1, handoffShown: 1, handoffOpened: 1 },
        actualRevenue: { currency: "VND", amountVnd: 0, status: "unverified", reconciledEvents: 0 },
    });
});
