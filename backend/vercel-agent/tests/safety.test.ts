/**
 * The safety gate's guarantees, as executable assertions.
 *
 * Run: npm test   (from backend/vercel-agent)
 *
 * These are the properties the whole design exists to provide. If any of them
 * breaks, the product can tell an elder that something happened when it did
 * not, or let them authorise a change to their own medication. Both are worse
 * than the app not working at all, so they get a test rather than a comment.
 *
 * No test framework: node's built-in runner and assert are enough, and this
 * runs without a database (the gate falls back to in-process pending storage).
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
    RISK,
    newActionId,
    pendingTtlMs,
    riskOf,
    validateProtectedToolArguments,
    withRequestContext,
    withSafety,
    type PreparedResult,
} from "../src/safety.js";

/* ------------------------------------------------------------------ */
/*  A tiny fake tool set, so nothing real is touched                   */
/* ------------------------------------------------------------------ */

let sideEffects: string[] = [];

function fakeTool(name: string) {
    return {
        description: `fake ${name}`,
        parameters: {},
        execute: async (args: unknown) => {
            sideEffects.push(name);
            return { ran: name, args };
        },
    };
}

function freshTools() {
    sideEffects = [];
    return withSafety({
        getMedications: fakeTool("getMedications"), // low
        logMedicationTaken: fakeTool("logMedicationTaken"), // medium
        addMedication: fakeTool("addMedication"), // high
        somethingBrandNew: fakeTool("somethingBrandNew"), // unclassified
    } as Record<string, unknown>);
}

type Executable = { execute: (args: unknown, opts?: unknown) => Promise<unknown> };
const call = (tools: Record<string, unknown>, name: string, args: unknown = {}) =>
    withRequestContext("test", () => (tools[name] as Executable).execute(args, undefined), {
        householdId: "test-household", role: "elder",
    });
const callAsCaregiver = (tools: Record<string, unknown>, name: string, args: unknown = {}) =>
    withRequestContext("test", () => (tools[name] as Executable).execute(args, undefined), {
        householdId: "test-household", role: "caregiver",
    });
const callAsSystem = (tools: Record<string, unknown>, name: string, args: unknown = {}) =>
    withRequestContext("test", () => (tools[name] as Executable).execute(args, undefined), {
        householdId: "test-household", role: "system",
    });

/* ------------------------------------------------------------------ */

test("an unclassified tool is treated as high risk, not low", () => {
    // Fail closed: forgetting to classify a tool must not grant it free rein.
    assert.equal(riskOf("somethingBrandNew"), "high");
    assert.equal(riskOf(""), "high");
});

test("every classified tool has a valid tier", () => {
    for (const [name, tier] of Object.entries(RISK)) {
        assert.ok(["low", "medium", "high"].includes(tier), `${name} has bogus tier ${tier}`);
    }
});

test("low-risk tools run immediately", async () => {
    const tools = freshTools();
    const result = (await call(tools, "getMedications")) as { ran?: string };

    assert.equal(result.ran, "getMedications");
    assert.deepEqual(sideEffects, ["getMedications"]);
});

test("a medium-risk tool does NOT run on first call", async () => {
    const tools = freshTools();
    const result = (await call(tools, "logMedicationTaken", { medication_name: "Amlodipine" })) as PreparedResult;

    assert.equal(result.state, "pending_elder");
    assert.ok(result.actionId, "must return an actionId to confirm against");
    // The whole point: no side effect yet.
    assert.deepEqual(sideEffects, [], "medium-risk tool executed without confirmation");
});

test("a high-risk tool does NOT run on first call", async () => {
    const tools = freshTools();
    const result = (await call(tools, "addMedication", { name: "Metformin" })) as PreparedResult;

    assert.equal(result.state, "pending_caregiver");
    assert.deepEqual(sideEffects, []);
});

test("invalid tool arguments fail closed before a pending action is created", async () => {
    const tools = withSafety({
        addMedication: {
            ...fakeTool("addMedication"),
            parameters: {
                safeParse: () => ({ success: false }),
            },
        },
    } as Record<string, unknown>);

    const result = (await call(tools, "addMedication", { name: "Incomplete" })) as { state: string; error?: string };
    assert.equal(result.state, "failed");
    assert.match(result.error ?? "", /incomplete or invalid/i);
    assert.deepEqual(sideEffects, []);
});

test("unconfirmed protected transcript changes fail closed for low, medium, and high tools", async () => {
    const evidence = {
        rawTranscript: "Tôi muốn đi từ osion bắc một",
        effectiveTranscript: "Tôi muốn đi từ Ocean Park 1",
        protectedSpanChanges: [{ kind: "place" as const, original: "osion bắc một", replacement: "Ocean Park 1" }],
        explicitlyConfirmed: false,
    };
    assert.match(validateProtectedToolArguments(evidence) ?? "", /explicit confirmation/i);

    const tools = withSafety({
        getMedications: fakeTool("getMedications"),
        logMedicationTaken: fakeTool("logMedicationTaken"),
        addMedication: fakeTool("addMedication"),
    } as Record<string, unknown>);
    const results = await withRequestContext(
        evidence.rawTranscript,
        async () => Promise.all([
            (tools.getMedications as Executable).execute({}, undefined),
            (tools.logMedicationTaken as Executable).execute({ medication_name: "Amlodipine" }, undefined),
            (tools.addMedication as Executable).execute({ name: "Amlodipine" }, undefined),
        ]),
        { householdId: "test-household", role: "elder", transcriptEvidence: evidence },
    ) as Array<{ state?: string; error?: string }>;

    assert.deepEqual(results.map((result) => result.state), ["failed", "failed", "failed"]);
    assert.ok(results.every((result) => result.error === "protected_slot_unverified"));
    assert.deepEqual(sideEffects, []);
});

