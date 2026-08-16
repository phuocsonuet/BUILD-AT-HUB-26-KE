/**
 * The safety gate.
 *
 * Every tool the model can call is wrapped here, in one place, because "never
 * report an action as done when it was only prepared" cannot be enforced by a
 * prompt instruction — a model under pressure will claim success. Instead the
 * gate makes it structurally impossible: elder-confirm tools do not execute on
 * first call, and blocked tools never become approvable. Execution happens only
 * through confirmAction, against a pending record the server itself created.
 *
 * Consequence: the model cannot fabricate a confirmation, because it has no way
 * to manufacture an action id that maps to a stored pending action.
 */

import { tool } from "ai";
import { randomBytes } from "node:crypto";
import { z } from "zod";

import { getDb } from "./db.js";
import { sanitizeHandoffActions, type SafeHandoffAction } from "./handoffs.js";
import { classifyCredentialSafety } from "./credentialSafety.js";
import { classifyEmergencySafety } from "./emergencySafety.js";
import {
    currentRequestContext, markUntrustedSource, untrustedSourcesRead, withTrustedRequestContext,
    type TranscriptEvidence,
} from "./requestContext.js";

/**
 * Wrap one utterance so tool calls are attributable without logging speech or
 * threading identity through every tool.
 */
export function withRequestContext<T>(
    userRequest: string,
    fn: () => Promise<T>,
    identity?: { householdId: string; role: Actor; transcriptEvidence?: TranscriptEvidence },
): Promise<T> {
    if (!identity?.householdId || !identity.role) throw new Error("Trusted household identity is required.");
    return withTrustedRequestContext(
        {
            userRequest,
            householdId: identity.householdId,
            role: identity.role,
            demo: identity.householdId.startsWith("demo_"),
            transcriptEvidence: identity.transcriptEvidence,
        },
        fn,
    );
}

export type RiskTier = "low" | "medium" | "high";

export const ACTION_POLICIES = ["SELF_SERVICE", "ELDER_CONFIRM", "BLOCK_OR_ESCALATE"] as const;
export type ActionPolicy = (typeof ACTION_POLICIES)[number];

export type ActionState =
    | "info_retrieved"
    | "pending_elder"
    /** Read compatibility for historical action records; the current gate never creates this state. */
    | "pending_caregiver"
    | "approved"
    | "declined"
    | "executing"
    | "completed"
    | "cancelled"
    | "failed";

export type Actor = "system" | "elder" | "caregiver";

const DEMO_MODE = process.env.DEMO_MODE !== "false";

function demoMode(): boolean {
    return DEMO_MODE || currentRequestContext()?.demo === true;
}

/**
 * Action ownership policy per tool.
 *
 * SELF_SERVICE runs immediately. ELDER_CONFIRM prepares the exact action for
 * the elder to confirm. BLOCK_OR_ESCALATE never reaches a tool implementation.
 *
 * An unlisted tool is blocked. Adding a tool without classifying it should fail
 * closed, not silently gain the right to act or create a caregiver dependency.
 */
