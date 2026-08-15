import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const DEMO_VISITOR_COOKIE = "ke_demo";
export const SESSION_COOKIE = "ke_session";
export const DEMO_SESSION_SECONDS = 2 * 60 * 60;
export const DEMO_DATA_SECONDS = 24 * 60 * 60;

export type DemoRole = "elder" | "caregiver";

export interface DemoVisitorClaims {
    v: 1;
    kind: "demo_visitor";
    household_id: string;
    elder_id: string;
    caregiver_id: string;
    ip_hash: string;
    exp: number;
    demo_expires_at: number;
}

function secret(): string {
    const value = process.env.SESSION_SECRET?.trim();
    if (!value || value.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters for public demo sessions.");
    return value;
}

function sign(payload: Buffer): string {
    return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function encode(payload: Record<string, unknown>): string {
    const body = Buffer.from(JSON.stringify(payload));
    return `${body.toString("base64url")}.${sign(body)}`;
}

function signedPayload(token: string): Record<string, unknown> | null {
    const [body, signature, ...extra] = token.split(".");
    if (!body || !signature || extra.length) return null;
    try {
        const payload = Buffer.from(body, "base64url");
        const got = Buffer.from(signature, "base64url");
        const expected = Buffer.from(sign(payload), "base64url");
        if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
        const parsed = JSON.parse(payload.toString("utf8"));
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

export function publicDemoEnabled(): boolean {
    return process.env.PUBLIC_DEMO_MODE?.trim().toLowerCase() === "true";
}

export function clientIpHash(request: Request): string {
    const trusted = process.env.VERCEL
        ? request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for")
        : request.headers.get("x-forwarded-for") || "local-development";
    const ip = (trusted ?? "unknown").split(",")[0].trim();
    return createHmac("sha256", secret()).update(`ke-public-demo-ip\0${ip}`).digest("hex");
}

export function newDemoVisitor(ipHash: string, now = Math.floor(Date.now() / 1000)): DemoVisitorClaims {
    const id = randomBytes(12).toString("hex");
    return {
        v: 1,
        kind: "demo_visitor",
        household_id: `demo_${id}`,
        elder_id: `elder_${id}`,
        caregiver_id: `caregiver_${id}`,
        ip_hash: ipHash,
        exp: now + DEMO_SESSION_SECONDS,
        demo_expires_at: now + DEMO_DATA_SECONDS,
    };
}

export function issueDemoVisitor(claims: DemoVisitorClaims): string {
    return encode(claims as unknown as Record<string, unknown>);
}

export function readDemoVisitor(token: string | undefined, now = Math.floor(Date.now() / 1000)): DemoVisitorClaims | null {
    if (!token) return null;
    const claims = signedPayload(token) as Partial<DemoVisitorClaims> | null;
    if (
        !claims || claims.v !== 1 || claims.kind !== "demo_visitor" ||
        typeof claims.household_id !== "string" || !/^demo_[a-f0-9]{24}$/.test(claims.household_id) ||
        typeof claims.elder_id !== "string" || !/^elder_[a-f0-9]{24}$/.test(claims.elder_id) ||
        typeof claims.caregiver_id !== "string" || !/^caregiver_[a-f0-9]{24}$/.test(claims.caregiver_id) ||
        typeof claims.ip_hash !== "string" || !/^[a-f0-9]{64}$/.test(claims.ip_hash) ||
        typeof claims.exp !== "number" || claims.exp <= now ||
        typeof claims.demo_expires_at !== "number" || claims.demo_expires_at <= now ||
        claims.exp > claims.demo_expires_at
    ) return null;
    return claims as DemoVisitorClaims;
}

export function issueRoleSession(visitor: DemoVisitorClaims, role: DemoRole, now = Math.floor(Date.now() / 1000)): string {
    return encode({
        v: 1,
        sub: role === "elder" ? visitor.elder_id : visitor.caregiver_id,
        household_id: visitor.household_id,
        role,
        exp: Math.min(visitor.exp, now + DEMO_SESSION_SECONDS),
        demo: true,
        demo_expires_at: visitor.demo_expires_at,
        elder_id: visitor.elder_id,
        caregiver_id: visitor.caregiver_id,
        ip_hash: visitor.ip_hash,
    });
}
