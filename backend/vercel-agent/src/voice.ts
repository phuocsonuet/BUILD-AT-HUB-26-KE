/**
 * Vietnamese speech, served locally by the analytics service.
 *
 * gipformer (STT) and VieNeu/piper (TTS) run in-process there, so audio never
 * leaves our own infrastructure and there is no speech vendor API key. See
 * `backend/voice/`.
 *
 * These three functions were inside `index.ts`. They are here because the
 * credential they carry is worth a regression test, and testing them where they
 * were meant importing the whole Express app — which starts a server, opens a
 * database, and builds a system prompt before a single assertion runs.
 */

const VOICE_BASE = (process.env.ANALYTICS_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type SpeechSpeed = "slow" | "normal" | "fast";

export interface Transcription {
    text: string;
    /** Signals the communication analyser needs; it must not guess at quality. */
    durationSec: number;
    rms: number;
}

/**
 * The credential these calls have to carry, or a refusal.
 *
 * `/voice/stt` and `/voice/tts` are guarded by FastAPI's `require_session`, and
 * they used to be called with nothing at all: no cookie, no Authorization, no
 * credentials. With session auth configured as intended FastAPI rejected them;
 * without it, the same routes answered 503. There was no configuration in which
 * the chained voice path completed, which for a voice-first product means the
 * premise did not work end to end. BLK-004.
 *
 * The caller's own session is forwarded rather than a service secret, so the
 * voice service knows whose speech it is being asked to process. A shared
 * secret would have worked today and blocked consent enforcement tomorrow.
 *
 * Throwing on a missing token rather than sending the request anyway: a voice
 * service that would accept unauthenticated speech is a worse outcome than a
 * clear failure, and every caller is already behind `requireAuth`.
 */
function voiceAuth(sessionToken: string | null): Record<string, string> {
    if (!sessionToken) {
        throw new Error("Voice processing requires an authenticated session; nothing was sent.");
    }
    return { Authorization: `Bearer ${sessionToken}` };
}

/** Speech-to-text via gipformer 65M RNN-T. */
export async function transcribeAudio(
    audioBuffer: Buffer,
    filename: string,
    sessionToken: string | null,
): Promise<Transcription> {
    const formData = new FormData();
    formData.append("audio", new Blob([new Uint8Array(audioBuffer)]), filename);

    // No Content-Type here on purpose — fetch sets it with the multipart boundary.
    const res = await fetch(`${VOICE_BASE}/voice/stt`, {
        method: "POST",
        headers: voiceAuth(sessionToken),
        body: formData,
        signal: AbortSignal.timeout(60_000),
    });

    if (!res.ok) {
        throw new Error(`STT failed (${res.status}): ${await res.text()}`);
    }

    const data = await res.json();
    return { text: data.text ?? "", durationSec: data.duration_sec ?? 0, rms: data.rms ?? 0 };
}

/** Text-to-speech via VieNeu or piper, both CPU. Returns WAV. */
export async function textToSpeech(
    text: string,
    speed: SpeechSpeed = "normal",
    sessionToken: string | null = null,
): Promise<Buffer> {
    const res = await fetch(`${VOICE_BASE}/voice/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...voiceAuth(sessionToken) },
        body: JSON.stringify({ text, speed }),
        signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
        throw new Error(`TTS failed (${res.status}): ${await res.text()}`);
    }

    return Buffer.from(await res.arrayBuffer());
}

/** Health only — public on the analytics side, and deliberately unauthenticated. */
export async function canReachVoice(): Promise<boolean> {
    try {
        const res = await fetch(`${VOICE_BASE}/voice/health`, { signal: AbortSignal.timeout(3000) });
        return res.ok;
    } catch {
        return false;
    }
}