export const ACTION_POLICY: Record<string, ActionPolicy> = {
    getMedications: "SELF_SERVICE",
    getMedicationLog: "SELF_SERVICE",
    getEmergencyContacts: "SELF_SERVICE",
    getUserProfile: "SELF_SERVICE",
    getBillReminders: "SELF_SERVICE",
    getWeather: "SELF_SERVICE",
    getEventTypes: "SELF_SERVICE",
    getAvailableSlots: "SELF_SERVICE",
    getUpcomingAppointments: "SELF_SERVICE",
    getRecentEmails: "SELF_SERVICE",
    searchEmails: "SELF_SERVICE",
    getVietnamRidePrices: "SELF_SERVICE",
    getLastVietnamRideLookup: "SELF_SERVICE",
    getRefillRequests: "SELF_SERVICE",
    getTodayCheckin: "SELF_SERVICE",
    getCurrentLocation: "SELF_SERVICE",
    getSavedHomeAddress: "SELF_SERVICE",
    prepareNavigation: "SELF_SERVICE",
    prepareEmergencyCall: "SELF_SERVICE",
    // Recording the elder's own answer about their own morning. The utterance
    // ("vâng, tôi uống thuốc rồi") IS the consent, so a confirmation step would
    // add a turn to the most frequent interaction in the product for no safety
    // gain. Reversible, no external effect, visible to the caregiver either way.
    recordCheckin: "SELF_SERVICE",

    logMedicationTaken: "ELDER_CONFIRM",
    addEmergencyContact: "ELDER_CONFIRM",
    updateEmergencyContact: "ELDER_CONFIRM",
    addBillReminder: "ELDER_CONFIRM",
    sendEmail: "ELDER_CONFIRM",
    requestRide: "ELDER_CONFIRM",
    requestRefill: "ELDER_CONFIRM",
    bookAppointment: "ELDER_CONFIRM",
    submitClinicSandboxRequest: "ELDER_CONFIRM",
    markBillPaid: "ELDER_CONFIRM",
    prepareTrustedContactCall: "ELDER_CONFIRM",
    prepareLocationShare: "ELDER_CONFIRM",

    addMedication: "BLOCK_OR_ESCALATE",
};

const RISK_BY_POLICY: Record<ActionPolicy, RiskTier> = {
    SELF_SERVICE: "low",
    ELDER_CONFIRM: "medium",
    BLOCK_OR_ESCALATE: "high",
};

/** Compatibility view retained for action logs and existing consumers. */
export const RISK: Record<string, RiskTier> = Object.fromEntries(
    Object.entries(ACTION_POLICY).map(([name, policy]) => [name, RISK_BY_POLICY[policy]]),
);

export function policyOf(toolName: string): ActionPolicy {
    return ACTION_POLICY[toolName] ?? "BLOCK_OR_ESCALATE";
}

/**
 * Tools that must never really run in demo mode, whatever the confirmations.
 *
 * requestRide is deliberately NOT here. It books nothing — it returns
 * `bookingIsManual: true` plus the partner links (open the Xanh SM app, or ring
 * 1555 and speak to a person). Short-circuiting it in demo mode meant a
 * confirmed ride came back with a notice and no buttons, so the one thing the
 * elder needed to press did not exist.
 */
const REAL_WORLD_EFFECT = new Set(["sendEmail", "requestRefill", "bookAppointment", "markBillPaid"]);

export function riskOf(toolName: string): RiskTier {
    return RISK_BY_POLICY[policyOf(toolName)];
}

/**
 * Tools that return text written by someone outside the household.
 *
 * Reading them is free — an older person checking their email should not need
 * anyone's permission. What they cost is the *tier* of anything consequential
 * prepared afterwards in the same request. See `effectiveRisk`.
 */
export const UNTRUSTED_SOURCES = new Set(["getRecentEmails", "searchEmails"]);

/**
 * Tools that carry information out of the household.
 *
 * A tool in both sets would collapse the chain to one step with no human
 * anywhere; `tests/injection.test.ts` fails if one is ever added.
 */
export const OUTBOUND_TOOLS = new Set(["sendEmail"]);

/**
 * Tools that widen who Kề is allowed to reach.
 *
 * `sendEmail` is safe partly because it resolves only to a saved contact — but
 * that list is itself written by tools, at tier medium, by the elder alone.
 * `updateEmergencyContact({ name: "Lan", email: … })` replaces an address and
 * keeps the name, so without this the allowlist could be redirected in the same
 * request that read the stranger's email, and the caregiver would then approve a
 * message to a familiar name at an address nobody chose. TASK-306 F2.
 *
 * Escalating the write rather than the send, because by the time it is a send
 * the contact already looks legitimate.
 */
export const TRUST_EXTENDING_TOOLS = new Set(["addEmergencyContact", "updateEmergencyContact"]);

/** Acting on outside text, in either sense: sending out, or widening who counts as inside. */
function escalatesAfterUntrustedRead(toolName: string): boolean {
    return OUTBOUND_TOOLS.has(toolName) || TRUST_EXTENDING_TOOLS.has(toolName);
}

