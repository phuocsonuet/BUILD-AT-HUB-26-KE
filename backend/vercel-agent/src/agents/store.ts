import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import type { Document } from "mongodb";
import { z } from "zod";
import { getScopedDb } from "../scopedDb.js";
import { currentRequestContext, requireTrustedHouseholdId } from "../requestContext.js";
import {
    CASE_STATUSES,
    TERMINAL_CASE_STATUSES,
    canTransition,
    cancelPayloadSchema,
    completePayloadSchema,
    createPayloadSchema,
    emptyCommandPayloadSchema,
    isActorAllowed,
    answerPayloadSchema,
    transitionPayloadSchema,
    type CaseActor,
    type CaseStatus,
    type EventOperation,
    type EventReason,
} from "./contracts.js";

const CASES = "care_cases";
const EVENTS = "care_events";
const SCHEMA_VERSION = "c3";
const DEMO_MODE = process.env.DEMO_MODE !== "false";
const activeDemoMode = () => DEMO_MODE || currentRequestContext()?.demo === true;

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const now = () => new Date().toISOString();

function stable(value: unknown): string {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stable(object[key])}`).join(",")}}`;
}

const digest = (value: unknown) => hash(stable(value));
const boundedText = (maximum: number) => z.string().trim().min(1).max(maximum);
const timestamp = boundedText(64).refine((value) => Number.isFinite(Date.parse(value)), "Invalid timestamp.");
const nonNegativeInteger = z.number().int().nonnegative().safe();
const caseStatus = z.enum(CASE_STATUSES);
const eventOperation = z.enum(["create", "advance", "evidence", "cancel", "failure"]);
const eventReason = z.enum([
    "created", "clarification_needed", "caregiver_review_needed", "elder_evidence",
    "caregiver_evidence", "caregiver_approved", "handoff_receipt", "external_outcome",
    "cancelled_by_human", "decision_invalid", "decision_error", "decision_budget_exhausted",
    "system_failure",
]);
const actor = z.enum(["coordinator", "elder", "caregiver", "handoff_executor", "external", "system"]);
const provenance = z.enum(["elder", "caregiver", "external", "system"]);
const payload = z.record(boundedText(240));

const storedEventSchema = z.object({
    _id: z.string().regex(/^[a-f0-9]{64}$/),
    case_id: boundedText(240),
    version: nonNegativeInteger,
    operation: eventOperation,
    idempotency_key_hash: z.string().regex(/^[a-f0-9]{64}$/),
    request_digest: z.string().regex(/^[a-f0-9]{64}$/),
    actor,
    provenance,
    from_status: caseStatus.nullable(),
    to_status: caseStatus,
    reason: eventReason,
    payload,
    demo_mode: z.boolean(),
    occurred_at: timestamp,
}).strict();

export interface CareEvent {
    _id: string;
    case_id: string;
    version: number;
    operation: EventOperation;
    idempotency_key_hash: string;
    request_digest: string;
    actor: CaseActor;
    provenance: "elder" | "caregiver" | "external" | "system";
    from_status: CaseStatus | null;
    to_status: CaseStatus;
    reason: EventReason;
    payload: Record<string, string>;
    demo_mode: boolean;
    occurred_at: string;
}

export interface CareCase {
    case_id: string;
    schema_version: "c3";
    goal_text: string;
    status: CaseStatus;
    case_type: string;
    step_count: number;
    version: number;
    terminal_reason: EventReason | null;
    last_transition: { event_id: string; event: CareEvent };
    demo_mode: boolean;
    created_at: string;
    updated_at: string;
}

export type PublicCareCase = Pick<CareCase,
    "case_id" | "schema_version" | "goal_text" | "status" | "case_type" | "step_count" |
    "version" | "terminal_reason" | "demo_mode" | "created_at" | "updated_at">;
export type PublicCareEvent = Pick<CareEvent,
    "case_id" | "version" | "operation" | "actor" | "provenance" | "from_status" |
    "to_status" | "reason" | "payload" | "demo_mode" | "occurred_at">;

