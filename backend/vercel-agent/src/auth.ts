/**
 * Shared ke_session verifier.
 *
 * FastAPI mints this compact HMAC-SHA256 token.  Keeping the format dependency
 * free makes the browser cookie usable by both services without one service
 * trusting an unsigned header from the other.  Required claims are:
 * { v: 1, sub, household_id, role: "elder"|"caregiver", exp }.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export const SESSION_COOKIE = "ke_session";
export type Role = "elder" | "caregiver";
export interface SessionClaims {
    v: 1;
    sub: string;
    household_id: string;
    role: Role;
    exp: number;
    demo?: true;
    demo_expires_at?: number;
    elder_id?: string;
    caregiver_id?: string;
    ip_hash?: string;
}

const DEMO_HOUSEHOLD_PATTERN = /^demo_[a-f0-9]{24}$/;
const DEMO_ELDER_PATTERN = /^elder_[a-f0-9]{24}$/;
const DEMO_CAREGIVER_PATTERN = /^caregiver_[a-f0-9]{24}$/;
const DEMO_IP_HASH_PATTERN = /^[a-f0-9]{64}$/;

function secret(): string | null {
    const value = process.env.SESSION_SECRET?.trim();
    return value && value.length >= 32 ? value : null;
}

export function authConfigured(): boolean {
    return Boolean(secret() && (process.env.HOUSEHOLD_ID?.trim() || publicDemoEnabled()));
}

export function publicDemoEnabled(): boolean {
    return process.env.PUBLIC_DEMO_MODE?.trim().toLowerCase() === "true";
}

function internalToolSecret(): string | null {
    const value = process.env.TOOLS_INTERNAL_SECRET;
    return value && value.length >= 32 ? value : null;
}

export function internalToolAuthConfigured(): boolean {
    return Boolean(internalToolSecret() && (process.env.HOUSEHOLD_ID?.trim() || publicDemoEnabled()));
}

export function configuredHouseholdId(): string | null {
    return process.env.HOUSEHOLD_ID?.trim() || null;
}

export function verifyInternalToolSecret(supplied: string | null | undefined): boolean {
    const expected = internalToolSecret();
    if (!expected || typeof supplied !== "string") return false;
    // Hash both values to fixed length before timingSafeEqual, avoiding a
    // length-dependent early return while never logging either value.
    const gotDigest = createHash("sha256").update(supplied).digest();
    const expectedDigest = createHash("sha256").update(expected).digest();
    return timingSafeEqual(gotDigest, expectedDigest);
}

function b64url(input: Buffer): string {
    return input.toString("base64url");
}

function sign(payload: Buffer): string | null {
    const key = secret();
    return key ? b64url(createHmac("sha256", key).update(payload).digest()) : null;
}

/**
 * The raw session credential the caller presented, cookie or bearer.
 *
 * Exported because the voice path has to forward it: gipformer and VieNeu sit
 * behind FastAPI's own `require_session`, and a server-to-server hop that
 * presents nothing is a hop that fails. Forwarding the caller's own token
 * rather than a service secret keeps the identity end to end — the voice
 * service knows whose speech it is being asked to process.
 */
export function sessionTokenFrom(req: Request): string | null {
    const auth = req.header("authorization");
    if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || null;
    const cookie = req.header("cookie") ?? "";
    const match = cookie.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${SESSION_COOKIE}=`));
    return match ? decodeURIComponent(match.slice(SESSION_COOKIE.length + 1)) : null;
}

export function verifySession(token: string | null | undefined): SessionClaims | null {
    if (!token || !authConfigured()) return null;
    const [body, signature, ...extra] = token.split(".");
    if (!body || !signature || extra.length) return null;
    try {
        const payload = Buffer.from(body, "base64url");
        const expected = sign(payload);
        if (!expected) return null;
        const got = Buffer.from(signature, "base64url");
        const expectedBytes = Buffer.from(expected, "base64url");
        if (got.length !== expectedBytes.length || !timingSafeEqual(got, expectedBytes)) return null;
        const claims = JSON.parse(payload.toString("utf8")) as Partial<SessionClaims>;
        const fixedHousehold = process.env.HOUSEHOLD_ID?.trim();
        const isFixedHousehold = Boolean(fixedHousehold && claims.household_id === fixedHousehold);
        const isPublicDemo = (
            publicDemoEnabled() && claims.demo === true &&
            typeof claims.household_id === "string" && DEMO_HOUSEHOLD_PATTERN.test(claims.household_id) &&
            typeof claims.elder_id === "string" && DEMO_ELDER_PATTERN.test(claims.elder_id) &&
            typeof claims.caregiver_id === "string" && DEMO_CAREGIVER_PATTERN.test(claims.caregiver_id) &&
            typeof claims.ip_hash === "string" && DEMO_IP_HASH_PATTERN.test(claims.ip_hash) &&
            typeof claims.demo_expires_at === "number" &&
            claims.demo_expires_at > Math.floor(Date.now() / 1000) &&
            typeof claims.exp === "number" && claims.exp <= claims.demo_expires_at &&
            (claims.sub === claims.elder_id || claims.sub === claims.caregiver_id)
        );
        if (
            claims.v !== 1 || typeof claims.sub !== "string" || !claims.sub ||
            (!isFixedHousehold && !isPublicDemo) ||
            (claims.role !== "elder" && claims.role !== "caregiver") ||
            (isPublicDemo && claims.role === "elder" && claims.sub !== claims.elder_id) ||
            (isPublicDemo && claims.role === "caregiver" && claims.sub !== claims.caregiver_id) ||
            typeof claims.exp !== "number" || claims.exp <= Math.floor(Date.now() / 1000)
        ) return null;
        return claims as SessionClaims;
    } catch {
        return null;
    }
}

declare global {
    namespace Express {
        interface Request { keSession?: SessionClaims; }
    }
}

export function requireAuth(roles: Role[] = ["elder", "caregiver"]) {
    return (req: Request, res: Response, next: NextFunction): void => {
        if (!authConfigured()) {
            res.status(503).json({ error: "Authentication is not configured; protected endpoints are disabled." });
            return;
        }
        const claims = verifySession(sessionTokenFrom(req));
        if (!claims) {
            res.status(401).json({ error: "Authentication required." });
            return;
        }
        if (!roles.includes(claims.role)) {
            res.status(403).json({ error: "This action requires a different household role." });
            return;
        }
        req.keSession = claims;
        next();
    };
}

export function requireInternalToolAuth(req: Request, res: Response, next: NextFunction): void {
    if (!internalToolAuthConfigured()) {
        res.status(503).json({ error: "Internal tool authentication is not configured." });
        return;
    }
    if (!verifyInternalToolSecret(req.header("x-ke-tool-secret"))) {
        res.status(401).json({ error: "Internal tool authentication required." });
        return;
    }
    next();
}
