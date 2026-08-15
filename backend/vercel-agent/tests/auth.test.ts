import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { requireAuth, requireInternalToolAuth, verifySession } from "../src/auth.js";

const SECRET = "s".repeat(40);
const HOUSEHOLD = "household-node-test";

function token(role: "elder" | "caregiver"): string {
    const body = Buffer.from(JSON.stringify({ v: 1, sub: "ba-lan", household_id: HOUSEHOLD, role, exp: Math.floor(Date.now() / 1000) + 60 }));
    return `${body.toString("base64url")}.${createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}

test("Node accepts the FastAPI-compatible elder ke_session claims", () => {
    const oldSecret = process.env.SESSION_SECRET;
    const oldHousehold = process.env.HOUSEHOLD_ID;
    process.env.SESSION_SECRET = SECRET;
    process.env.HOUSEHOLD_ID = HOUSEHOLD;
    try {
        const claims = verifySession(token("elder"));
        assert.ok(claims);
        assert.equal(claims.v, 1);
        assert.equal(claims.sub, "ba-lan");
        assert.equal(claims.household_id, HOUSEHOLD);
        assert.equal(claims.role, "elder");
    } finally {
        if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
        if (oldHousehold === undefined) delete process.env.HOUSEHOLD_ID; else process.env.HOUSEHOLD_ID = oldHousehold;
    }
});

test("caregiver-only Node middleware rejects an elder session", () => {
    const oldSecret = process.env.SESSION_SECRET;
    const oldHousehold = process.env.HOUSEHOLD_ID;
    process.env.SESSION_SECRET = SECRET;
    process.env.HOUSEHOLD_ID = HOUSEHOLD;
    try {
        let statusCode = 0;
        let nextCalled = false;
        const req = { header: (name: string) => name === "authorization" ? `Bearer ${token("elder")}` : undefined } as any;
        const res = { status: (code: number) => { statusCode = code; return res; }, json: () => res } as any;
        requireAuth(["caregiver"])(req, res, () => { nextCalled = true; });
        assert.equal(statusCode, 403);
        assert.equal(nextCalled, false);
    } finally {
        if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
        if (oldHousehold === undefined) delete process.env.HOUSEHOLD_ID; else process.env.HOUSEHOLD_ID = oldHousehold;
    }
});

test("caregiver-only middleware accepts a caregiver and binds the signed household", () => {
    const oldSecret = process.env.SESSION_SECRET;
    const oldHousehold = process.env.HOUSEHOLD_ID;
    process.env.SESSION_SECRET = SECRET;
    process.env.HOUSEHOLD_ID = HOUSEHOLD;
    try {
        let nextCalled = false;
        const req = { header: (name: string) => name === "authorization" ? `Bearer ${token("caregiver")}` : undefined } as any;
        const res = { status: () => res, json: () => res } as any;
        requireAuth(["caregiver"])(req, res, () => { nextCalled = true; });
        assert.equal(nextCalled, true);
        assert.equal(req.keSession.household_id, HOUSEHOLD);
        assert.equal(req.keSession.role, "caregiver");
    } finally {
        if (oldSecret === undefined) delete process.env.SESSION_SECRET; else process.env.SESSION_SECRET = oldSecret;
        if (oldHousehold === undefined) delete process.env.HOUSEHOLD_ID; else process.env.HOUSEHOLD_ID = oldHousehold;
    }
});

test("every configuration mutation route requires caregiver middleware", () => {
    const source = readFileSync(join(process.cwd(), "src", "index.ts"), "utf8");
    const mutations = [
        ["put", "/api/config/profile"],
        ["post", "/api/config/medications"],
        ["put", "/api/config/medications/:id"],
        ["delete", "/api/config/medications/:id"],
        ["post", "/api/config/emergency-contacts"],
        ["put", "/api/config/emergency-contacts/:id"],
        ["delete", "/api/config/emergency-contacts/:id"],
        ["post", "/api/config/bill-reminders"],
        ["put", "/api/config/bill-reminders/:id"],
        ["delete", "/api/config/bill-reminders/:id"],
    ];
    for (const [method, path] of mutations) {
        const declaration = `app.${method}("${path}", requireAuth(["caregiver"])`;
        assert.ok(source.includes(declaration), `${method.toUpperCase()} ${path} is not caregiver-only`);
    }
});

test("medication configuration mutations are disabled in this build", () => {
    const source = readFileSync(join(process.cwd(), "src", "index.ts"), "utf8");
    assert.match(
        source,
        /app\.use\("\/api\/config\/medications", requireAuth\(\["caregiver"\]\),[\s\S]*?status\(405\)/,
    );
});

test("internal tool auth denies missing/wrong secrets and ignores browser sessions", () => {
    const oldInternal = process.env.TOOLS_INTERNAL_SECRET;
    const oldHousehold = process.env.HOUSEHOLD_ID;
    process.env.TOOLS_INTERNAL_SECRET = "i".repeat(40);
    process.env.HOUSEHOLD_ID = HOUSEHOLD;
    try {
        const attempt = (headers: Record<string, string | undefined>) => {
            let statusCode = 0;
            let nextCalled = false;
            const req = { header: (name: string) => headers[name.toLowerCase()] } as any;
            const res = { status: (code: number) => { statusCode = code; return res; }, json: () => res } as any;
            requireInternalToolAuth(req, res, () => { nextCalled = true; });
            return { statusCode, nextCalled };
        };

        assert.deepEqual(attempt({}), { statusCode: 401, nextCalled: false });
        assert.deepEqual(attempt({ "x-ke-tool-secret": "wrong" }), { statusCode: 401, nextCalled: false });
        assert.deepEqual(
            attempt({ authorization: `Bearer ${token("caregiver")}` }),
            { statusCode: 401, nextCalled: false },
            "a browser ke_session bearer must not authorize the internal route",
        );
        assert.deepEqual(
            attempt({ "x-ke-tool-secret": "i".repeat(40) }),
            { statusCode: 0, nextCalled: true },
        );
    } finally {
        if (oldInternal === undefined) delete process.env.TOOLS_INTERNAL_SECRET;
        else process.env.TOOLS_INTERNAL_SECRET = oldInternal;
        if (oldHousehold === undefined) delete process.env.HOUSEHOLD_ID;
        else process.env.HOUSEHOLD_ID = oldHousehold;
    }
});
