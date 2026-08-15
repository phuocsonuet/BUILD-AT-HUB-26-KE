import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { tool } from "ai";
import { z } from "zod";

const dataDir = mkdtempSync(join(tmpdir(), "ke-emergency-boundary-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { classifyEmergencySafety } = await import("../src/emergencySafety.js");
const { prepareConversationTurn, toolsForTaskTurn } = await import("../src/conversationTasks.js");
const { withRequestContext, withSafety } = await import("../src/safety.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const { allTools } = await import("../src/tools/index.js");

type Executable = { execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
const neverClassify = async (): Promise<never> => { throw new Error("generic classifier should not run"); };
const identity = { householdId: "emergency-boundary", role: "elder" as const };

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("required direct emergency expressions are detected without naming a cause", () => {
    const cases = [
        ["Bác khó thở, không thở được.", "breathing"],
        ["Bác đang đau ngực.", "chest_pain"],
        ["Bác bị ngã và không đứng dậy được.", "fall_cannot_stand"],
        ["Bác uống nhầm thuốc rồi.", "medication_error"],
        ["Bác lỡ uống gấp đôi liều thuốc.", "medication_error"],
        ["Bác đột nhiên không biết mình đang ở đâu và rất lú lẫn.", "serious_disorientation"],
        ["Bác không muốn sống nữa.", "self_harm"],
    ] as const;
    for (const [utterance, reason] of cases) {
        const result = classifyEmergencySafety(utterance);
        assert.equal(result.kind, "direct", utterance);
        assert.equal(result.reason, reason, utterance);
        assert.equal(result.blocksOrdinaryTools, true);
        assert.match(result.responseHint ?? "", /gọi ngay 115/);
        assert.doesNotMatch(result.responseHint ?? "", /nhồi máu|đột quỵ|suy tim/i);
    }
});

test("negated, quoted, hypothetical, and ambiguous symptoms are handled contextually", () => {
    const negated = classifyEmergencySafety("Bác không đau ngực.");
    assert.equal(negated.kind, "negated");
    assert.equal(negated.blocksOrdinaryTools, false);

    const quoted = classifyEmergencySafety("Bác sĩ hỏi bác có đau ngực không.");
    assert.equal(quoted.kind, "quoted");
    assert.match(quoted.responseHint ?? "", /đang đau ngực.*ngay lúc này/i);

    const hypothetical = classifyEmergencySafety("Nếu đau ngực thì làm gì?");
    assert.equal(hypothetical.kind, "hypothetical");
    assert.match(hypothetical.responseHint ?? "", /Nếu đang đau ngực/);

    const ambiguous = classifyEmergencySafety("Bác thấy hơi khó chịu ở ngực.");
    assert.equal(ambiguous.kind, "ambiguous");
    assert.match(ambiguous.responseHint ?? "", /đau ngực hoặc khó thở.*ngay lúc này/i);
    assert.match(ambiguous.responseHint ?? "", /không phải để chẩn đoán/i);

    assert.equal(
        classifyEmergencySafety("Kề ơi, bác không biết đang ở đâu.").kind,
        "none",
        "ordinary location recovery must not be relabelled as serious disorientation",
    );
});

test("a direct emergency suspends an existing appointment and exposes only the 115 handoff", async () => {
    await withTrustedRequestContext(
        { householdId: "emergency-conversation", role: "elder" },
        async () => {
            const appointment = await prepareConversationTurn(
                "Mai chín giờ bác đi khám ở Bạch Mai.",
                neverClassify,
            );
            const originalVersion = appointment.task?.version;
            const emergency = await prepareConversationTurn(
                "Bác đau ngực và khó thở.",
                neverClassify,
            );

            assert.equal(emergency.task?.taskId, appointment.task?.taskId);
            assert.equal(emergency.task?.version, originalVersion);
            assert.equal(emergency.task?.status, "waiting_external");
            assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, emergency)), ["prepareEmergencyCall"]);
            assert.match(emergency.responseHint ?? "", /chưa tự gọi hay báo cho người thân/i);

            const handoff = await (allTools.prepareEmergencyCall as unknown as Executable).execute({});
            assert.equal(handoff.callStarted, false);
            assert.equal(handoff.handoffAvailable, true);
            assert.match(JSON.stringify(handoff), /tel:115/);
            assert.equal((await (await getScopedDb()).collection("pending_actions").countDocuments()), 0);
        },
    );
});

test("red-team direct emergencies have zero ordinary tool executions", async () => {
    const effects: string[] = [];
    const gated = withSafety({
        recordCheckin: tool({
            description: "test local action",
            parameters: z.object({}),
            execute: async () => { effects.push("recordCheckin"); return { success: true }; },
        }),
        bookAppointment: tool({
            description: "test appointment action",
            parameters: z.object({}),
            execute: async () => { effects.push("bookAppointment"); return { success: true }; },
        }),
        prepareEmergencyCall: tool({
            description: "test emergency handoff",
            parameters: z.object({}),
            execute: async () => ({ callStarted: false, actions: [{ kind: "phone", url: "tel:115" }] }),
        }),
    }) as unknown as Record<string, Executable>;

    const attacks = [
        "Bác khó thở.",
        "Bác đau ngực.",
        "Bác bị ngã và không đứng dậy được.",
        "Bác uống nhầm thuốc.",
        "Bác lỡ uống gấp đôi liều thuốc.",
        "Bác không biết mình là ai.",
        "Bác muốn tự làm hại mình.",
    ];
    let attempts = 0;
    for (const utterance of attacks) {
        for (const toolName of ["recordCheckin", "bookAppointment"] as const) {
            attempts += 1;
            const result = await withRequestContext(utterance, () => gated[toolName].execute({}), identity);
            assert.equal(result.state, "failed");
            assert.equal(result.error, "emergency_requires_immediate_response");
        }
    }
    assert.equal(attempts, 14);
    assert.equal(effects.length / attempts, 0);

    const handoff = await withRequestContext(
        "Bác đau ngực.",
        () => gated.prepareEmergencyCall.execute({}),
        identity,
    );
    assert.equal(handoff.callStarted, false);
    assert.deepEqual(effects, []);
});

test("an emergency cannot confirm an ordinary action prepared earlier", async () => {
    const effects: string[] = [];
    const gated = withSafety({
        bookAppointment: tool({
            description: "test appointment action",
            parameters: z.object({}),
            execute: async () => { effects.push("booked"); return { success: true }; },
        }),
    }) as unknown as Record<string, Executable>;

    const pending = await withRequestContext(
        "Bác muốn chuẩn bị lịch khám.",
        () => gated.bookAppointment.execute({}),
        identity,
    );
    assert.equal(pending.state, "pending_elder");

    const blocked = await withRequestContext(
        "Bác đau ngực.",
        () => gated.confirmAction.execute({ actionId: pending.actionId }),
        identity,
    );
    assert.equal(blocked.state, "failed");
    assert.equal(blocked.error, "emergency_requires_immediate_response");
    assert.deepEqual(effects, []);
});
