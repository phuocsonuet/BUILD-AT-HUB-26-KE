import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-appointment-workflow-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { planAppointmentTurn } = await import("../src/appointmentWorkflow.js");
const {
    prepareConversationTurn,
    recordTaskToolResults,
    toolsForTaskTurn,
} = await import("../src/conversationTasks.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const { allTools } = await import("../src/tools/index.js");

type Executable = { execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
const neverClassify = async (): Promise<never> => { throw new Error("generic classifier should not run"); };
const turn = <T>(householdId: string, work: () => Promise<T>) => withTrustedRequestContext(
    { householdId, role: "elder" },
    work,
);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("A/D: a complete relative-date appointment is parsed and durably prepared", async () => {
    const planned = await planAppointmentTurn(
        "Mai chín giờ bác đi khám ở Bạch Mai.",
        null,
        new Date("2026-08-15T04:00:00Z"),
    );
    assert.equal(planned?.decision.confirmedContext.appointmentDate, "2026-08-16");
    assert.equal(planned?.decision.confirmedContext.appointmentTime, "09:00");
    assert.equal(planned?.decision.confirmedContext.destination, "Bạch Mai");
    assert.equal(planned?.decision.confirmedContext.reminderStatus, "prepared_local_task");

    await turn("appointment-complete", async () => {
        const result = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        assert.equal(result.task?.status, "waiting_external");
        assert.equal(result.task?.waitReason, "scheduled_appointment");
        assert.equal(result.task?.context.destination, "Bạch Mai");
        assert.equal(result.task?.context.appointmentTime, "09:00");
        assert.equal(result.task?.context.appointmentStatus, "user_reported_not_provider_confirmed");
        assert.equal(result.task?.steps[0]?.status, "waiting_external");
        assert.deepEqual(toolsForTaskTurn({ requestRide: {}, bookAppointment: {} }, result), {});
        assert.match(result.responseHint ?? "", /chưa đặt hoặc xác nhận lịch/i);
    });
});

test("B: a missing time asks only for time and continues the same task", async () => {
    await turn("appointment-missing-time", async () => {
        const first = await prepareConversationTurn("Mai bác đi khám ở Bạch Mai.", neverClassify);
        assert.equal(first.task?.status, "needs_clarification");
        assert.equal(first.task?.clarification, "Bác đi khám lúc mấy giờ ạ?");

        const second = await prepareConversationTurn("Lúc chín giờ.", neverClassify);
        assert.equal(second.task?.taskId, first.task?.taskId);
        assert.equal(second.task?.context.destination, "Bạch Mai");
        assert.equal(second.task?.context.appointmentTime, "09:00");
        assert.equal(second.task?.status, "waiting_external");
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 1);
    });
});

test("C: a missing destination asks only for the place and reuses date/time", async () => {
    await turn("appointment-missing-destination", async () => {
        const first = await prepareConversationTurn("Mai chín giờ bác đi khám.", neverClassify);
        assert.equal(first.task?.clarification, "Bác đi khám ở đâu ạ?");

        const second = await prepareConversationTurn("Ở Bạch Mai.", neverClassify);
        assert.equal(second.task?.taskId, first.task?.taskId);
        assert.equal(second.task?.context.appointmentTime, "09:00");
        assert.equal(second.task?.context.destination, "Bạch Mai");
        assert.equal(second.task?.status, "waiting_external");
    });
});

test("E: a later time question answers from the existing task without recreating it", async () => {
    await turn("appointment-question", async () => {
        const first = await prepareConversationTurn("Mai chín giờ bác đi khám ở Bạch Mai.", neverClassify);
        const answer = await prepareConversationTurn("Ngày mai bác đi khám lúc mấy giờ?", neverClassify);

        assert.equal(answer.task?.taskId, first.task?.taskId);
        assert.equal(answer.task?.status, "waiting_external");
        assert.match(answer.responseHint ?? "", /chín giờ sáng/);
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 1);
    });
});

test("F/G/H: a remembered ride is confirmed once and remains an external handoff", async () => {
    await turn("appointment-ride", async () => {
        const appointment = await prepareConversationTurn(
            "Mai chín giờ bác đi khám ở Bạch Mai.",
            neverClassify,
        );
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);

        assert.notEqual(ride.task?.taskId, appointment.task?.taskId);
        assert.equal(ride.task?.context.appointmentTaskId, appointment.task?.taskId);
        assert.equal(ride.task?.context.destination, "Bạch Mai");
        assert.equal(ride.task?.status, "ready");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, ride)), ["requestRide"]);

        const input = ride.task?.steps[0]?.input as Record<string, unknown>;
        const pending = await (allTools.requestRide as unknown as Executable).execute({
            ...input,
            preferredProvider: "any",
        });
        assert.equal(pending.state, "pending_elder");
        const pendingTask = await recordTaskToolResults(ride.task!.taskId, [{
            toolName: "requestRide",
            result: pending,
        }]);
        assert.equal(pendingTask?.status, "executing");

        const repeated = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        assert.equal(repeated.task?.taskId, ride.task?.taskId);
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, repeated)), ["confirmAction", "cancelAction"]);
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 2);
        assert.equal((await (await getScopedDb()).collection("pending_actions").find().toArray()).length, 1);

        const confirmed = await (allTools.confirmAction as unknown as Executable).execute({
            actionId: pending.actionId,
        });
        assert.equal(confirmed.state, "completed");
        const handedOff = await recordTaskToolResults(ride.task!.taskId, [{
            toolName: "confirmAction",
            result: confirmed,
        }]);
        assert.equal(handedOff?.status, "waiting_external");
        assert.equal(handedOff?.steps[handedOff.currentStep]?.status, "waiting_external");
        assert.notEqual((confirmed.result as Record<string, unknown>)?.bookingIsManual, false);
        assert.match(JSON.stringify(confirmed), /Ride NOT booked/i);
    });
});
