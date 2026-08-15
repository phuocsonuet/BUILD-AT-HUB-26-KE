import fs from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function readPortsFromSidecar() {
    try {
        const f = path.join(__dirname, "..", "scripts", "_ports.json");
        if (!fs.existsSync(f)) return {};
        const raw = fs.readFileSync(f, "utf8");
        const obj = JSON.parse(raw);
        return obj && typeof obj === "object" ? obj : {};
    } catch {
        return {};
    }
}

const sidecarPorts = readPortsFromSidecar();

function portFromEnvOrSidecar(envKey, sideKey, fallback) {
    const envRaw = Number(process.env[envKey]);
    if (envRaw && Number.isFinite(envRaw) && envRaw > 0 && envRaw < 65536) return envRaw;
    const sRaw = Number(sidecarPorts[sideKey]);
    if (sRaw && Number.isFinite(sRaw) && sRaw > 0 && sRaw < 65536) return sRaw;
    return fallback;
}

const AGENT_PORT = portFromEnvOrSidecar("AGENT_PORT", "agent", 3001);
const ANALYTICS_PORT = portFromEnvOrSidecar("ANALYTICS_PORT", "analytics", 8000);
const AGENT = process.env.AGENT_ORIGIN || `http://localhost:${AGENT_PORT}`;
const ANALYTICS = process.env.ANALYTICS_ORIGIN || `http://localhost:${ANALYTICS_PORT}`;

const nextConfig: NextConfig = {
    // This app lives in a monorepo with a lockfile at the root too. Pin the root
    // so Turbopack stops guessing, and so imports from ../../shared resolve.
    turbopack: {
        root: path.join(__dirname, ".."),
    },
    outputFileTracingRoot: path.join(__dirname, ".."),

    /**
     * Both backends are proxied under this app's own origin.
     *
     * Not a convenience: `ke_session` is an HttpOnly host-only cookie minted by
     * FastAPI, and `*.vercel.app` is on the Public Suffix List, so no shared
     * COOKIE_DOMAIN can exist between three vercel.app subdomains. Called
     * cross-origin, the cookie is never sent to the agent and the browser cannot
     * read it to forward as a Bearer — every protected route 401s no matter how
     * ALLOWED_ORIGINS is set. Same-origin makes the cookie first-party and
     * removes CORS from the picture entirely.
     *
     * Vercel serves these at the routing layer, so the 4.5MB function body limit
     * does not apply to voice uploads.
     */
    async rewrites() {
        return [
            { source: "/proxy/agent/:path*", destination: `${AGENT}/:path*` },
            { source: "/proxy/analytics/:path*", destination: `${ANALYTICS}/:path*` },
        ];
    },
};

export default nextConfig;
