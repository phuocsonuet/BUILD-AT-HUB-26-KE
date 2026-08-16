import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const shell = read("../src/components/demo/DemoShell.tsx");
const api = read("../src/lib/demo-api.ts");
const audio = read("../src/lib/audio.ts");

// Allowed microphone: the existing PCM/WAV recorder reaches a visible state,
// then sends its server-produced transcript through the real text turn.
assert.match(shell, /recorder\.current = await startRecording\(\);\s*setVoiceState\("recording"\)/);
assert.match(shell, /transcribeDemoAudio\(clip\)/);
assert.match(shell, /runTurn\(transcription\.repairedTranscript, \{ rawTranscript: transcription\.rawTranscript, repairConfirmed: false \}\)/);

// Denial, unsupported capture, and STT failure preserve the text composer.
assert.match(shell, /"NotAllowedError".*"SecurityError"/s);
assert.match(shell, /setVoiceState\(denied \? "permission_denied" : "error"\)/);
assert.match(shell, /setVoiceState\("unsupported"\)/);
assert.match(shell, /<input[\s\S]*className="composer-input"/);
assert.match(api, /"stt_unavailable"/);
assert.doesNotMatch(audio, /MediaRecorder\s*\(/);

// A protected repair pauses before runTurn; only the explicit handler sends it.
assert.match(shell, /repair\.status === "confirmation_required"[\s\S]*setPendingRepair\(transcription\)[\s\S]*return/);
assert.match(shell, /async function confirmRepair\(\)[\s\S]*repairConfirmed: true/);
assert.match(shell, /Kề chưa gửi nội dung đó vào nhiệm vụ/);

// TTS is optional and non-destructive: the assistant turn is appended first,
// and both synthesis and playback failure leave the text result in place.
const appendReply = shell.indexOf('append("assistant", result.response)');
const speakReply = shell.indexOf("speak(result.response)");
assert.ok(appendReply >= 0 && speakReply > appendReply);
assert.match(shell, /TTS chưa sẵn sàng\. Câu trả lời bằng chữ vẫn đầy đủ/);

// Explicit consent and the sample phrase remain independent resilience paths.
assert.match(api, /item: "voice_processing", granted: true, actor: "elder"/);
assert.match(shell, /onSample=\{useSample\}/);

console.log("PASS  microphone, STT, repair confirmation, TTS, text, and sample resilience paths");
