import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-appointment-replanning-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const {
    prepareConversationTurn,
    recordTaskToolResults,
} = await import("../src/conversationTasks.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const { getTask } = await import("../src/tasks.js");
const { allTools } = await import("../src/tools/index.js");

type Executable = { execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
const neverClassify = async (): Promise<never> => { throw new Error("generic classifier should not run"); };
const turn = <T>(householdId: string, work: () => Promise<T>) => withTrustedRequestContext(
    { householdId, role: "elder" },
    work,
);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("a confirmed time change refreshes the reminder and invalidates prepared transport", async () => {
    await turn("replan-confirm", async () => {
        const appointment = await prepareConversationTurn(
            "Mai chín giờ bác đi khám ở Bạch Mai.",
            neverClassify,
        );
        const ride = await prepareConversationTurn("Gọi xe cho bác đi khám.", neverClassify);
        const rideInput = ride.task?.steps[0]?.input as Record<string, unknown>;
        const pendingRide = await (allTools.requestRide as unknown as Executable).execute({
            ...rideInput,
            preferredProvider: "any",
        });
        await recordTaskToolResults(ride.task!.taskId, [{ toolName: "requestRide", result: pendingRide }]);

        const proposed = await prepareConversationTurn(
            "Bệnh viện vừa đổi lịch sang hai giờ chiều.",
            neverClassify,
        );
        assert.equal(proposed.task?.taskId, appointment.task?.taskId);
        assert.equal(proposed.task?.context.appointmentTime, "09:00", "a proposal must not change the time");
        assert.equal(proposed.task?.context.pendingAppointmentTime, "14:00");
        assert.match(proposed.responseHint ?? "", /từ chín giờ sáng sang hai giờ chiều.*đúng không/i);
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 2);

        const confirmed = await prepareConversationTurn("Vâng.", neverClassify);
        assert.equal(confirmed.task?.taskId, appointment.task?.taskId);
        assert.equal(confirmed.task?.context.appointmentTime, "14:00");
        assert.equal(confirmed.task?.context.reminderTime, "13:00");
        assert.equal(confirmed.task?.context.pendingAppointmentTime, undefined);
        assert.equal(confirmed.task?.steps[0]?.status, "waiting_external");
        assert.deepEqual(confirmed.task?.steps[0]?.input, {
            date: confirmed.task?.context.appointmentDate,
            time: "14:00",
            destination: "Bạch Mai",
        });
        assert.equal(
            (confirmed.task?.steps[0]?.output as Record<string, unknown>).reminderTime,
            "13:00",
        );
        assert.match(confirmed.responseHint ?? "", /chuẩn bị xe theo giờ cũ đã hết hiệu lực/i);
        assert.match(confirmed.responseHint ?? "", /chuẩn bị lại xe/i);

        const staleRide = await getTask(ride.task!.taskId);
        assert.equal(staleRide?.status, "understanding");
        assert.equal(staleRide?.steps[0]?.status, "stale");
        assert.equal(staleRide?.context.rideStatus, "stale_appointment_time_changed");
        assert.equal(staleRide?.context.pendingActionId, undefined);
        assert.equal((await (await getScopedDb()).collection("pending_actions").find().toArray()).length, 0);

        const obsoleteConfirmation = await (allTools.confirmAction as unknown as Executable).execute({
            actionId: pendingRide.actionId,
        });
        assert.equal(obsoleteConfirmation.state, "failed");

        const later = await prepareConversationTurn("Ngày mai bác đi khám lúc mấy giờ?", neverClassify);
        assert.equal(later.task?.taskId, appointment.task?.taskId);
        assert.match(later.responseHint ?? "", /hai giờ chiều/);
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 2);
    });
});

test("rejecting the proposed change keeps the old appointment and reminder", async () => {
    await turn("replan-reject", async () => {
        const appointment = await prepareConversationTurn(
            "Mai chín giờ bác đi khám ở Bạch Mai.",
            neverClassify,
        );
        await prepareConversationTurn("Bệnh viện vừa đổi lịch sang hai giờ chiều.", neverClassify);
        const rejected = await prepareConversationTurn("Không, giữ giờ cũ.", neverClassify);

        assert.equal(rejected.task?.taskId, appointment.task?.taskId);
        assert.equal(rejected.task?.context.appointmentTime, "09:00");
        assert.equal(rejected.task?.context.reminderTime, "08:00");
        assert.equal(rejected.task?.context.pendingAppointmentTime, undefined);
        assert.match(rejected.responseHint ?? "", /giữ nguyên lịch khám lúc chín giờ sáng/i);

        const later = await prepareConversationTurn("Ngày mai bác đi khám lúc mấy giờ?", neverClassify);
        assert.match(later.responseHint ?? "", /chín giờ sáng/);
        assert.equal((await (await getScopedDb()).collection("tasks").find().toArray()).length, 1);
    });
});
