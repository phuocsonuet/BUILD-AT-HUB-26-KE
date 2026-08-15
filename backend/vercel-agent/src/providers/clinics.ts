import { normalizeHandoffUrl, type HandoffAudience } from "../handoffs.js";
import { currentRequestContext } from "../requestContext.js";
import type { PartnerAction } from "./rides.js";

/**
 * A deployment may configure a direct clinic contact route. This is a handoff,
 * not a provider integration: it never exposes availability or creates a
 * booking. Empty or invalid configuration produces no action at all.
 */
function httpsAction(provider: string, name: string, rawUrl: string | undefined): PartnerAction[] {
    const url = normalizeHandoffUrl(rawUrl);
    return url?.startsWith("https://")
        ? [{ provider, name, kind: "open_app", url, audience: "both" }]
        : [];
}

function phoneAction(provider: string, name: string, rawPhone: string | undefined): PartnerAction[] {
    const url = normalizeHandoffUrl(rawPhone?.trim() ? `tel:${rawPhone.trim()}` : undefined);
    return url ? [{ provider, name, kind: "phone", url, audience: "both" }] : [];
}

export function clinicContactHandoff(): { actions: PartnerAction[]; handoffAvailable: boolean; audience: HandoffAudience } {
    if (currentRequestContext()?.demo === true) {
        return {
            actions: [{
                provider: "demo-clinic",
                name: "Cơ sở y tế minh họa — chưa được liên hệ",
                kind: "open_app",
                url: "https://example.com/demo-clinic",
                audience: "both",
            }],
            handoffAvailable: true,
            audience: "both",
        };
    }
    const provider = process.env.CLINIC_CONTACT_PROVIDER_ID?.trim() || "clinic-contact";
    const name = process.env.CLINIC_CONTACT_NAME?.trim() || "Clinic contact";
    const actions = [
        ...httpsAction(provider, name, process.env.CLINIC_CONTACT_APP_URL),
        ...httpsAction(provider, name, process.env.CLINIC_CONTACT_URL),
        ...phoneAction(provider, name, process.env.CLINIC_CONTACT_PHONE),
    ];

    // This is a contact handoff, never a scheduling integration. Either signed-
    // in household role may open it; opening it still does not prove booking.
    return { actions, handoffAvailable: actions.length > 0, audience: "both" };
}
