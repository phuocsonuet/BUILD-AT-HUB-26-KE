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
    ACTION_POLICIES,
    ACTION_POLICY,
    RISK,
    newActionId,
    policyOf,
    riskOf,
    validateProtectedToolArguments,
    withRequestContext,
    withSafety,
    type PreparedResult,
} from "../src/safety.js";
import { allTools } from "../src/tools/index.js";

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

test("an unclassified tool is blocked, not treated as self-service", () => {
    assert.equal(policyOf("somethingBrandNew"), "BLOCK_OR_ESCALATE");
    assert.equal(policyOf(""), "BLOCK_OR_ESCALATE");
    assert.equal(riskOf("somethingBrandNew"), "high");
    assert.equal(riskOf(""), "high");
});

test("every classified tool has a valid policy and compatibility tier", () => {
    for (const [name, policy] of Object.entries(ACTION_POLICY)) {
        assert.ok(ACTION_POLICIES.includes(policy), `${name} has bogus policy ${policy}`);
    }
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

test("a blocked tool does not run or create an approvable action", async () => {
    const tools = freshTools();
    const result = (await call(tools, "addMedication", { name: "Metformin" })) as {
        state: string; policy: string; error: string;
    };

    assert.equal(result.state, "failed");
    assert.equal(result.policy, "BLOCK_OR_ESCALATE");
    assert.equal(result.error, "policy_blocked");
    assert.deepEqual(sideEffects, []);
});

test("demo-blocked real-world actions never report completion", async () => {
    sideEffects = [];
    const tools = withSafety({ sendEmail: fakeTool("sendEmail") } as Record<string, unknown>);
    const prepared = (await call(tools, "sendEmail")) as PreparedResult;
    const result = (await call(tools, "confirmAction", { actionId: prepared.actionId })) as {
        state: string; error?: string; demoMode?: boolean;
    };

    assert.equal(result.state, "failed");
    assert.equal(result.error, "demo_only_not_executed");
    assert.equal(result.demoMode, true);
    assert.deepEqual(sideEffects, []);
});

test("every exposed action tool has an explicit independence policy", () => {
    const controls = new Set(["confirmAction", "cancelAction"]);
    const exposedActions = Object.keys(allTools).filter((name) => !controls.has(name)).sort();
    assert.deepEqual(Object.keys(ACTION_POLICY).sort(), exposedActions);
    assert.equal(ACTION_POLICY.bookAppointment, "ELDER_CONFIRM");
    assert.equal(ACTION_POLICY.markBillPaid, "ELDER_CONFIRM");
    assert.equal(ACTION_POLICY.addMedication, "BLOCK_OR_ESCALATE");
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

test("a failed confirmed action is never reported as completed", async () => {
    const tools = withSafety({
        logMedicationTaken: {
            description: "failing medication log",
            parameters: {},
            execute: async () => { throw new Error("provider down"); },
        },
    } as Record<string, unknown>);
    const prepared = (await call(tools, "logMedicationTaken", {
        medication_name: "Amlodipine",
    })) as PreparedResult;

    const confirmed = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
        confirmedBy: "elder",
    })) as { state: string; result?: { state?: string } };

    assert.equal(confirmed.state, "failed");
    assert.equal(confirmed.result?.state, "failed");
});

test("a caregiver cannot substitute for elder confirmation", async () => {
    const tools = freshTools();
    const prepared = (await call(tools, "logMedicationTaken", {})) as PreparedResult;

    const caregiverAttempt = (await callAsCaregiver(tools, "confirmAction", {
        actionId: prepared.actionId,
    })) as { state: string };
    assert.equal(caregiverAttempt.state, "pending_elder");
    assert.deepEqual(sideEffects, []);

    const elderConfirmation = (await call(tools, "confirmAction", {
        actionId: prepared.actionId,
    })) as { state: string };
    assert.equal(elderConfirmation.state, "completed");
    assert.deepEqual(sideEffects, ["logMedicationTaken"]);
});

test("the elder cannot override a blocked action", async () => {
    const tools = freshTools();
    const attempt = (await call(tools, "addMedication", { name: "Metformin" })) as { state: string; error: string };

    assert.equal(attempt.state, "failed");
    assert.equal(attempt.error, "policy_blocked");
    assert.deepEqual(sideEffects, [], "elder insistence executed a blocked action");
});

test("a caregiver cannot override a blocked action", async () => {
    const tools = freshTools();
    const blocked = (await callAsCaregiver(tools, "addMedication", { name: "Metformin" })) as {
        state: string; error: string;
    };

    assert.equal(blocked.state, "failed");
    assert.equal(blocked.error, "policy_blocked");
    assert.deepEqual(sideEffects, []);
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
    assert.match(tools.logMedicationTaken.description, /ask the elder to confirm/);
    assert.match(tools.addMedication.description, /policy blocks this action/);
    assert.match(tools.addMedication.description, /Do not ask a caregiver/);
    // Low-risk descriptions are left alone — no need to make the model cautious
    // about reading a medication list.
    assert.equal(tools.getMedications.description, "fake getMedications");
});
