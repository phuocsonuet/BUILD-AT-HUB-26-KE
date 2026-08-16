import {
    completeTaskStep,
    executeTask,
    failTask,
    getTask,
    recordExternalWait,
    recordTaskStepPreparation,
    type Task,
} from "./tasks.js";

export type ExternalActionResult =
    | { state: "prepared"; provider: string; data: unknown }
    | { state: "handed_off"; provider: string; data: unknown }
    | { state: "waiting_external"; provider: string; data: unknown }
    | { state: "completed"; provider: string; evidence: Record<string, unknown> }
    | { state: "failed"; provider: string; error: string };

export interface ExternalActionProvider<Input> {
    readonly id: string;
    prepare(input: Input): Promise<Extract<ExternalActionResult, { state: "prepared" }>>;
    execute(prepared: Extract<ExternalActionResult, { state: "prepared" }>): Promise<Extract<ExternalActionResult, { state: "handed_off" | "waiting_external" | "failed" }>>;
    observe(execution: Extract<ExternalActionResult, { state: "handed_off" | "waiting_external" }>): Promise<Exclude<ExternalActionResult, { state: "prepared" }>>;
}

function currentResult(task: Task, provider: string): ExternalActionResult {
    const value = task.steps[task.currentStep]?.output;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("External action state is missing.");
    const result = value as ExternalActionResult;
    if (result.provider !== provider) throw new Error("External action provider does not match the task step.");
    return result;
}

async function requireTask(taskId: string): Promise<Task> {
    const task = await getTask(taskId);
    if (!task) throw new Error("Task not found.");
    return task;
}

/** One bounded adapter: each method performs at most one provider operation. */
export function externalActionAdapter<Input>(provider: ExternalActionProvider<Input>) {
    async function observe(taskId: string) {
        const task = await requireTask(taskId);
        const execution = currentResult(task, provider.id);
        if (execution.state !== "handed_off" && execution.state !== "waiting_external") {
            throw new Error("Only an external wait can be observed.");
        }
        const result = await provider.observe(execution);
        if (result.provider !== provider.id) throw new Error("Provider returned the wrong identity.");
        return { task, result };
    }

    return {
        async prepare(taskId: string, input: Input) {
            const started = await executeTask(taskId);
            if (!started.shouldExecute && started.step.output) {
                return { task: started.task, result: currentResult(started.task, provider.id) };
            }
            const result = await provider.prepare(input);
            if (result.provider !== provider.id) throw new Error("Provider returned the wrong identity.");
            const task = await recordTaskStepPreparation(taskId, started.step.stepId, result);
            return { task, result };
        },

        async execute(taskId: string) {
            const before = await requireTask(taskId);
            if (before.status === "waiting_external") return { task: before, result: currentResult(before, provider.id) };
            const prepared = currentResult(before, provider.id);
            if (prepared.state !== "prepared") throw new Error("External action must be prepared before execution.");
            const result = await provider.execute(prepared);
            if (result.provider !== provider.id) throw new Error("Provider returned the wrong identity.");
            if (result.state === "failed") {
                return { task: await failTask(taskId, result.error, result), result };
            }
            const task = await recordExternalWait(taskId, before.steps[before.currentStep].stepId, result, result.state);
            return { task, result };
        },

        observe,

        async resume(taskId: string) {
            const { task: before, result: observation } = await observe(taskId);
            if (observation.provider !== provider.id) throw new Error("Observation provider does not match the adapter.");
            if (observation.state === "handed_off" || observation.state === "waiting_external") {
                return { task: before, result: observation };
            }
            if (observation.state === "failed") {
                return { task: await failTask(taskId, observation.error, observation), result: observation };
            }
            if (!Object.keys(observation.evidence).length) throw new Error("External completion evidence is required.");
            const step = before.steps[before.currentStep];
            return { task: await completeTaskStep(taskId, step.stepId, observation), result: observation };
        },
    };
}
