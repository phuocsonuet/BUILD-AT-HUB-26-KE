import { DEFAULT_MARKET, DEFAULT_MARKET_ID } from "./market.js";

/**
 * Central product configuration.
 *
 * The product is called Kề — "kề" as in kề bên, close beside someone.
 * Everything user-visible reads the name from here, so renaming it is a one-line
 * change in this file plus the display strings in shared/locales/*.json. Do not
 * hard-code the product name anywhere.
 */

export const PRODUCT_CONFIG = {
    name: "Kề",
    defaultMarketId: DEFAULT_MARKET_ID,
    defaultLocale: "vi",
    supportedLocales: ["vi", "en"],
    timezone: DEFAULT_MARKET.timezone,
    currency: DEFAULT_MARKET.currency,
} as const;

export type Locale = (typeof PRODUCT_CONFIG.supportedLocales)[number];

/** DEMO_MODE: no real purchase, booking, or payment may occur. */
export const DEMO_MODE = process.env.DEMO_MODE !== "false";

export const LOCALE: Locale = (process.env.DEFAULT_LOCALE as Locale) ?? PRODUCT_CONFIG.defaultLocale;
export const TIMEZONE = process.env.DEFAULT_TIMEZONE ?? PRODUCT_CONFIG.timezone;

/*
 * An ACTION_STATE map used to live here, carrying seven legacy names behind a
 * comment pointing at shared/safety.ts — a file that does not exist. Nothing
 * imported it. It was deleted rather than migrated: the authoritative action
 * vocabulary is `ActionState` in backend/vercel-agent/src/safety.ts, which the
 * gate actually emits, and a second unused copy of it was only ever going to
 * drift. Display names live in shared/locales/*.json under `action.state.*`.
 */

/** Where a piece of health data came from. Always shown to the caregiver. */
export const DATA_SOURCE = {
    DEVICE: "device", // real wearable reading
    MANUAL: "manual", // entered by the elder or a caregiver
    DEMO: "demo", // generated sample data
    MISSING: "missing", // no data for this period
} as const;

export type DataSource = (typeof DATA_SOURCE)[keyof typeof DATA_SOURCE];

/* ------------------------------------------------------------------ */
/*  Vietnamese date/time formatting — DD/MM/YYYY, 24-hour, ICT        */
/* ------------------------------------------------------------------ */

export function formatDate(d: Date | string, locale: Locale = LOCALE): string {
    return new Intl.DateTimeFormat(locale === "vi" ? DEFAULT_MARKET.locale : "en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: TIMEZONE,
    }).format(new Date(d));
}

export function formatTime(d: Date | string, locale: Locale = LOCALE): string {
    return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: TIMEZONE,
    }).format(new Date(d));
}

export function formatDateTime(d: Date | string, locale: Locale = LOCALE): string {
    return `${formatDate(d, locale)} ${formatTime(d, locale)}`;
}

/** "today" in Vietnam, as YYYY-MM-DD — the key used for daily check-ins. */
export function todayInVietnam(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(new Date());
}