export class IdempotencyConflictError extends Error {}
export class IdempotencyKeyError extends Error {}
export class PreconditionError extends Error {}
export class TransitionError extends Error {}
export class LegacyCaseError extends Error {}
export class CorruptCaseError extends LegacyCaseError {}
export class MissingCaseError extends Error {}

export let postCasBeforeEvent: (() => void | Promise<void>) | undefined;
export function setPostCasBeforeEventSeam(seam?: () => void | Promise<void>) {
    postCasBeforeEvent = seam;
}
export let preTransitionCas: (() => void | Promise<void>) | undefined;
export function setPreTransitionCasSeam(seam?: () => void | Promise<void>) {
    preTransitionCas = seam;
}

const materializing = new Map<string, Promise<void>>();
const creating = new Map<string, { requestDigest: string; promise: Promise<CareCase> }>();
const barrierContext = new AsyncLocalStorage<string>();
const householdBarriers = new Map<string, Promise<void>>();

function withoutOuterCaseDbFields(value: unknown): unknown {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const { _id, household_id, ...record } = value as Record<string, unknown>;
    return record;
}

function withoutOuterEventDbFields(value: unknown): unknown {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const { household_id, ...event } = value as Record<string, unknown>;
    return event;
}

async function withHouseholdBarrier<T>(work: () => Promise<T>): Promise<T> {
    const household = requireTrustedHouseholdId();
    if (barrierContext.getStore() === household) return work();
    const previous = householdBarriers.get(household) ?? Promise.resolve();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => held);
    householdBarriers.set(household, tail);
    await previous;
    try {
        return await barrierContext.run(household, work);
    } finally {
        release();
        if (householdBarriers.get(household) === tail) householdBarriers.delete(household);
    }
}

function barrierHeld(): boolean {
    return barrierContext.getStore() === requireTrustedHouseholdId();
}

type IdempotencyScope = "create" | "coordinator" | "answer" | "acknowledge" | "complete" | "evidence" | "cancel";

function operationScope(operation: EventOperation, reason?: EventReason): IdempotencyScope {
    if (operation === "create") return "create";
    if (operation === "advance" || operation === "failure") return "coordinator";
    if (operation === "evidence") {
        if (reason === "elder_evidence" || reason === "caregiver_evidence" || reason === "caregiver_approved") return "answer";
        if (reason === "handoff_receipt") return "acknowledge";
        if (reason === "external_outcome") return "complete";
        return "evidence";
    }
    return operation;
}

function validateEvent(value: unknown): CareEvent {
    const parsed = storedEventSchema.safeParse(withoutOuterEventDbFields(value));
    if (!parsed.success) throw new CorruptCaseError("Malformed C3 audit event.");
    const event = parsed.data as CareEvent;

    if (event.operation === "create") {
        if (event.version !== 0 || event.from_status !== null || event.to_status !== "collecting" ||
            event.actor !== "system" || event.provenance !== "system" || event.reason !== "created" ||
            Object.keys(event.payload).length !== 0) throw new CorruptCaseError("Invalid C3 creation event.");
        return event;
    }

    if (event.from_status === null || !canTransition(event.from_status, event.to_status) ||
        !isActorAllowed(event.actor, event.from_status, event.to_status) ||
        !storedProvenanceMatches(event.actor, event.provenance) ||
        !storedEventAllowed({
            actor: event.actor,
            operation: event.operation,
            provenance: event.provenance,
            to: event.to_status,
            reason: event.reason,
            payload: event.payload,
            coordinatorStep: event.operation === "advance",
        })) throw new CorruptCaseError("Invalid C3 transition event.");
    return event;
}

const storedCaseSchema = z.object({
    case_id: boundedText(240),
    schema_version: z.literal(SCHEMA_VERSION),
    goal_text: boundedText(1200),
    status: caseStatus,
    case_type: boundedText(80),
    step_count: nonNegativeInteger,
    version: nonNegativeInteger,
    terminal_reason: eventReason.nullable(),
    last_transition: z.object({
        event_id: z.string().regex(/^[a-f0-9]{64}$/),
        event: z.unknown(),
    }).strict(),
    demo_mode: z.boolean(),
    created_at: timestamp,
    updated_at: timestamp,
}).strict();

