/**
 * Vietnamese ride tools.
 *
 * Two tools with deliberately different risk:
 *
 *   getVietnamRidePrices — low risk. Looks up estimates. Runs immediately.
 *   requestRide          — medium risk. Prepares a ride and stops. The safety
 *                          gate returns "pending_elder" and the elder must
 *                          agree before confirmAction proceeds.
 *
 * Even after confirmation nothing is booked automatically, because no provider
 * exposes an API to book with. What confirmation produces is a card with the app
 * link and Xanh SM's hotline — and the tool says so plainly rather than implying
 * a car is on its way. The hotline is the route that actually completes for an
 * elder: an operator takes the booking, so there is no account to create.
 */

import { tool } from "ai";
import { z } from "zod";

import { formatVnd, quoteRide } from "../providers/rides.js";
import { getScopedDb as getDb } from "../scopedDb.js";

const LOOKUP_ID = "latest-vn" as const;

async function saveLookup(payload: unknown): Promise<void> {
    try {
        const db = await getDb();
        await db
            .collection("ride_lookups")
            .replaceOne({ id: LOOKUP_ID }, { id: LOOKUP_ID, payload, createdAt: new Date() }, { upsert: true });
    } catch {
        // A lookup we cannot cache is still a lookup we can return.
    }
}

export const getVietnamRidePrices = tool({
    description:
        "Look up estimated ride prices in Vietnam (Xanh SM, Grab, Be) between two places. " +
        "Returns ESTIMATES, not real quotes — no Vietnamese ride app has a public pricing API. " +
        "Tell the user the price is approximate ('khoảng'). Does not book anything.",
    parameters: z.object({
        pickup: z.string().describe("Pickup place, e.g. 'nhà' or a street address"),
        destination: z.string().describe("Destination, e.g. 'Bệnh viện Trung ương Huế'"),
    }),
    execute: async ({ pickup, destination }) => {
        const quotes = quoteRide(pickup, destination);

        const payload = {
            ...quotes,
            options: quotes.options.map((o) => ({
                ...o,
                priceDisplay: o.estimatedPriceVnd === null ? null : formatVnd(o.estimatedPriceVnd),
            })),
            notice:
                "These are estimates only. No ride has been requested. " +
                "Say the price is approximate and ask if the user wants a ride prepared.",
        };

        // Save what we return, not the raw quotes: getLastVietnamRideLookup
        // replays this verbatim, and a follow-up card without priceDisplay would
        // silently drop the price the elder just asked about.
        await saveLookup(payload);
        return payload;
    },
});

export const getLastVietnamRideLookup = tool({
    description:
        "Get the prices from the most recent ride lookup, for follow-up questions like " +
        "'xe rẻ nhất bao nhiêu?'. Use this instead of looking up again.",
    parameters: z.object({}),
    execute: async () => {
        try {
            const db = await getDb();
            const doc = await db.collection("ride_lookups").findOne({ id: LOOKUP_ID });
            if (!doc?.payload) return { hasLookup: false };
            return { hasLookup: true, ...(doc.payload as Record<string, unknown>) };
        } catch {
            return { hasLookup: false };
        }
    },
});

export const requestRide = tool({
    description:
        "Prepare a ride request for the elder. Use after they have said where and when they want to go. " +
        "This does NOT order a car — no Vietnamese ride app can be booked programmatically. It records " +
        "the request and produces the app link and taxi number to finish with.",
    parameters: z.object({
        pickup: z.string().describe("Where the elder is starting from"),
        destination: z.string().describe("Where they want to go"),
        when: z.string().describe("When, in the elder's own words, e.g. 'chín giờ sáng mai'"),
        preferredProvider: z.enum(["greensm", "grab", "be", "taxi", "any"]).default("any"),
    }),
    execute: async ({ pickup, destination, when, preferredProvider }) => {
        const quotes = quoteRide(pickup, destination);

        const actions =
            preferredProvider === "any"
                ? quotes.actions
                : quotes.actions.filter((a) => a.provider === preferredProvider).concat(
                      // Never leave the elder with a single option that might fail.
                      quotes.actions.filter((a) => a.provider === "taxi" && preferredProvider !== "taxi"),
                  );

        const cheapest = quotes.options
            .filter((o) => o.estimatedPriceVnd !== null)
            .sort((a, b) => a.estimatedPriceVnd! - b.estimatedPriceVnd!)[0];

        return {
            pickup,
            destination,
            when,
            options: quotes.options.map((o) => ({
                ...o,
                priceDisplay: o.estimatedPriceVnd === null ? null : formatVnd(o.estimatedPriceVnd),
            })),
            actions: actions.length ? actions : quotes.actions,
            cheapestEstimate: cheapest ? formatVnd(cheapest.estimatedPriceVnd!) : null,
            bookingIsManual: true,
            notice:
                "Ride NOT booked. Confirm the destination and time with the elder, then tell them you will " +
                "open the app or call a taxi. Never say a car is coming.",
        };
    },
});

export const vietnamRideTools = {
    getVietnamRidePrices,
    getLastVietnamRideLookup,
    requestRide,
};
