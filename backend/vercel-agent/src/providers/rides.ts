/**
 * Vietnamese ride providers.
 *
 * An honest statement of what is possible: Grab, Be and Xanh SM have no public
 * consumer API for quoting or booking a ride. There is no key you can apply for
 * that makes this real. So this module does not pretend to book anything. It
 * offers three things that actually work:
 *
 *   1. A deterministic price ESTIMATE, clearly labelled as an estimate.
 *   2. A link that opens the ride app (or Google Maps with the destination
 *      filled in), so the elder or a family member can finish the booking.
 *   3. A phone number, which is the option that works when nothing else does
 *      — and for many 72-year-olds is the one they would have chosen anyway.
 *
 * (3) is the reason Xanh SM leads the list. Its hotline is staffed 24/7 and the
 * operator books the ride from pickup, destination and the passenger's phone —
 * so an elder gets a car without an app, an account, an OTP or a password. Every
 * other route through this module ends at a signup form somebody has to fill in.
 *
 * Deliberately NOT constructing per-destination deep links into Grab/Be/Xanh SM:
 * their URL schemes are undocumented and change without notice. A link that
 * silently opens the wrong screen is worse than one that opens the app's home.
 */

import { currentRequestContext } from "../requestContext.js";

export type RideProviderId = "mock" | "grab" | "be" | "greensm" | "taxi";

export interface RideOption {
    provider: RideProviderId;
    /** Display name of the vehicle tier, e.g. "GrabCar 4 chỗ". */
    name: string;
    /** VND. Null when this provider cannot quote. */
    estimatedPriceVnd: number | null;
    /** How the price was obtained. Never let a caller assume it is a real quote. */
    priceSource: "estimate" | "demo" | "unavailable";
    etaMinutes: number | null;
    seats: number | null;
}

/**
 * Something the elder can actually tap.
 *
 * Any tool result carrying an `actions` array gets these rendered as large
 * buttons — see buildCardsFromToolResults in index.ts, which keys on the shape
 * of the result rather than on the tool's name so a new partner service cannot
 * forget to wire itself up. Not ride-specific: the pharmacy returns these too.
 */
export interface PartnerAction {
    /** Stable id, for matching a preferred provider. Never shown to the elder. */
    provider: string;
    /** Display name, e.g. "Xanh SM". Rendered into ride.open_app. */
    name: string;
    kind: "open_app" | "open_map" | "phone";
    /** tel: or https:. Never emitted empty — see phoneAction. */
    url: string;
    /**
     * Explicit recipient for an action restored from a completion result.
     * Legacy actions omit this and are treated conservatively as caregiver-only
     * by handoffs.ts, while live ride cards retain their existing audience.
     */
    audience?: "elder" | "caregiver" | "both";
    /**
     * Opaque referral context added only when this action is rendered as an
     * attributable ride handoff. It contains no URL, route, health data, or
     * booking outcome; absent means the button keeps its usual generic path.
     */
    referral?: {
        referralId: string;
        marketId: string;
        category: "ride";
    };
}

/**
 * A phone action, or nothing at all when there is no number.
 *
 * `tel:` with an empty number renders as a button that does nothing, which for
 * an elder trying to get to hospital is worse than no button. Every caller that
 * reads a phone number out of config must go through here.
 */
export function phoneAction(provider: string, name: string, phone: string | undefined | null): PartnerAction[] {
    const trimmed = phone?.trim();
    return trimmed ? [{ provider, name, kind: "phone", url: `tel:${trimmed}` }] : [];
}

export interface RideProvider {
    id: RideProviderId;
    name: string;
    /** True only if this provider can return a price from a real API. None can today. */
    canQuote: boolean;
    /** Every way to proceed with this provider. May be empty (see phoneAction). */
    actions(destination: string): PartnerAction[];
    quote(pickup: string, destination: string): RideOption[];
}

/** Rough VND/km for Hue/Hanoi city rides, mid-2026. Used for estimates only. */
const BASE_FARE_VND = 12_000;
const PER_KM_VND = 11_000;

/**
 * A stable pseudo-distance for a route, in km.
 *
 * ponytail: no geocoding API. Hashing the route string gives a figure that is
 * consistent for the same journey — which is what makes a demo believable and
 * repeatable — but it is NOT a real distance, which is why every price derived
 * from it is labelled "estimate" or "demo" and never "quote". Swap in a
 * geocoder + distance matrix when a provider deal exists; only this function
 * changes.
 */
function pseudoDistanceKm(pickup: string, destination: string): number {
    const route = `${pickup}→${destination}`.toLowerCase();
    let hash = 0;
    for (let i = 0; i < route.length; i++) {
        hash = (hash * 31 + route.charCodeAt(i)) | 0;
    }
    // 2–14 km, the plausible range for an in-city errand or hospital trip.
    return 2 + (Math.abs(hash) % 121) / 10;
}

function estimateVnd(km: number, multiplier: number): number {
    // Round to the nearest 1,000đ — nobody quotes to the dong.
    return Math.round((BASE_FARE_VND + km * PER_KM_VND * multiplier) / 1000) * 1000;
}

function mapsUrl(destination: string): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
}

/** Tiers each app offers, with a rough price multiplier relative to a 4-seat car. */
const TIERS: Record<Exclude<RideProviderId, "taxi" | "mock">, Array<{ name: string; multiplier: number; seats: number }>> = {
    grab: [
        { name: "GrabBike", multiplier: 0.45, seats: 1 },
        { name: "GrabCar 4 chỗ", multiplier: 1.0, seats: 4 },
        { name: "GrabCar 7 chỗ", multiplier: 1.35, seats: 7 },
    ],
    be: [
        { name: "beBike", multiplier: 0.42, seats: 1 },
        { name: "beCar", multiplier: 0.95, seats: 4 },
    ],
    greensm: [
        { name: "Xanh SM Bike", multiplier: 0.5, seats: 1 },
        { name: "Xanh SM Taxi", multiplier: 1.05, seats: 4 },
    ],
};

