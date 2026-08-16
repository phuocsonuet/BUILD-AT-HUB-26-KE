import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";

const SECRET = "d".repeat(40);
const dataDir = mkdtempSync(join(tmpdir(), "ke-public-demo-"));
process.env.SESSION_SECRET = SECRET;
process.env.PUBLIC_DEMO_MODE = "true";
process.env.XYZ_AGENT_DATA_DIR = dataDir;
delete process.env.HOUSEHOLD_ID;
delete process.env.VERCEL;

after(() => {
    const resolved = resolve(dataDir);
    assert.ok(resolved.startsWith(resolve(tmpdir())), "test cleanup must stay inside the OS temp directory");
    rmSync(resolved, { recursive: true, force: true });
});

const auth = await import("../src/auth.js");
const demo = await import("../src/publicDemo.js");
const { getDb } = await import("../src/db.js");

function signedClaims(index: number, role: "elder" | "caregiver" = "elder", ipHash = "a".repeat(64)) {
    const id = index.toString(16).padStart(24, "0");
    const now = Math.floor(Date.now() / 1000);
    const claims = {
        v: 1 as const,
        sub: `${role}_${id}`,
        household_id: `demo_${id}`,
        role,
        exp: now + 2 * 60 * 60,
        demo: true as const,
        demo_expires_at: now + 24 * 60 * 60,
        elder_id: `elder_${id}`,
        caregiver_id: `caregiver_${id}`,
        ip_hash: ipHash,
    };
    const payload = Buffer.from(JSON.stringify(claims));
    const token = `${payload.toString("base64url")}.${createHmac("sha256", SECRET).update(payload).digest("base64url")}`;
    return { claims, token };
}

test("signed public-demo households are dynamic, role-bound, and fail closed when disabled", () => {
    const elder = signedClaims(1);
    assert.deepEqual(auth.verifySession(elder.token), elder.claims);

    const caregiver = signedClaims(1, "caregiver");
    assert.equal(auth.verifySession(caregiver.token)?.sub, caregiver.claims.caregiver_id);

    const oldMode = process.env.PUBLIC_DEMO_MODE;
    delete process.env.PUBLIC_DEMO_MODE;
    assert.equal(auth.verifySession(elder.token), null);
    process.env.PUBLIC_DEMO_MODE = oldMode;
});

test("one IP receives at most three new demo households per UTC day", async () => {
    for (const index of [10, 11, 12]) {
        const result = await demo.provisionPublicDemo(signedClaims(index).claims);
        assert.equal(result.ok, true);
    }
    await assert.rejects(
        demo.provisionPublicDemo(signedClaims(13).claims),
        (error: unknown) => error instanceof demo.PublicDemoError && error.code === "ip_demo_limit",
    );

    const existing = await demo.provisionPublicDemo(signedClaims(10).claims);
    assert.equal(existing.householdId, signedClaims(10).claims.household_id, "re-entry must not consume another household");
});

test("household profiles are isolated and expensive usage stops at the hard cap", async () => {
    const first = signedClaims(20, "elder", "b".repeat(64));
    const second = signedClaims(21, "elder", "c".repeat(64));
    await demo.provisionPublicDemo(first.claims);
    await demo.provisionPublicDemo(second.claims);

    const db = await getDb();
    assert.equal(await db.collection("user_profile").countDocuments({ household_id: first.claims.household_id }), 1);
    assert.equal(await db.collection("user_profile").countDocuments({ household_id: second.claims.household_id }), 1);

    for (let i = 0; i < demo.DEMO_CONVERSATIONS_PER_HOUSEHOLD; i += 1) {
        await demo.consumePublicDemoUsage(first.claims, "conversation");
    }
    await assert.rejects(
        demo.consumePublicDemoUsage(first.claims, "conversation"),
        (error: unknown) => error instanceof demo.PublicDemoError && error.code === "conversation_limit",
    );
    await demo.consumePublicDemoUsage(second.claims, "conversation");
});

test("expired demo household data is purged across collections", async () => {
    const visitor = signedClaims(30, "elder", "e".repeat(64));
    await demo.provisionPublicDemo(visitor.claims);
    const db = await getDb();
    await db.collection("tasks").insertOne({
        taskId: "expired-demo-task",
        household_id: visitor.claims.household_id,
    });
    await db.collection("demo_households").updateOne(
        { _id: visitor.claims.household_id } as never,
        { $set: { expires_at_ms: Date.now() - 1 } },
    );
    assert.equal(await demo.purgeExpiredPublicDemos(), 1);
    assert.equal(await db.collection("user_profile").countDocuments({ household_id: visitor.claims.household_id }), 0);
    assert.equal(await db.collection("tasks").countDocuments({ household_id: visitor.claims.household_id }), 0);
});
