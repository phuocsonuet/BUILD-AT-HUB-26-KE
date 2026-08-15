"use client";

/**
 * The elder's accessibility and identity preferences, persisted across visits.
 *
 * Persistence matters more here than in a typical app: someone who has enlarged
 * the text because they cannot read the default should never have to do it
 * twice.
 */

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";

import { t as translate, type Locale, type Vars } from "@/lib/i18n";
import { DEFAULT_CONSENT, fetchProfile, type ConsentChoices, type SpeechSpeed } from "@/lib/api";

const STORAGE_KEY = "ke.preferences.v1";

export type FontScale = "normal" | "large" | "largest";

/**
 * Base body size in px per scale. Every other size in the elder app is a
 * multiple of this one number, so one setting resizes the whole app.
 * 20px is already large: a typical app starts body text at 14-16.
 */
export const BASE_PX: Record<FontScale, number> = { normal: 20, large: 28, largest: 40 };

export interface Preferences {
    locale: Locale;
    fontScale: FontScale;
    speechSpeed: SpeechSpeed;
    /** Speak every reply aloud automatically, not only on demand. */
    readAloud: boolean;
    /** How to address the elder: full respectful form, e.g. "bà Lan". */
    name: string;
    /** Bare honorific used after first mention, e.g. "bà". See shared/locales/vi.json. */
    title: string;
    /**
     * Fallback for `{{name_family}}` in the locale bundle, used until a real
     * contact is known. There is deliberately no phone number beside it: this
     * store is never written after the defaults, and a number nobody populates
     * is a number that silently becomes the wrong call. Anything that dials
     * reads the household's contacts instead.
     */
    familyName: string;
    /** Explicit choices shown before the first microphone recording. */
    consent: ConsentChoices;
    /** Avoid showing the disclosure again once it has been considered. */
    consentReviewed: boolean;
}

/*
 * The identity fields are generic on purpose.
 *
 * They used to ship the seeded demo household — "bà Lan", "Minh Anh" — which
 * meant an unseeded deployment greeted every visitor as a person who does not
 * exist, while the caregiver dashboard, which reads the real profile, called the
 * same person something else entirely. The household's own form of address
 * arrives from `/api/config/profile` below; until it does, the product uses its
 * own words for the two roles, and so does the dashboard.
 *
 * `title` is the bare honorific used mid-sentence ("{{title}} cứ nói chậm"), so
 * it has to stay grammatical on its own — "ông bà" is, "bà Lan" would not be.
 */
const DEFAULTS: Preferences = {
    locale: "vi",
    fontScale: "large",
    speechSpeed: "normal",
    readAloud: true,
    name: "ông bà",
    title: "ông bà",
    familyName: "người thân",
    consent: DEFAULT_CONSENT,
    consentReviewed: false,
};

interface PreferencesValue extends Preferences {
    update(patch: Partial<Preferences>): void;
    /** Translate, with the elder's name/title/family injected automatically. */
    t(key: string, vars?: Vars): string;
    /** The right greeting for the current hour in Vietnam. */
    greeting(): string;
}

const Ctx = createContext<PreferencesValue | null>(null);

const TIMEZONE = "Asia/Ho_Chi_Minh";

/** Which greeting to use, based on the hour in Vietnam — not the device's zone. */
function greetingKey(now: Date = new Date()): string {
    const hour = Number(
        new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TIMEZONE }).format(now),
    );
    if (hour < 12) return "elder.greeting_morning";
    if (hour < 17) return "elder.greeting_afternoon";
    return "elder.greeting_evening";
}

/* ------------------------------------------------------------------ */
/*  localStorage as the store, read through useSyncExternalStore       */
/* ------------------------------------------------------------------ */

/*
 * Preferences live in localStorage rather than in React state. That is not a
 * flourish: localStorage does not exist while the page renders on the server,
 * so reading it during render would break hydration, and reading it in an
 * effect would paint the whole elder app at the default text size and then
 * resize it — the one thing this setting exists to avoid.
 *
 * useSyncExternalStore handles exactly this shape: a server snapshot, a client
 * snapshot, and a subscription. The cached parse is required by its contract —
 * getSnapshot must return the same reference until the value actually changes,
 * or React re-renders forever.
 */

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: Preferences = DEFAULTS;

function getSnapshot(): Preferences {
    let raw: string | null = null;
    try {
        raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
        /* storage disabled — defaults are usable */
    }

    if (raw !== cachedRaw) {
        cachedRaw = raw;
        try {
            cached = raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Preferences>) } : DEFAULTS;
        } catch {
            cached = DEFAULTS;
        }
    }
    return cached;
}

const getServerSnapshot = (): Preferences => DEFAULTS;

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function writePreferences(next: Preferences): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
        // Storage is unavailable, but the change must still take effect for
        // this visit, so seed the cache directly instead of dropping it.
        cachedRaw = null;
        cached = next;
    }
    listeners.forEach((fn) => fn());
}

/*
 * Adopt the household's own form of address, once, from the same endpoint the
 * caregiver dashboard reads.
 *
 * This is what keeps the two screens naming the same person the same way: the
 * elder app used to carry its own hardcoded identity, so `/elder` said "bà Lan"
 * while `/caregiver` said something else. Nothing in the UI ever edits these
 * three fields — only font size, speed, read-aloud, locale and consent are
 * user-settable — so the profile can own them outright with nothing to clobber.
 *
 * Failure is not an error state. An unseeded or access-gated profile resolves to
 * null, the generic defaults stand, and both surfaces still agree.
 */
function useProfileIdentity(): void {
    useEffect(() => {
        let cancelled = false;

        fetchProfile().then((profile) => {
            if (cancelled || !profile) return;

            const name = profile.address_form || profile.name;
            if (!name) return;
            const title = profile.title || name;

            // Compare before writing: writePreferences notifies every listener,
            // and an unconditional write here would re-render on a loop.
            const current = getSnapshot();
            if (current.name === name && current.title === title) return;
            writePreferences({ ...current, name, title });
        });

        return () => {
            cancelled = true;
        };
    }, []);
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
    const prefs = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
    useProfileIdentity();

    const value = useMemo<PreferencesValue>(
        () => ({
            ...prefs,
            update: (patch) => writePreferences({ ...prefs, ...patch }),
            t: (key, vars) =>
                translate(
                    key,
                    { name: prefs.name, title: prefs.title, name_family: prefs.familyName, ...vars },
                    prefs.locale,
                ),
            greeting: () => translate(greetingKey(), {}, prefs.locale),
        }),
        [prefs],
    );

    return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePreferences(): PreferencesValue {
    const ctx = useContext(Ctx);
    if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
    return ctx;
}