function tierProvider(id: keyof typeof TIERS, name: string, appUrl: string, hotline?: string): RideProvider {
    return {
        id,
        name,
        canQuote: false, // no public pricing API — see the module comment
        actions: () => [{ provider: id, name, kind: "open_app", url: appUrl }, ...phoneAction(id, name, hotline)],
        quote: (pickup, destination) => {
            const km = pseudoDistanceKm(pickup, destination);
            return TIERS[id].map((tier) => ({
                provider: id,
                name: tier.name,
                estimatedPriceVnd: estimateVnd(km, tier.multiplier),
                priceSource: "estimate" as const,
                etaMinutes: Math.round(3 + km * 0.8),
                seats: tier.seats,
            }));
        },
    };
}

/**
 * Xanh SM's national booking hotline. 24/7, 1.000đ/phút.
 *
 * Not an env var, because it is a published national number rather than
 * deployment config, and because an elder losing the one no-app route to a car
 * to a missing .env line is not a failure mode worth allowing. The old 1900 2088
 * was retired on 01/06/2026.
 */
const GREENSM_HOTLINE = "1555";

export const PROVIDERS: Record<RideProviderId, RideProvider> = {
    /**
     * GSM rebranded globally to "Green SM" (hence the id, and greensm.com —
     * xanhsm.com now redirects there). The display name stays "Xanh SM" because
     * that is what is written on the cars, and because this string is spoken
     * aloud by TTS to someone who has to recognise it on the street. See
     * docs/VIETNAM-LOCALIZATION.md on familiar wording.
     */
    greensm: tierProvider("greensm", "Xanh SM", "https://www.greensm.com", GREENSM_HOTLINE),
    grab: tierProvider("grab", "Grab", "https://grab.onelink.me/2695613898"),
    be: tierProvider("be", "Be", "https://be.com.vn"),

    /** Deterministic fixed prices for demos and tests. Never varies. */
    mock: {
        id: "mock",
        name: "Demo",
        canQuote: false,
        actions: (destination) => [{ provider: "mock", name: "Demo", kind: "open_map", url: mapsUrl(destination) }],
        quote: () => [
            { provider: "mock", name: "Xe máy", estimatedPriceVnd: 35_000, priceSource: "demo", etaMinutes: 5, seats: 1 },
            { provider: "mock", name: "Xe 4 chỗ", estimatedPriceVnd: 85_000, priceSource: "demo", etaMinutes: 8, seats: 4 },
            { provider: "mock", name: "Xe 7 chỗ", estimatedPriceVnd: 120_000, priceSource: "demo", etaMinutes: 12, seats: 7 },
        ],
    },

    /** A local taxi firm the household already uses. Optional; Xanh SM's 1555 is the default line. */
    taxi: {
        id: "taxi",
        name: "Taxi",
        canQuote: false,
        actions: () => phoneAction("taxi", "Taxi", process.env.TAXI_FALLBACK_PHONE),
        // Listed only when there is a number to call. Offering "Gọi điện đặt
        // taxi" with no price and no button is an option the elder cannot take.
        quote: () =>
            process.env.TAXI_FALLBACK_PHONE?.trim()
                ? [
                      {
                          provider: "taxi" as const,
                          name: "Gọi điện đặt taxi",
                          estimatedPriceVnd: null,
                          priceSource: "unavailable" as const,
                          etaMinutes: null,
                          seats: 4,
                      },
                  ]
                : [],
    },
};

/**
 * Which providers to offer.
 *
 * Demo mode leads with the deterministic one, but still includes Xanh SM —
 * calling 1555 involves no API, no key and no booking, so it is real in demo
 * mode too, and it is the one route an elder can complete unaided. A demo whose
 * only tappable action is a dead one would be showing the wrong thing.
 */
export function activeProviders(): RideProvider[] {
    if (currentRequestContext()?.demo === true) return [PROVIDERS.mock];
    if (process.env.DEMO_MODE !== "false") {
        return [PROVIDERS.mock, PROVIDERS.greensm, PROVIDERS.taxi];
    }

    const enabled = (process.env.RIDE_PROVIDERS ?? "greensm,grab,be")
        .split(",")
        .map((id) => id.trim())
        .filter((id): id is RideProviderId => id in PROVIDERS);

    const list = enabled.map((id) => PROVIDERS[id]);
    // The phone fallback is always last, never removed. If every app fails, an
    // elder must still have a way to get to hospital.
    if (process.env.TAXI_FALLBACK_PHONE) list.push(PROVIDERS.taxi);
    return list;
}

export interface RideQuotes {
    pickup: string;
    destination: string;
    options: RideOption[];
    /** How to actually proceed. Rendered as tappable buttons in the elder app. */
    actions: PartnerAction[];
    /** True when no provider could give a real price. Always true today. */
    pricesAreEstimates: boolean;
    demoMode: boolean;
}

export function quoteRide(pickup: string, destination: string): RideQuotes {
    const providers = activeProviders();

    return {
        pickup,
        destination,
        options: providers.flatMap((p) => p.quote(pickup, destination)),
        actions: providers.flatMap((p) => p.actions(destination)),
        pricesAreEstimates: providers.every((p) => !p.canQuote),
        demoMode: process.env.DEMO_MODE !== "false" || currentRequestContext()?.demo === true,
    };
}

/** "85000" -> "tám mươi lăm nghìn đồng" is the model's job; this is for display. */
export function formatVnd(amount: number): string {
    return `${amount.toLocaleString("vi-VN")}đ`;
}