function cleanCase(raw: unknown): CareCase {
    const parsed = storedCaseSchema.safeParse(withoutOuterCaseDbFields(raw));
    if (!parsed.success) {
        const schema = (raw as { schema_version?: unknown } | null)?.schema_version;
        if (schema !== SCHEMA_VERSION) throw new LegacyCaseError("Legacy case records cannot be interpreted.");
        throw new CorruptCaseError("Malformed C3 case record.");
    }
    const event = validateEvent(parsed.data.last_transition.event);
    const record: CareCase = {
        case_id: parsed.data.case_id,
        schema_version: "c3",
        goal_text: parsed.data.goal_text,
        status: parsed.data.status,
        case_type: parsed.data.case_type,
        step_count: parsed.data.step_count,
        version: parsed.data.version,
        terminal_reason: parsed.data.terminal_reason,
        last_transition: { event_id: parsed.data.last_transition.event_id, event },
        demo_mode: parsed.data.demo_mode,
        created_at: parsed.data.created_at,
        updated_at: parsed.data.updated_at,
    };
    if (record.last_transition.event_id !== event._id || event.case_id !== record.case_id ||
        event.version !== record.version || event.to_status !== record.status) {
        throw new CorruptCaseError("C3 case last-transition envelope does not agree with the case.");
    }
    const terminal = TERMINAL_CASE_STATUSES.has(record.status);
    if (terminal !== (record.terminal_reason !== null) ||
        (terminal && record.terminal_reason !== event.reason)) {
        throw new CorruptCaseError("C3 terminal reason does not agree with the case state.");
    }
    return record;
}

export const publicCase = (record: CareCase): PublicCareCase => ({
    case_id: record.case_id,
    schema_version: record.schema_version,
    goal_text: record.goal_text,
    status: record.status,
    case_type: record.case_type,
    step_count: record.step_count,
    version: record.version,
    terminal_reason: record.terminal_reason,
    demo_mode: record.demo_mode,
    created_at: record.created_at,
    updated_at: record.updated_at,
});

export const publicEvent = (event: CareEvent): PublicCareEvent => ({
    case_id: event.case_id,
    version: event.version,
    operation: event.operation,
    actor: event.actor,
    provenance: event.provenance,
    from_status: event.from_status,
    to_status: event.to_status,
    reason: event.reason,
    payload: event.payload,
    demo_mode: event.demo_mode,
    occurred_at: event.occurred_at,
});

function checkedKey(value: string | undefined): string {
    if (!value || !/^[\x21-\x7e]{8,200}$/.test(value)) {
        throw new IdempotencyKeyError("A valid Idempotency-Key is required.");
    }
    return value;
}

function checkedVersion(value: number): void {
    if (!Number.isSafeInteger(value) || value < 0) {
        throw new PreconditionError("Expected version must be a non-negative integer.");
    }
}

function eventId(household: string, caseId: string, version: number, keyHash: string): string {
    return hash(`${household}:${caseId}:${version}:${keyHash}`);
}

function makeEvent(input: Omit<CareEvent, "_id" | "idempotency_key_hash" | "demo_mode" | "occurred_at"> & {
    household: string;
    key: string;
}): CareEvent {
    const idempotencyKeyHash = hash(input.key);
    return {
        _id: eventId(input.household, input.case_id, input.version, idempotencyKeyHash),
        case_id: input.case_id,
        version: input.version,
        operation: input.operation,
        idempotency_key_hash: idempotencyKeyHash,
        request_digest: input.request_digest,
        actor: input.actor,
        provenance: input.provenance,
        from_status: input.from_status,
        to_status: input.to_status,
        reason: input.reason,
        payload: input.payload,
        demo_mode: activeDemoMode(),
        occurred_at: now(),
    };
}

