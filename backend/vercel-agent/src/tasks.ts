import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

import { getScopedDb } from "./scopedDb.js";

const TASKS = "tasks";

export const TASK_STATUSES = [
    "understanding",
    "needs_clarification",
    "ready",
    "executing",
    "waiting_external",
    "needs_human",
    "completed",
    "failed",
    "cancelled",
] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TaskStepStatus = "pending" | "executing" | "waiting_external" | "completed" | "stale" | "failed";

export interface TaskContext {
    [key: string]: unknown;
}

export interface TaskStep {
    stepId: string;
    name: string;
    status: TaskStepStatus;
    dependsOn?: string[];
    input?: unknown;
    output?: unknown;
    error?: string;
    startedAt?: string;
    completedAt?: string;
    staleAt?: string;
}

export interface Task {
    taskId: string;
    revision: number;
    supersedesTaskId?: string;
    invalidatedStepIds?: string[];
    preservedContextKeys?: string[];
    goal: string;
    status: TaskStatus;
    context: TaskContext;
    steps: TaskStep[];
    currentStep: number;
    clarification?: string;
    waitReason?: string;
    result?: unknown;
    error?: string;
    version: number;
    createdAt: string;
    updatedAt: string;
}

export interface NewTaskStep {
    stepId?: string;
    name: string;
    dependsOn?: string[];
    input?: unknown;
}

const bounded = (maximum: number) => z.string().trim().min(1).max(maximum);
const timestamp = bounded(64).refine((value) => Number.isFinite(Date.parse(value)), "Invalid timestamp.");
const stepSchema = z.object({
    stepId: bounded(120),
    name: bounded(240),
    status: z.enum(["pending", "executing", "waiting_external", "completed", "stale", "failed"]),
    dependsOn: z.array(bounded(120)).max(50).optional(),
    input: z.unknown().optional(),
    output: z.unknown().optional(),
    error: bounded(500).optional(),
    startedAt: timestamp.optional(),
    completedAt: timestamp.optional(),
    staleAt: timestamp.optional(),
}).strict();
const taskSchema = z.object({
    taskId: z.string().uuid(),
    revision: z.number().int().positive().safe().default(1),
    supersedesTaskId: z.string().uuid().optional(),
    invalidatedStepIds: z.array(bounded(120)).max(50).optional(),
    preservedContextKeys: z.array(bounded(120)).max(50).optional(),
    goal: bounded(1200),
    status: z.enum(TASK_STATUSES),
    context: z.record(z.unknown()),
    steps: z.array(stepSchema).max(50),
    currentStep: z.number().int().nonnegative(),
    clarification: bounded(500).optional(),
    waitReason: bounded(500).optional(),
    result: z.unknown().optional(),
    error: bounded(500).optional(),
    version: z.number().int().nonnegative().safe(),
    createdAt: timestamp,
    updatedAt: timestamp,
}).strict();
const newStepSchema = z.object({
    stepId: bounded(120).optional(),
    name: bounded(240),
    dependsOn: z.array(bounded(120)).max(50).optional(),
    input: z.unknown().optional(),
}).strict();

export class TaskNotFoundError extends Error {}
export class TaskConflictError extends Error {}
export class InvalidTaskTransitionError extends Error {}

function now(): string {
    return new Date().toISOString();
}

function cleanTask(value: unknown): Task {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new InvalidTaskTransitionError("Malformed task record.");
    }
    const { _id: _ignoredId, household_id: _ignoredHousehold, ...record } = value as Record<string, unknown>;
    const parsed = taskSchema.safeParse(record);
    if (!parsed.success || parsed.data.currentStep > parsed.data.steps.length) {
        throw new InvalidTaskTransitionError("Malformed task record.");
    }
    return parsed.data as Task;
}

function active(task: Task): void {
    if (["completed", "failed", "cancelled"].includes(task.status)) {
        throw new InvalidTaskTransitionError("A terminal task cannot change.");
    }
}

function clone(task: Task): Task {
    return structuredClone(task);
}

async function save(previous: Task, next: Task): Promise<Task> {
    next.version = previous.version + 1;
    next.updatedAt = now();
    const parsed = taskSchema.parse(next) as Task;
    const result = await (await getScopedDb()).collection(TASKS).updateOne(
        { taskId: previous.taskId, version: previous.version },
        { $set: parsed },
    );
    if (!result.matchedCount) throw new TaskConflictError("Task changed in another request.");
    return parsed;
}

