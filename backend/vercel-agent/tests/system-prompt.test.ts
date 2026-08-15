import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-system-prompt-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const { getSystemPrompt } = await import("../src/agent.js");

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("system prompt establishes independent outcome-oriented task completion", async () => {
    const prompt = await getSystemPrompt("system-prompt-independent");

    for (const expected of [
        /tự hoàn thành các công việc/i,
        /kết quả người dùng muốn đạt được/i,
        /Dùng lại thông tin đã được người dùng xác nhận/i,
        /Không hỏi lại điều đã biết/i,
        /ít rủi ro không cần người thân phê duyệt/i,
        /chính người dùng xác nhận/i,
        /Không tìm cách thực hiện hành động bị cấm/i,
        /Chỉ đề nghị liên hệ gia đình khi/i,
        /trạng thái nhiệm vụ đã cập nhật/i,
        /chưa có bằng chứng kết quả/i,
    ]) assert.match(prompt, expected);
});

test("system prompt preserves voice and safety boundaries without deterministic routing rules", async () => {
    const prompt = await getSystemPrompt("system-prompt-boundaries");

    for (const expected of [
        /Trả lời một đến ba câu/i,
        /Ấm áp, tự nhiên, ngắn gọn/i,
        /Không bao giờ chẩn đoán bệnh/i,
        /Nếu không chắc, hãy nói là không chắc/i,
        /bản ghi lời nói.*chưa được xác nhận/i,
        /một trăm mười lăm/i,
        /không chuyển tiền thay người dùng/i,
        /Chuẩn bị, mở ứng dụng, chuyển giao hoặc đang chờ đều chưa phải hoàn thành/i,
    ]) assert.match(prompt, expected);

    assert.doesNotMatch(prompt, /getTodayCheckin|updateEmergencyContact|getBillReminders|getRefillRequests|getLastVietnamRideLookup/);
    assert.doesNotMatch(prompt, /pending_caregiver|gọi ngay.*gọi người thân/i);
    assert.doesNotMatch(prompt, /Bạn giúp được:/i);
});