function eventEquals(left: CareEvent, right: CareEvent): boolean {
    return stable(left) === stable(right);
}

async function materialize(record: CareCase): Promise<void> {
    const { event_id: id, event } = record.last_transition;
    const inFlight = materializing.get(id);
    if (inFlight) return inFlight;

    const work = (async () => {
        const db = await getScopedDb();
        const existing = await db.collection(EVENTS).findOne({ _id: id } as unknown as Document);
        if (existing) {
            const parsed = validateEvent(existing);
            if (!eventEquals(parsed, event)) throw new CorruptCaseError("C3 audit event conflicts with last-transition envelope.");
            return;
        }
        try {
            await db.collection(EVENTS).insertOne(event as unknown as Document);
        } catch {
            const raced = await db.collection(EVENTS).findOne({ _id: id } as unknown as Document);
            if (!raced) throw new TransitionError("Audit event could not be materialized.");
            const parsed = validateEvent(raced);
            if (!eventEquals(parsed, event)) throw new CorruptCaseError("C3 audit event conflicts with last-transition envelope.");
        }
    })();
    materializing.set(id, work);
    try {
        await work;
    } finally {
        materializing.delete(id);
    }
}

async function eventsForCase(caseId: string): Promise<CareEvent[]> {
    const db = await getScopedDb();
    const raw = await db.collection(EVENTS).find({ case_id: caseId }).sort({ version: 1 }).toArray();
    return raw.map((event) => {
        const parsed = validateEvent(event);
        if (parsed.case_id !== caseId) throw new CorruptCaseError("C3 event was returned for the wrong case.");
        return parsed;
    });
}

function assertHistoryAgrees(record: CareCase, events: CareEvent[]): void {
    if (events.length !== record.version + 1) {
        throw new CorruptCaseError("C3 event history is missing or duplicates a version.");
    }
    for (let version = 0; version <= record.version; version++) {
        const event = events[version];
        if (!event || event.version !== version || event.case_id !== record.case_id) {
            throw new CorruptCaseError("C3 event history has a non-contiguous version chain.");
        }
        if (version === 0) {
            if (event.operation !== "create" || event.from_status !== null || event.to_status !== "collecting") {
                throw new CorruptCaseError("C3 event history does not begin with creation.");
            }
            continue;
        }
        const previous = events[version - 1];
        if (event.from_status !== previous.to_status || !canTransition(previous.to_status, event.to_status)) {
            throw new CorruptCaseError("C3 event history has a disconnected lifecycle transition.");
        }
    }
    const last = events.at(-1);
    if (!last || !eventEquals(last, record.last_transition.event) || last._id !== record.last_transition.event_id ||
        last.to_status !== record.status || last.version !== record.version) {
        throw new CorruptCaseError("C3 event history does not agree with the last-transition envelope.");
    }
    const coordinatorSteps = events.filter((event) => event.operation === "advance").length;
    if (record.step_count !== coordinatorSteps) {
        throw new CorruptCaseError("C3 case step count does not agree with coordinator history.");
    }
}

export async function getCareCase(caseId: string): Promise<CareCase | null> {
    if (!barrierHeld()) return withHouseholdBarrier(() => getCareCase(caseId));
    const raw = await (await getScopedDb()).collection(CASES).findOne({ case_id: caseId });
    if (!raw) return null;
    const record = cleanCase(raw);
    await materialize(record);
    assertHistoryAgrees(record, await eventsForCase(record.case_id));
    return record;
}

function provenanceMatches(eventActor: CaseActor, value: CareEvent["provenance"]): boolean {
    if (eventActor === "coordinator" || eventActor === "system") return value === "system";
    if (eventActor === "elder") return value === "elder";
    if (eventActor === "caregiver") return value === "caregiver";
    if (eventActor === "handoff_executor") return value === "system";
    return value === "external";
}

/** C3 history used external provenance for its handoff executor. New C4 writes do not. */
function storedProvenanceMatches(eventActor: CaseActor, value: CareEvent["provenance"]): boolean {
    return eventActor === "handoff_executor" ? value === "external" || value === "system" : provenanceMatches(eventActor, value);
}

