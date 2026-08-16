import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const SECRET = "v".repeat(40);
const HOUSEHOLD = "demo-voice-household";
const dataDir = mkdtempSync(join(tmpdir(), "ke-demo-voice-"));
let voiceAvailable = true;
let forwardedAuthorization = "";
let voiceServer: Server;
let agentServer: Server;
let baseUrl = "";

const claims = Buffer.from(JSON.stringify({
    v: 1,
    sub: "voice-elder",
    household_id: HOUSEHOLD,
    role: "elder",
    exp: Math.floor(Date.now() / 1000) + 600,
}));
const token = `${claims.toString("base64url")}.${createHmac("sha256", SECRET).update(claims).digest("base64url")}`;

before(async () => {
    voiceServer = createServer((req, res) => {
        forwardedAuthorization = String(req.headers.authorization ?? "");
        req.resume();
        req.on("end", () => {
            res.setHeader("Content-Type", "application/json");
            if (!voiceAvailable) {
                res.statusCode = 503;
                res.end(JSON.stringify({ detail: "STT unavailable" }));
                return;
            }
            res.end(JSON.stringify({ text: "Tôi muốn đi từ osion bắc một đến cung thanh niên", duration_sec: 1.2, rms: 0.18 }));
        });
    });
    await new Promise<void>((resolve) => voiceServer.listen(0, "127.0.0.1", resolve));
    const voiceAddress = voiceServer.address();
    assert.ok(voiceAddress && typeof voiceAddress === "object");

    process.env.SESSION_SECRET = SECRET;
    process.env.HOUSEHOLD_ID = HOUSEHOLD;
    process.env.XYZ_AGENT_DATA_DIR = dataDir;
    process.env.ANALYTICS_URL = `http://127.0.0.1:${voiceAddress.port}`;
    process.env.VERCEL = "1";
    process.env.DEMO_MODE = "false";
    delete process.env.MONGODB_CONNECTION_STRING;

    const { default: app } = await import("../src/index.js");
    await new Promise<void>((resolve) => { agentServer = app.listen(0, "127.0.0.1", resolve); });
    const agentAddress = agentServer.address();
    assert.ok(agentAddress && typeof agentAddress === "object");
    baseUrl = `http://127.0.0.1:${agentAddress.port}`;
});

after(async () => {
    await Promise.all([
        new Promise<void>((resolve, reject) => agentServer.close((error) => error ? reject(error) : resolve())),
        new Promise<void>((resolve, reject) => voiceServer.close((error) => error ? reject(error) : resolve())),
    ]);
    rmSync(dataDir, { recursive: true, force: true });
});

async function transcribe() {
    const form = new FormData();
    form.append("audio", new Blob([Buffer.from("RIFF-test")], { type: "audio/wav" }), "speech.wav");
    return fetch(`${baseUrl}/api/demo/voice/transcribe`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
    });
}

test("demo voice endpoint forwards identity and surfaces protected transcript repair", async () => {
    const response = await transcribe();
    assert.equal(response.status, 200);
    const body = await response.json() as any;
    assert.equal(forwardedAuthorization, `Bearer ${token}`);
    assert.equal(body.rawTranscript, "Tôi muốn đi từ osion bắc một đến cung thanh niên");
    assert.equal(body.repairedTranscript, "Tôi muốn đi từ Ocean Park 1 đến cung thanh niên");
    assert.equal(body.repair.status, "confirmation_required");
    assert.equal(body.audioQuality.durationSec, 1.2);
});

test("STT unavailability stays an error while the text endpoint remains reachable", async () => {
    voiceAvailable = false;
    const response = await transcribe();
    assert.equal(response.status, 503);
    assert.equal((await response.json() as any).error, "stt_unavailable");

    const textResponse = await fetch(`${baseUrl}/api/demo/text-turn`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ utterance: "" }),
    });
    assert.equal(textResponse.status, 400, "text mode still has an independent reachable contract");
});
