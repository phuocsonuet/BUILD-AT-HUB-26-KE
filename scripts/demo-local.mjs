#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const REPO_ROOT = resolve(import.meta.dirname, "..");
const UV = process.platform === "win32" ? "uv.exe" : "uv";
const APP_URL = "http://localhost:3002";
const SERVICE_PORTS = [8000, 3001, 3002];

export function generateDemoCredentials() {
    return {
        email: "demo-caregiver@example.com",
        password: `Demo-${randomBytes(6).toString("hex")}!`,
        pairingCode: `pair-${randomBytes(10).toString("hex")}`,
        sessionSecret: randomBytes(32).toString("hex"),
    };
}

export function isSafeTemporaryRoot(path) {
    const root = resolve(tmpdir());
    const candidate = resolve(path);
    const rel = relative(root, candidate);
    const insideRepository = candidate === REPO_ROOT || candidate.startsWith(`${REPO_ROOT}${sep}`);
    return Boolean(rel) && !rel.startsWith("..") && !insideRepository;
}

export function buildDemoEnvironment(base, paths, credentials, passwordHash) {
    const env = {
        ...base,
        SESSION_SECRET: credentials.sessionSecret,
        HOUSEHOLD_ID: "demo-household",
        CAREGIVER_EMAIL: credentials.email,
        CAREGIVER_PASSWORD: credentials.password,
        CAREGIVER_PASSWORD_HASH: passwordHash,
        ELDER_ID: "default",
        ELDER_PAIRING_CODE: credentials.pairingCode,
        COOKIE_SECURE: "false",
        COOKIE_DOMAIN: "",
        AUTH_REPLICA_COUNT: "1",
        PAIRING_REUSE_FOR_DEMO: "true",
        PAIRING_STATE_PATH: join(paths.analyticsData, "pairing-state.json"),
        DEMO_MODE: "true",
        STORE_RAW_AUDIO: "false",
        XYZ_AGENT_DATA_DIR: paths.agentData,
        XYZ_DATA_DIR: paths.analyticsData,
        MODEL_PROFILE: base.BUILDHUB_DEMO_MODEL_PROFILE?.trim() || "local",
        LLM_BASE_URL: base.BUILDHUB_DEMO_LLM_BASE_URL?.trim() || "",
        MODEL_ID: base.BUILDHUB_DEMO_MODEL_ID?.trim() || "",
        ANALYTICS_URL: "http://127.0.0.1:8000",
        AGENT_URL: "http://127.0.0.1:3001",
        ANALYTICS_ORIGIN: "http://127.0.0.1:8000",
        AGENT_ORIGIN: "http://127.0.0.1:3001",
        ALLOWED_ORIGINS: APP_URL,
    };

    // A local demo must never inherit production storage or serverless flags.
    for (const name of [
        "MONGODB_CONNECTION_STRING",
        "MONGODB_DB_NAME",
        "VERCEL",
        "AWS_LAMBDA_FUNCTION_NAME",
        "FUNCTIONS_WORKER_RUNTIME",
    ]) {
        delete env[name];
    }

    return env;
}

function hashPassword(password) {
    const program = "import sys; from auth import hash_password; print(hash_password(sys.stdin.read()))";
    const result = spawnSync(
        UV,
        ["run", "--directory", "backend", "python", "-c", program],
        {
            cwd: REPO_ROOT,
            input: password,
            encoding: "utf8",
            windowsHide: true,
        },
    );
    if (result.status !== 0) {
        throw new Error(`Could not prepare the temporary caregiver login. ${result.stderr?.trim() || "uv failed"}`);
    }
    const hash = result.stdout.trim();
    if (!hash.startsWith("scrypt$")) throw new Error("The password helper returned an invalid hash.");
    return hash;
}

function portIsOpen(port) {
    return new Promise((resolvePort) => {
        const socket = net.createConnection({ host: "127.0.0.1", port });
        const finish = (open) => {
            socket.destroy();
            resolvePort(open);
        };
        socket.setTimeout(500);
        socket.once("connect", () => finish(true));
        socket.once("timeout", () => finish(false));
        socket.once("error", () => finish(false));
    });
}

async function requireFreePorts() {
    const occupied = [];
    for (const port of SERVICE_PORTS) if (await portIsOpen(port)) occupied.push(port);
    if (occupied.length) {
        throw new Error(`Port${occupied.length === 1 ? "" : "s"} ${occupied.join(", ")} already in use. Stop the old demo first.`);
    }
}

function runNpm(args, env) {
    return new Promise((resolveRun, rejectRun) => {
        const child = spawn(process.execPath, [process.env.npm_execpath, ...args], {
            cwd: REPO_ROOT,
            env,
            stdio: "inherit",
            windowsHide: true,
        });
        child.once("error", rejectRun);
        child.once("exit", (code, signal) => {
            if (code === 0) resolveRun();
            else rejectRun(new Error(`npm ${args.join(" ")} stopped with ${signal ?? `exit ${code}`}.`));
        });
    });
}