function transitionCommandAllowed(input: {
    actor: CaseActor;
    operation: EventOperation;
    to: CaseStatus;
    reason: EventReason;
    payload: Record<string, string>;
    coordinatorStep?: boolean;
}): boolean {
    const payloadKeys = Object.keys(input.payload);
    if (input.operation === "advance") {
        return input.actor === "coordinator" && input.coordinatorStep === true &&
            ((input.to === "awaiting_elder" && input.reason === "clarification_needed") ||
                (input.to === "awaiting_caregiver" && input.reason === "caregiver_review_needed")) &&
            payloadKeys.length === 1 && typeof input.payload.prompt === "string";
    }
    if (input.operation === "failure") {
        return input.actor === "system" && input.coordinatorStep !== true && input.to === "failed" &&
            ["decision_invalid", "decision_error", "decision_budget_exhausted", "system_failure"].includes(input.reason) &&
            payloadKeys.length === 0;
    }
    if (input.operation === "cancel") {
        return input.coordinatorStep !== true && (input.actor === "elder" || input.actor === "caregiver") && input.to === "cancelled" &&
            input.reason === "cancelled_by_human" && payloadKeys.every((key) => key === "note");
    }
    if (input.operation === "evidence") {
        return input.coordinatorStep !== true &&
            (((input.actor === "elder" || input.actor === "caregiver") && input.to === "collecting" &&
                ((input.actor === "elder" && input.reason === "elder_evidence") ||
                    (input.actor === "caregiver" && input.reason === "caregiver_evidence")) &&
                payloadKeys.length === 1 && typeof input.payload.note === "string") ||
                (input.actor === "caregiver" && input.to === "ready_to_handoff" && input.reason === "caregiver_approved" && payloadKeys.length === 0) ||
                (input.actor === "handoff_executor" && input.to === "awaiting_external" && input.reason === "handoff_receipt" &&
                    payloadKeys.length === 1 && input.payload.receipt === "manual_clinic_contact") ||
                (input.actor === "external" && input.to === "completed" && input.reason === "external_outcome" && payloadKeys.length === 0) ||
                (input.actor === "caregiver" && input.to === "completed" && input.reason === "external_outcome" &&
                    payloadKeys.length === 1 && typeof input.payload.external_evidence === "string"));
    }
    return false;
}

function storedEventAllowed(input: Parameters<typeof transitionCommandAllowed>[0] & { provenance: CareEvent["provenance"] }): boolean {
    // Handoff provenance and payload are a single durable contract: C3 used
    // external provenance with an empty or note-only payload, while C4 uses
    // system provenance with its exact manual-contact receipt.
    if (input.operation === "evidence" && input.actor === "handoff_executor" && input.to === "awaiting_external" && input.reason === "handoff_receipt") {
        const payloadKeys = Object.keys(input.payload);
        if (input.provenance === "external") {
            return payloadKeys.length === 0 || (payloadKeys.length === 1 && payloadKeys[0] === "note" && typeof input.payload.note === "string");
        }
        return input.provenance === "system" && payloadKeys.length === 1 && input.payload.receipt === "manual_clinic_contact";
    }
    if (input.operation === "evidence" && input.actor === "external" && input.to === "completed" && input.reason === "external_outcome") {
        return Object.keys(input.payload).every((key) => key === "note");
    }
    // Historical C3 caregiver completions predate the required C4
    // external_evidence field. They remain readable, but new commands use the
    // strict transitionCommandAllowed branch below.
    if (input.operation === "evidence" && input.actor === "caregiver" && input.to === "completed" && input.reason === "external_outcome") {
        const payloadKeys = Object.keys(input.payload);
        return payloadKeys.length === 0 || (payloadKeys.length === 1 &&
            (payloadKeys[0] === "note" || payloadKeys[0] === "external_evidence"));
    }
    if (input.operation === "evidence" && Object.keys(input.payload).every((key) => key === "note")) {
        return ((input.actor === "elder" || input.actor === "caregiver") && input.to === "collecting" &&
            ((input.actor === "elder" && input.reason === "elder_evidence") ||
                (input.actor === "caregiver" && input.reason === "caregiver_evidence"))) ||
            (input.actor === "caregiver" && input.to === "ready_to_handoff" && input.reason === "caregiver_approved");
    }
    return transitionCommandAllowed(input);
}