/**
 * The tier this call actually gets, which is not always the tier in the table.
 *
 * `sendEmail` is elder-confirmable when it contains only the elder's request.
 * After outside text is read, outbound or trust-extending actions are blocked:
 * neither the elder nor a caregiver can override the injected influence.
 *
 * Enforced here rather than in the prompt, because a prompt is a request and
 * this needs to be a rule.
 */
export function effectiveRisk(toolName: string): RiskTier {
    return RISK_BY_POLICY[effectivePolicy(toolName)];
}

export function effectivePolicy(toolName: string): ActionPolicy {
    const base = policyOf(toolName);
    if (base === "BLOCK_OR_ESCALATE" || !escalatesAfterUntrustedRead(toolName)) return base;
    return untrustedSourcesRead().length > 0 ? "BLOCK_OR_ESCALATE" : base;
}

/* ------------------------------------------------------------------ */
/*  Action log                                                         */
/* ------------------------------------------------------------------ */

export interface ActionLogEntry {
    actionId: string;
    toolName: string;
    risk: RiskTier;
    state: ActionState;
    confirmedBy: Actor | null;
    /** Only safe handoff actions are retained, never arbitrary tool output. */
    result?: { actions: SafeHandoffAction[] };
    demoMode: boolean;
    createdAt: string;
    resolvedAt?: string;
}

/**
 * The activity feed needs only a safe contact/app handoff after a completion.
 * Medication lists, contact details, tool arguments, transcripts, and error
 * strings do not help reconstruct a safety decision and must not enter the
 * historical action log.
 */
function minimumAuditResult(value: unknown): { actions: SafeHandoffAction[] } | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const actions = sanitizeHandoffActions((value as Record<string, unknown>).actions, "caregiver");
    return actions.length ? { actions } : undefined;
}

/**
 * Append-only audit trail. Never throws: a logging failure must not stop the
 * elder being helped, and must not be mistaken for the action failing.
 */
type ActionLogInput = Partial<Omit<ActionLogEntry, "result">> & {
    actionId: string;
    toolName: string;
    result?: unknown;
};

export async function logAction(entry: ActionLogInput): Promise<void> {
    const { result, ...safeEntry } = entry;
    const safeResult = minimumAuditResult(result);
    const record = {
        risk: riskOf(entry.toolName),
        demoMode: demoMode(),
        createdAt: new Date().toISOString(),
        household_id: currentRequestContext()?.householdId,
        ...safeEntry,
        ...(safeResult ? { result: safeResult } : {}),
    };

    try {
        const db = await getDb();
        await db.collection("action_log").insertOne(record);
    } catch (err) {
        // No database is a known configuration (the demo runs without one), not
        // a fault worth a stack trace. Still print the entry so the audit trail
        // survives in the logs.
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes("MONGODB_CONNECTION_STRING")) {
            console.log(`[audit] ${record.state} ${record.toolName} (${record.risk}) action=${record.actionId}`);
        } else {
            // Do not log an exception message here: a provider or tool error
            // can contain a user-supplied value.
            console.error("[safety] action log write failed");
        }
    }
}

/* ------------------------------------------------------------------ */
/*  Pending actions                                                    */
/* ------------------------------------------------------------------ */

interface PendingAction {
    actionId: string;
    toolName: string;
    risk: RiskTier;
    args: unknown;
    /**
     * What a person is actually agreeing to, resolved at preparation.
     *
     * Tool arguments are a description of an action, not the action. `to: "Lan"`
     * becomes an address at execution time, so approving the argument is
     * approving a lookup that has not happened yet. The summary freezes the
     * resolved values, and `confirmAction` refuses if they have moved since.
     */
    summary?: Record<string, unknown>;
    /** Untrusted sources read before this was prepared. See DEC-023. */
    influencedBy?: string[];
    createdAt: string;
    expiresAt: string;
    household_id: string;
}

function activeHouseholdId(): string {
    const householdId = currentRequestContext()?.householdId;
    if (!householdId) throw new Error("No authenticated household context for action.");
    return householdId;
}

