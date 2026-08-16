import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const variables = (source) => Object.fromEntries([...source.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1], match[2]]));

function luminance(hex) {
    const channels = hex.match(/[0-9a-f]{2}/gi).map((value) => parseInt(value, 16) / 255);
    const linear = channels.map((value) => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function ratio(a, b) {
    const [bright, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (bright + 0.05) / (dark + 0.05);
}

const light = variables(css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "");
const dark = { ...light, ...variables(css.match(/prefers-color-scheme:\s*dark[\s\S]*?:root\s*\{([\s\S]*?)\}/)?.[1] ?? "") };

for (const [mode, palette] of [["light", light], ["dark", dark]]) {
    for (const [foreground, background] of [["text", "canvas"], ["text", "surface"], ["text-muted", "canvas"], ["information", "information-bg"], ["success", "success-bg"], ["warning", "warning-bg"], ["danger", "danger-bg"], ["on-brand", "brand-600"]]) {
        assert.ok(ratio(palette[foreground], palette[background]) >= 4.5, `${mode}: ${foreground} on ${background} must pass 4.5:1`);
    }
}
assert.match(css, /:focus-visible/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /prefers-contrast:\s*more/);
console.log("PASS  semantic light and dark contrast, focus, and preference modes");
