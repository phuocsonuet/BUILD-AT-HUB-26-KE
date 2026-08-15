import assert from "node:assert/strict";
import { test } from "node:test";

import { getRemoteTools } from "../src/tools/remoteTools.js";
import { withRequestContext } from "../src/safety.js";

test("remote tool proxy sends the dedicated internal secret", async () => {
    const oldSecret = process.env.TOOLS_INTERNAL_SECRET;
    const oldFetch = globalThis.fetch;
    process.env.TOOLS_INTERNAL_SECRET = "r".repeat(40);
    let captured: string | null = null;
    let capturedBody: any = null;
    globalThis.fetch = async (_input, init) => {
        captured = new Headers(init?.headers).get("x-ke-tool-secret");
        capturedBody = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({ result: { ok: true } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
        });
    };
    try {
        const tools = getRemoteTools("https://tools.example", {
            probe: { description: "probe", parameters: {}, execute: async () => null },
        } as any) as any;
        assert.deepEqual(
            await withRequestContext("caregiver action", () => tools.probe.execute({}), {
                householdId: "household-a",
                role: "caregiver",
            }),
            { ok: true },
        );
        assert.equal(captured, "r".repeat(40));
        assert.equal(capturedBody.trustedContext.role, "caregiver");
    } finally {
        globalThis.fetch = oldFetch;
        if (oldSecret === undefined) delete process.env.TOOLS_INTERNAL_SECRET;
        else process.env.TOOLS_INTERNAL_SECRET = oldSecret;
    }
});

test("remote tool proxy fails closed without a strong internal secret", () => {
    const oldSecret = process.env.TOOLS_INTERNAL_SECRET;
    delete process.env.TOOLS_INTERNAL_SECRET;
    try {
        assert.throws(
            () => getRemoteTools("https://tools.example", {} as any),
            /TOOLS_INTERNAL_SECRET/,
        );
    } finally {
        if (oldSecret !== undefined) process.env.TOOLS_INTERNAL_SECRET = oldSecret;
    }
});