async function historicalReplay(
    caseId: string,
    idempotencyKeyHash: string,
    scope: IdempotencyScope,
    requestDigest: string,
): Promise<CareCase | null> {
    const matches = (await eventsForCase(caseId)).filter((event) =>
        event.idempotency_key_hash === idempotencyKeyHash && operationScope(event.operation, event.reason) === scope,
    );
    if (!matches.length) return null;
    if (matches.some((event) => event.request_digest !== requestDigest)) {
        throw new IdempotencyConflictError("Idempotency key was reused with different input.");
    }
    // Replays deliberately return the *current* case representation, even if
    // a later event has advanced the lifecycle since the original command.
    return getCareCase(caseId);
}

export async function preflightCoordinatorAdvance(
    caseId: string,
    expectedVersion: number,
    idempotencyKey: string,
): Promise<{ record: CareCase; replayEvent?: CareEvent }> {
    if (!barrierHeld()) return withHouseholdBarrier(() => preflightCoordinatorAdvance(caseId, expectedVersion, idempotencyKey));
    const key = checkedKey(idempotencyKey);
    checkedVersion(expectedVersion);
    const record = await getCareCase(caseId);
    if (!record) throw new MissingCaseError("Case not found.");
    const coordinatorEvents = (await eventsForCase(caseId)).filter((event) =>
        event.idempotency_key_hash === hash(key) && operationScope(event.operation, event.reason) === "coordinator",
    );
    if (coordinatorEvents.length) {
        if (coordinatorEvents.some((event) => expectedVersion !== event.version - 1)) {
            throw new IdempotencyConflictError("Coordinator idempotency key was reused with a different expected version.");
        }
        return { record, replayEvent: coordinatorEvents[0] };
    }
    if (record.version !== expectedVersion) throw new PreconditionError("Case version is stale.");
    if (record.status !== "collecting") throw new TransitionError("Only collecting cases may advance.");
    return { record };
}

export async function createCareCase(input: {
    caseType: string;
    goalText: string;
    idempotencyKey: string;
}): Promise<CareCase> {
    if (!barrierHeld()) return withHouseholdBarrier(() => createCareCase(input));
    const key = checkedKey(input.idempotencyKey);
    const parsed = createPayloadSchema.parse({ case_type: input.caseType, goal_text: input.goalText });
    const household = requireTrustedHouseholdId();
    const idempotencyKeyHash = hash(key);
    const requestDigest = digest({ scope: "create", household, case_type: parsed.case_type, goal_text: parsed.goal_text });
    const caseId = hash(`c3:${household}:${idempotencyKeyHash}`).slice(0, 32);
    const existingFlight = creating.get(caseId);
    if (existingFlight) {
        if (existingFlight.requestDigest !== requestDigest) throw new IdempotencyConflictError("Idempotency key was reused with different input.");
        return existingFlight.promise;
    }

    const promise = (async () => {
        const db = await getScopedDb();
        const raw = await db.collection(CASES).findOne({ case_id: caseId });
        if (raw) {
            // A creation key identifies version-zero creation, not the current
            // last transition. Later lifecycle events must not break creation replay.
            const found = await getCareCase(caseId);
            if (!found) throw new MissingCaseError("Case not found.");
            const creation = (await eventsForCase(caseId)).filter((event) =>
                event.operation === "create" && event.idempotency_key_hash === idempotencyKeyHash,
            );
            if (creation.length !== 1 || creation[0].request_digest !== requestDigest) {
                throw new IdempotencyConflictError("Idempotency key was reused with different input.");
            }
            return found;
        }
        const event = makeEvent({
            household,
            key,
            case_id: caseId,
            version: 0,
            operation: "create",
            request_digest: requestDigest,
            actor: "system",
            provenance: "system",
            from_status: null,
            to_status: "collecting",
            reason: "created",
            payload: {},
        });
        const createdAt = now();
        const record: CareCase = {
            case_id: caseId,
            schema_version: "c3",
            goal_text: parsed.goal_text,
            status: "collecting",
            case_type: parsed.case_type,
            step_count: 0,
            version: 0,
            terminal_reason: null,
            last_transition: { event_id: event._id, event },
            demo_mode: activeDemoMode(),
            created_at: createdAt,
            updated_at: createdAt,
        };
        try {
            await db.collection(CASES).insertOne({ _id: caseId, ...record } as unknown as Document);
        } catch {
            const raced = await getCareCase(caseId);
            const creation = raced ? (await eventsForCase(caseId)).filter((candidate) =>
                candidate.operation === "create" && candidate.idempotency_key_hash === idempotencyKeyHash,
            ) : [];
            if (!raced || creation.length !== 1 || creation[0].request_digest !== requestDigest) {
                throw new IdempotencyConflictError("Idempotency key conflict.");
            }
            return raced;
        }
        await postCasBeforeEvent?.();
        await materialize(record);
        return record;
    })();
    creating.set(caseId, { requestDigest, promise });
    try {
        return await promise;
    } finally {
        creating.delete(caseId);
    }
}

