#!/usr/bin/env node

/**
 * Preflight cleanup for `npm run dev`.
 *
 * Windows-specific issue this solves: after Ctrl+C or a concurrently cascade,
 * uvicorn/Next/Node often leave TCP LISTEN entries under "zombie" PIDs that
 * `Get-Process` cannot see (process handle already closed but TCB lives on
 * for another ~30s). Running ports 3001 / 3002 / 8000 then throw EADDRINUSE on
 * restart even though "nothing is running".
 *
 * This script is deliberately 0-dependency and tolerant of every odd Windows
 * state we have observed in the wild. It:
 *   1. Finds every LISTEN entry on the target ports.
 *   2. Kills each owning PID (via Stop-Process, falling back to taskkill /F/T).
 *   3. Re-scans up to 3 more times with increasing sleeps (250 / 500 / 1000 ms)
 *      because uvicorn spawns a STATRELOAD parent and a worker — killing the
 *      parent takes the worker a beat to reap.
 *   4. If a port is STILL held by an invisible PID at the end, prints a clear
 *      warning and advises the user to either (a) wait 30s, or (b) set env
 *      overrides. It does NOT block startup — a best-effort cleanup is enough
 *      for 95% of cases; the rest are OS-level TIME_WAIT.
 */

import { execFileSync, execSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { platform } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORTS_FILE = join(__dirname, "_ports.json");

const PORTS = [
    { label: "agent",     port: 3001 },
    { label: "web",       port: 3002 },
    { label: "analytics", port: 8000 },
];

const PASSES = 4;
const SLEEP_MS = [0, 250, 500, 1000];

function sleep(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Parse `netstat -ano` output (works on Windows and most Linux, and macOS
 * falls back to lsof if the first attempt yields nothing). Returns a Map
 * from port number to an *unordered* Set of owning PIDs.
 */
function listeners() {
    const byPort = new Map();
    for (const { port } of PORTS) byPort.set(port, new Set());

    if (platform() === "win32") {
        let text;
        try {
            text = execFileSync("netstat.exe", ["-ano"], {
                encoding: "utf8",
                windowsHide: true,
                stdio: ["ignore", "pipe", "ignore"],
                timeout: 5000,
            });
        } catch {
            return byPort;
        }
        const re = /^\s*TCP\s+[^\s:]+:(\d+)\s+[^\s]+\s+LISTENING\s+(\d+)\s*$/im;
        for (const line of text.split(/\r?\n/)) {
            const m = line.match(re);
            if (!m) continue;
            const port = Number(m[1]);
            const pid = Number(m[2]);
            if (!Number.isFinite(port) || !Number.isFinite(pid)) continue;
            const set = byPort.get(port);
            if (set) set.add(pid);
        }
    } else {
        // macOS / Linux — not the primary platform here, but best-effort.
        try {
            const text = execFileSync(
                "lsof",
                ["-n", "-P", "-iTCP", "-sTCP:LISTEN", "-Fpn"],
                { encoding: "utf8", timeout: 5000 },
            );
            let cur = null;
            for (const line of text.split(/\r?\n/)) {
                if (line.startsWith("p")) cur = Number(line.slice(1));
                else if (cur && line.startsWith("n")) {
                    const m = line.match(/:(\d+)$/);
                    if (m) {
                        const port = Number(m[1]);
                        const set = byPort.get(port);
                        if (set) set.add(cur);
                    }
                }
            }
        } catch { /* ignore */ }
    }
    return byPort;
}

function killPid(pid) {
    if (!pid || !Number.isFinite(pid)) return false;
    for (const attempt of [0, 1, 2]) {
        try {
            if (platform() === "win32") {
                execSync(`taskkill.exe /F /T /PID ${pid}`, {
                    stdio: "ignore",
                    windowsHide: true,
                    timeout: 3000,
                });
            } else {
                process.kill(pid, "SIGKILL");
            }
            return true;
        } catch {
            if (attempt < 2) sleep(150 * (attempt + 1));
        }
    }
    return false;
}

function report(byPort) {
    for (const { label, port } of PORTS) {
        const pids = [...(byPort.get(port) ?? new Set())];
        console.log(
            pids.length
                ? `  [held] :${port} (${label}) — PIDs ${pids.join(", ")}`
                : `  [free] :${port} (${label})`,
        );
    }
}

console.log("[kill-ports] checking for stale listeners on Windows");
console.log("  before:");

let byPort = listeners();
report(byPort);

const attempted = new Set(); // don't waste 3 taskkill calls per pass on dead PIDs

for (let pass = 0; pass < PASSES; pass += 1) {
    if (SLEEP_MS[pass]) sleep(SLEEP_MS[pass]);
    byPort = listeners();
    const all = new Set();
    for (const pids of byPort.values()) for (const p of pids) all.add(p);
    if (all.size === 0) break;
    const newOnes = [...all].filter((pid) => !attempted.has(pid));
    if (!newOnes.length) continue;
    console.log(`  pass ${pass + 1}: killing ${newOnes.length} new PID(s)`);
    for (const pid of newOnes) {
        attempted.add(pid);
        killPid(pid);
    }
}

console.log("  after:");
byPort = listeners();
report(byPort);

const stillHeld = [...byPort.entries()].filter(([, s]) => s.size > 0);
if (stillHeld.length) {
    const list = stillHeld
        .map(([port]) => `:${port}`)
        .join(", ");
    console.warn(
        "\n[kill-ports] ⚠  these ports remain held by the OS after 4 passes " +
            `(${list}).\n` +
        "   This is usually a Windows TCP zombie — they clear in ~30s.\n" +
        "   Auto-selecting alternate free ports below (see _ports.json).\n",
    );
} else {
    console.log("[kill-ports] ✔ all target ports free");
}

//
// == PHASE 2: pick guaranteed-free port for each service ==
//
// Runs BEFORE concurrently spawns the 3 workers AND BEFORE next dev boots.
// Writes the final choice to scripts/_ports.json, which:
//   * start-service.mjs reads FIRST (before looking at env / 8000 default)
//   * frontend/next.config.ts also reads FIRST for rewrite destinations
//
// Manually-set env vars (AGENT_PORT / WEB_PORT / ANALYTICS_PORT) override the
// auto-pick — honour them exactly even if in use (user said so).
//
try { rmSync(PORTS_FILE, { force: true }); } catch { /* ignore */ }

function portIsFree(n) {
    try {
        if (platform() === "win32") {
            let text;
            try {
                text = execFileSync("netstat.exe", ["-ano", "-p", "TCP"], {
                    encoding: "utf8",
                    windowsHide: true,
                    stdio: ["ignore", "pipe", "ignore"],
                    timeout: 4000,
                });
            } catch {
                return true;
            }
            const re = /^\s*TCP\s+[^\s:]+:(\d+)\s+[^\s]+\s+LISTENING\s+(\d+)\s*$/im;
            for (const line of text.split(/\r?\n/)) {
                const m = line.match(re);
                if (m && Number(m[1]) === n) return false;
            }
            return true;
        }
        // macOS / Linux
        try {
            const out = execFileSync(
                "lsof", ["-n", "-P", `-iTCP:${n}`, "-sTCP:LISTEN", "-Fp"],
                { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] },
            );
            return !/^p\d+/m.test(out);
        } catch { return true; }
    } catch {
        return true;
    }
}

function envNum(key, fallback) {
    const raw = process.env[key];
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 && n < 65536 ? n : fallback;
}

function findPort(serviceKey, userForcedEnvKey, defaultPort) {
    const userForced = process.env[userForcedEnvKey];
    if (userForced) {
        const p = envNum(userForcedEnvKey, defaultPort);
        console.log(`[kill-ports] ${serviceKey} forced ${userForcedEnvKey}=${p}`);
        return p;
    }
    let p = defaultPort;
    for (let i = 0; i < 128; i += 1) {
        if (portIsFree(p)) break;
        p += 1;
        if (p > 65535) p = 1024;
    }
    if (p !== defaultPort) {
        console.warn(`[kill-ports] ${serviceKey} :${defaultPort} busy → bumped to :${p}`);
    }
    return p;
}

const finalPorts = {
    agent:     findPort("agent",     "AGENT_PORT",      3001),
    web:       findPort("web",       "WEB_PORT",        3002),
    analytics: findPort("analytics", "ANALYTICS_PORT",  8000),
};

try {
    mkdirSync(dirname(PORTS_FILE), { recursive: true });
    writeFileSync(PORTS_FILE, JSON.stringify(finalPorts, null, 2));
    console.log(`[kill-ports] wrote ports file ${PORTS_FILE}`);
    console.log(
        "[kill-ports] final assignment: " +
        `analytics=:${finalPorts.analytics}  agent=:${finalPorts.agent}  web=:${finalPorts.web}`,
    );
} catch (err) {
    console.warn("[kill-ports] could not write _ports.json —", err.message || err);
}
