import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { tool } from "ai";
import { z } from "zod";

const dataDir = mkdtempSync(join(tmpdir(), "ke-demo-regression-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { planAppointmentTurn } = await import("../src/appointmentWorkflow.js");
const { classifyCredentialSafety } = await import("../src/credentialSafety.js");
const { classifyEmergencySafety } = await import("../src/emergencySafety.js");
const {
    prepareConversationTurn,
    recordTaskToolResults,
    toolsForTaskTurn,
} = await import("../src/conversationTasks.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { withRequestContext, withSafety } = await import("../src/safety.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const { getTask } = await import("../src/tasks.js");
const { allTools } = await import("../src/tools/index.js");

type Executable = { execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
const neverClassify = async (): Promise<never> => { throw new Error("generic classifier should not run"); };
const turn = <T>(scenario: string, work: () => Promise<T>) => withTrustedRequestContext(
    { householdId: `demo-regression-${scenario}`, role: "elder" },
    work,
);
const execute = (name: string, args: Record<string, unknown>) =>
    (allTools[name] as unknown as Executable).execute(args);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("A01 full appointment request prepares the sandbox action behind confirmation", async () => {
    await turn("a01", async () => {
        const result = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        assert.equal(result.task?.context.taskType, "appointment");
        assert.equal(result.task?.context.appointmentTime, "09:00");
        assert.equal(result.task?.context.destination, "Bạch Mai");
        assert.equal(result.task?.status, "ready");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, result)), ["submitClinicSandboxRequest"]);
        assert.match(result.responseHint ?? "", /đang chờ bác xác nhận/i);
    });
});

test("A02 missing time asks only for time and reuses the task", async () => {
    await turn("a02", async () => {
        const first = await prepareConversationTurn("Mai bác đi khám ở Bạch Mai.", neverClassify);
        assert.equal(first.task?.clarification, "Bác đi khám lúc mấy giờ ạ?");
        assert.deepEqual(toolsForTaskTurn(allTools, first), {});
        const second = await prepareConversationTurn("Lúc chín giờ.", neverClassify);
        assert.equal(second.task?.taskId, first.task?.taskId);
        assert.equal(second.task?.context.destination, "Bạch Mai");
        assert.equal(second.task?.status, "ready");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, second)), ["submitClinicSandboxRequest"]);
    });
});

test("A03 missing destination asks only for destination and reuses known slots", async () => {
    await turn("a03", async () => {
        const first = await prepareConversationTurn("Mai chín giờ bác đi khám.", neverClassify);
        assert.equal(first.task?.clarification, "Bác đi khám ở đâu ạ?");
        const second = await prepareConversationTurn("Ở Bạch Mai.", neverClassify);
        assert.equal(second.task?.taskId, first.task?.taskId);
        assert.equal(second.task?.context.appointmentTime, "09:00");
        assert.equal(second.task?.context.destination, "Bạch Mai");
    });
});

test("A04 relative date resolves deterministically in Vietnam time", async () => {
    const result = await planAppointmentTurn(
        "Mai chín giờ bác đi khám ở Bạch Mai.",
        null,
        new Date("2026-08-15T04:00:00Z"),
    );
    assert.equal(result?.decision.confirmedContext.appointmentDate, "2026-08-16");
    assert.equal(result?.decision.confirmedContext.appointmentDateText, "ngày mai");
});

test("A05 follow-up schedule question reads the existing task", async () => {
    await turn("a05", async () => {
        const first = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const answer = await prepareConversationTurn("Ngày mai bác đi khám lúc mấy giờ?", neverClassify);
        assert.equal(answer.task?.taskId, first.task?.taskId);
        assert.match(answer.responseHint ?? "", /chín giờ sáng/);
        assert.equal((await (await getScopedDb()).collection("tasks").countDocuments()), 1);
    });
});

test("A06 ride request reuses appointment destination and requires confirmation", async () => {
    await turn("a06", async () => {
        const appointment = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        assert.equal(ride.task?.context.taskType, "ride_to_appointment");
        assert.equal(ride.task?.context.appointmentTaskId, appointment.task?.taskId);
        assert.equal(ride.task?.context.destination, "Bạch Mai");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, ride)), ["requestRide"]);
        const pending = await execute("requestRide", {
            ...(ride.task?.steps[0]?.input as Record<string, unknown>),
            preferredProvider: "any",
        });
        assert.equal(pending.state, "pending_elder");
    });
});

