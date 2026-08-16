/**
 * Microphone recording and playback for the elder app.
 *
 * Deliberately NOT MediaRecorder. MediaRecorder gives you whatever container
 * the browser prefers — webm/opus in Chrome, mp4/aac in Safari — and libsndfile
 * on the backend can read neither, so it would need an ffmpeg transcode step.
 * Capturing PCM and writing the WAV header here produces exactly the 16 kHz
 * mono WAV gipformer wants, with no server-side dependency and no per-browser
 * format negotiation.
 */

const TARGET_SAMPLE_RATE = 16000;
const BUFFER_SIZE = 4096;

/** A finished recording, ready to append to FormData as the "audio" field. */
export interface AudioClip {
    formValue: Blob;
    filename: string;
}

export interface Recorder {
    stop(): Promise<AudioClip | null>;
    cancel(): Promise<void>;
}

let currentAudio: HTMLAudioElement | null = null;

export function isRecordingSupported(): boolean {
    if (typeof navigator === "undefined") return false;
    return Boolean(navigator.mediaDevices?.getUserMedia) && typeof AudioContext !== "undefined";
}

export async function requestPermission(): Promise<boolean> {
    try {
        // Getting the stream *is* the permission prompt. Requires a secure
        // origin: https, or localhost (which the dev server is).
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        return true;
    } catch {
        return false;
    }
}

export async function startRecording(): Promise<Recorder> {
    await stopPlayback();

    const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });

    // Ask for 16 kHz directly so no resampling is needed anywhere. Browsers that
    // refuse fall back to their native rate and the backend resamples instead.
    let context: AudioContext;
    try {
        context = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    } catch {
        context = new AudioContext();
    }

    const source = context.createMediaStreamSource(stream);
    // ponytail: ScriptProcessor is deprecated but works in every browser without
    // shipping a separate worklet module. Move to AudioWorklet if the main
    // thread ever stutters during recording.
    const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);

    const chunks: Float32Array[] = [];
    let frames = 0;

    processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input)); // copy: the buffer is reused
        frames += input.length;
    };

    source.connect(processor);
    // ScriptProcessor only fires while connected to a destination. Route through
    // a zero gain node so the elder does not hear their own voice echoed back.
    const mute = context.createGain();
    mute.gain.value = 0;
    processor.connect(mute);
    mute.connect(context.destination);

    const release = async () => {
        processor.onaudioprocess = null;
        processor.disconnect();
        mute.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        await context.close().catch(() => {});
    };

    return {
        async stop(): Promise<AudioClip | null> {
            const sampleRate = context.sampleRate;
            await release();

            if (frames === 0) return null;

            const samples = new Float32Array(frames);
            let offset = 0;
            for (const chunk of chunks) {
                samples.set(chunk, offset);
                offset += chunk.length;
            }

            return {
                formValue: new Blob([encodeWav(samples, sampleRate)], { type: "audio/wav" }),
                filename: "recording.wav",
            };
        },
        async cancel() {
            await release();
        },
    };
}

/** float32 [-1,1] -> 16-bit PCM WAV. Mirrors pcm_to_wav in backend/voice/stt.py. */
function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);

    const writeAscii = (offset: number, text: string) => {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
    };

    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // format: PCM
    view.setUint16(22, 1, true); // channels: mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits per sample
    writeAscii(36, "data");
    view.setUint32(40, samples.length * 2, true);

    for (let i = 0; i < samples.length; i++) {
        const clamped = Math.max(-1, Math.min(1, samples[i]));
        view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }

    return buffer;
}

export async function playBase64(base64: string, format = "wav"): Promise<void> {
    await stopPlayback();

    const audio = new Audio(`data:audio/${format};base64,${base64}`);
    currentAudio = audio;

    await new Promise<void>((resolve) => {
        const done = () => {
            if (currentAudio === audio) currentAudio = null;
            resolve();
        };
        audio.onended = done;
        // Playback failure must not block the conversation — the reply text is
        // shown regardless, so resolve rather than reject.
        audio.onerror = done;
        audio.play().catch(done);
    });
}

export async function playAudioBlob(blob: Blob): Promise<boolean> {
    await stopPlayback();
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    currentAudio = audio;

    return new Promise<boolean>((resolve) => {
        const done = (played: boolean) => {
            if (currentAudio === audio) currentAudio = null;
            URL.revokeObjectURL(url);
            resolve(played);
        };
        audio.onended = () => done(true);
        audio.onerror = () => done(false);
        audio.play().catch(() => done(false));
    });
}

export async function stopPlayback(): Promise<void> {
    if (!currentAudio) return;
    const audio = currentAudio;
    currentAudio = null;
    audio.pause();
    audio.currentTime = 0;
}