export async function createTask(input: {
    goal: string;
    context?: TaskContext;
    steps?: NewTaskStep[];
    revision?: number;
    supersedesTaskId?: string;
    invalidatedStepIds?: string[];
    preservedContextKeys?: string[];
}): Promise<Task> {
    const goal = bounded(1200).parse(input.goal);
    const seeds = z.array(newStepSchema).max(50).parse(input.steps ?? []);
    const ids = new Set<string>();
    const steps = seeds.map((seed, index): TaskStep => {
        const stepId = seed.stepId ?? `step-${index + 1}`;
        if (ids.has(stepId)) throw new InvalidTaskTransitionError(`Duplicate step id: ${stepId}`);
        ids.add(stepId);
        return {
            stepId,
            name: seed.name,
            status: "pending",
            ...(seed.dependsOn ? { dependsOn: seed.dependsOn } : {}),
            ...(seed.input !== undefined ? { input: seed.input } : {}),
        };
    });
    const createdAt = now();
    const task = taskSchema.parse({
        taskId: randomUUID(),
        revision: input.revision ?? 1,
        ...(input.supersedesTaskId ? { supersedesTaskId: input.supersedesTaskId } : {}),
        ...(input.invalidatedStepIds ? { invalidatedStepIds: input.invalidatedStepIds } : {}),
        ...(input.preservedContextKeys ? { preservedContextKeys: input.preservedContextKeys } : {}),
        goal,
        status: "understanding",
        context: input.context ?? {},
        steps,
        currentStep: 0,
        version: 0,
        createdAt,
        updatedAt: createdAt,
    }) as Task;
    await (await getScopedDb()).collection(TASKS).insertOne(task);
    return task;
}

export async function getTask(taskId: string): Promise<Task | null> {
    const found = await (await getScopedDb()).collection(TASKS).findOne({ taskId });
    return found ? cleanTask(found) : null;
}

/** Most recently changed non-terminal task for the current household. */
export async function getActiveTask(): Promise<Task | null> {
    const found = await (await getScopedDb()).collection(TASKS).find({
        status: { $in: ["understanding", "needs_clarification", "ready", "executing", "waiting_external", "needs_human"] },
    }).sort({ updatedAt: -1 }).limit(1).toArray();
    return found[0] ? cleanTask(found[0]) : null;
}

/** Most recently changed task, including terminal history, for successor planning and read-only projection. */
export async function getLatestTask(): Promise<Task | null> {
    const found = await (await getScopedDb()).collection(TASKS).find({}).sort({ updatedAt: -1 }).limit(1).toArray();
    return found[0] ? cleanTask(found[0]) : null;
}

export async function getTaskByPendingActionId(actionId: string): Promise<Task | null> {
    const found = await (await getScopedDb()).collection(TASKS).find({}).sort({ updatedAt: -1 }).toArray();
    return found.map(cleanTask).find((task) => task.context.pendingActionId === actionId) ?? null;
}

async function requireTask(taskId: string): Promise<Task> {
    const task = await getTask(taskId);
    if (!task) throw new TaskNotFoundError("Task not found.");
    return task;
}

export async function updateTaskContext(taskId: string, patch: TaskContext): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const next = clone(previous);
    next.context = { ...next.context, ...patch };
    if (isDeepStrictEqual(previous.context, next.context)) return previous;
    return save(previous, next);
}

export async function removeTaskContext(taskId: string, keys: string[]): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const next = clone(previous);
    for (const key of keys) delete next.context[key];
    if (isDeepStrictEqual(previous.context, next.context)) return previous;
    return save(previous, next);
}

/** Add the one next step only when the task has no remaining live step. */
export async function ensureTaskStep(taskId: string, step: NewTaskStep): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const seed = newStepSchema.parse(step);
    const current = previous.steps[previous.currentStep];
    if (current && !["completed", "stale", "failed"].includes(current.status)) return previous;

    const next = clone(previous);
    const stepId = seed.stepId ?? `step-${next.steps.length + 1}`;
    if (next.steps.some((candidate) => candidate.stepId === stepId)) {
        throw new InvalidTaskTransitionError(`Duplicate step id: ${stepId}`);
    }
    next.steps.push({
        stepId,
        name: seed.name,
        status: "pending",
        ...(seed.dependsOn ? { dependsOn: seed.dependsOn } : {}),
        ...(seed.input !== undefined ? { input: seed.input } : {}),
    });
    next.currentStep = next.steps.length - 1;
    return save(previous, next);
}

