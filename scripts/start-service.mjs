#!/usr/bin/env node

/**
 * Cross-platform launcher for `npm run dev:analytics|dev:agent|dev:web`.
 *
 * Windows-first because most of the user's dev bugs are in PowerShell + cmd.
 *
 * Strategy:
 *   - On Windows: use shell:true (cmd.exe) with the *bare command name*
 *     (e.g. "npm", "uv"). cmd.exe handles PATH lookup, space-containing
 *     paths ("C:\\Program Files\\nodejs\\npm.cmd"), and -- argument
 *     forwarding for nested npm run scripts.
 *   - On Unix (fallback, not primary target): shell:false with bare names,
 *     libuv will look them up on PATH.
 *   - DEP0190 (spawn args + shell deprecation) is suppressed by
 *     registering the warning handler BEFORE the first spawn() call and
 *     dropping any warning with code === 'DEP0190'.
 *
 * We deliberately do NOT resolve npm.cmd to its full path on Windows: a
 * path with spaces like "C:\\Program Files\\nodejs\\npm.cmd" breaks the
 * shell:true invocation because cmd.exe truncates it at the first space.
 * Bare names work correctly through normal PATH resolution.
 */

import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { platform } from "node:os";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

// On Windows we shell:true to run npm/uv because (a) space-bearing PATH
// entries like "C:\Program Files\nodejs" break shell:false spawns, (b)
// argument "--" separators for `npm run ... -- -p X` need cmd.exe. Node
// emits DEP0190 for spawn+args+shell:true. Suppress it here AND also
// propagate NODE_OPTIONS=--no-deprecation to every spawned Node grandchild
// (tsx watch, next dev, etc.) so they also stay quiet.
if (!process.env.NODE_OPTIONS) {
    process.env.NODE_OPTIONS = "--no-deprecation";
} else if (!/--no-deprecation/.test(process.env.NODE_OPTIONS)) {
    process.env.NODE_OPTIONS = process.env.NODE_OPTIONS + " --no-deprecation";
}
// In-process safety net just in case.
process.on("warning", (w) => {
    if (w.code === "DEP0190") return;
    // eslint-disable-next-line no-console
    console.warn(w);
});

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const WINDOWS_EXTS = [".cmd", ".bat", ".exe", ".ps1"];

/**
 * Windows: validate that a command name exists on PATH via where.exe, but
 * DO NOT return the full path if it contains spaces — shell:true +
 * space-bearing paths is the exact failure mode we're avoiding. Returns
 * the bare name on Windows (cmd.exe PATH resolution handles the rest).
 * On Unix: returns bare name unchanged.
 */
function resolveCommand(name) {
    if (platform() !== "win32") return name;
    if (!/^[A-Za-z0-9_-]+$/.test(name)) return name;
    let candidates = [];
    try {
        const out = execFileSync("where.exe", [name], {
            encoding: "utf8",
            windowsHide: true,
            timeout: 3000,
            stdio: ["ignore", "pipe", "ignore"],
        }).trim();
        candidates = out.split(/[\r\n]+/).map((s) => s.trim()).filter(Boolean);
    } catch { /* ignore */ }
    if (candidates.length === 0) return name;
    // Accept any candidate that both exists AND has no spaces in the
    // path; else fall back to the bare name and let cmd.exe find it.
    for (const c of candidates) {
        const hasLaunchableExt = WINDOWS_EXTS.some((e) => c.toLowerCase().endsWith(e));
        if (!hasLaunchableExt) continue;
        if (!existsSync(c)) continue;
        if (!/\s/.test(c)) return c; // no spaces: safe for shell:true
    }
    // fall through: return the bare name (spaces in path or all shims)
    return name;
}

function run(cmd, args, opts) {
    const fullCmd = resolveCommand(cmd);
    if (opts?.env) {
        for (const [k, v] of Object.entries(opts.env)) process.env[k] = v;
    }
    const useShell = platform() === "win32";
    const child = spawn(fullCmd, args, {
        cwd: ROOT,
        stdio: "inherit",
        shell: useShell,
        windowsHide: true,
    });
    process.on("SIGINT", () => { try { child.kill("SIGINT"); } catch {} });
    process.on("SIGTERM", () => { try { child.kill("SIGTERM"); } catch {} });
    child.on("exit", (code, signal) => process.exit(code ?? (signal ? 128 + 15 : 0)));
    child.on("error", (err) => {
        // eslint-disable-next-line no-console
        console.error(`[start-service] spawn failed: ${cmd} ${args.join(" ")} —`, err);
        process.exit(1);
    });
}

const service = process.argv.includes("--service")
    ? process.argv[process.argv.indexOf("--service") + 1]
    : process.argv[2];

function envNum(key, fallback) {
    const raw = process.env[key];
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 && n < 65536 ? n : fallback;
}

const PORTS_FILE = join(__dirname, "_ports.json");
function readPortsFile() {
    try { return JSON.parse(readFileSync(PORTS_FILE, "utf8")); } catch { return {}; }
}

// Pick the effective port. Priority:
//   1. Explicit process.env override (AGENT_PORT / WEB_PORT / ANALYTICS_PORT)
//   2. _ports.json sidecar written by `predev` kill-ports.mjs
//   3. Fallback defaults (3001 / 3002 / 8000)
const sidecarPorts = readPortsFile();
function pickPort(envKey, sideKey, fallback) {
    const envRaw = process.env[envKey];
    if (envRaw) {
        const n = Number(envRaw);
        if (Number.isFinite(n) && n > 0 && n < 65536) return n;
    }
    const sRaw = sidecarPorts[sideKey];
    if (sRaw) {
        const n = Number(sRaw);
        if (Number.isFinite(n) && n > 0 && n < 65536) return n;
    }
    return fallback;
}

switch (service) {
    case "analytics": {
        const port = pickPort("ANALYTICS_PORT", "analytics", 8000);
        process.env.ANALYTICS_PORT = String(port);
        console.log(`[start-service] analytics on :${port}`);
        run("uv", [
            "run",
            "--directory", "backend",
            "--extra", "vieneu",
            "uvicorn", "server:app",
            "--reload",
            "--host", "0.0.0.0",
            "--port", String(port),
        ]);
        break;
    }
    case "agent": {
        const port = pickPort("AGENT_PORT", "agent", 3001);
        process.env.AGENT_PORT = String(port);
        process.env.PORT = String(port);
        console.log(`[start-service] agent on :${port}`);
        run("npm", ["--prefix", "backend/vercel-agent", "run", "dev"]);
        break;
    }
    case "web": {
        const port = pickPort("WEB_PORT", "web", 3002);
        process.env.WEB_PORT = String(port);
        console.log(`[start-service] web on :${port}`);
        run("npm", ["--prefix", "frontend", "run", "dev", "--", "-p", String(port)]);
        break;
    }
    default:
        // eslint-disable-next-line no-console
        console.error(
            "[start-service] usage: node scripts/start-service.mjs --service analytics|agent|web\n" +
            "  Optional env overrides: ANALYTICS_PORT, AGENT_PORT, WEB_PORT",
        );
        process.exit(2);
}