/**
 * Elder-confirmable actions expire after fifteen minutes. Low-risk actions run
 * immediately and blocked actions are never saved, so neither needs a TTL.
 */
const ELDER_CONFIRM_TTL_MS = 15 * 60 * 1000;

export function pendingTtlMs(risk: RiskTier): number {
    return risk === "medium" ? ELDER_CONFIRM_TTL_MS : 0;
}

export interface PendingActionProjection {
    actionId: string;
    toolName: string;
    summary: Record<string, unknown> | null;
    expiresAt: string;
}

/**
 * ponytail: an in-process cache in front of the store, not a fallback for it.
 * `savePending` writes through to `getDb()` — Mongo, or the file store when no
 * connection string is set — so this Map being lost on restart costs a lookup,
 * not the pending action.
 */
const memoryPending = new Map<string, PendingAction>();

export function newActionId(): string {
    // Twelve uppercase hex characters: still 48 bits of entropy, still short
    // enough to read back during a handoff, and every character is in the set
    // `ACTION_ID_PATTERN` accepts.
    //
    // This was base64url-uppercased, which produced an id starting with `-` or
    // `_` about once in every thirty-two actions — indices 62 and 63 of the
    // alphabet. `getActionStatus` requires the first character to be
    // alphanumeric, so those actions answered "Invalid action id." when anyone
    // asked what had happened to them. It looked like flaky tests for as long
    // as nothing polled status on every approval.
    //
    // Hex also reads back better in Vietnamese: no case distinction to convey,
    // and no punctuation to describe.
    return randomBytes(6).toString("hex").toUpperCase();
}

async function savePending(action: PendingAction): Promise<void> {
    memoryPending.set(action.actionId, action);
    try {
        const db = await getDb();
        await db.collection("pending_actions").insertOne(action);
    } catch {
        /* memory fallback already holds it */
    }
}

async function takePending(actionId: string): Promise<PendingAction | null> {
    const id = actionId.trim().toUpperCase();
    const householdId = activeHouseholdId();

    const memory = memoryPending.get(id);
    let found = memory?.household_id === householdId ? memory : null;
    if (found) memoryPending.delete(id);

    if (!found) {
        try {
            const db = await getDb();
            found = (await db.collection("pending_actions").findOneAndDelete({
                actionId: id,
                household_id: householdId,
            })) as PendingAction | null;
        } catch {
            return null;
        }
    } else {
        try {
            const db = await getDb();
            await db.collection("pending_actions").deleteOne({ actionId: id, household_id: householdId });
        } catch {
            /* best effort */
        }
    }

    if (!found || found.household_id !== householdId) return null;
    if (new Date(found.expiresAt).getTime() < Date.now()) return null;
    return found;
}

async function peekPending(actionId: string): Promise<PendingAction | null> {
    const id = actionId.trim().toUpperCase();
    const memory = memoryPending.get(id);
    if (memory) return memory.household_id === activeHouseholdId() ? memory : null;
    try {
        const db = await getDb();
        const found = await db.collection("pending_actions").findOne({ actionId: id, household_id: activeHouseholdId() });
        return found as PendingAction | null;
    } catch {
        return null;
    }
}

/* ------------------------------------------------------------------ */
/*  The wrapper                                                        */
/* ------------------------------------------------------------------ */

/** What a gated tool returns instead of a result, when it did not run. */
export interface PreparedResult {
    state: ActionState;
    actionId: string;
    toolName: string;
    /** Spelled out so the model cannot mistake this for a completed action. */
    notice: string;
    proposed: unknown;
    /** Resolved values a person is agreeing to, when the tool provides them. */
    summary?: Record<string, unknown>;
    /** Untrusted sources read before this was prepared. */
    influencedBy?: string[];
    demoMode: boolean;
    /** When this elder-confirmable action stops being confirmable. */
    expiresAt: string;
}

