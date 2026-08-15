import { getScopedDb } from "./scopedDb.js";
import { sanitizeHandoffResultForAudience, type HandoffViewer } from "./handoffs.js";

export const ACTION_STATUS_STATES = [
    "pending_elder",
    "pending_caregiver",
    "approved",
    "executing",
    "completed",
    "cancelled",
    "failed",
] as const;

export type PublicActionState = (typeof ACTION_STATUS_STATES)[number];
export interface PublicActionStatus {
    actionId: string;
    state: PublicActionState;
    result?: unknown;
}

type ActionLogRecord = {
    _id?: unknown;
    actionId?: unknown;
    state?: unknown;
    createdAt?: unknown;
    resolvedAt?: unknown;
    result?: unknown;
};

/** Exported so the generator can be asserted against the contract it must meet. */
export const ACTION_ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{5,63}$/;
const TERMINAL_STATES = new Set<PublicActionState>(["completed", "cancelled", "failed"]);

export class InvalidActionIdError extends Error {
    constructor() {
        super("Invalid action id.");
        this.name = "InvalidActionIdError";
    }
}

function canonicalState(state: unknown): PublicActionState | null {
    // The safety gate historically persisted "declined"; expose one stable
    // public cancellation state without rewriting the caregiver audit trail.
    if (state === "declined") return "cancelled";
    return (ACTION_STATUS_STATES as readonly unknown[]).includes(state)
        ? state as PublicActionState
        : null;
}

function eventTime(record: ActionLogRecord): number {
    const raw = record.resolvedAt ?? record.createdAt;
    const parsed = typeof raw === "string" ? Date.parse(raw) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : 0;
}

function newestFirst(left: ActionLogRecord, right: ActionLogRecord): number {
    const byTime = eventTime(right) - eventTime(left);
    if (byTime !== 0) return byTime;
    // Stable deterministic fallback for legacy rows sharing a millisecond.
    return String(right._id ?? "").localeCompare(String(left._id ?? ""));
}

/**
 * Select one public state from an append-only action log.
 *
 * Once any terminal state exists, later/older intermediate audit events cannot
 * regress the public status. Among terminal events, the newest one wins.
 */
export function selectAuthoritativeActionStatus(
    requestedActionId: string,
    records: ActionLogRecord[],
    viewer: HandoffViewer = "elder",
): PublicActionStatus | null {
    const recognized = records
        .map((record) => ({ record, state: canonicalState(record.state) }))
        .filter((item): item is { record: ActionLogRecord; state: PublicActionState } => item.state !== null);
    if (!recognized.length) return null;

    const terminal = recognized.filter((item) => TERMINAL_STATES.has(item.state));
    const candidates = terminal.length ? terminal : recognized;
    candidates.sort((left, right) => newestFirst(left.record, right.record));
    const winner = candidates[0];

    const response: PublicActionStatus = {
        actionId: requestedActionId,
        state: winner.state,
    };
    if (winner.state === "completed" && winner.record.result !== undefined) {
        response.result = sanitizeHandoffResultForAudience(winner.record.result, viewer);
    }
    return response;
}

/**
 * Least-privilege elder/caregiver handoff lookup.
 *
 * getScopedDb obtains the household exclusively from trusted AsyncLocalStorage;
 * callers cannot select a household in the action id or query.
 */
export async function getActionStatus(actionIdInput: string, viewer: HandoffViewer = "elder"): Promise<PublicActionStatus | null> {
    const actionId = actionIdInput.trim().toUpperCase();
    if (!ACTION_ID_PATTERN.test(actionId)) throw new InvalidActionIdError();

    const db = await getScopedDb();
    const records = await db.collection("action_log").find({ actionId }).toArray();
    return selectAuthoritativeActionStatus(actionId, records as ActionLogRecord[], viewer);
}