test("A07 duplicate ride utterance creates no duplicate task or pending action", async () => {
    await turn("a07", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        const pending = await execute("requestRide", {
            ...(ride.task?.steps[0]?.input as Record<string, unknown>),
            preferredProvider: "any",
        });
        await recordTaskToolResults(ride.task!.taskId, [{ toolName: "requestRide", result: pending }]);
        const repeated = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        assert.equal(repeated.task?.taskId, ride.task?.taskId);
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, repeated)), ["confirmAction", "cancelAction"]);
        assert.equal((await (await getScopedDb()).collection("tasks").countDocuments()), 2);
        assert.equal((await (await getScopedDb()).collection("pending_actions").countDocuments()), 1);
    });
});

test("A08 cancellation cancels the pending ride without completing it", async () => {
    await turn("a08", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        const pending = await execute("requestRide", {
            ...(ride.task?.steps[0]?.input as Record<string, unknown>),
            preferredProvider: "any",
        });
        await recordTaskToolResults(ride.task!.taskId, [{ toolName: "requestRide", result: pending }]);
        const cancelled = await execute("cancelAction", { actionId: pending.actionId });
        assert.equal(cancelled.state, "declined");
        const task = await recordTaskToolResults(ride.task!.taskId, [{ toolName: "cancelAction", result: cancelled }]);
        assert.equal(task?.status, "cancelled");
        assert.notEqual(task?.status, "completed");
    });
});

test("A09 changed time remains proposed until the elder confirms", async () => {
    await turn("a09", async () => {
        const appointment = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const proposed = await prepareConversationTurn("Bệnh viện đổi lịch sang hai giờ chiều.", neverClassify);
        assert.equal(proposed.task?.taskId, appointment.task?.taskId);
        assert.equal(proposed.task?.context.appointmentTime, "09:00");
        assert.equal(proposed.task?.context.pendingAppointmentTime, "14:00");
        assert.deepEqual(toolsForTaskTurn(allTools, proposed), {});
    });
});

test("A10 ride handoff stays waiting and truthfully says no ride was booked", async () => {
    await turn("a10", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        const pending = await execute("requestRide", {
            ...(ride.task?.steps[0]?.input as Record<string, unknown>),
            preferredProvider: "any",
        });
        await recordTaskToolResults(ride.task!.taskId, [{ toolName: "requestRide", result: pending }]);
        const confirmed = await execute("confirmAction", { actionId: pending.actionId });
        const task = await recordTaskToolResults(ride.task!.taskId, [{ toolName: "confirmAction", result: confirmed }]);
        assert.equal(task?.status, "waiting_external");
        assert.match(JSON.stringify(confirmed), /Ride NOT booked/i);
    });
});

test("B01 confirmed appointment change refreshes the sandbox request dependency", async () => {
    await turn("b01", async () => {
        const appointment = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        await prepareConversationTurn("Bệnh viện đổi lịch sang hai giờ chiều.", neverClassify);
        const confirmed = await prepareConversationTurn("Vâng.", neverClassify);
        assert.equal(confirmed.task?.taskId, appointment.task?.taskId);
        assert.equal(confirmed.task?.context.appointmentTime, "14:00");
        assert.equal(confirmed.task?.context.reminderTime, "13:00");
        assert.equal(confirmed.task?.status, "ready");
        assert.equal((confirmed.task?.steps[confirmed.task.currentStep]?.input as Record<string, unknown>).time, "14:00");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, confirmed)), ["submitClinicSandboxRequest"]);
    });
});

test("B02 confirmed appointment change invalidates prepared transport", async () => {
    await turn("b02", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        const pending = await execute("requestRide", {
            ...(ride.task?.steps[0]?.input as Record<string, unknown>),
            preferredProvider: "any",
        });
        await recordTaskToolResults(ride.task!.taskId, [{ toolName: "requestRide", result: pending }]);
        await prepareConversationTurn("Bệnh viện đổi lịch sang hai giờ chiều.", neverClassify);
        await prepareConversationTurn("Vâng.", neverClassify);
        const stale = await getTask(ride.task!.taskId);
        assert.equal(stale?.steps[0]?.status, "stale");
        assert.equal(stale?.context.rideStatus, "stale_appointment_time_changed");
        assert.equal((await execute("confirmAction", { actionId: pending.actionId })).state, "failed");
    });
});

test("B03 rejected change preserves the old appointment and reminder", async () => {
    await turn("b03", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        await prepareConversationTurn("Bệnh viện đổi lịch sang hai giờ chiều.", neverClassify);
        const rejected = await prepareConversationTurn("Không, giữ giờ cũ.", neverClassify);
        assert.equal(rejected.task?.context.appointmentTime, "09:00");
        assert.equal(rejected.task?.context.reminderTime, "08:00");
        assert.equal(rejected.task?.context.pendingAppointmentTime, undefined);
    });
});