async function waitForService(name, url, acceptableStatuses = [200], timeoutMs = 90_000) {
    const deadline = Date.now() + timeoutMs;
    let lastStatus = "unreachable";
    while (Date.now() < deadline) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(3_000) });
            lastStatus = `HTTP ${response.status}`;
            if (acceptableStatuses.includes(response.status)) return;
        } catch {
            lastStatus = "unreachable";
        }
        await new Promise((resolveWait) => setTimeout(resolveWait, 500));
    }
    throw new Error(`${name} did not become healthy within ${timeoutMs / 1000}s (${lastStatus}).`);
}

async function waitForStack() {
    await Promise.all([
        waitForService("analytics", "http://127.0.0.1:8000/health"),
        // The agent deliberately reports 503 when its optional LLM is offline.
        // The demo runner handles that state explicitly and still verifies the
        // deterministic safety, storage, auth, voice, and UI paths.
        waitForService("agent", "http://127.0.0.1:3001/api/health", [200, 503]),
        waitForService("web", APP_URL),
    ]);
}

function stopProcessTree(child) {
    if (!child?.pid || child.exitCode !== null) return;
    if (process.platform === "win32") {
        spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
            stdio: "ignore",
            windowsHide: true,
        });
    } else {
        child.kill("SIGTERM");
    }
}

function openBrowser() {
    const command = process.platform === "win32"
        ? ["cmd.exe", ["/d", "/s", "/c", "start", "", APP_URL]]
        : process.platform === "darwin"
            ? ["open", [APP_URL]]
            : ["xdg-open", [APP_URL]];
    const child = spawn(command[0], command[1], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
    });
    child.once("error", () => {});
    child.unref();
}

function printDemoCard(credentials) {
    const redact = process.env.BUILDHUB_DEMO_REDACT_CREDENTIALS === "true";
    console.log("\n============================================================");
    console.log("  Build@Hub local demo is ready");
    console.log(`  Open: ${APP_URL}`);
    console.log(`  Caregiver email: ${credentials.email}`);
    console.log(`  Caregiver password: ${redact ? "[temporary value hidden]" : credentials.password}`);
    console.log(`  Elder pairing code: ${redact ? "[temporary value hidden]" : credentials.pairingCode}`);
    console.log("  Nothing is connected to production.");
    console.log("  Press Ctrl+C here when the demo is finished.");
    console.log("============================================================\n");
}

export async function main() {
    await requireFreePorts();

    const tempRoot = await mkdtemp(join(tmpdir(), "buildhub-local-demo-"));
    if (!isSafeTemporaryRoot(tempRoot)) throw new Error("Refusing unsafe temporary storage path.");
    const paths = {
        tempRoot,
        agentData: join(tempRoot, "agent-data"),
        analyticsData: join(tempRoot, "analytics-data"),
    };
    const credentials = generateDemoCredentials();
    let passwordHash;
    try {
        passwordHash = hashPassword(credentials.password);
    } catch (error) {
        if (isSafeTemporaryRoot(tempRoot)) await rm(tempRoot, { recursive: true, force: true });
        throw error;
    }
    const env = buildDemoEnvironment(process.env, paths, credentials, passwordHash);

    let dev = null;
    let stopRequested = false;
    let devExit = null;
    const requestStop = () => {
        if (stopRequested) return;
        stopRequested = true;
        console.log("\nStopping the local demo...");
        stopProcessTree(dev);
    };
    process.once("SIGINT", requestStop);
    process.once("SIGTERM", requestStop);

    try {
        printDemoCard(credentials);
        console.log("Starting analytics, agent, and web...");
        if (!process.env.npm_execpath) throw new Error("Run this launcher through npm: npm run demo:local");
        dev = spawn(process.execPath, [process.env.npm_execpath, "run", "dev"], {
            cwd: REPO_ROOT,
            env,
            stdio: "inherit",
            windowsHide: true,
        });
        devExit = new Promise((resolveExit) => dev.once("exit", (code, signal) => resolveExit({ code, signal })));
        dev.once("error", requestStop);

        await Promise.race([
            waitForStack(),
            devExit.then(({ code, signal }) => {
                throw new Error(`The service stack stopped early with ${signal ?? `exit ${code}`}.`);
            }),
        ]);
        console.log("\nAll services are healthy. Loading the isolated demo household...");
        await runNpm(["run", "seed"], env);
        console.log("\nRunning the signed local rehearsal...");
        await runNpm(["run", "demo"], env);

        printDemoCard(credentials);
        if (process.env.BUILDHUB_DEMO_NO_OPEN !== "true") openBrowser();

        if (process.env.BUILDHUB_DEMO_EXIT_AFTER_CHECKS === "true") {
            stopRequested = true;
            return;
        }

        const stopped = await devExit;
        if (!stopRequested) throw new Error(`The service stack stopped with ${stopped.signal ?? `exit ${stopped.code}`}.`);
    } finally {
        stopProcessTree(dev);
        if (isSafeTemporaryRoot(tempRoot)) await rm(tempRoot, { recursive: true, force: true });
        console.log("Temporary demo data removed.");
    }
}

const launchedDirectly = process.argv[1]
    && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (launchedDirectly) {
    main().catch((error) => {
        console.error(`\nLocal demo failed: ${error.message}`);
        process.exitCode = 1;
    });
}