/** Preserve the invalidated pending step for audit, then append its replanned replacement. */
export async function replacePendingTaskStep(taskId: string, step: NewTaskStep): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const current = previous.steps[previous.currentStep];
    if (!current || current.status !== "pending") {
        throw new InvalidTaskTransitionError("Only the current pending step can be replanned.");
    }
    const seed = newStepSchema.parse(step);
    const next = clone(previous);
    next.steps[next.currentStep] = { ...next.steps[next.currentStep], status: "stale", staleAt: now() };
    const stepId = seed.stepId ?? `step-${next.steps.length + 1}`;
    next.steps.push({
        stepId,
        name: seed.name,
        status: "pending",
        ...(seed.dependsOn ? { dependsOn: seed.dependsOn } : {}),
        ...(seed.input !== undefined ? { input: seed.input } : {}),
    });
    next.currentStep = next.steps.length - 1;
    return save(previous, next);
}

export async function readyTask(taskId: string): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    if (previous.status === "ready") return previous;
    if (!["understanding", "needs_clarification", "needs_human"].includes(previous.status)) {
        throw new InvalidTaskTransitionError("This task cannot become ready from its current state.");
    }
    const next = clone(previous);
    next.status = "ready";
    delete next.clarification;
    delete next.waitReason;
    return save(previous, next);
}

export async function clarifyTask(taskId: string, question: string): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const current = previous.steps[previous.currentStep];
    if (current?.status === "executing") {
        throw new InvalidTaskTransitionError("An executing step must complete or wait before clarification.");
    }
    const next = clone(previous);
    const clarification = bounded(500).parse(question);
    if (previous.status === "needs_clarification" && previous.clarification === clarification) return previous;
    next.status = "needs_clarification";
    next.clarification = clarification;
    delete next.waitReason;
    return save(previous, next);
}

export interface ExecuteTaskResult {
    task: Task;
    step: TaskStep;
    shouldExecute: boolean;
}

export async function executeTask(taskId: string): Promise<ExecuteTaskResult> {
    const previous = await requireTask(taskId);
    active(previous);
    if (previous.status !== "ready" && previous.status !== "executing") {
        throw new InvalidTaskTransitionError("The task must be ready before executing a step.");
    }

    const current = previous.steps[previous.currentStep];
    if (!current) throw new InvalidTaskTransitionError("The task has no remaining step to execute.");
    if (current.status === "executing") return { task: previous, step: current, shouldExecute: false };
    if (current.status !== "pending") throw new InvalidTaskTransitionError("The current step cannot execute.");

    const next = clone(previous);
    next.status = "executing";
    next.steps[next.currentStep] = { ...next.steps[next.currentStep], status: "executing", startedAt: now() };
    const task = await save(previous, next);
    return { task, step: task.steps[task.currentStep], shouldExecute: true };
}

/** Persist provider preparation without implying execution or completion. */
export async function recordTaskStepPreparation(taskId: string, stepId: string, output: unknown): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const current = previous.steps[previous.currentStep];
    if (!current || current.stepId !== stepId || current.status !== "executing") {
        throw new InvalidTaskTransitionError("Only the current executing step can be prepared.");
    }
    if (isDeepStrictEqual(current.output, output)) return previous;
    const next = clone(previous);
    next.steps[next.currentStep] = { ...current, output };
    return save(previous, next);
}

/** External execution or handoff starts waiting; neither completes real-world work. */
export async function recordExternalWait(
    taskId: string,
    stepId: string,
    output?: unknown,
    waitReason = "external_provider",
): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const current = previous.steps[previous.currentStep];
    if (!current || current.stepId !== stepId || current.status !== "executing") {
        throw new InvalidTaskTransitionError("Only the current executing step can record a handoff.");
    }
    const next = clone(previous);
    next.status = "waiting_external";
    next.waitReason = bounded(500).parse(waitReason);
    next.steps[next.currentStep] = {
        ...next.steps[next.currentStep],
        status: "waiting_external",
        ...(output !== undefined ? { output } : {}),
    };
    return save(previous, next);
}

/** A phone/app/web handoff starts external waiting; it never completes work. */
export function recordExternalHandoff(
    taskId: string,
    stepId: string,
    handoff?: unknown,
    waitReason = "external_handoff",
): Promise<Task> {
    return recordExternalWait(taskId, stepId, handoff, waitReason);
}

/** Refresh the assumptions of the appointment's existing wait step after an elder-confirmed change. */
export async function refreshWaitingTaskStep(
    taskId: string,
    input: unknown,
    output: unknown,
): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const current = previous.steps[previous.currentStep];
    if (previous.status !== "waiting_external" || current?.status !== "waiting_external") {
        throw new InvalidTaskTransitionError("Only the current external wait step can be refreshed.");
    }
    const next = clone(previous);
    next.steps[next.currentStep] = { ...current, input, output };
    return save(previous, next);
}

