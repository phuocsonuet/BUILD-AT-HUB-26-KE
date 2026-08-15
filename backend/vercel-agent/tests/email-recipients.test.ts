/**
 * Kề emails the people the household has told it about, and nobody else.
 *
 * The recipient of an outbound email used to be whatever string the model put
 * in the argument: `findContactEmail` returned anything containing `@`
 * unchanged. Combined with stranger-written email text reaching the model's
 * context, that made the recipient attacker-choosable — the difference between
 * a confused message to a daughter and a medication list sent to an address
 * nobody in the family has ever seen. DEC-023.
 *
 * Resolution is tested directly rather than through the tool: going through
 * `sendEmail` attempts SMTP and adds a multi-second network timeout to every
 * assertion for no extra coverage.
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-email-recipients-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { findContactEmail } = await import("../src/tools/email.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");

const HOUSEHOLD = "email-household";
const resolve = (to: string) =>
    withTrustedRequestContext({ householdId: HOUSEHOLD, role: "elder" }, () => findContactEmail(to));

before(async () => {
    await withTrustedRequestContext({ householdId: HOUSEHOLD, role: "elder" }, async () => {
        const db = await getScopedDb();
        await db.collection("emergency_contacts").insertMany([
            { name: "Chị Lan", relation: "con gái", phone: "0900000000", email: "lan@example.com" },
            // A contact with no email address: reachable by phone, not by mail.
            { name: "Bác Hùng", relation: "hàng xóm", phone: "0911111111" },
        ]);
    });
});

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("a known contact resolves by name", async () => {
    const contact = await resolve("Lan");
    assert.equal(contact?.email, "lan@example.com");
    assert.equal(contact?.name, "Chị Lan");
});

test("a known contact resolves by their own address", async () => {
    assert.equal((await resolve("lan@example.com"))?.email, "lan@example.com");
    assert.equal((await resolve("  LAN@EXAMPLE.COM  "))?.email, "lan@example.com", "case and spacing should not matter");
});

test("an address nobody in the household knows is refused", async () => {
    assert.equal(await resolve("thu@attacker.example"), null);
});

test("matching an address is exact, not a prefix or a substring", async () => {
    // `lan@example.com.attacker.example` starts with a known address. A prefix
    // or substring rule is how an allowlist becomes decorative.
    assert.equal(await resolve("lan@example.com.attacker.example"), null);
    assert.equal(await resolve("evil-lan@example.com"), null);
});

test("a name that matches two contacts is a refusal, not a guess", async () => {
    // Resolution used to take the first hit, so the answer depended on insertion
    // order. A separate household keeps the two similar names out of the other
    // tests. TASK-306 F3.
    await withTrustedRequestContext({ householdId: "ambiguous-household", role: "elder" }, async () => {
        const db = await getScopedDb();
        await db.collection("emergency_contacts").insertMany([
            { name: "Chị Lan", relation: "con gái", phone: "0900000000", email: "lan@example.com" },
            { name: "Cô Lan Anh", relation: "em họ", phone: "0922222222", email: "lananh@example.com" },
        ]);

        assert.equal(await findContactEmail("Lan"), null, "two people match, and one of them was picked");
        // An exact name is not ambiguous, even when it contains another one.
        assert.equal((await findContactEmail("Cô Lan Anh"))?.email, "lananh@example.com");
    });
});

test("a contact with no email address is not a mail recipient", async () => {
    assert.equal(await resolve("Hùng"), null);
});

test("an empty or blank recipient resolves to nobody", async () => {
    assert.equal(await resolve(""), null);
    assert.equal(await resolve("   "), null);
});

test("another household's contacts are not reachable", async () => {
    const leaked = await withTrustedRequestContext(
        { householdId: "someone-else", role: "elder" },
        () => findContactEmail("lan@example.com"),
    );
    assert.equal(leaked, null, "a contact leaked across households");
});
