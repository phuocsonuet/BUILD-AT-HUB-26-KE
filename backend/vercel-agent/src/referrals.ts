/**
 * Privacy-minimised commercial referral attribution.
 *
 * This is intentionally separate from `action_log`: action_log remains the
 * household safety audit. Referral events only answer whether a partner
 * handoff was offered or opened; they never record a booking, health context,
 * destination, raw URL, or revenue.
 */

import { createHash, randomUUID } from "node:crypto";
import type { Db, Document, Filter } from "mongodb";
import { currentRequestContext } from "./requestContext.js";

export const REFERRAL_CATEGORIES = ["ride"] as const;
export type ReferralCategory = (typeof REFERRAL_CATEGORIES)[number];

export const REFERRAL_LIFECYCLE_STATUSES = [
    "intent",
    "approved",
    "handoff_shown",
    "handoff_opened",
    // Reserved for an authenticated partner/reconciliation integration. The
    // browser API deliberately cannot create any of these states today.
    "partner_accepted",
    "fulfilled",
    "reconciled",
] as const;
export type ReferralLifecycleStatus = (typeof REFERRAL_LIFECYCLE_STATUSES)[number];

export type ReferralAudience = "elder" | "caregiver";
export type ReferralCommercialStatus = "attribution_pending" | "reconciled";
export type ReferralEvidenceStatus = "interface_event" | "partner_reconciliation";
export type ReferralTrafficMode = "demo" | "live";

export interface ReferralAttribution {
    referralId: string;
    marketId: string;
    category: ReferralCategory;
}

export interface ReferralEvent {
    /** Opaque, server-generated id shared by every lifecycle event. */
    referral_id: string;
    household_id: string;
    market_id: string;
    category: ReferralCategory;
    partner_id: string;
    audience: ReferralAudience;
    lifecycle_status: ReferralLifecycleStatus;
    commercial_status: ReferralCommercialStatus;
    evidence_status: ReferralEvidenceStatus;
    traffic_mode: ReferralTrafficMode;
    occurred_at: string;
}

const COLLECTION = "referral_events";
const RECORDABLE_EVENT_STATUSES = new Set<ReferralLifecycleStatus>(["approved", "handoff_shown", "handoff_opened"]);

function isDemoTraffic(): boolean {
    // The rest of the product treats omitted DEMO_MODE as demo, so referrals
    // must follow that convention and never silently report demo traffic.
    return process.env.DEMO_MODE !== "false" || currentRequestContext()?.demo === true;
}

function eventId(referralId: string, status: ReferralLifecycleStatus): string {
    return createHash("sha256").update(`${referralId}:${status}`).digest("hex");
}

// Local file storage uses string ids while Mongo's unparameterised collection
// type defaults `_id` to ObjectId. The persisted deterministic id is opaque in
// either backend, so keep the compatibility cast at this boundary.
function eventIdFilter(id: string): Filter<Document> {
    return { _id: id } as unknown as Filter<Document>;
}

function withEventId(id: string, event: ReferralEvent): Document {
    return { _id: id, ...event };
}

function asReferralEvent(value: Record<string, unknown> | null): ReferralEvent | null {
    if (!value) return null;
    return value as unknown as ReferralEvent;
}

/**
 * Begins a ride handoff lifecycle at the server boundary that creates cards.
 * Only opaque commercial dimensions are persisted; card content and URLs stay
 * in the normal response/UI path and are deliberately absent from this store.
 */
export async function createRideReferralIntent(
    db: Db,
    input: {
        householdId: string;
        audience: ReferralAudience;
        partnerId: string;
        marketId?: string;
    },
): Promise<ReferralAttribution> {
    const referralId = randomUUID();
    const now = new Date().toISOString();
    const event: ReferralEvent = {
        referral_id: referralId,
        household_id: input.householdId,
        // Must match shared/market.ts's shipped profile id. The agent package
        // cannot import files outside its TypeScript rootDir, so deployment may
        // override the id while Vietnam remains the explicit honest default.
        market_id: (input.marketId ?? process.env.DEFAULT_MARKET_ID?.trim()) || "vietnam",
        category: "ride",
        partner_id: input.partnerId,
        audience: input.audience,
        lifecycle_status: "intent",
        commercial_status: "attribution_pending",
        evidence_status: "interface_event",
        traffic_mode: isDemoTraffic() ? "demo" : "live",
        occurred_at: now,
    };

    await db.collection(COLLECTION).replaceOne(
        eventIdFilter(eventId(referralId, "intent")),
        withEventId(eventId(referralId, "intent"), event),
        { upsert: true },
    );

    return { referralId, marketId: event.market_id, category: event.category };
}