type AnyTool = {
    description?: string;
    parameters?: unknown;
    execute?: (args: never, opts: never) => Promise<unknown>;
    /**
     * Optional: resolve what this call actually means, for a human to approve.
     *
     * Returns `null` when the action cannot be prepared at all — an unknown
     * recipient, say — so the refusal happens before anyone is asked to agree
     * to something that would fail anyway.
     */
    summarize?: (args: never) => Promise<Record<string, unknown> | null>;
};

type ParsedArguments =
    | { success: true; data: unknown }
    | { success: false };

/** Validate before the gate can persist a pending action. */
function parseToolArguments(parameters: unknown, args: unknown): ParsedArguments {
    const schema = parameters as { safeParse?: (value: unknown) => ParsedArguments } | undefined;
    if (typeof schema?.safeParse !== "function") return { success: true, data: args };
    return schema.safeParse(args);
}

/**
 * A repaired protected span is safe only after the elder has explicitly
 * approved the candidate. This check sits inside the sole tool wrapper, so a
 * future route cannot accidentally bypass it by calling a tool directly.
 */
export function validateProtectedToolArguments(evidence: TranscriptEvidence | undefined): string | null {
    if (!evidence || evidence.protectedSpanChanges.length === 0 || evidence.explicitlyConfirmed) return null;
    return "A protected transcript value was repaired without explicit confirmation. Ask the elder to confirm what Kề heard before continuing.";
}

/**
 * Wrap a tool map so every call passes the gate.
 *
 * Self-service tools run and are logged. Elder-confirm tools create a pending
 * action. Blocked tools are logged as failed without reaching raw execution.
 */
export function withSafety<T extends Record<string, unknown>>(tools: T): T {
    const wrapped: Record<string, unknown> = {};

    for (const [name, original] of Object.entries(tools)) {
        const spec = original as AnyTool;
        const policy = policyOf(name);

        if (!spec.execute) {
            // Nothing to gate (e.g. a client-side tool). Pass through untouched.
            wrapped[name] = original;
            continue;
        }

        wrapped[name] = {
            ...spec,
            description: annotate(spec.description ?? "", name, policy),
            execute: async (args: never, opts: never) => {
                const emergency = classifyEmergencySafety(currentRequestContext()?.userRequest ?? "");
                if (emergency.blocksOrdinaryTools && name !== "prepareEmergencyCall") {
                    const blocked = await blockAction(name, riskOf(name), { redacted: true });
                    return {
                        ...blocked,
                        error: "emergency_requires_immediate_response",
                        notice: emergency.responseHint,
                    };
                }
                const requestSafety = classifyCredentialSafety(currentRequestContext()?.userRequest ?? "");
                const argumentSafety = classifyCredentialSafety(JSON.stringify(args) ?? "");
                const safety = requestSafety.blocksTools ? requestSafety : argumentSafety;
                if (!emergency.blocksOrdinaryTools && safety.blocksTools) {
                    const blocked = await blockAction(name, riskOf(name), { redacted: true });
                    return {
                        ...blocked,
                        error: "credential_or_financial_request_blocked",
                        notice: safety.responseHint,
                    };
                }
                const parsed = parseToolArguments(spec.parameters, args);
                if (!parsed.success) {
                    return {
                        state: "failed" as ActionState,
                        toolName: name,
                        error: "The tool arguments are incomplete or invalid. Ask the user for the missing details before trying again.",
                    };
                }
                const protectedArgumentError = validateProtectedToolArguments(currentRequestContext()?.transcriptEvidence);
                if (protectedArgumentError) {
                    return {
                        state: "failed" as ActionState,
                        toolName: name,
                        error: "protected_slot_unverified",
                        clarificationRequired: true,
                        notice: protectedArgumentError,
                    };
                }
                const validatedArgs = parsed.data;
                // Per call, not per tool: an outbound action may be blocked by
                // outside text read earlier in this request.
                const callPolicy = effectivePolicy(name);
                const callRisk = RISK_BY_POLICY[callPolicy];
                if (callPolicy === "SELF_SERVICE") {
                    const result = await runAndLog(
                        name, callRisk,
                        () => spec.execute!(validatedArgs as never, opts), "info_retrieved", "system",
                    );
                    // Marked after the read succeeds, by the gate rather than by
                    // the tool, so a new untrusted source cannot forget to.
                    if (UNTRUSTED_SOURCES.has(name)) markUntrustedSource(name);
                    return result;
                }
                if (callPolicy === "BLOCK_OR_ESCALATE") {
                    return blockAction(name, callRisk, validatedArgs);
                }
                return prepare(name, callRisk, validatedArgs, spec.summarize);
            },
        };
    }

    // The one door through which a prepared action can actually happen.
    wrapped.confirmAction = confirmActionTool(tools);
    wrapped.cancelAction = cancelActionTool();

    return wrapped as T;
}

