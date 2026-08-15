import path from "node:path";
import type { NextConfig } from "next";

const AGENT = process.env.AGENT_ORIGIN || "http://localhost:3001";
const ANALYTICS = process.env.ANALYTICS_ORIGIN || "http://localhost:8000";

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