/** States this foundation can record from authenticated product traffic. */
export type ReferralRecordableEventStatus = "approved" | "handoff_shown" | "handoff_opened";

export class ReferralNotFoundError extends Error {}
export class ReferralAudienceError extends Error {}
export class ReferralStatusError extends Error {}

/**
 * Store at most one event per referral/status. The deterministic document id
 * makes retries and double clicks idempotent in both MongoDB and the local
 * serialised file store.
 */
export async function recordReferralLifecycleEvent(
    db: Db,
    input: {
        householdId: string;
        actor: ReferralAudience;
        referralId: string;
        status: ReferralRecordableEventStatus;
    },
): Promise<ReferralEvent> {
    if (!RECORDABLE_EVENT_STATUSES.has(input.status)) throw new ReferralStatusError("Unsupported referral event status.");

    const intent = asReferralEvent(await db.collection(COLLECTION).findOne({
        referral_id: input.referralId,
        household_id: input.householdId,
        lifecycle_status: "intent",
    }));
    if (!intent) throw new ReferralNotFoundError("Referral not found.");
    // A caregiver may explicitly approve an elder's intent. A shown/opened
    // handoff, however, belongs only to the audience that received that card.
    if (input.status === "approved") {
        if (input.actor !== "caregiver") throw new ReferralAudienceError("Only a caregiver can approve a referral.");
    } else if (intent.audience !== input.actor) {
        throw new ReferralAudienceError("Referral audience does not match this session.");
    }

    const id = eventId(input.referralId, input.status);
    const existing = asReferralEvent(await db.collection(COLLECTION).findOne({
        ...eventIdFilter(id),
        household_id: input.householdId,
    }));
    if (existing) return existing;

    const event: ReferralEvent = {
        referral_id: intent.referral_id,
        household_id: intent.household_id,
        market_id: intent.market_id,
        category: intent.category,
        partner_id: intent.partner_id,
        audience: intent.audience,
        lifecycle_status: input.status,
        commercial_status: "attribution_pending",
        evidence_status: "interface_event",
        traffic_mode: intent.traffic_mode,
        occurred_at: new Date().toISOString(),
    };

    // A concurrent retry can only replace the same deterministic event record,
    // never add a second count. Re-read to return the canonical stored shape.
    await db.collection(COLLECTION).replaceOne(eventIdFilter(id), withEventId(id, event), { upsert: true });
    return asReferralEvent(await db.collection(COLLECTION).findOne({
        ...eventIdFilter(id),
        household_id: input.householdId,
    })) ?? event;
}

export interface ReferralSummary {
    attribution: {
        intents: number;
        approved: number;
        handoffShown: number;
        handoffOpened: number;
    };
    actualRevenue: {
        currency: "VND";
        amountVnd: 0;
        status: "unverified" | "reconciled_amount_not_stored";
        reconciledEvents: number;
    };
}

/**
 * Counts live attribution events only. This foundation stores no monetary
 * amount, so it cannot claim revenue; a future reconciliation integration can
 * add evidence, but must still not infer money from a click or handoff.
 */
export async function getCaregiverReferralSummary(db: Db, householdId: string): Promise<ReferralSummary> {
    const events = await db.collection(COLLECTION).find({
        household_id: householdId,
        traffic_mode: { $ne: "demo" },
    }).toArray() as unknown as ReferralEvent[];
    const count = (status: ReferralLifecycleStatus) => events.filter((event) => event.lifecycle_status === status).length;
    const reconciledEvents = count("reconciled");

    return {
        attribution: {
            intents: count("intent"),
            approved: count("approved"),
            handoffShown: count("handoff_shown"),
            handoffOpened: count("handoff_opened"),
        },
        actualRevenue: {
            currency: "VND",
            amountVnd: 0,
            status: reconciledEvents ? "reconciled_amount_not_stored" : "unverified",
            reconciledEvents,
        },
    };
}
