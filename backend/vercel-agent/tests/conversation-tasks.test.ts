import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-conversation-tasks-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const {
    prepareConversationTurn,
    recordTaskToolResults,
    toolsForTaskTurn,
} = await import("../src/conversationTasks.js");

const turn = <T>(householdId: string, work: () => Promise<T>) => withTrustedRequestContext(
    { householdId, role: "elder" },
    work,
);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("a conversational goal creates one durable task and asks for missing information", async () => {
    await turn("conversation-create", async () => {
        const result = await prepareConversationTurn("Mai bác có việc quan trọng.", async ({ activeTask }) => {
            assert.equal(activeTask, null);
            return {
                kind: "create",
                goal: "Việc quan trọng ngày mai",
                confirmedContext: { date: "ngày mai" },
                clarificationQuestion: "Bác cần Kề giúp việc gì ạ?",
            };
        });

        assert.equal(result.task?.status, "needs_clarification");
        assert.equal(result.task?.context.date, "ngày mai");
        assert.equal(result.task?.clarification, "Bác cần Kề giúp việc gì ạ?");
        assert.deepEqual(toolsForTaskTurn({ readInformation: {} }, result), {});
    });
});

test("an indirect clarification answer continues the same task", async () => {
    await turn("conversation-followup", async () => {
        const first = await prepareConversationTurn("Mai bác có việc quan trọng.", async () => ({
            kind: "create",
            goal: "Việc quan trọng ngày mai",
            confirmedContext: { date: "ngày mai" },
            clarificationQuestion: "Mấy giờ ạ?",
        }));
        const second = await prepareConversationTurn("Lúc chín giờ.", async ({ activeTask }) => {
            assert.equal(activeTask?.taskId, first.task?.taskId);
            return {
                kind: "continue",
                confirmedContext: { time: "09:00" },
                clarificationQuestion: "Bác cần Kề giúp việc gì ạ?",
            };
        });

        assert.equal(second.task?.taskId, first.task?.taskId);
        assert.deepEqual(second.task?.context, { date: "ngày mai", time: "09:00" });
    });
});

test("repeating the same goal cannot create a duplicate task", async () => {
    await turn("conversation-deduplicate", async () => {
        const first = await prepareConversationTurn("Nhắc bác gọi cho Lan.", async () => ({
            kind: "create",
            goal: "Gọi cho Lan",
            confirmedContext: {},
            clarificationQuestion: "Bác muốn gọi lúc nào ạ?",
        }));
        const repeated = await prepareConversationTurn("Việc gọi cho Lan ấy.", async () => ({
            kind: "create",
            goal: "Gọi cho Lan",
            confirmedContext: {},
            clarificationQuestion: "Bác muốn gọi lúc nào ạ?",
        }));

        assert.equal(repeated.task?.taskId, first.task?.taskId);
        const stored = await (await getScopedDb()).collection("tasks").find().toArray();
        assert.equal(stored.length, 1);
    });
});

test("confirmed slots are loaded and reused on a later turn", async () => {
    await turn("conversation-context", async () => {
        await prepareConversationTurn("Ngày mai lúc chín giờ bác có việc.", async () => ({
            kind: "create",
            goal: "Việc ngày mai",
            confirmedContext: { date: "ngày mai", time: "09:00" },
            clarificationQuestion: "Bác cần làm việc gì ạ?",
        }));
        const continued = await prepareConversationTurn("Là gọi cho Lan.", async ({ activeTask }) => {
            assert.deepEqual(activeTask?.context, { date: "ngày mai", time: "09:00" });
            return {
                kind: "continue",
                confirmedContext: { purpose: "gọi cho Lan" },
                nextStep: { name: "Chuẩn bị gọi cho Lan", input: { time: "09:00" } },
            };
        });

        assert.equal(continued.task?.status, "ready");
        assert.equal(continued.task?.steps[continued.task.currentStep]?.input &&
            (continued.task.steps[continued.task.currentStep].input as { time: string }).time, "09:00");
        assert.match(continued.taskPrompt, /09:00/);
    });
});

