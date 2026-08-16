import { NextResponse } from "next/server";

import { publicDemoEnabled } from "@/lib/demo-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validHttpsOrigin(value: string | undefined): boolean {
    if (!value) return false;
    try {
        const url = new URL(value);
        return url.protocol === "https:" && url.origin === value.replace(/\/$/, "");
    } catch {
        return false;
    }
}

export function GET() {
    const checks = {
        publicDemoMode: publicDemoEnabled(),
        sessionSecret: (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32,
        agentOrigin: validHttpsOrigin(process.env.AGENT_ORIGIN?.trim()),
        analyticsOrigin: validHttpsOrigin(process.env.ANALYTICS_ORIGIN?.trim()),
    };
    const ok = Object.values(checks).every(Boolean);
    return NextResponse.json(
        { status: ok ? "ok" : "degraded", service: "web", checks, timestamp: new Date().toISOString() },
        { status: ok ? 200 : 503 },
    );
}