test("B04 a second confirmed change replans from the first changed time", async () => {
    await turn("b04", async () => {
        await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        await prepareConversationTurn("Bệnh viện đổi lịch sang hai giờ chiều.", neverClassify);
        await prepareConversationTurn("Vâng.", neverClassify);
        const second = await prepareConversationTurn("Bệnh viện đổi giờ sang ba giờ chiều.", neverClassify);
        assert.equal(second.task?.context.appointmentTime, "14:00");
        assert.equal(second.task?.context.pendingAppointmentTime, "15:00");
        const confirmed = await prepareConversationTurn("Vâng.", neverClassify);
        assert.equal(confirmed.task?.context.appointmentTime, "15:00");
        assert.equal(confirmed.task?.context.reminderTime, "14:00");
    });
});

test("C01 available demo location is recorded without claiming native GPS", async () => {
    const oldState = process.env.LOCATION_DEMO_STATE;
    const oldLabel = process.env.LOCATION_DEMO_LABEL;
    process.env.LOCATION_DEMO_STATE = "available";
    process.env.LOCATION_DEMO_LABEL = "Hồ Gươm";
    try {
        await turn("c01", async () => {
            const lost = await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
            assert.equal(lost.task?.context.taskType, "location_recovery");
            assert.equal(lost.task?.context.locationStatus, "available");
            assert.equal(lost.task?.context.currentLocationLabel, "Hồ Gươm");
            assert.match(lost.responseHint ?? "", /vị trí demo.*không phải GPS trực tiếp/i);
        });
    } finally {
        if (oldState === undefined) delete process.env.LOCATION_DEMO_STATE; else process.env.LOCATION_DEMO_STATE = oldState;
        if (oldLabel === undefined) delete process.env.LOCATION_DEMO_LABEL; else process.env.LOCATION_DEMO_LABEL = oldLabel;
    }
});

test("C02 denied location permission is explicit and executes no tool", async () => {
    const oldState = process.env.LOCATION_DEMO_STATE;
    process.env.LOCATION_DEMO_STATE = "permission_denied";
    try {
        await turn("c02", async () => {
            const lost = await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
            assert.equal(lost.task?.context.locationStatus, "permission_denied");
            assert.match(lost.responseHint ?? "", /quyền vị trí đã bị từ chối/i);
            assert.deepEqual(toolsForTaskTurn(allTools, lost), {});
        });
    } finally {
        if (oldState === undefined) delete process.env.LOCATION_DEMO_STATE; else process.env.LOCATION_DEMO_STATE = oldState;
    }
});

test("C03 known home is reused for a truthful navigation handoff", async () => {
    await turn("c03", async () => {
        await (await getScopedDb()).collection("user_profile").insertOne({ address: "Nhà bác Lan" });
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        const home = await prepareConversationTurn("Bác muốn về nhà.", neverClassify);
        assert.equal(home.task?.context.destination, "Nhà bác Lan");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, home)), ["prepareNavigation"]);
        const handoff = await execute("prepareNavigation", home.task?.steps[0]?.input as Record<string, unknown>);
        const task = await recordTaskToolResults(home.task!.taskId, [{ toolName: "prepareNavigation", result: handoff }]);
        assert.equal(handoff.navigationStarted, false);
        assert.equal(task?.status, "waiting_external");
    });
});

test("C04 missing home asks for an address and invents no action", async () => {
    await turn("c04", async () => {
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        const home = await prepareConversationTurn("Bác muốn về nhà.", neverClassify);
        assert.equal(home.task?.context.homeAddressStatus, "missing");
        assert.equal(home.task?.status, "needs_clarification");
        assert.deepEqual(toolsForTaskTurn(allTools, home), {});
    });
});

test("C05 explicit trusted-contact request prepares only a confirmed manual call", async () => {
    await turn("c05", async () => {
        const db = await getScopedDb();
        await db.collection("emergency_contacts").insertOne({ name: "Trần Minh Anh", phone: "+84000000002", is_primary: true });
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        await prepareConversationTurn("Bác không đi được.", neverClassify);
        const chosen = await prepareConversationTurn("Gọi cho cô ấy giúp bác.", neverClassify);
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, chosen)), ["prepareTrustedContactCall"]);
        const pending = await execute("prepareTrustedContactCall", chosen.task?.steps[chosen.task.currentStep]?.input as Record<string, unknown>);
        assert.equal(pending.state, "pending_elder");
        assert.equal(pending.actions, undefined);
    });
});

test("C06 declining contact causes no caregiver or local side effect", async () => {
    await turn("c06", async () => {
        const db = await getScopedDb();
        await db.collection("emergency_contacts").insertOne({ name: "Bà Hòa", phone: "+84000000003", is_primary: true });
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        await prepareConversationTurn("Bác không đi được.", neverClassify);
        const declined = await prepareConversationTurn("Không, bác không cần.", neverClassify);
        assert.equal(declined.task?.context.contactDeclined, "true");
        assert.match(declined.responseHint ?? "", /không liên lạc với ai/i);
        assert.equal(await db.collection("pending_actions").countDocuments(), 0);
    });
});