/** Explicitly invalidate an existing prepared task when its appointment assumptions change. */
export async function invalidateTask(
    taskId: string,
    reason: string,
    context: TaskContext = {},
): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const staleAt = now();
    const next = clone(previous);
    next.steps = next.steps.map((step) => ["completed", "failed", "stale"].includes(step.status)
        ? step
        : { ...step, status: "stale", staleAt });
    next.currentStep = next.steps.length;
    next.status = "understanding";
    next.waitReason = bounded(500).parse(reason);
    next.context = { ...next.context, ...context };
    delete next.context.pendingActionId;
    delete next.context.pendingToolName;
    return save(previous, next);
}

export async function resumeTask(taskId: string, newContext: TaskContext = {}): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    if (!["needs_clarification", "waiting_external", "needs_human"].includes(previous.status)) {
        throw new InvalidTaskTransitionError("Only a paused task can resume.");
    }
    const next = clone(previous);
    next.context = { ...next.context, ...newContext };
    next.status = "ready";
    delete next.clarification;
    delete next.waitReason;
    const current = next.steps[next.currentStep];
    if (current?.status === "waiting_external") current.status = "pending";
    return save(previous, next);
}

export async function completeTaskStep(taskId: string, stepId: string, output?: unknown): Promise<Task> {
    const previous = await requireTask(taskId);
    const selected = previous.steps.find((step) => step.stepId === stepId);
    if (!selected) throw new InvalidTaskTransitionError("Task step not found.");
    if (selected.status === "completed") return previous;
    active(previous);
    if (previous.steps[previous.currentStep]?.stepId !== stepId || !["executing", "waiting_external"].includes(selected.status)) {
        throw new InvalidTaskTransitionError("Only the current started step can complete.");
    }
    if (selected.status === "waiting_external" && output === undefined) {
        throw new InvalidTaskTransitionError("Observed external outcome is required before completion.");
    }

    const next = clone(previous);
    next.steps[next.currentStep] = {
        ...next.steps[next.currentStep],
        status: "completed",
        ...(output !== undefined ? { output } : {}),
        completedAt: now(),
    };
    do next.currentStep += 1;
    while (["completed", "stale"].includes(next.steps[next.currentStep]?.status ?? ""));
    if (next.currentStep === next.steps.length) {
        next.status = next.steps.some((step) => step.status === "stale") ? "understanding" : "completed";
    } else {
        next.status = "ready";
    }
    return save(previous, next);
}

/** Invalidate only future work; completed and active work retain their audit meaning. */
export async function markTaskStepStale(taskId: string, stepId: string): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const index = previous.steps.findIndex((step) => step.stepId === stepId);
    if (index < 0) throw new InvalidTaskTransitionError("Task step not found.");
    const selected = previous.steps[index];
    if (selected.status === "stale") return previous;
    if (index <= previous.currentStep || selected.status !== "pending") {
        throw new InvalidTaskTransitionError("Only a pending future step can become stale.");
    }
    const next = clone(previous);
    next.steps[index] = { ...selected, status: "stale", staleAt: now() };
    return save(previous, next);
}

export async function needHumanTask(taskId: string, reason: string): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const waitReason = bounded(500).parse(reason);
    if (previous.status === "needs_human" && previous.waitReason === waitReason) return previous;
    const next = clone(previous);
    next.status = "needs_human";
    next.waitReason = waitReason;
    return save(previous, next);
}

export async function completeTask(taskId: string, result?: unknown): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    if (previous.status === "waiting_external") {
        throw new InvalidTaskTransitionError("A handoff is not evidence that external work completed.");
    }
    if (previous.steps.length > 0) {
        throw new InvalidTaskTransitionError("A task with steps completes through its current step.");
    }
    const next = clone(previous);
    next.status = "completed";
    if (result !== undefined) next.result = result;
    return save(previous, next);
}

export async function failTask(taskId: string, error: string, output?: unknown): Promise<Task> {
    const previous = await requireTask(taskId);
    active(previous);
    const next = clone(previous);
    next.status = "failed";
    next.error = bounded(500).parse(error);
    const current = next.steps[next.currentStep];
    if (current && current.status !== "completed") {
        current.status = "failed";
        current.error = next.error;
        if (output !== undefined) current.output = output;
    }
    return save(previous, next);
}

export async function cancelTask(taskId: string): Promise<Task> {
    const previous = await requireTask(taskId);
    if (previous.status === "cancelled") return previous;
    active(previous);
    const next = clone(previous);
    next.status = "cancelled";
    return save(previous, next);
}