export async function transitionCase(input: {
    caseId: string;
    expectedVersion: number;
    idempotencyKey: string;
    actor: CaseActor;
    operation: EventOperation;
    provenance: CareEvent["provenance"];
    to: CaseStatus;
    reason: EventReason;
    payload?: Record<string, string>;
    coordinatorStep?: boolean;
}): Promise<CareCase> {
    if (!barrierHeld()) return withHouseholdBarrier(() => transitionCase(input));
    const key = checkedKey(input.idempotencyKey);
    checkedVersion(input.expectedVersion);
    const parsedPayload = transitionPayloadSchema.parse(input.payload ?? {});
    const requestDigest = digest({
        scope: operationScope(input.operation, input.reason),
        case_id: input.caseId,
        expected_version: input.expectedVersion,
        operation: input.operation,
        actor: input.actor,
        to: input.to,
        reason: input.reason,
        payload: parsedPayload,
        coordinator_step: input.coordinatorStep === true,
    });
    if (!provenanceMatches(input.actor, input.provenance) || !transitionCommandAllowed({ ...input, payload: parsedPayload })) {
        throw new TransitionError("Invalid C3 transition command.");
    }

    const scope = operationScope(input.operation, input.reason);
    // Reconcile the durable last-transition envelope before consulting event
    // history or version preconditions. This is the post-CAS crash recovery path.
    const current = await getCareCase(input.caseId);
    if (!current) throw new MissingCaseError("Case not found.");
    const replay = await historicalReplay(input.caseId, hash(key), scope, requestDigest);
    if (replay) return replay;

    if (current.version !== input.expectedVersion) throw new PreconditionError("Case version is stale.");
    if (!canTransition(current.status, input.to) || !isActorAllowed(input.actor, current.status, input.to)) {
        throw new TransitionError("This actor cannot make that transition.");
    }

    const household = requireTrustedHouseholdId();
    const event = makeEvent({
        household,
        key,
        case_id: current.case_id,
        version: current.version + 1,
        operation: input.operation,
        request_digest: requestDigest,
        actor: input.actor,
        provenance: input.provenance,
        from_status: current.status,
        to_status: input.to,
        reason: input.reason,
        payload: parsedPayload,
    });
    const next: CareCase = {
        case_id: current.case_id,
        schema_version: "c3",
        goal_text: current.goal_text,
        status: input.to,
        case_type: current.case_type,
        step_count: current.step_count + (input.coordinatorStep ? 1 : 0),
        version: current.version + 1,
        terminal_reason: TERMINAL_CASE_STATUSES.has(input.to) ? input.reason : null,
        last_transition: { event_id: event._id, event },
        demo_mode: current.demo_mode,
        created_at: current.created_at,
        updated_at: now(),
    };
    const db = await getScopedDb();
    await preTransitionCas?.();
    const result = await db.collection(CASES).updateOne(
        { case_id: current.case_id, status: current.status, version: current.version },
        { $set: {
            status: next.status,
            step_count: next.step_count,
            version: next.version,
            terminal_reason: next.terminal_reason,
            last_transition: next.last_transition,
            updated_at: next.updated_at,
        } },
    );
    if (!result.matchedCount) {
        // Another worker may have CAS-persisted its envelope before it had a
        // chance to insert care_events. Reconcile that durable winner first.
        await getCareCase(input.caseId);
        const raced = await historicalReplay(input.caseId, hash(key), scope, requestDigest);
        if (raced) return raced;
        throw new PreconditionError("Case version is stale.");
    }
    await postCasBeforeEvent?.();
    await materialize(next);
    return next;
}

