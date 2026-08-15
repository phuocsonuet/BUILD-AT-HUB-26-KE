import { coordinatorDecisionSchema, MAX_COORDINATOR_DECISIONS } from "./contracts.js";
import { preflightCoordinatorAdvance, transitionCase, type CareCase } from "./store.js";
export { MAX_COORDINATOR_DECISIONS };
export type CoordinatorDecisionSeam = (goalText: string) => Promise<unknown>;

export async function advanceCase(caseId: string, expectedVersion: number, idempotencyKey: string, decide: CoordinatorDecisionSeam): Promise<CareCase> {
    const preflight = await preflightCoordinatorAdvance(caseId, expectedVersion, idempotencyKey);
    const current = preflight.record;
    // This is intentionally before the decision seam. A transition may have
    // materialized after a crash and no longer be the case's last event.
    if (preflight.replayEvent) return current;

    if (current.step_count >= MAX_COORDINATOR_DECISIONS) {
        return transitionCase({
            caseId,
            expectedVersion,
            idempotencyKey,
            actor: "system",
            operation: "failure",
            provenance: "system",
            to: "failed",
            reason: "decision_budget_exhausted",
        });
    }

    let raw: unknown;
    try {
        raw = await decide(current.goal_text);
    } catch {
        return transitionCase({
            caseId,
            expectedVersion,
            idempotencyKey,
            actor: "system",
            operation: "failure",
            provenance: "system",
            to: "failed",
            reason: "decision_error",
        });
    }

    const parsed = coordinatorDecisionSchema.safeParse(raw);
    if (!parsed.success) {
        return transitionCase({
            caseId,
            expectedVersion,
            idempotencyKey,
            actor: "system",
            operation: "failure",
            provenance: "system",
            to: "failed",
            reason: "decision_invalid",
        });
    }
    return transitionCase({
        caseId,
        expectedVersion,
        idempotencyKey,
        actor: "coordinator",
        operation: "advance",
        provenance: "system",
        to: parsed.data.status,
        reason: parsed.data.status === "awaiting_elder" ? "clarification_needed" : "caregiver_review_needed",
        payload: { prompt: parsed.data.prompt },
        coordinatorStep: true,
    });
}