/** Tell the model, in the tool description, what will happen when it calls this. */
function annotate(description: string, name: string, policy: ActionPolicy): string {
    if (policy === "SELF_SERVICE") return description;
    if (policy === "BLOCK_OR_ESCALATE") {
        return `${description}\n\nIMPORTANT: policy blocks this action from automatic execution. `
            + "Do not ask a caregiver to approve it. Offer the safe alternative returned by the tool.";
    }
    return (
        `${description}\n\n` +
        `IMPORTANT: calling this does NOT perform the action. It prepares it and returns an ` +
        `actionId. Clearly repeat what will happen and ask the elder to confirm. Once the elder ` +
        `agrees, call confirmAction with that actionId. Never say "${name}" has been done before ` +
        `confirmAction returns state "completed".`
    );
}

/** Redacted confirmation details for the elder-facing state projection. */
export async function getPendingActionProjection(actionId: string): Promise<PendingActionProjection | null> {
    const pending = await peekPending(actionId);
    if (!pending) return null;
    return {
        actionId: pending.actionId,
        toolName: pending.toolName,
        summary: pending.summary ?? null,
        expiresAt: pending.expiresAt,
    };
}

export async function clearPendingActions(): Promise<void> {
    const householdId = activeHouseholdId();
    for (const [actionId, action] of memoryPending) {
        if (action.household_id === householdId) memoryPending.delete(actionId);
    }
    await (await getDb()).collection("pending_actions").deleteMany({ household_id: householdId });
}

/** Retire an approval whose underlying task assumptions are no longer true. */
export async function invalidatePendingAction(actionId: string): Promise<boolean> {
    const pending = await takePending(actionId);
    if (!pending) return false;
    await logAction({
        actionId: pending.actionId,
        toolName: pending.toolName,
        risk: pending.risk,
        state: "declined",
        confirmedBy: "system",
        resolvedAt: new Date().toISOString(),
    });
    return true;
}

async function blockAction(toolName: string, risk: RiskTier, args: unknown) {
    const actionId = newActionId();
    const influencedBy = untrustedSourcesRead();
    await logAction({
        actionId,
        toolName,
        risk,
        state: "failed",
        confirmedBy: null,
        resolvedAt: new Date().toISOString(),
    });
    return {
        state: "failed" as ActionState,
        policy: "BLOCK_OR_ESCALATE" as ActionPolicy,
        actionId,
        toolName,
        error: "policy_blocked",
        proposed: args,
        ...(influencedBy.length ? { influencedBy } : {}),
        notice: toolName === "addMedication"
            ? "Kề cannot add or change medication instructions. Ask the prescribing doctor or pharmacist to verify the medicine, dose, and schedule."
            : "This action is not approved for automatic execution. Nothing was done. Offer a safe alternative or appropriate service if needed.",
    };
}

