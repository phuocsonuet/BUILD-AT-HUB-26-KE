import { tool } from "ai";
import { z } from "zod";

import { getScopedDb as getDb } from "../scopedDb.js";

export type CurrentLocationResult =
    | { status: "available"; latitude: number; longitude: number; accuracyMeters: number; label: string; source: "demo_adapter" }
    | { status: "unavailable" | "permission_denied"; source: "web_backend"; limitation: string };

/** The web backend has no browser geolocation access; configured demo data is explicit. */
export function currentLocation(env: NodeJS.ProcessEnv = process.env): CurrentLocationResult {
    const state = env.LOCATION_DEMO_STATE?.trim().toLowerCase();
    if (state === "available") {
        const latitude = Number(env.LOCATION_DEMO_LATITUDE ?? "21.0285");
        const longitude = Number(env.LOCATION_DEMO_LONGITUDE ?? "105.8542");
        if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            return {
                status: "available",
                latitude,
                longitude,
                accuracyMeters: 50,
                label: env.LOCATION_DEMO_LABEL?.trim() || "Vị trí demo tại Hà Nội",
                source: "demo_adapter",
            };
        }
    }
    return {
        status: state === "permission_denied" ? "permission_denied" : "unavailable",
        source: "web_backend",
        limitation: state === "permission_denied"
            ? "Location permission was denied."
            : "The backend cannot access browser or phone location APIs.",
    };
}

export async function savedHomeAddress(): Promise<string | null> {
    const profile = await (await getDb()).collection("user_profile").findOne();
    return typeof profile?.address === "string" && profile.address.trim() ? profile.address.trim() : null;
}

export interface TrustedContact {
    name: string;
    phone: string;
    relation?: string;
}

export async function trustedContact(wanted?: string): Promise<TrustedContact | null> {
    const contacts = await (await getDb()).collection("emergency_contacts").find().toArray();
    const usable = contacts.filter((contact) => typeof contact.name === "string" && typeof contact.phone === "string"
        && contact.name.trim() && contact.phone.trim());
    const normalized = wanted?.trim().toLocaleLowerCase("vi");
    const selected = normalized
        ? usable.find((contact) => contact.name.trim().toLocaleLowerCase("vi") === normalized)
        : usable.find((contact) => contact.is_primary === true) ?? usable[0];
    return selected ? {
        name: selected.name.trim(),
        phone: selected.phone.trim(),
        ...(typeof selected.relation === "string" ? { relation: selected.relation } : {}),
    } : null;
}

export const getCurrentLocation = tool({
    description: "Read the current web/demo location capability. The backend cannot access native phone location APIs.",
    parameters: z.object({}),
    execute: async () => currentLocation(),
});

export const getSavedHomeAddress = tool({
    description: "Read the elder's saved home address, if one exists.",
    parameters: z.object({}),
    execute: async () => ({ address: await savedHomeAddress() }),
});

export const prepareNavigation = tool({
    description: "Prepare a Google Maps handoff. Opening Maps does not prove the elder arrived or navigation succeeded.",
    parameters: z.object({
        destination: z.string().trim().min(1),
        origin: z.string().trim().min(1).optional(),
    }),
    execute: async ({ destination, origin }) => {
        const url = new URL("https://www.google.com/maps/dir/");
        url.searchParams.set("api", "1");
        url.searchParams.set("destination", destination);
        if (origin) url.searchParams.set("origin", origin);
        return {
            navigationStarted: false,
            handoffAvailable: true,
            notice: "Maps can be opened, but Kề cannot observe whether navigation starts or the elder arrives.",
            actions: [{ provider: "Google Maps", name: `Mở đường đến ${destination}`, kind: "open_map", url: url.toString(), audience: "elder" }],
        };
    },
});

export const prepareEmergencyCall = tool({
    description: "Offer the Vietnamese emergency number 115 as a phone handoff. This does not place a call or diagnose a condition.",
    parameters: z.object({}),
    execute: async () => ({
        callStarted: false,
        handoffAvailable: true,
        emergencyNumber: "115",
        notice: "Kề has not placed a call. Use the phone handoff to call emergency services.",
        actions: [{ provider: "Cấp cứu Việt Nam", name: "Gọi 115", kind: "phone", url: "tel:115", audience: "elder" }],
    }),
});

export const prepareTrustedContactCall = tool({
    description: "Prepare a call to an already saved trusted contact. This requires the elder's confirmation and does not place the call automatically.",
    parameters: z.object({ contactName: z.string().trim().min(1) }),
    execute: async ({ contactName }) => {
        const contact = await trustedContact(contactName);
        if (!contact) return { success: false, error: "trusted_contact_not_found" };
        return {
            callStarted: false,
            handoffAvailable: true,
            notice: "The call has not started. The elder must use the phone handoff.",
            actions: [{ provider: "Điện thoại", name: `Gọi ${contact.name}`, kind: "phone", url: `tel:${contact.phone}`, audience: "elder" }],
        };
    },
});

export const prepareLocationShare = tool({
    description: "Prepare manual location sharing with a saved trusted contact. Requires elder confirmation; the web backend cannot send location automatically.",
    parameters: z.object({
        contactName: z.string().trim().min(1),
        location: z.string().trim().min(1),
    }),
    execute: async ({ contactName, location }) => {
        const contact = await trustedContact(contactName);
        if (!contact) return { success: false, error: "trusted_contact_not_found" };
        return {
            locationShared: false,
            sharingIsManual: true,
            location,
            notice: "Kề has not shared the location. Call the trusted contact and tell them the displayed location.",
            actions: [{ provider: "Điện thoại", name: `Gọi ${contact.name} để báo vị trí`, kind: "phone", url: `tel:${contact.phone}`, audience: "elder" }],
        };
    },
});

export const locationTools = {
    getCurrentLocation,
    getSavedHomeAddress,
    prepareNavigation,
    prepareEmergencyCall,
    prepareTrustedContactCall,
    prepareLocationShare,
};
