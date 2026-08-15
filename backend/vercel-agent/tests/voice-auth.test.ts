/**
 * The voice hop carries a credential, or it does not happen.
 *
 * `/voice/stt` and `/voice/tts` are guarded by FastAPI's `require_session`.
 * These two Express helpers used to call them with no cookie, no Authorization
 * header, and no credentials — so with session auth configured the calls were
 * rejected, and without it the same routes answered 503. There was no
 * configuration in which the chained voice path completed, which for a
 * voice-first product means the premise did not work end to end.
 *
 * BLK-004, confirmed from source in TASK-002B. Its report named exactly this
 * missing test: nothing asserted that the helpers forward a credential.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { textToSpeech, transcribeAudio } from "../src/voice.js";

const TOKEN = "eyJ0ZXN0Ijoic2Vzc2lvbiJ9.c2ln";

/** Capture what the helper sent, without a voice service being anywhere near. */
async function capture(run: () => Promise<unknown>, body: BodyInit, contentType?: string) {
    const realFetch = globalThis.fetch;
    let seen: { url: string; authorization: string | null; contentType: string | null } | null = null;
    globalThis.fetch = async (input, init) => {
        seen = {
            url: String(input),
            authorization: new Headers(init?.headers).get("authorization"),
            contentType: new Headers(init?.headers).get("content-type"),
        };
        return new Response(body, {
            status: 200,
            headers: contentType ? { "Content-Type": contentType } : undefined,
        });
    };
    try {
        await run();
    } finally {
        globalThis.fetch = realFetch;
    }
    return seen!;
}

test("speech-to-text presents the caller's session", async () => {
    const seen = await capture(
        () => transcribeAudio(Buffer.from("fake wav"), "audio.m4a", TOKEN),
        JSON.stringify({ text: "chào bà", duration_sec: 1.2, rms: 0.1 }),
        "application/json",
    );

    assert.match(seen.url, /\/voice\/stt$/);
    assert.equal(seen.authorization, `Bearer ${TOKEN}`, "the voice service was asked to transcribe for nobody");
    // Multipart needs the boundary fetch generates; setting it by hand corrupts
    // the body, so the absence of a Content-Type here is the correct state.
    assert.equal(seen.contentType, null);
});

test("text-to-speech presents the caller's session", async () => {
    const seen = await capture(
        () => textToSpeech("xin chào", "normal", TOKEN),
        new Uint8Array([0x52, 0x49, 0x46, 0x46]),
    );

    assert.match(seen.url, /\/voice\/tts$/);
    assert.equal(seen.authorization, `Bearer ${TOKEN}`);
    assert.equal(seen.contentType, "application/json");
});

test("without a session nothing is sent at all", async () => {
    // Not "sent and rejected" — not sent. A voice service that would accept
    // unauthenticated speech is a worse outcome than a clear failure, and every
    // caller of these helpers is already behind requireAuth.
    const realFetch = globalThis.fetch;
    let called = false;
    globalThis.fetch = async () => {
        called = true;
        return new Response("{}", { status: 200 });
    };
    try {
        await assert.rejects(
            () => transcribeAudio(Buffer.from("fake wav"), "audio.m4a", null),
            /authenticated session/i,
        );
        await assert.rejects(() => textToSpeech("xin chào", "normal", null), /authenticated session/i);
        await assert.rejects(() => textToSpeech("xin chào"), /authenticated session/i);
    } finally {
        globalThis.fetch = realFetch;
    }
    assert.equal(called, false, "audio left the process without a credential");
});
