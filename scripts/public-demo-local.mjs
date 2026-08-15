#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, relative, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const APP = "http://127.0.0.1:3002";
const PORTS = [8000, 3001, 3002];

function safeTemp(path) {
    const rel = relative(resolve(tmpdir()), resolve(path));
    return Boolean(rel) && !rel.startsWith("..") && !resolve(path).startsWith(`${ROOT}${sep}`);
}

function portOpen(port) {
    return new Promise((done) => {
        const socket = net.createConnection({ host: "127.0.0.1", port });
        const finish = (value) => { socket.destroy(); done(value); };
        socket.setTimeout(300);
        socket.once("connect", () => finish(true));
        socket.once("timeout", () => finish(false));
        socket.once("error", () => finish(false));
    });
}

async function waitFor(url, timeoutMs = 90_000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
            if (response.status < 500) return;
        } catch { /* retry */ }
        await new Promise((done) => setTimeout(done, 400));
    }
    throw new Error(`${url} did not become reachable.`);
}

function stopTree(child) {
    if (!child?.pid || child.exitCode !== null) return;
    if (process.platform === "win32") {
        spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else child.kill("SIGTERM");
}

function mergeCookies(jar, response) {
    const values = typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : [response.headers.get("set-cookie")].filter(Boolean);
    for (const value of values) {
        const pair = value.split(";", 1)[0];
        const at = pair.indexOf("=");
        if (at > 0) jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
}

function cookieHeader(jar) {
    return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function startPersona(ip, role, jar = new Map()) {
    const response = await fetch(`${APP}/api/demo/start`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": ip,
            ...(jar.size ? { Cookie: cookieHeader(jar) } : {}),
        },
        body: JSON.stringify({ role }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Demo start failed: HTTP ${response.status} ${payload.error ?? "unknown"}`);
    mergeCookies(jar, response);
    return { jar, payload };
}

async function getJson(path, jar) {
    const response = await fetch(`${APP}${path}`, { headers: { Cookie: cookieHeader(jar) }, cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${path} failed: HTTP ${response.status}`);
    return payload;
}

async function postJson(path, jar, body, headers = {}) {
    const response = await fetch(`${APP}${path}`, {
        method: "POST",
        headers: { Cookie: cookieHeader(jar), "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${path} failed: HTTP ${response.status} ${payload.error ?? payload.detail ?? "unknown"}`);
    return payload;
}

async function verifySignedSpeechLoop(jar) {
    await postJson("/proxy/analytics/consent", jar, { item: "voice_processing", granted: true });
    const speech = await fetch(`${APP}/proxy/analytics/voice/tts`, {
        method: "POST",
        headers: { Cookie: cookieHeader(jar), "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Xin chào. Hôm nay tôi cảm thấy khỏe.", speed: "normal" }),
    });
    if (!speech.ok || !speech.headers.get("content-type")?.includes("audio/wav")) {
        throw new Error(`Signed TTS failed: HTTP ${speech.status}`);
    }
    const wav = await speech.arrayBuffer();
    if (wav.byteLength < 44) throw new Error("Signed TTS returned an invalid WAV payload.");

    const form = new FormData();
    form.append("audio", new Blob([wav], { type: "audio/wav" }), "public-demo.wav");
    form.append("messages", "[]");
    form.append("speed", "normal");
    const voiceChat = await fetch(`${APP}/proxy/agent/api/voice-chat`, {
        method: "POST",
        headers: { Cookie: cookieHeader(jar) },
        body: form,
    });
    const voicePayload = await voiceChat.json().catch(() => ({}));
    if (
        !voiceChat.ok || typeof voicePayload.transcript !== "string" || !voicePayload.transcript.trim() ||
        typeof voicePayload.response !== "string" || !voicePayload.response.trim() ||
        voicePayload.reason === "transcript_confirmation_required" ||
        voicePayload.audioFormat !== "wav" || typeof voicePayload.audioBase64 !== "string" || voicePayload.audioBase64.length < 60
    ) {
        throw new Error(`Signed STT → agent → TTS chain failed: HTTP ${voiceChat.status}`);
    }
}

async function verifyAppointmentCoordination(jar) {
    const created = await postJson("/proxy/agent/api/cases", jar, {
        utterance: "Tôi muốn gia đình giúp liên hệ cơ sở y tế để hỏi lịch khám tim mạch.",
    }, { "Idempotency-Key": `public-demo-open-${randomBytes(8).toString("hex")}` });
    const caseId = created.caseId;
    if (typeof caseId !== "string" || !caseId) throw new Error("C4 did not create a case id.");

    const advanced = await postJson(`/proxy/agent/api/cases/${caseId}/advance`, jar, {}, {
        "Idempotency-Key": `public-demo-advance-${randomBytes(8).toString("hex")}`,
        "If-Match": '"0"',
    });
    if (advanced.result?.booked !== false || !/no clinic was contacted or booked/i.test(advanced.result?.coordination ?? "")) {
        throw new Error("C4 advance overstated appointment execution.");
    }

    await startPersona("198.51.100.10", "caregiver", jar);
    const approved = await postJson(`/proxy/agent/api/cases/${caseId}/answer`, jar, {
        kind: "approval", decision: "approve",
    }, {
        "Idempotency-Key": `public-demo-approve-${randomBytes(8).toString("hex")}`,
        "If-Match": '"1"',
    });
    if (approved.case?.status !== "ready_to_handoff") throw new Error("Caregiver approval did not prepare the handoff.");

    const acknowledged = await postJson(`/proxy/agent/api/cases/${caseId}/acknowledge`, jar, {}, {
        "Idempotency-Key": `public-demo-ack-${randomBytes(8).toString("hex")}`,
        "If-Match": '"2"',
    });
    const result = acknowledged.result ?? {};
    const safeActions = Array.isArray(result.actions) && result.actions.every((action) =>
        action?.url === "https://example.com/demo-clinic" && /chưa được liên hệ/i.test(action?.name ?? ""));
    if (
        result.booked !== false || result.clinicContacted !== false || result.appointmentConfirmed !== false ||
        result.bookingIsManual !== true || !safeActions
    ) throw new Error("C4 public-demo handoff was not strictly manual and fictional.");
}

async function verifyPublicDemo() {
    const crossSite = await fetch(`${APP}/api/demo/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: "https://attacker.example", "X-Forwarded-For": "198.51.100.99" },
        body: JSON.stringify({ role: "elder" }),
    });
    if (crossSite.status !== 403) throw new Error(`Cross-origin demo start expected 403, got ${crossSite.status}.`);

    const first = await startPersona("198.51.100.10", "elder");
    const firstProfile = await getJson("/proxy/agent/api/config/profile", first.jar);
    await verifySignedSpeechLoop(first.jar);
    await verifyAppointmentCoordination(first.jar);
    const firstCaregiver = await startPersona("198.51.100.10", "caregiver", first.jar);
    const firstIdentity = await getJson("/proxy/analytics/auth/me", firstCaregiver.jar);

    const second = await startPersona("198.51.100.11", "caregiver");
    const secondProfile = await getJson("/proxy/agent/api/config/profile", second.jar);
    const secondIdentity = await getJson("/proxy/analytics/auth/me", second.jar);

    if (!firstProfile.elder_id || !secondProfile.elder_id) throw new Error("Generated elder profiles are missing identity.");
    if (firstIdentity.household_id === secondIdentity.household_id) throw new Error("Two visitors received the same household.");
    if (firstProfile.elder_id === secondProfile.elder_id) throw new Error("Two visitors received the same elder.");

    const anonymous = await fetch("http://127.0.0.1:3001/api/config/profile");
    if (anonymous.status !== 401) throw new Error(`Anonymous agent access expected 401, got ${anonymous.status}.`);
    console.log("PUBLIC_DEMO_CHECKS_PASS: two isolated households, signed STT/agent/TTS loop, caregiver approval, C4 manual handoff");
}

export async function main() {
    for (const port of PORTS) if (await portOpen(port)) throw new Error(`Port ${port} is already in use.`);
    const tempRoot = await mkdtemp(join(tmpdir(), "buildhub-public-demo-"));
    if (!safeTemp(tempRoot)) throw new Error("Unsafe temporary demo path.");
    const env = {
        ...process.env,
        SESSION_SECRET: randomBytes(32).toString("hex"),
        PUBLIC_DEMO_MODE: "true",
        DEMO_MODE: "true",
        COOKIE_SECURE: "false",
        AUTH_REPLICA_COUNT: "1",
        MODEL_PROFILE: "web-demo",
        LLM_BASE_URL: "https://ckey.vn/v1",
        MODEL_ID: "deepseek-v4-flash",
        ANALYTICS_URL: "http://127.0.0.1:8000",
        ANALYTICS_ORIGIN: "http://127.0.0.1:8000",
        AGENT_ORIGIN: "http://127.0.0.1:3001",
        ALLOWED_ORIGINS: APP,
        XYZ_DATA_DIR: join(tempRoot, "analytics"),
        XYZ_AGENT_DATA_DIR: join(tempRoot, "agent"),
    };
    for (const name of [
        "HOUSEHOLD_ID", "CAREGIVER_EMAIL", "CAREGIVER_PASSWORD", "CAREGIVER_PASSWORD_HASH",
        "ELDER_ID", "ELDER_PAIRING_CODE", "MONGODB_CONNECTION_STRING", "MONGODB_DB_NAME",
        "VERCEL", "AWS_LAMBDA_FUNCTION_NAME", "FUNCTIONS_WORKER_RUNTIME",
    ]) delete env[name];

    if (!process.env.npm_execpath) throw new Error("Run through npm: npm run demo:public-local");
    let stack;
    let stopping = false;
    const stop = () => { stopping = true; stopTree(stack); };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
    try {
        stack = spawn(process.execPath, [process.env.npm_execpath, "run", "dev"], {
            cwd: ROOT,
            env,
            stdio: process.env.BUILDHUB_PUBLIC_DEMO_QUIET === "true" ? "ignore" : "inherit",
            windowsHide: true,
        });
        await Promise.race([
            Promise.all([waitFor("http://127.0.0.1:8000/health"), waitFor("http://127.0.0.1:3001/api/health"), waitFor(APP)]),
            new Promise((_, reject) => stack.once("exit", (code) => reject(new Error(`Stack exited early (${code}).`)))),
        ]);
        await verifyPublicDemo();
        console.log(`PUBLIC_DEMO_LOCAL_READY: ${APP}`);
        if (process.env.BUILDHUB_PUBLIC_DEMO_HOLD === "true") {
            await new Promise((done) => stack.once("exit", done));
            if (!stopping) throw new Error("Public demo stack stopped unexpectedly.");
        }
    } finally {
        stopTree(stack);
        if (safeTemp(tempRoot)) await rm(tempRoot, { recursive: true, force: true });
    }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
    main().catch((error) => {
        console.error(`PUBLIC_DEMO_LOCAL_FAIL: ${error.message}`);
        process.exitCode = 1;
    });
}
