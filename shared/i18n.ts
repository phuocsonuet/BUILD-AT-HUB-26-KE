/**
 * Translation lookup. Deliberately not an i18n library: the need is
 * dot-path lookup plus {{var}} interpolation, and dates go through
 * Intl.DateTimeFormat in product.ts. That's ~30 lines.
 *
 * ponytail: no plurals, no gender, no ICU MessageFormat. Vietnamese has no
 * grammatical plural, so the one case that would need it is English-only.
 * Reach for `intl-messageformat` if English ever needs real plural rules.
 */

import { LOCALE, PRODUCT_CONFIG, type Locale } from "./product.js";
import vi from "./locales/vi.json" with { type: "json" };
import en from "./locales/en.json" with { type: "json" };

const BUNDLES: Record<Locale, unknown> = { vi, en };

export type Vars = Record<string, string | number>;

/**
 * `t("elder.home.talk", { product: "Kề" })`
 *
 * A missing key returns the key itself rather than throwing — a broken label
 * in the UI is recoverable, a crashed elder-facing screen is not. Missing keys
 * are logged in development so they get noticed.
 */
export function t(key: string, vars: Vars = {}, locale: Locale = LOCALE): string {
    const raw = lookup(locale, key) ?? lookup(PRODUCT_CONFIG.defaultLocale, key);

    if (raw === undefined) {
        if (process.env.NODE_ENV !== "production") {
            console.warn(`[i18n] missing key: ${key} (${locale})`);
        }
        return key;
    }

    return interpolate(raw, { product: PRODUCT_CONFIG.name, ...vars });
}

/** Bind a locale once: `const t = tFor("en")`. */
export function tFor(locale: Locale) {
    return (key: string, vars: Vars = {}) => t(key, vars, locale);
}

function lookup(locale: Locale, key: string): string | undefined {
    let node: unknown = BUNDLES[locale];
    for (const part of key.split(".")) {
        if (node === null || typeof node !== "object") return undefined;
        node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : undefined;
}

/** Unreplaced placeholders are left visible rather than blanked — easier to spot. */
function interpolate(template: string, vars: Vars): string {
    return template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
        name in vars ? String(vars[name]) : whole,
    );
}
