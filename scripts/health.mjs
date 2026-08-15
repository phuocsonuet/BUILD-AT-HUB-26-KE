#!/usr/bin/env node
/**
 * Health check for every Kề service.
 *
 * Distinguishes "unreachable" from "running but degraded". A service that
 * answers 503 because an optional integration is unconfigured is UP — reporting
 * it as down sends you looking for a crash that never happened.
 *
 * Exit 1 only if something is genuinely unreachable.
 */

const SERVICES = [
    { name: "analytics (FastAPI)", url: "http://localhost:8000/health" },
    { name: "agent (Express)", url: "http://localhost:3001/api/health" },
    { name: "dashboard (Next.js)", url: "http://localhost:3002" },
];

const results = await Promise.all(
    SERVICES.map(async ({ name, url }) => {
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
            let body = null;
            try {
                body = await res.json();
            } catch {
                /* the dashboard returns HTML */
            }

            // 503 from our own health endpoints means "up, but something is
            // unconfigured" — they say what in `checks`.
            const degraded = res.status === 503 || body?.status === "degraded";
            const missing = body?.checks
                ? Object.entries(body.checks)
                      .filter(([, ok]) => !ok)
                      .map(([key]) => key)
                : [];

            return { name, url, reachable: true, degraded, detail: `HTTP ${res.status}`, missing };
        } catch (err) {
            return {
                name,
                url,
                reachable: false,
                degraded: false,
                detail: err.name === "TimeoutError" ? "timeout" : "unreachable",
                missing: [],
            };
        }
    }),
);

for (const { name, detail, reachable, degraded, missing, url } of results) {
    const mark = !reachable ? "✗" : degraded ? "~" : "✓";
    const note = missing.length ? `  (unconfigured: ${missing.join(", ")})` : "";
    console.log(`${mark} ${name.padEnd(22)} ${detail.padEnd(14)} ${url}${note}`);
}

const down = results.filter((r) => !r.reachable);
const degraded = results.filter((r) => r.reachable && r.degraded);

console.log();
if (down.length) {
    console.error(`${down.length}/${results.length} service(s) unreachable. Start them with: npm run dev`);
    process.exit(1);
}
if (degraded.length) {
    console.log(`All ${results.length} services running. ${degraded.length} degraded — see .env.example for the missing keys.`);
} else {
    console.log(`All ${results.length} services healthy.`);
}
