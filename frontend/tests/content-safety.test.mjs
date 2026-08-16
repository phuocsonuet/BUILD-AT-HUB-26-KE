import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const model = read("../src/lib/demo-view-model.ts");
const copy = read("../src/lib/demo-copy.ts");
const shell = read("../src/components/demo/DemoShell.tsx");
const api = read("../src/lib/demo-api.ts");
const architecture = read("../src/app/demo/architecture/page.tsx");
const demoStart = read("../src/app/api/demo/start/route.ts");

for (const state of ["understanding", "needs_clarification", "ready", "executing", "waiting_external", "needs_human", "completed", "failed", "cancelled"]) {
    assert.match(model, new RegExp(`"${state}"`), `missing task state ${state}`);
    assert.match(copy, new RegExp(`${state}:`), `missing task wording ${state}`);
}
for (const state of ["prepared", "handed_off", "waiting_external", "completed", "failed"]) assert.match(model, new RegExp(`"${state}"`), `missing provider state ${state}`);
assert.doesNotMatch(model, /pending_caregiver/);
assert.match(model, /source: "backend"/);
assert.doesNotMatch(model, /PHASE_ONE_DEMO_FIXTURE|phase_one_fixture/);
assert.doesNotMatch(shell, /PHASE_ONE_DEMO_FIXTURE|const fixture/);
assert.match(shell, /sendDemoText/);
assert.match(shell, /decideDemoAction/);
assert.match(shell, /executeDemoTask/);
assert.match(shell, /observeDemoTask/);
for (const utterance of [
    "Ngày mai tôi muốn đi khám tim ở Bạch Mai.",
    "À, hai giờ chiều thì tốt hơn.",
    "Kề ơi, bác không biết đang ở đâu.",
    "Người ta nhắn bảo bác đọc mã OTP cho họ.",
    "Bác bị ngã, bác không đứng dậy được.",
]) assert.ok(model.includes(utterance), `missing scenario utterance: ${utterance}`);
assert.match(model, /kind: "scam_block" \| "emergency_handoff"/);
assert.match(model, /HUMAN_OR_EXTERNAL_ESCALATION/);
assert.match(shell, /Safety gate không cho phép bất kỳ công cụ gửi dữ liệu/);
assert.match(shell, /Kề không phải dịch vụ cấp cứu/);
assert.match(shell, /navigationStarted=false/);
assert.doesNotMatch(shell, /Đã gọi 115|Xe cấp cứu đang đến|Đã về nhà/);
assert.match(shell, /transcribeDemoAudio/);
assert.match(shell, /confirmation_required/);
assert.match(shell, /TTS chưa sẵn sàng\. Câu trả lời bằng chữ vẫn đầy đủ/);
assert.match(shell, /\["Agent", health\?\.checks\.llm\]/);
assert.match(shell, /\["Lưu nhiệm vụ", health\?\.checks\.storage\]/);
assert.match(shell, /\["Voice", health\?\.checks\.voice\]/);
assert.doesNotMatch(shell, /audio never leaves|không rời khỏi thiết bị|không bao giờ rời thiết bị/i);
assert.match(api, /api\/demo\/voice\/transcribe/);
assert.match(api, /voice_processing/);
assert.match(api, /task\.status === "completed"/);
assert.match(api, /external\?\.state !== "completed"/);
assert.match(api, /Object\.keys\(evidence\)\.length === 0/);
assert.match(api, /"If-Match"/);
assert.match(shell, /Vì vậy giao diện không tự nhận nhiệm vụ đã xong/);
assert.match(shell, /không liên hệ Bạch Mai thật/);
assert.match(architecture, /Không coi bàn giao là hoàn tất/);
assert.match(copy, /completed: "Đã hoàn tất trong mô phỏng"/);
assert.match(copy, /completed: "Dịch vụ mô phỏng đã xác nhận"/);
assert.doesNotMatch(architecture, /chưa kết nối agent|Phase 1/i);
assert.doesNotMatch(`${shell}\n${architecture}`, /phòng khám sandbox thật|hệ thống thật/i);
assert.doesNotMatch(shell, /Đã đặt lịch|đã đặt lịch|Đặt lịch thành công/);
assert.match(demoStart, /issueRoleSession\(visitor, "elder"\)/);
assert.doesNotMatch(demoStart, /requestedRole|caregiverName/);
console.log("PASS  backend states and visible claims preserve the contract boundaries");