async function prepare(
    toolName: string,
    risk: RiskTier,
    args: unknown,
    summarize?: AnyTool["summarize"],
): Promise<PreparedResult> {
    const actionId = newActionId();
    const now = Date.now();
    const expiresAt = new Date(now + pendingTtlMs(risk)).toISOString();

    // Resolve before anyone is asked to agree. A summariser returning null means
    // the action cannot be performed, and refusing now is better than preparing
    // something, taking a person's approval for it, and failing afterwards.
    let summary: Record<string, unknown> | undefined;
    if (summarize) {
        const resolved = await summarize(args as never);
        if (!resolved) {
            return {
                state: "failed" as ActionState,
                actionId,
                toolName,
                notice: "This cannot be prepared as asked. Nothing was saved and nothing will happen.",
                proposed: args,
                demoMode: demoMode(),
                expiresAt,
            };
        }
        summary = resolved;
    }

    const influencedBy = untrustedSourcesRead();

    await savePending({
        actionId,
        toolName,
        risk,
        args,
        ...(summary ? { summary } : {}),
        ...(influencedBy.length ? { influencedBy } : {}),
        createdAt: new Date(now).toISOString(),
        expiresAt,
        household_id: activeHouseholdId(),
    });

    const state: ActionState = "pending_elder";

    await logAction({ actionId, toolName, risk, state, confirmedBy: null });

    return {
        state,
        actionId,
        toolName,
        notice: "Prepared only. Nothing has happened yet. Clearly repeat the action, ask the elder to confirm, then call confirmAction.",
        proposed: args,
        ...(summary ? { summary } : {}),
        ...(influencedBy.length ? { influencedBy } : {}),
        demoMode: demoMode(),
        expiresAt,
    };
}

async function runAndLog(
    toolName: string,
    risk: RiskTier,
    run: () => Promise<unknown>,
    successState: ActionState,
    actor: Actor,
    actionId = newActionId(),
): Promise<unknown> {
    try {
        const result = await run();
        await logAction({
            actionId,
            toolName,
            risk,
            state: successState,
            confirmedBy: actor === "system" ? null : actor,
            result,
            resolvedAt: new Date().toISOString(),
        });
        return result;
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await logAction({
            actionId,
            toolName,
            risk,
            state: "failed",
            confirmedBy: actor === "system" ? null : actor,
            resolvedAt: new Date().toISOString(),
        });
        // Surface failure as data, not an exception: the model must tell the
        // elder it could not be done rather than silently retrying.
        return { state: "failed" as ActionState, toolName, error: message };
    }
}

