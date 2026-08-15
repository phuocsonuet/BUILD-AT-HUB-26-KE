import assert from "node:assert/strict";
import { test } from "node:test";

import { normalizeHandoffUrl, sanitizeHandoffResultForAudience } from "../src/handoffs.js";

test("handoff URLs allow only usable http(s) and telephone routes", () => {
    assert.equal(normalizeHandoffUrl("https://clinic.example/contact"), "https://clinic.example/contact");
    assert.equal(normalizeHandoffUrl("http://clinic.example/contact"), "http://clinic.example/contact");
    assert.equal(normalizeHandoffUrl("tel:+84 123 456 789"), "tel:+84 123 456 789");
    assert.equal(normalizeHandoffUrl("javascript:alert(1)"), null);
    assert.equal(normalizeHandoffUrl("data:text/html,unsafe"), null);
    assert.equal(normalizeHandoffUrl("tel:javascript:alert(1)"), null);
    assert.equal(normalizeHandoffUrl("mailto:clinic@example.com"), null);
});

test("completion handoffs default to caregiver-only and preserve only the intended audience", () => {
    const result = {
        message: "A family caregiver must contact the clinic directly; no appointment has been arranged.",
        actions: [
            { provider: "clinic", name: "Clinic", kind: "open_app", url: "https://clinic.example", audience: "caregiver" },
            { provider: "phone", name: "Clinic", kind: "phone", url: "tel:0123 456 789" },
            { provider: "both", name: "General help", kind: "open_app", url: "https://help.example", audience: "both" },
            { provider: "unsafe", name: "Unsafe", kind: "open_app", url: "javascript:alert(1)", audience: "caregiver" },
        ],
    };

    const elder = sanitizeHandoffResultForAudience(result, "elder") as { actions: Array<{ provider: string }> };
    assert.deepEqual(elder.actions.map((action) => action.provider), ["both"]);

    const caregiver = sanitizeHandoffResultForAudience(result, "caregiver") as { actions: Array<{ provider: string }> };
    assert.deepEqual(caregiver.actions.map((action) => action.provider), ["clinic", "phone", "both"]);
});