test("confirming a medium action with the elder runs it", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "logMedicationTaken", { medication_name: "Amlodipine" })) as PreparedResult;

    const confirmed = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "elder",
    })) as { state: string };

    assert.equal(confirmed.state, "completed");
    assert.deepEqual(sideEffects, ["logMedicationTaken"]);
});

test("the elder CANNOT spoof caregiver confirmation for a high-risk action", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "addMedication", { name: "Metformin" })) as PreparedResult;

    const attempt = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "caregiver",
    })) as { state: string };

    assert.equal(attempt.state, "pending_caregiver");
    assert.deepEqual(sideEffects, [], "elder approval executed a high-risk action");
});

test("a caregiver CAN confirm a high-risk action", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "addMedication", { name: "Metformin" })) as PreparedResult;

    const confirmed = (await callAsCaregiver(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "elder",
    })) as { state: string };

    assert.equal(confirmed.state, "completed");
    assert.deepEqual(sideEffects, ["addMedication"]);
});

test("an actionId cannot be replayed", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "logMedicationTaken", {})) as PreparedResult;

    await call(tools, "confirmAction", { actionId: prepared.actionId, confirmedBy: "elder" });
    const replay = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "elder",
    })) as { state: string };

    assert.equal(replay.state, "failed", "a confirmation was accepted twice");
    assert.deepEqual(sideEffects, ["logMedicationTaken"], "replay caused a second side effect");
});

test("a made-up actionId is rejected", async () => {
    const tools = freshTools();
    const result = (await call(tools, "confirmAction", { actionId: "FAKE99", confirmedBy: "caregiver" })) as {
        state: string;
    };

    assert.equal(result.state, "failed");
    assert.deepEqual(sideEffects, [], "an invented actionId caused a real action");
});

test("cancelling a prepared action prevents it running", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "logMedicationTaken", {})) as PreparedResult;

    const cancelled = (await call(tools, "cancelAction", { actionId: prepared.actionId })) as { state: string };
    assert.equal(cancelled.state, "declined");

    const afterCancel = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "elder",
    })) as { state: string };

    assert.equal(afterCancel.state, "failed");
    assert.deepEqual(sideEffects, []);
});

test("system/model context cannot cancel a person's pending action", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "logMedicationTaken", {})) as PreparedResult;

    const spoofed = (await callAsSystem(tools, "cancelAction", {
        actionId: prepared.actionId,
    })) as { state: string };
    assert.equal(spoofed.state, "failed");

    const confirmed = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
    })) as { state: string };
    assert.equal(confirmed.state, "completed");
    assert.deepEqual(sideEffects, ["logMedicationTaken"]);
});

test("a caregiver-gated action stays confirmable long enough for a person to answer", async () => {
    // BLK-008. A single fifteen-minute window applied to every tier, so a
    // high-risk request addressed to a family member at work expired out of
    // their queue before they could see it. The elder had been told their
    // family would be asked; nobody could ever answer.
    const ONE_HOUR = 60 * 60 * 1000;
    assert.equal(pendingTtlMs("medium"), 15 * 60 * 1000, "the elder's own window should not have changed");
    assert.ok(
        pendingTtlMs("high") >= 12 * ONE_HOUR,
        `a caregiver gets ${pendingTtlMs("high") / ONE_HOUR}h to respond; that is not a realistic household`,
    );

    // And the tier value is actually what the gate writes, not just a constant
    // sitting unused next to one.
    const tools = freshTools();
    const elderGated = (await call(tools, "logMedicationTaken", {})) as PreparedResult;
    const caregiverGated = (await call(tools, "addMedication", { name: "Metformin" })) as PreparedResult;

    const remaining = (prepared: PreparedResult) => Date.parse(prepared.expiresAt) - Date.now();
    assert.ok(remaining(elderGated) <= 15 * 60 * 1000, "medium-risk window widened unintentionally");
    assert.ok(remaining(caregiverGated) >= 12 * ONE_HOUR, "the gate is not using the high-risk window");
});

test("every generated action id can be looked up", async () => {
    // Found by running the suite in a loop, not by reading the code. The
    // generator was base64url-uppercased and ACTION_ID_PATTERN requires an
    // alphanumeric first character, so roughly one action in thirty-two came
    // back "Invalid action id." when anyone asked about it — indices 62 and 63
    // of the alphabet are `-` and `_`.
    //
    // Ten thousand samples: at the old 1-in-32 rate the chance of this passing
    // by luck is nil, and it runs in milliseconds.
    const { ACTION_ID_PATTERN } = await import("../src/actionStatus.js");
    for (let i = 0; i < 10_000; i += 1) {
        const id = newActionId();
        assert.match(id, ACTION_ID_PATTERN, `generated an id the status endpoint rejects: ${id}`);
    }
});

test("gated tool descriptions warn the model that nothing has happened yet", () => {
    const tools = freshTools() as Record<string, { description: string }>;

    assert.match(tools.logMedicationTaken.description, /does NOT perform the action/);
    assert.match(tools.addMedication.description, /caregiver/);
    // Low-risk descriptions are left alone — no need to make the model cautious
    // about reading a medication list.
    assert.equal(tools.getMedications.description, "fake getMedications");
});