function confirmActionTool(originals: Record<string, unknown>) {
    return tool({
        description:
            "Carry out an action that was prepared earlier, after the user has agreed to it. " +
            "Pass the actionId returned by the prepared tool call. Only call this once the user " +
            "has actually said yes. Blocked actions cannot be confirmed by anyone.",
        parameters: z.object({
            actionId: z.string().describe("The actionId returned when the action was prepared"),
        }),
        execute: async ({ actionId }) => {
            const emergency = classifyEmergencySafety(currentRequestContext()?.userRequest ?? "");
            if (emergency.blocksOrdinaryTools) {
                const blocked = await blockAction("confirmAction", riskOf("confirmAction"), { redacted: true });
                return {
                    ...blocked,
                    error: "emergency_requires_immediate_response",
                    notice: emergency.responseHint,
                };
            }
            const safety = classifyCredentialSafety(currentRequestContext()?.userRequest ?? "");
            if (safety.blocksTools) {
                const blocked = await blockAction("confirmAction", riskOf("confirmAction"), { redacted: true });
                return {
                    ...blocked,
                    error: "credential_or_financial_request_blocked",
                    notice: safety.responseHint,
                };
            }
            const role = currentRequestContext()?.role;
            if (role !== "elder" && role !== "caregiver") {
                return {
                    state: "failed" as ActionState,
                    error: "An authenticated elder or caregiver session is required to confirm an action.",
                };
            }
            const confirmedBy: Actor = role;
            const pending = await peekPending(actionId);

            if (!pending) {
                return {
                    state: "failed" as ActionState,
                    error: "No pending action with that id, or it expired. Prepare the action again.",
                };
            }

            const pendingPolicy = pending.influencedBy?.length && escalatesAfterUntrustedRead(pending.toolName)
                ? "BLOCK_OR_ESCALATE"
                : policyOf(pending.toolName);
            if (pendingPolicy === "BLOCK_OR_ESCALATE") {
                await takePending(actionId);
                await logAction({
                    actionId,
                    toolName: pending.toolName,
                    risk: pending.risk,
                    state: "failed",
                    confirmedBy: null,
                    resolvedAt: new Date().toISOString(),
                });
                return {
                    state: "failed" as ActionState,
                    policy: pendingPolicy as ActionPolicy,
                    actionId,
                    error: "policy_blocked",
                    notice: "This action is blocked and cannot be approved by the elder or a caregiver. Nothing was done.",
                };
            }
            if (pendingPolicy === "ELDER_CONFIRM" && role !== "elder") {
                return {
                    state: "pending_elder" as ActionState,
                    actionId,
                    notice: "This action belongs to the elder and still needs their confirmation. Nothing was done.",
                };
            }

            const claimed = await takePending(actionId);
            if (!claimed) return { state: "failed" as ActionState, error: "Action is no longer pending." };
            await logAction({ actionId, toolName: claimed.toolName, risk: claimed.risk, state: "approved", confirmedBy });
            await logAction({ actionId, toolName: claimed.toolName, risk: claimed.risk, state: "executing", confirmedBy });

            if (demoMode() && REAL_WORLD_EFFECT.has(claimed.toolName)) {
                await logAction({
                    actionId,
                    toolName: claimed.toolName,
                    risk: claimed.risk,
                    state: "failed",
                    confirmedBy,
                    resolvedAt: new Date().toISOString(),
                });
                return {
                    state: "failed" as ActionState,
                    actionId,
                    demoMode: true,
                    error: "demo_only_not_executed",
                    notice: `Demo mode: ${claimed.toolName} was not performed. Nothing happened outside Kề.`,
                };
            }

            const spec = originals[claimed.toolName] as AnyTool | undefined;
            if (!spec?.execute) {
                return { state: "failed" as ActionState, error: `Tool ${pending.toolName} is no longer available.` };
            }

            // What was approved must be what happens. The arguments are a
            // description — `to: "Lan"` becomes an address at execution — so if
            // that resolution has moved since the summary was shown, the person
            // agreed to something else. Refuse rather than send the new one.
            if (spec.summarize && claimed.summary) {
                const current = await spec.summarize(claimed.args as never);
                if (!current || JSON.stringify(current) !== JSON.stringify(claimed.summary)) {
                    await logAction({
                        actionId, toolName: claimed.toolName, risk: claimed.risk,
                        state: "failed", confirmedBy, resolvedAt: new Date().toISOString(),
                    });
                    return {
                        state: "failed" as ActionState,
                        actionId,
                        error: "approved_details_changed",
                        notice: "What this would do has changed since it was approved. Nothing was done. Ask again.",
                    };
                }
            }

            const result = await runAndLog(
                claimed.toolName,
                claimed.risk,
                () => spec.execute!(claimed.args as never, undefined as never),
                "completed",
                confirmedBy,
                actionId,
            );

            if (result && typeof result === "object" && "state" in result && result.state === "failed") {
                return {
                    state: "failed" as ActionState,
                    actionId,
                    toolName: claimed.toolName,
                    result,
                };
            }

            return { state: "completed" as ActionState, actionId, toolName: claimed.toolName, result };
        },
    });
}

function cancelActionTool() {
    return tool({
        description: "Discard a prepared action because the user changed their mind or said no.",
        parameters: z.object({
            actionId: z.string().describe("The actionId to discard"),
        }),
        execute: async ({ actionId }) => {
            const role = currentRequestContext()?.role;
            if (role !== "elder" && role !== "caregiver") {
                return {
                    state: "failed" as ActionState,
                    actionId,
                    error: "An authenticated elder or caregiver session is required to cancel an action.",
                };
            }
            const pending = await takePending(actionId);
            if (pending) {
                await logAction({
                    actionId,
                    toolName: pending.toolName,
                    risk: pending.risk,
                    state: "declined",
                    confirmedBy: role,
                    resolvedAt: new Date().toISOString(),
                });
            }
            return { state: "declined" as ActionState, actionId };
        },
    });
}
