import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-tasks-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { withTrustedRequestContext } = await import("../src/requestContext.js");
const {
    TASK_STATUSES,
    cancelTask,
    clarifyTask,
    completeTask,
    completeTaskStep,
    createTask,
    executeTask,
    getActiveTask,
    failTask,
    getTask,
    markTaskStepStale,
    readyTask,
    recordExternalHandoff,
    resumeTask,
    updateTaskContext,
} = await import("../src/agents/index.js");

const turn = <T>(work: () => Promise<T>) => withTrustedRequestContext(
    { householdId: "task-household", role: "elder" },
    work,
);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("task states cover the Milestone 1 lifecycle", () => {
    assert.deepEqual(TASK_STATUSES, [
        "understanding",
        "needs_clarification",
        "ready",
        "executing",
        "waiting_external",
        "needs_human",
        "completed",
        "failed",
        "cancelled",
    ]);
});

test("create, retrieve, and update confirmed task context across turns", async () => {
    const created = await turn(() => createTask({
        goal: "Complete a service request",
        context: { service: "community centre" },
        steps: [
            { stepId: "collect", name: "Collect the required details" },
            { stepId: "submit", name: "Submit the request" },
        ],
    }));
    assert.equal(created.status, "understanding");
    assert.equal(created.version, 0);

    const laterTurn = await turn(() => getTask(created.taskId));
    assert.equal(laterTurn?.goal, "Complete a service request");
    assert.equal((await turn(() => getActiveTask()))?.taskId, created.taskId);

    await turn(() => clarifyTask(created.taskId, "Bà muốn thực hiện lúc nào ạ?"));
    const resumed = await turn(() => resumeTask(created.taskId, { when: "sáng mai" }));
    assert.deepEqual(resumed.context, {
        service: "community centre",
        when: "sáng mai",
    });
    assert.equal(resumed.status, "ready");

    const sameContext = await turn(() => updateTaskContext(created.taskId, { when: "sáng mai" }));
    assert.equal(sameContext.version, resumed.version);
    const updated = await turn(() => updateTaskContext(created.taskId, { reference: "A-12" }));
    assert.equal(updated.version, resumed.version + 1);
    assert.equal(updated.context.reference, "A-12");
});

test("advancing steps is durable and completed work cannot execute again", async () => {
    const created = await turn(() => createTask({
        goal: "Complete two ordered steps",
        steps: [
            { stepId: "first", name: "First step" },
            { stepId: "second", name: "Second step" },
        ],
    }));
    await turn(() => readyTask(created.taskId));

    const first = await turn(() => executeTask(created.taskId));
    assert.equal(first.step.stepId, "first");
    assert.equal(first.shouldExecute, true);
    const duplicateClaim = await turn(() => executeTask(created.taskId));
    assert.equal(duplicateClaim.step.stepId, "first");
    assert.equal(duplicateClaim.shouldExecute, false);

    const advanced = await turn(() => completeTaskStep(created.taskId, "first", { saved: true }));
    assert.equal(advanced.status, "ready");
    assert.equal(advanced.currentStep, 1);
    const replay = await turn(() => completeTaskStep(created.taskId, "first", { saved: true }));
    assert.equal(replay.version, advanced.version);

    const second = await turn(() => executeTask(created.taskId));
    assert.equal(second.step.stepId, "second");
    assert.equal(second.shouldExecute, true);
    const completed = await turn(() => completeTaskStep(created.taskId, "second"));
    assert.equal(completed.status, "completed");
    await assert.rejects(() => turn(() => executeTask(created.taskId)), /terminal task/);
});

test("a dependent future step can be marked stale without changing completed work", async () => {
    const created = await turn(() => createTask({
        goal: "Use confirmed information in order",
        steps: [
            { stepId: "source", name: "Confirm source information" },
            { stepId: "dependent", name: "Use the source information" },
        ],
    }));
    await turn(() => readyTask(created.taskId));
    await turn(() => executeTask(created.taskId));
    const stale = await turn(() => markTaskStepStale(created.taskId, "dependent"));
    assert.equal(stale.steps[0].status, "executing");
    assert.equal(stale.steps[1].status, "stale");
    assert.ok(stale.steps[1].staleAt);
    const replay = await turn(() => markTaskStepStale(created.taskId, "dependent"));
    assert.equal(replay.version, stale.version);
    const completedSource = await turn(() => completeTaskStep(created.taskId, "source"));
    assert.equal(completedSource.steps[0].status, "completed");
    assert.equal(completedSource.steps[1].status, "stale");
    assert.equal(completedSource.status, "understanding");
});

test("an external handoff waits for an observed outcome instead of completing the task", async () => {
    const created = await turn(() => createTask({
        goal: "Ask an external service to finish work",
        steps: [{ stepId: "external", name: "Contact the external service" }],
    }));
    await turn(() => readyTask(created.taskId));
    await turn(() => executeTask(created.taskId));
    const handedOff = await turn(() => recordExternalHandoff(created.taskId, "external", { kind: "phone" }));
    assert.equal(handedOff.status, "waiting_external");
    assert.equal(handedOff.steps[0].status, "waiting_external");
    await assert.rejects(() => turn(() => completeTask(created.taskId)), /handoff is not evidence/);
    await assert.rejects(() => turn(() => completeTaskStep(created.taskId, "external")), /Observed external outcome/);

    const done = await turn(() => completeTaskStep(created.taskId, "external", { confirmation: "ABC-123" }));
    assert.equal(done.status, "completed");
    assert.deepEqual(done.steps[0].output, { confirmation: "ABC-123" });
});

test("failed and cancelled tasks are terminal", async () => {
    const failedCandidate = await turn(() => createTask({
        goal: "Try another service",
        steps: [{ name: "Call service" }],
    }));
    await turn(() => failTask(failedCandidate.taskId, "Service unavailable"));
    const failed = await turn(() => getTask(failedCandidate.taskId));
    assert.equal(failed?.status, "failed");
    assert.equal(failed?.steps[0].status, "failed");

    const cancelledCandidate = await turn(() => createTask({ goal: "Stop this task" }));
    const cancelled = await turn(() => cancelTask(cancelledCandidate.taskId));
    assert.equal(cancelled.status, "cancelled");
    const replay = await turn(() => cancelTask(cancelledCandidate.taskId));
    assert.equal(replay.version, cancelled.version);
});
