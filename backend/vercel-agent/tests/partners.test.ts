/**
 * Partner actions — the buttons an elder actually presses.
 *
 * Run: npm test   (from backend/vercel-agent)
 *
 * The property worth testing is not the price estimate, which is admittedly a
 * hash. It is that the elder is never shown a button that does nothing. A dead
 * "call a taxi" button for someone trying to reach a hospital is worse than no
 * button, because they will press it and wait.
 *
 * No test framework and no database: providers/rides.ts is pure apart from
 * reading env, so each case sets the env it needs and restores it.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { PROVIDERS, activeProviders, phoneAction, quoteRide } from "../src/providers/rides.js";

/** Run fn with the given env, restoring whatever was there before. */
function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
    const saved = new Map(Object.keys(vars).map((k) => [k, process.env[k]]));
    for (const [k, v] of Object.entries(vars)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    try {
        fn();
    } finally {
        for (const [k, v] of saved) {
            if (v === undefined) delete process.env[k];
            else process.env[k] = v;
        }
    }
}

/* ------------------------------------------------------------------ */
/*  No dead buttons, under any configuration                           */
/* ------------------------------------------------------------------ */

test("no action is ever an empty tel: link", () => {
    // Every combination of the two flags that decide which providers appear.
    for (const DEMO_MODE of ["true", "false"]) {
        for (const TAXI_FALLBACK_PHONE of [undefined, "", "   ", "1900 1234"]) {
            withEnv({ DEMO_MODE, TAXI_FALLBACK_PHONE }, () => {
                const { actions } = quoteRide("nhà", "Bệnh viện Bạch Mai");
                for (const action of actions) {
                    assert.notEqual(action.url, "tel:", `empty tel: with DEMO_MODE=${DEMO_MODE} TAXI=${JSON.stringify(TAXI_FALLBACK_PHONE)}`);
                    assert.match(action.url, /^(tel:.+|https:\/\/.+)$/, `unusable url: ${action.url}`);
                    assert.ok(action.name.length > 0, "an action with no display name renders a blank button");
                }
            });
        }
    }
});

test("phoneAction drops blank numbers rather than emitting a dead link", () => {
    assert.deepEqual(phoneAction("taxi", "Taxi", undefined), []);
    assert.deepEqual(phoneAction("taxi", "Taxi", ""), []);
    assert.deepEqual(phoneAction("taxi", "Taxi", "   "), []);
    assert.deepEqual(phoneAction("taxi", "Taxi", " 1555 "), [{ provider: "taxi", name: "Taxi", kind: "phone", url: "tel:1555" }]);
});

/* ------------------------------------------------------------------ */
/*  Xanh SM is the no-account route                                    */
/* ------------------------------------------------------------------ */

test("Xanh SM offers both the app and the 1555 hotline", () => {
    const actions = PROVIDERS.greensm.actions("Bệnh viện Bạch Mai");

    const app = actions.find((a) => a.kind === "open_app");
    const phone = actions.find((a) => a.kind === "phone");

    assert.ok(app, "no app link — the elder cannot open Xanh SM");
    assert.ok(phone, "no hotline — this is the only route that needs no account");
    assert.equal(phone.url, "tel:1555");
    assert.equal(app.name, "Xanh SM", "the display name is spoken aloud and read off the car");
});

test("the hotline survives demo mode", () => {
    // Calling 1555 involves no API and books nothing by itself, so demo mode has
    // no reason to hide it — and a demo whose only button is dead shows the
    // wrong thing.
    withEnv({ DEMO_MODE: "true", TAXI_FALLBACK_PHONE: undefined }, () => {
        const { actions } = quoteRide("nhà", "Bệnh viện Bạch Mai");
        assert.ok(
            actions.some((a) => a.url === "tel:1555"),
            "demo mode left the elder with no callable number",
        );
    });
});

/* ------------------------------------------------------------------ */
/*  Provider selection                                                 */
/* ------------------------------------------------------------------ */

test("an option is only listed when the elder can act on it", () => {
    // Every listed option must be reachable: either it carries a price, or
    // there is a button for its provider. A row with neither is a dead end.
    for (const DEMO_MODE of ["true", "false"]) {
        for (const TAXI_FALLBACK_PHONE of [undefined, "024 3853 8383"]) {
            withEnv({ DEMO_MODE, TAXI_FALLBACK_PHONE }, () => {
                const { options, actions } = quoteRide("nhà", "Bệnh viện Bạch Mai");
                for (const option of options) {
                    if (option.estimatedPriceVnd !== null) continue;
                    assert.ok(
                        actions.some((a) => a.provider === option.provider),
                        `"${option.name}" has no price and no button (DEMO_MODE=${DEMO_MODE}, TAXI=${TAXI_FALLBACK_PHONE})`,
                    );
                }
            });
        }
    }
});

test("the local taxi fallback is last, and only when configured", () => {
    withEnv({ DEMO_MODE: "false", TAXI_FALLBACK_PHONE: undefined }, () => {
        assert.ok(!activeProviders().some((p) => p.id === "taxi"));
    });

    withEnv({ DEMO_MODE: "false", TAXI_FALLBACK_PHONE: "024 3853 8383" }, () => {
        const providers = activeProviders();
        assert.equal(providers.at(-1)?.id, "taxi", "the fallback must never be displaced from last");
    });
});

test("RIDE_PROVIDERS selects and orders, and ignores unknown ids", () => {
    withEnv({ DEMO_MODE: "false", RIDE_PROVIDERS: "grab,xanhsm,greensm", TAXI_FALLBACK_PHONE: undefined }, () => {
        // "xanhsm" is the pre-rebrand id and is no longer a provider; it must be
        // dropped rather than crashing or silently becoming something else.
        assert.deepEqual(
            activeProviders().map((p) => p.id),
            ["grab", "greensm"],
        );
    });
});

test("default provider order leads with Xanh SM", () => {
    withEnv({ DEMO_MODE: "false", RIDE_PROVIDERS: undefined, TAXI_FALLBACK_PHONE: undefined }, () => {
        assert.equal(activeProviders()[0]?.id, "greensm");
    });
});

/* ------------------------------------------------------------------ */
/*  Prices stay honest                                                 */
/* ------------------------------------------------------------------ */

test("no provider claims a real quote, and estimates are stable per route", () => {
    withEnv({ DEMO_MODE: "false", TAXI_FALLBACK_PHONE: undefined }, () => {
        const a = quoteRide("nhà", "Bệnh viện Bạch Mai");
        const b = quoteRide("nhà", "Bệnh viện Bạch Mai");

        assert.equal(a.pricesAreEstimates, true);
        assert.deepEqual(
            a.options.map((o) => o.estimatedPriceVnd),
            b.options.map((o) => o.estimatedPriceVnd),
            "the same journey quoted twice must not move",
        );
        for (const option of a.options) {
            assert.notEqual(option.priceSource, "quote" as unknown, "nothing here is a real quote");
        }
    });
});
