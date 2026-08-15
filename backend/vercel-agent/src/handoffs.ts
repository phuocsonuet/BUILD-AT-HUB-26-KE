/**
 * Safe, role-scoped handoff actions.
 *
 * A handoff is an invitation to open a web page or call a person. It is not a
 * provider confirmation, booking, purchase, or delivery. Results in the
 * append-only action log can be rendered much later than they were created, so
 * the filter lives at the server boundary as well as in the UI.
 */

export type HandoffAudience = "elder" | "caregiver" | "both";
export type HandoffViewer = Exclude<HandoffAudience, "both">;

export interface SafeHandoffAction {
    provider: string;
    name: string;
    kind: "open_app" | "open_map" | "phone";
    url: string;
    /** Missing is deliberately caregiver-only for legacy/unclassified data. */
    audience?: HandoffAudience;
    referral?: {
        referralId: string;
        marketId: string;
        category: "ride";
    };
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
    return value && typeof value === "object" && !Array.isArray(value)
        ? value as UnknownRecord
        : null;
}

/**
 * Returns a browser-safe handoff URL or null. In particular, links restored
 * from an action log never get to revive javascript:, data:, or empty links.
 */
export function normalizeHandoffUrl(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const raw = value.trim();
    if (!raw) return null;

    try {
        const parsed = new URL(raw);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.hostname ? parsed.toString() : null;
        }
        if (parsed.protocol !== "tel:") return null;

        // `tel:javascript:...` is not executable in a conforming browser, but
        // it is not a usable phone handoff either. Keep the practical dialling
        // character set only, including common pause/extension punctuation.
        const phone = parsed.pathname;
        return phone && /^[0-9+().\-\s*#,;]+$/.test(phone) ? `tel:${phone}` : null;
    } catch {
        return null;
    }
}

function actionAudience(value: unknown): HandoffAudience {
    return value === "elder" || value === "caregiver" || value === "both"
        ? value
        : "caregiver";
}

function allowsAudience(audience: HandoffAudience, viewer: HandoffViewer): boolean {
    return audience === "both" || audience === viewer;
}

function safeReferral(value: unknown): SafeHandoffAction["referral"] | undefined {
    const referral = asRecord(value);
    if (
        typeof referral?.referralId !== "string"
        || typeof referral.marketId !== "string"
        || referral.category !== "ride"
    ) return undefined;
    return {
        referralId: referral.referralId,
        marketId: referral.marketId,
        category: "ride",
    };
}

/** Keep only valid handoff actions intended for the signed-in viewer. */
export function sanitizeHandoffActions(value: unknown, viewer: HandoffViewer): SafeHandoffAction[] {
    if (!Array.isArray(value)) return [];

    return value.flatMap((candidate) => {
        const action = asRecord(candidate);
        if (!action) return [];
        const audience = actionAudience(action.audience);
        const url = normalizeHandoffUrl(action.url);
        const kind = action.kind;
        if (
            !allowsAudience(audience, viewer)
            || !url
            || (kind !== "open_app" && kind !== "open_map" && kind !== "phone")
            || typeof action.provider !== "string"
            || typeof action.name !== "string"
        ) return [];

        const referral = safeReferral(action.referral);
        return [{
            provider: action.provider,
            name: action.name,
            kind,
            url,
            audience,
            ...(referral ? { referral } : {}),
        }];
    });
}

/**
 * Sanitise the action/result shapes emitted by the safety gate without
 * rewriting unrelated, established result data. The nested `result` branch is
 * the caregiver decision wrapper; the direct `actions` branch is the stored
 * completion result read after a refresh.
 */
export function sanitizeHandoffResultForAudience(value: unknown, viewer: HandoffViewer): unknown {
    const result = asRecord(value);
    if (!result) return value;

    const sanitized: UnknownRecord = { ...result };
    if ("actions" in result) sanitized.actions = sanitizeHandoffActions(result.actions, viewer);
    if ("result" in result) sanitized.result = sanitizeHandoffResultForAudience(result.result, viewer);
    return sanitized;
}
