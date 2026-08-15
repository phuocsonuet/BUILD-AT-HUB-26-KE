import { NextRequest, NextResponse } from "next/server";

import {
    clientIpHash,
    DEMO_SESSION_SECONDS,
    DEMO_VISITOR_COOKIE,
    issueDemoVisitor,
    issueRoleSession,
    newDemoVisitor,
    publicDemoEnabled,
    readDemoVisitor,
    SESSION_COOKIE,
    type DemoRole,
} from "@/lib/demo-session";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
    if (!publicDemoEnabled()) return NextResponse.json({ error: "public_demo_disabled" }, { status: 404 });
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin) {
        return NextResponse.json({ error: "cross_origin_demo_start_denied" }, { status: 403 });
    }

    let requestedRole: DemoRole = "elder";
    try {
        const body = await request.json();
        if (body?.role === "caregiver") requestedRole = "caregiver";
        else if (body?.role !== undefined && body.role !== "elder") {
            return NextResponse.json({ error: "invalid_role" }, { status: 400 });
        }
    } catch {
        // Empty body means the elder experience.
    }

    try {
        const existing = readDemoVisitor(request.cookies.get(DEMO_VISITOR_COOKIE)?.value);
        const visitor = existing ?? newDemoVisitor(clientIpHash(request));
        const session = issueRoleSession(visitor, requestedRole);
        const agentOrigin = process.env.AGENT_ORIGIN || "http://localhost:3001";
        const upstream = await fetch(`${agentOrigin.replace(/\/$/, "")}/api/demo/bootstrap`, {
            method: "POST",
            headers: { Authorization: `Bearer ${session}`, "Content-Type": "application/json" },
            body: "{}",
            cache: "no-store",
        });
        const payload = await upstream.json().catch(() => ({ error: "demo_unavailable" }));
        if (!upstream.ok) {
            return NextResponse.json(
                { error: payload?.error ?? "demo_unavailable", message: payload?.message ?? "Bản demo hiện chưa sẵn sàng." },
                { status: upstream.status },
            );
        }

        const response = NextResponse.json({
            ok: true,
            role: requestedRole,
            elderName: payload.elderName,
            caregiverName: payload.caregiverName,
            expiresAt: visitor.exp,
        });
        const secure = process.env.NODE_ENV === "production";
        response.cookies.set(DEMO_VISITOR_COOKIE, issueDemoVisitor(visitor), {
            httpOnly: true,
            sameSite: "lax",
            secure,
            path: "/",
            maxAge: DEMO_SESSION_SECONDS,
        });
        response.cookies.set(SESSION_COOKIE, session, {
            httpOnly: true,
            sameSite: "lax",
            secure,
            path: "/",
            maxAge: Math.max(1, visitor.exp - Math.floor(Date.now() / 1000)),
        });
        return response;
    } catch {
        return NextResponse.json(
            { error: "demo_configuration", message: "Bản demo chưa được cấu hình đầy đủ." },
            { status: 503 },
        );
    }
}
