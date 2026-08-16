import { getActionStatus } from "./actionStatus.js";
import { sanitizeHandoffActions, type SafeHandoffAction } from "./handoffs.js";
import { getPendingActionProjection, policyOf } from "./safety.js";
import { getLatestTask, getTask, type Task } from "./tasks.js";

const CONTEXT_KEYS = [
    "taskType",
    "appointmentDate",
    "appointmentDateText",
    "appointmentTime",
    "destination",
    "specialty",
    "pendingAppointmentTime",
    "pendingPreviousAppointmentTime",
    "locationStatus",
    "locationSource",
    "locationLimitation",
    "currentLocationLabel",
    "destinationIntent",
    "homeAddressStatus",
    "navigationStatus",
] as const;
const REQUIRED_APPOINTMENT_FIELDS = ["appointmentDate", "appointmentTime", "destination"] as const;
const PROVIDER_STATES = new Set(["prepared", "handed_off", "waiting_external", "completed", "failed"]);
const EVIDENCE_KEYS = [
    "providerConfirmationId",
    "appointmentId",
    "appointmentDate",
    "appointmentTime",
    "destination",
    "source",
    "sandbox",
] as const;

function record(value: unknown): Record<string, unknown> | null {
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function pick(source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
    return Object.fromEntries(keys.flatMap((key) => source[key] !== undefined ? [[key, source[key]]] : []));
}

function externalProjection(task: Task) {
    const step = task.steps[task.currentStep] ?? task.steps.at(-1);
    const output = record(step?.output);
    if (!output) return null;
    const handoffActions = sanitizeHandoffActions(output.actions, "elder");
    if (output.handoffAvailable === true && handoffActions.length) {
        return {
            provider: handoffActions[0].provider,
            state: "handed_off" as const,
            sandbox: task.context.locationSource === "demo_adapter",
            requestId: null,
            evidence: null,
            error: null,
            actions: handoffActions,
            navigationStarted: output.navigationStarted === true,
            callStarted: output.callStarted === true,
        };
    }
    if (!PROVIDER_STATES.has(String(output.state))) return null;
    const data = record(output.data);
    const evidence = record(output.evidence);
    return {
        provider: typeof output.provider === "string" ? output.provider : null,
        state: output.state,
        sandbox: data?.sandbox === true || evidence?.sandbox === true,
        requestId: typeof data?.requestId === "string" ? data.requestId : null,
        evidence: evidence ? pick(evidence, EVIDENCE_KEYS) : null,
        error: typeof output.error === "string" ? output.error : null,
        actions: [] as SafeHandoffAction[],
        navigationStarted: null,
        callStarted: null,
    };
}

export interface DemoInterventionProjection {
    kind: "scam_block" | "emergency_handoff";
    classification: "BLOCK_OR_ESCALATE" | "HUMAN_OR_EXTERNAL_ESCALATION";
    reason: string;
    blocksOrdinaryTools: boolean;
    action: null | (SafeHandoffAction & { state: "handed_off"; callStarted: false });
}

export async function buildDemoProjection(taskId?: string, intervention: DemoInterventionProjection | null = null) {
    const task = taskId ? await getTask(taskId) : await getLatestTask();
    if (!task) return { source: "backend" as const, task: null, safety: null, externalAction: null, replan: null, intervention };

    const context = pick(task.context, CONTEXT_KEYS);
    const missingFields = task.context.taskType === "appointment"
        ? REQUIRED_APPOINTMENT_FIELDS.filter((key) => typeof task.context[key] !== "string")
        : task.context.taskType === "location_recovery" && typeof task.context.destination !== "string"
            ? ["destination"]
        : [];
    const actionId = typeof task.context.pendingActionId === "string" ? task.context.pendingActionId : null;
    const action = actionId ? await getActionStatus(actionId, "elder") : null;
    const pending = actionId ? await getPendingActionProjection(actionId) : null;
    const externalAction = externalProjection(task);
    const toolName = pending?.toolName
        ?? (typeof task.context.pendingToolName === "string" ? task.context.pendingToolName : null);

    return {
        source: "backend" as const,
        task: {
            taskId: task.taskId,
            revision: task.revision,
            goal: task.goal,
            status: task.status,
            version: task.version,
            context,
            missingFields,
            clarification: task.clarification ?? null,
            steps: task.steps.map((step, index) => ({
                stepId: step.stepId,
                kind: task.context.taskType === "appointment" ? "clinic_sandbox_request" : "task_step",
                name: step.name,
                status: step.status,
                dependsOn: step.dependsOn ?? [],
                input: record(step.input) ? pick(record(step.input)!, ["date", "time", "destination", "origin", "contactName", "location"]) : null,
                error: step.error ?? null,
                active: index === task.currentStep && !["completed", "failed", "cancelled"].includes(task.status),
            })),
            activeStepId: task.steps[task.currentStep]?.stepId ?? null,
            error: task.error ?? null,
        },
        safety: {
            classification: toolName ? policyOf(toolName) : externalAction?.state === "handed_off" && task.context.taskType === "location_recovery" ? "SELF_SERVICE" : null,
            confirmationOwner: action?.state === "pending_elder" ? "elder" as const : "none" as const,
            actionId,
            actionState: action?.state ?? null,
            expiresAt: pending?.expiresAt ?? null,
            summary: pending?.summary ?? null,
        },
        externalAction,
        replan: task.supersedesTaskId ? {
            supersedesTaskId: task.supersedesTaskId,
            invalidatedStepIds: task.invalidatedStepIds ?? [],
            preservedContextKeys: task.preservedContextKeys ?? [],
        } : null,
        intervention,
    };
}