export async function listCareCases(): Promise<CareCase[]> {
    if (!barrierHeld()) return withHouseholdBarrier(() => listCareCases());
    const raw = await (await getScopedDb()).collection(CASES).find({}).sort({ updated_at: -1 }).toArray();
    const records = raw.map(cleanCase);
    for (const record of records) {
        await materialize(record);
        assertHistoryAgrees(record, await eventsForCase(record.case_id));
    }
    return records;
}

export async function listPublicCareCases(): Promise<PublicCareCase[]> {
    if (!barrierHeld()) return withHouseholdBarrier(() => listPublicCareCases());
    return (await listCareCases()).map(publicCase);
}

export async function caseTimeline(caseId: string): Promise<{ case: PublicCareCase; events: PublicCareEvent[] } | null> {
    if (!barrierHeld()) return withHouseholdBarrier(() => caseTimeline(caseId));
    const record = await getCareCase(caseId);
    if (!record) return null;
    const events = await eventsForCase(caseId);
    assertHistoryAgrees(record, events);
    return { case: publicCase(record), events: events.map(publicEvent) };
}

export interface CareCaseDeletionReceipt {
    new_cases: number;
    new_events: number;
    legacy_cases: number;
    legacy_runs: number;
    legacy_tasks: number;
    legacy_events: number;
}

export async function deleteCareCaseData(): Promise<CareCaseDeletionReceipt> {
    if (!barrierHeld()) return withHouseholdBarrier(() => deleteCareCaseData());
    const db = await getScopedDb();
    const records = await db.collection(CASES).find({}).toArray();
    const names = [CASES, EVENTS, "agent_runs", "agent_tasks", "agent_events"] as const;
    const counts = await Promise.all(names.map((name) => db.collection(name).countDocuments({})));
    await Promise.all(names.map((name) => db.collection(name).deleteMany({})));
    return {
        new_cases: records.filter((record) => {
            try { cleanCase(record); return true; } catch { return false; }
        }).length,
        new_events: counts[1],
        legacy_cases: records.filter((record) => {
            try { cleanCase(record); return false; } catch { return true; }
        }).length,
        legacy_runs: counts[2],
        legacy_tasks: counts[3],
        legacy_events: counts[4],
    };
}

export function parseCancelPayload(value: unknown) {
    return cancelPayloadSchema.parse(value ?? {});
}

export function parseEmptyCommandPayload(value: unknown) {
    return emptyCommandPayloadSchema.parse(value ?? {});
}

export function parseAnswerPayload(value: unknown) {
    return answerPayloadSchema.parse(value ?? {});
}

export function parseCompletePayload(value: unknown) {
    return completePayloadSchema.parse(value ?? {});
}

export function parseIfMatch(value: string | undefined): number | null {
    if (!value) return null;
    const match = value.match(/^"?(0|[1-9]\d*)"?$/);
    if (!match) return null;
    const parsed = Number(match[1]);
    return Number.isSafeInteger(parsed) ? parsed : null;
}