test("an unrelated utterance leaves the active task unchanged", async () => {
    await turn("conversation-unrelated", async () => {
        const first = await prepareConversationTurn("Ngày mai bác có việc.", async () => ({
            kind: "create",
            goal: "Việc ngày mai",
            confirmedContext: { date: "ngày mai" },
            clarificationQuestion: "Bác cần Kề giúp việc gì ạ?",
        }));
        const unrelated = await prepareConversationTurn("Hôm nay trời thế nào?", async () => ({
            kind: "ignore",
            confirmedContext: {},
        }));

        assert.equal(unrelated.task?.taskId, first.task?.taskId);
        assert.equal(unrelated.task?.version, first.task?.version);
        assert.match(unrelated.taskPrompt, /unrelated/);
        const available = { getWeather: {} };
        assert.equal(toolsForTaskTurn(available, unrelated), available);
    });
});

test("tool results advance one step but pending confirmation does not complete it", async () => {
    await turn("conversation-tool-result", async () => {
        const prepared = await prepareConversationTurn("Gửi lời nhắn cho Lan.", async () => ({
            kind: "create",
            goal: "Nhắn cho Lan",
            confirmedContext: { recipient: "Lan" },
            nextStep: { name: "Gửi lời nhắn" },
        }));
        const pending = await recordTaskToolResults(prepared.task!.taskId, [{
            toolName: "sendEmail",
            result: { state: "pending_elder", actionId: "ACTION01" },
        }]);
        assert.equal(pending?.status, "executing");
        assert.equal(pending?.context.pendingActionId, "ACTION01");

        const confirmationTurn = await prepareConversationTurn("Vâng.", async () => ({
            kind: "continue",
            confirmedContext: {},
        }));
        const allowed = toolsForTaskTurn({ sendEmail: {}, confirmAction: {}, cancelAction: {} }, confirmationTurn);
        assert.deepEqual(Object.keys(allowed), ["confirmAction", "cancelAction"]);

        const completed = await recordTaskToolResults(prepared.task!.taskId, [{
            toolName: "confirmAction",
            result: { state: "completed", result: { messageId: "provider-evidence" } },
        }]);
        assert.equal(completed?.status, "completed");
    });
});

test("an external handoff remains waiting instead of becoming completed", async () => {
    await turn("conversation-external", async () => {
        const prepared = await prepareConversationTurn("Chuẩn bị yêu cầu bên ngoài.", async () => ({
            kind: "create",
            goal: "Yêu cầu dịch vụ bên ngoài",
            confirmedContext: {},
            nextStep: { name: "Chuẩn bị yêu cầu" },
        }));
        const waiting = await recordTaskToolResults(prepared.task!.taskId, [{
            toolName: "prepareExternalRequest",
            result: {
                state: "completed",
                result: {
                    bookingIsManual: true,
                    actions: [{ kind: "open_app", url: "https://example.com" }],
                },
            },
        }]);
        assert.equal(waiting?.status, "waiting_external");
        assert.equal(waiting?.steps[waiting.currentStep]?.status, "waiting_external");

        const later = await prepareConversationTurn("Việc đó tới đâu rồi?", async () => ({
            kind: "continue",
            confirmedContext: {},
        }));
        assert.equal(later.task?.taskId, prepared.task?.taskId);
        assert.equal(later.task?.status, "waiting_external");
    });
});

test("an error-shaped tool result fails rather than completes the task", async () => {
    await turn("conversation-failure", async () => {
        const prepared = await prepareConversationTurn("Lấy thông tin cần thiết.", async () => ({
            kind: "create",
            goal: "Lấy thông tin",
            confirmedContext: {},
            nextStep: { name: "Đọc thông tin" },
        }));
        const failed = await recordTaskToolResults(prepared.task!.taskId, [{
            toolName: "readInformation",
            result: { error: "provider unavailable" },
        }]);
        assert.equal(failed?.status, "failed");
        assert.equal(failed?.steps[failed.currentStep]?.status, "failed");
    });
});
