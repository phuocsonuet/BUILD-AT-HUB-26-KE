/**
 * A person approves what will happen, not a description of it.
 *
 * Tool arguments are a description. `to: "Lan"` becomes an address through a
 * contact lookup, and that lookup used to run *after* the human said yes — so
 * the recipient of an approved email was decided once approval was already
 * given. The gate now resolves at preparation, shows the resolved values, and
 * refuses to execute if they have moved since.
 *
 * This is the last step of the injection path (DEC-023): escalation puts a
 * caregiver in the loop, and this makes sure what the caregiver saw is what
 * goes out.
 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-approval-details-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.DEMO_MODE = "false";

const { withSafety, withRequestContext } = await import("../src/safety.js");

const HOUSEHOLD = "approval-household";
type Executable = { execute: (args: unknown, opts?: unknown) => Promise<any> };

const asElder = <T>(fn: () => Promise<T>) =>
    withRequestContext("test", fn, { householdId: HOUSEHOLD, role: "elder" });

/**
 * A stand-in for the email tool: an argument that has to be resolved, and a
 * resolution that can change between preparing and confirming.
 */
let directory: Record<string, string> = {};
let sent: Array<{ to: string }> = [];

function toolsWithDirectory() {
    return withSafety({
        sendEmail: {
            description: "send",
            parameters: {},
            execute: async (args: { to: string }) => {
                const resolved = directory[args.to];
                sent.push({ to: resolved });
                return { success: true, to: resolved };
            },
            summarize: async (args: { to: string; body?: string }) => {
                const resolved = directory[args.to];
                return resolved ? { recipientEmail: resolved, body: args.body ?? "" } : null;
            },
        },
    } as Record<string, unknown>);
}

beforeEach(() => {
    directory = { Lan: "lan@example.com", Minh: "minh@example.com" };
    sent = [];
});

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("preparation resolves the argument and shows what it resolved to", async () => {
    await asElder(async () => {
        const prepared = await (toolsWithDirectory().sendEmail as Executable)
            .execute({ to: "Lan", body: "con khỏe không" });

        assert.equal(prepared.state, "pending_elder");
        assert.equal(prepared.summary.recipientEmail, "lan@example.com",
            "the person is approving an unresolved argument");
        assert.equal(prepared.summary.body, "con khỏe không", "the message itself must be shown");
    });
});

test("an action that cannot be resolved is refused before anyone is asked", async () => {
    await asElder(async () => {
        const prepared = await (toolsWithDirectory().sendEmail as Executable).execute({ to: "Nobody" });

        assert.equal(prepared.state, "failed");
        assert.match(prepared.notice, /Nothing was saved/);
        assert.deepEqual(sent, []);
    });
});

test("what was approved is what happens", async () => {
    await asElder(async () => {
        const tools = toolsWithDirectory();
        const prepared = await (tools.sendEmail as Executable).execute({ to: "Lan", body: "x" });

        const confirmed = await (tools.confirmAction as Executable).execute({ actionId: prepared.actionId });
        assert.equal(confirmed.state, "completed");
        assert.deepEqual(sent, [{ to: "lan@example.com" }]);
    });
});

test("if the resolution changes after approval, nothing is sent", async () => {
    await asElder(async () => {
        const tools = toolsWithDirectory();
        const prepared = await (tools.sendEmail as Executable).execute({ to: "Lan", body: "x" });
        assert.equal(prepared.summary.recipientEmail, "lan@example.com");

        // The name now points somewhere else — a contact edited, or a lookup
        // that was ambiguous all along. The approval was for the old address.
        directory.Lan = "someone-else@example.com";

        const confirmed = await (tools.confirmAction as Executable).execute({ actionId: prepared.actionId });
        assert.equal(confirmed.state, "failed");
        assert.equal(confirmed.error, "approved_details_changed");
        assert.deepEqual(sent, [], "a message went to an address nobody approved");
    });
});

test("if the recipient disappears after approval, nothing is sent", async () => {
    await asElder(async () => {
        const tools = toolsWithDirectory();
        const prepared = await (tools.sendEmail as Executable).execute({ to: "Lan", body: "x" });

        delete directory.Lan;

        const confirmed = await (tools.confirmAction as Executable).execute({ actionId: prepared.actionId });
        assert.equal(confirmed.state, "failed");
        assert.deepEqual(sent, []);
    });
});

test("provenance rides along with the prepared action", async () => {
    const { markUntrustedSource } = await import("../src/requestContext.js");
    await asElder(async () => {
        markUntrustedSource("getRecentEmails");
        const prepared = await (toolsWithDirectory().sendEmail as Executable).execute({ to: "Lan", body: "x" });

        // A caregiver deciding needs to know the conversation had outside text
        // in it. Escalation puts them in the loop; this tells them why.
        assert.deepEqual(prepared.influencedBy, ["getRecentEmails"]);
        assert.equal(prepared.state, "pending_caregiver", "reading outside text should have escalated this");
    });
});

test("a tool with no summariser is unaffected", async () => {
    await asElder(async () => {
        const tools = withSafety({
            logMedicationTaken: {
                description: "log", parameters: {},
                execute: async () => ({ logged: true }),
            },
        } as Record<string, unknown>);

        const prepared = await (tools.logMedicationTaken as Executable).execute({ medication_name: "Amlodipine" });
        assert.equal(prepared.state, "pending_elder");
        assert.equal(prepared.summary, undefined);

        const confirmed = await (tools.confirmAction as Executable).execute({ actionId: prepared.actionId });
        assert.equal(confirmed.state, "completed", "the guard should not affect tools that do not resolve anything");
    });
});
