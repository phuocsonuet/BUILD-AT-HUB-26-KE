import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-external-actions-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { createTask, readyTask } = await import("../src/tasks.js");
const { externalActionAdapter } = await import("../src/externalActions.js");
const { clinicSandboxProvider } = await import("../src/providers/clinicSandbox.js");

const turn = <T>(work: () => Promise<T>) => withTrustedRequestContext(
    { householdId: "external-action-household", role: "elder" },
    work,
);
const adapter = externalActionAdapter(clinicSandboxProvider);

after(() => rmSync(dataDir, { recursive: true, force: true }));

async function task(outcome: "waiting" | "completed" | "failed", mode: "automated" | "handoff" = "automated") {
    const created = await turn(() => createTask({
        goal: "Liên hệ phòng khám mô phỏng",
        steps: [{ stepId: "clinic", name: "Gửi yêu cầu đến phòng khám mô phỏng" }],
    }));
    await turn(() => readyTask(created.taskId));
    return {
        taskId: created.taskId,
        input: { appointmentDate: "2026-08-16", appointmentTime: "09:00", destination: "Bạch Mai", mode, outcome },
    } as const;
}

test("prepared, handed-off, and waiting states remain distinct from completion", async () => {
    const handoff = await task("completed", "handoff");
    const prepared = await turn(() => adapter.prepare(handoff.taskId, handoff.input));
    assert.equal(prepared.result.state, "prepared");
    assert.equal(prepared.task.status, "executing");

    const handedOff = await turn(() => adapter.execute(handoff.taskId));
    assert.equal(handedOff.result.state, "handed_off");
    assert.equal(handedOff.task.status, "waiting_external");
    const handoffObservation = await turn(() => adapter.observe(handoff.taskId));
    assert.equal(handoffObservation.result.state, "handed_off");
    const stillWaiting = await turn(() => adapter.resume(handoff.taskId));
    assert.equal(stillWaiting.task.status, "waiting_external", "a handoff is never completion evidence");

    const automated = await task("waiting");
    await turn(() => adapter.prepare(automated.taskId, automated.input));
    const waiting = await turn(() => adapter.execute(automated.taskId));
    assert.equal(waiting.result.state, "waiting_external");
    assert.equal(waiting.task.status, "waiting_external");
    const observation = await turn(() => adapter.observe(automated.taskId));
    assert.equal(observation.result.state, "waiting_external");
    const resumed = await turn(() => adapter.resume(automated.taskId));
    assert.equal(resumed.task.status, "waiting_external", "provider execution is not completion");
});

test("browser-observed provider evidence completes the automated external action", async () => {
    const candidate = await task("completed");
    await turn(() => adapter.prepare(candidate.taskId, candidate.input));
    await turn(() => adapter.execute(candidate.taskId));
    const observation = await turn(() => adapter.observe(candidate.taskId));
    assert.equal(observation.result.state, "completed");
    if (observation.result.state !== "completed") assert.fail("Expected browser confirmation evidence.");
    assert.equal(observation.result.evidence.source, "sandbox_browser");
    assert.equal(observation.result.evidence.appointmentTime, "09:00");
    assert.equal(observation.result.evidence.destination, "Bạch Mai");
    const completed = await turn(() => adapter.resume(candidate.taskId));
    assert.equal(completed.task.status, "completed");
    assert.match(JSON.stringify(completed.task.steps[0].output), /DEMO-/);
});

test("a browser-observed provider failure fails the task without completion evidence", async () => {
    const candidate = await task("failed");
    await turn(() => adapter.prepare(candidate.taskId, candidate.input));
    await turn(() => adapter.execute(candidate.taskId));
    const observation = await turn(() => adapter.observe(candidate.taskId));
    assert.equal(observation.result.state, "failed");
    const failed = await turn(() => adapter.resume(candidate.taskId));
    assert.equal(failed.task.status, "failed");
    assert.equal(failed.task.steps[0].status, "failed");
});

test("repeated prepare and execute do not repeat provider operations", async () => {
    const candidate = await task("waiting");
    const prepared = await turn(() => adapter.prepare(candidate.taskId, candidate.input));
    const prepareReplay = await turn(() => adapter.prepare(candidate.taskId, candidate.input));
    assert.equal(prepareReplay.task.version, prepared.task.version);

    const executed = await turn(() => adapter.execute(candidate.taskId));
    const executeReplay = await turn(() => adapter.execute(candidate.taskId));
    assert.equal(executeReplay.task.version, executed.task.version);
    assert.deepEqual(executeReplay.result, executed.result);
});
