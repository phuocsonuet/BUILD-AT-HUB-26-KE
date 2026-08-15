/**
 * WCAG contrast check for the whole app palette.
 *
 * Run: node tests/contrast.test.mjs
 *
 * This is a real check, not decoration: the palette this replaced had text at
 * roughly 2.4:1, and nothing in a typecheck or a bundle build would ever catch
 * that. An app for 72-year-olds fails at its purpose if the text is unreadable.
 *
 * The elder app and the caregiver dashboard now share one token set, so this
 * file reads globals.css directly rather than trusting two palettes to stay in
 * step by hand — which they did not, back when there were two.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/** Relative luminance per WCAG 2.1. */
function luminance(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg, bg) {
    const [a, b] = [luminance(fg), luminance(bg)];
    const [light, dark] = a > b ? [a, b] : [b, a];
    return (light + 0.05) / (dark + 0.05);
}

const CSS_PATH = new URL("../src/app/globals.css", import.meta.url);
const css = readFileSync(CSS_PATH, "utf8");

/** Pull the `--token: #hex;` declarations out of one CSS block. */
function tokens(selectorPattern, label) {
    const block = css.match(selectorPattern);
    assert.ok(block, `could not find ${label} block in globals.css`);
    const out = {};
    for (const [, name, value] of block[1].matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) {
        out[name] = value;
    }
    return out;
}

const lightCss = tokens(/:root\s*\{([^}]*)\}/, ":root");
const darkCss = tokens(/\.dark\s*\{([^}]*)\}/, ".dark");
const darkAuto = tokens(/:root:not\(\.light\)\s*\{([^}]*)\}/, ":root:not(.light)");

// A manual .dark toggle and the prefers-color-scheme block must agree, or the
// theme changes depending on how the user got into dark mode.
for (const key of Object.keys(darkCss)) {
    assert.equal(darkAuto[key], darkCss[key], `dark token --${key} differs between .dark and the media query`);
}
console.log(`PASS  .dark and prefers-color-scheme agree on all ${Object.keys(darkCss).length} tokens`);

/** [foreground token, background token, minimum, description] */
const CSS_PAIRS = [
    ["foreground", "background", 4.5, "body text on page"],
    ["foreground", "surface", 4.5, "body text on surface"],
    ["foreground", "surface-alt", 4.5, "body text on alt surface"],
    ["foreground", "card", 4.5, "body text on card"],
    // AAA, not AA, for the two tiers that carry long-form Vietnamese prose: the
    // muted paragraphs on white and the mint copy on the green bands. AA is a
    // floor for a label; these run for lines at a time and were the two places
    // the page was reported as tiring to read.
    ["muted-foreground", "background", 7.0, "muted body prose on page"],
    ["muted-foreground", "surface", 4.5, "muted text on surface"],
    ["muted-foreground", "card", 4.5, "muted text on card"],
    ["primary", "background", 4.5, "link text on page"],
    ["primary", "accent", 4.5, "active nav item"],
    ["primary-foreground", "primary", 4.5, "label on primary button"],
    ["destructive-foreground", "destructive", 4.5, "label on destructive button"],
    ["foreground", "ok-soft", 4.5, "text in an ok card"],
    ["foreground", "attention-soft", 4.5, "text in an attention card"],
    ["foreground", "urgent-soft", 4.5, "text in an urgent card"],
    ["ok", "ok-soft", 4.5, "ok chip"],
    ["attention", "attention-soft", 4.5, "attention chip"],
    ["urgent", "urgent-soft", 4.5, "urgent chip"],
    ["ok", "background", 4.5, "ok icon on page"],
    ["attention", "background", 4.5, "attention icon on page"],
    ["urgent", "background", 4.5, "urgent icon on page"],
    // Status is a coloured word on a plain card now, not a tinted box, so the
    // status colours have to hold up against the card surface too.
    ["ok", "card", 4.5, "ok status text on a card"],
    ["attention", "card", 4.5, "attention status text on a card"],
    ["urgent", "card", 4.5, "urgent status text on a card"],
    // The saturated section block carries its own foreground in both themes.
    ["field-foreground", "field", 4.5, "text on the colour field"],
    ["field-muted", "field", 7.0, "muted body prose on the colour field"],
    // The elder app: big text and big buttons, held to body-text contrast
    // anyway because the mic button is the single most important control.
    ["foreground", "wash", 4.5, "elder text on the home wash"],
    ["primary-foreground", "primary-dark", 4.5, "elder label on a pressed button"],
    ["urgent-foreground", "urgent", 4.5, "elder label on the emergency button"],
    // Non-text: focus ring, strong borders, the confidence bar fill.
    ["ring", "background", 3.0, "focus ring on page"],
    ["ring", "surface", 3.0, "focus ring on surface"],
    ["border-strong", "background", 3.0, "strong border on page"],
    ["primary", "surface-alt", 3.0, "confidence bar fill on its track"],
];

let failures = 0;
for (const [mode, set] of [
    ["light", lightCss],
    ["dark", darkCss],
]) {
    console.log(`\n-- ${mode} --`);
    for (const [fg, bg, min, label] of CSS_PAIRS) {
        assert.ok(set[fg], `missing --${fg} in ${mode} theme`);
        assert.ok(set[bg], `missing --${bg} in ${mode} theme`);
        const value = ratio(set[fg], set[bg]);
        const ok = value >= min;
        if (!ok) failures++;
        console.log(`${ok ? "PASS" : "FAIL"}  ${value.toFixed(2)}:1 (need ${min}:1)  ${label}`);
    }
}

assert.equal(failures, 0, `${failures} colour pair(s) below WCAG AA`);
console.log(`\nAll ${CSS_PAIRS.length * 2} colour pairs meet WCAG AA (light and dark).`);
