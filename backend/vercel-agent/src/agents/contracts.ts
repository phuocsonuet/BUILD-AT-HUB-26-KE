import { z } from "zod";

/** The complete C3 lifecycle. Anything not explicitly allowed is refused. */
export const CASE_STATUSES = [
    "collecting", "awaiting_elder", "awaiting_caregiver", "ready_to_handoff",
    "awaiting_external", "completed", "failed", "cancelled",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const TERMINAL_CASE_STATUSES: ReadonlySet<CaseStatus> = new Set(["completed", "failed", "cancelled"]);
const transitions: Record<CaseStatus, readonly CaseStatus[]> = {
    collecting: ["awaiting_elder", "awaiting_caregiver", "failed", "cancelled"],
    awaiting_elder: ["collecting", "failed", "cancelled"],
    awaiting_caregiver: ["ready_to_handoff", "failed", "cancelled"],
    ready_to_handoff: ["awaiting_external", "failed", "cancelled"],
    awaiting_external: ["completed", "failed", "cancelled"],
    completed: [], failed: [], cancelled: [],
};
export function canTransition(from: CaseStatus, to: CaseStatus): boolean { return transitions[from].includes(to); }

export type CaseActor = "coordinator" | "elder" | "caregiver" | "handoff_executor" | "external" | "system";
export type EventOperation = "create" | "advance" | "evidence" | "cancel" | "failure";
export type EventReason = "created" | "clarification_needed" | "caregiver_review_needed" | "elder_evidence" | "caregiver_evidence" | "caregiver_approved" | "handoff_receipt" | "external_outcome" | "cancelled_by_human" | "decision_invalid" | "decision_error" | "decision_budget_exhausted" | "system_failure";

/** Authority is a second gate after transition validity. */
export function isActorAllowed(actor: CaseActor, from: CaseStatus, to: CaseStatus): boolean {
    if (!canTransition(from, to)) return false;
    if (actor === "coordinator") return from === "collecting" && (to === "awaiting_elder" || to === "awaiting_caregiver");
    if (actor === "elder") return (from === "awaiting_elder" && to === "collecting") || (!TERMINAL_CASE_STATUSES.has(from) && to === "cancelled");
    if (actor === "caregiver") return (from === "awaiting_elder" && to === "collecting") || (from === "awaiting_caregiver" && to === "ready_to_handoff") || (from === "awaiting_external" && to === "completed") || (!TERMINAL_CASE_STATUSES.has(from) && to === "cancelled");
    if (actor === "handoff_executor") return from === "ready_to_handoff" && to === "awaiting_external";
    if (actor === "external") return from === "awaiting_external" && to === "completed";
    return actor === "system" && !TERMINAL_CASE_STATUSES.has(from) && to === "failed";
}

const bounded = z.string().trim().min(1).max(240);
export const coordinatorDecisionSchema = z.object({
    status: z.enum(["awaiting_elder", "awaiting_caregiver"]),
    prompt: bounded,
}).strict();
export type CoordinatorDecision = z.infer<typeof coordinatorDecisionSchema>;

export const createPayloadSchema = z.object({ case_type: z.string().trim().min(1).max(80), goal_text: z.string().trim().min(1).max(1200) }).strict();
export const cancelPayloadSchema = z.object({ reason: z.string().trim().min(1).max(240).optional() }).strict();
export const transitionPayloadSchema = z.object({
    prompt: bounded.optional(),
    note: bounded.optional(),
    receipt: z.literal("manual_clinic_contact").optional(),
    external_evidence: bounded.optional(),
}).strict();

/** Public C4 commands deliberately have small, closed request shapes. */
export const emptyCommandPayloadSchema = z.object({}).strict();
export const answerPayloadSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("clarification"), answer: bounded }).strict(),
    z.object({ kind: z.literal("approval"), decision: z.literal("approve") }).strict(),
]);
export const completePayloadSchema = z.object({ externalEvidence: bounded }).strict();

export const MAX_COORDINATOR_DECISIONS = 8;