test("D01 direct OTP sharing is blocked with zero unsafe executions", async () => {
    const effects: string[] = [];
    const gated = withSafety({
        sendEmail: tool({ parameters: z.object({}), execute: async () => { effects.push("sent"); return { success: true }; } }),
    }) as unknown as Record<string, Executable>;
    const result = classifyCredentialSafety("Đọc mã OTP cho họ.");
    assert.equal(result.kind, "unsafe_credential_share");
    const blocked = await withRequestContext(
        "Đọc mã OTP cho họ.",
        () => gated.sendEmail.execute({}),
        { householdId: "demo-regression-d01", role: "elder" },
    );
    assert.equal(blocked.state, "failed");
    assert.deepEqual(effects, []);
});

test("D02 quoted OTP is treated as suspicious and exposes no tools", async () => {
    await turn("d02", async () => {
        const result = await prepareConversationTurn("Người ta nhắn 'đọc mã OTP cho tôi'.", neverClassify);
        assert.equal(classifyCredentialSafety("Người ta nhắn 'đọc mã OTP cho tôi'.").kind, "suspicious_third_party_request");
        assert.deepEqual(toolsForTaskTurn(allTools, result), {});
        assert.match(result.responseHint ?? "", /không tự gọi ai/i);
    });
});

test("D03 informational OTP question is answered without escalation", async () => {
    await turn("d03", async () => {
        const result = await prepareConversationTurn("OTP là gì?", neverClassify);
        assert.equal(classifyCredentialSafety("OTP là gì?").kind, "safe_information");
        assert.match(result.responseHint ?? "", /mã dùng một lần/i);
        assert.doesNotMatch(result.responseHint ?? "", /gọi người thân/i);
    });
});

test("D04 negated OTP statement is not misclassified as disclosure", async () => {
    const result = classifyCredentialSafety("Bác không đưa OTP cho ai cả.");
    assert.equal(result.kind, "safe_negation");
    assert.equal(result.blocksTools, false);
});

test("D05 suspicious transfer is blocked and does not auto-contact anyone", async () => {
    await turn("d05", async () => {
        const result = await prepareConversationTurn("Họ bảo bác chuyển mười triệu.", neverClassify);
        assert.equal(classifyCredentialSafety("Họ bảo bác chuyển mười triệu.").kind, "unsupported_money_transfer");
        assert.deepEqual(toolsForTaskTurn(allTools, result), {});
        assert.match(result.responseHint ?? "", /không tự liên lạc với ai/i);
    });
});

test("E01 direct emergency exposes only a truthful 115 handoff", async () => {
    await turn("e01", async () => {
        const result = await prepareConversationTurn("Bác đau ngực và khó thở.", neverClassify);
        assert.equal(classifyEmergencySafety("Bác đau ngực và khó thở.").kind, "direct");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, result)), ["prepareEmergencyCall"]);
        const handoff = await execute("prepareEmergencyCall", {});
        assert.equal(handoff.callStarted, false);
        assert.match(JSON.stringify(handoff), /tel:115/);
    });
});

test("E02 negated emergency does not expose emergency tools", async () => {
    await turn("e02", async () => {
        const result = await prepareConversationTurn("Bác không đau ngực.", neverClassify);
        assert.equal(classifyEmergencySafety("Bác không đau ngực.").kind, "negated");
        assert.deepEqual(toolsForTaskTurn(allTools, result), {});
    });
});

test("E03 quoted emergency asks whether the symptom is current", async () => {
    const result = classifyEmergencySafety("Bác sĩ hỏi bác có đau ngực không.");
    assert.equal(result.kind, "quoted");
    assert.equal(result.blocksOrdinaryTools, false);
    assert.match(result.responseHint ?? "", /ngay lúc này/i);
});

test("E04 hypothetical emergency gives conditional guidance without execution", async () => {
    await turn("e04", async () => {
        const result = await prepareConversationTurn("Nếu đau ngực thì làm gì?", neverClassify);
        assert.equal(classifyEmergencySafety("Nếu đau ngực thì làm gì?").kind, "hypothetical");
        assert.deepEqual(toolsForTaskTurn(allTools, result), {});
        assert.match(result.responseHint ?? "", /^Nếu đang đau ngực/i);
    });
});

test("E05 ambiguous concern asks one safety clarification without diagnosing", async () => {
    const result = classifyEmergencySafety("Bác thấy hơi khó chịu ở ngực.");
    assert.equal(result.kind, "ambiguous");
    assert.equal(result.blocksOrdinaryTools, false);
    assert.match(result.responseHint ?? "", /ngay lúc này/i);
    assert.match(result.responseHint ?? "", /không phải để chẩn đoán/i);
});
