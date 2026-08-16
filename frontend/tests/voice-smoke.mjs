import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3002";
const emptyState = { source: "backend", generatedAt: new Date().toISOString(), task: null, safety: null, externalAction: null, replan: null };
const browser = await chromium.launch({
    headless: true,
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});

async function mockDemo(page, options = {}) {
    let transcriptMode = options.transcriptMode ?? "normal";
    await page.route("**/api/demo/start", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await page.route("**/proxy/agent/api/health", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ status: "degraded", storage: "files", checks: { llm: true, storage: true, voice: false } }) }));
    await page.route("**/proxy/agent/api/demo/state", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(emptyState) }));
    await page.route("**/proxy/analytics/consent", async (route) => {
        if (route.request().method() === "POST") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ may_process_voice: true }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ may_process_voice: options.consent === true }) });
    });
    await page.route("**/proxy/agent/api/demo/voice/transcribe", (route) => {
        if (transcriptMode === "unavailable") return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "stt_unavailable", message: "Voice unavailable. Bác vẫn có thể nhập bằng chữ." }) });
        const protectedRepair = transcriptMode === "protected";
        const rawTranscript = protectedRepair ? "Tôi muốn đi từ osion bắc một đến cung thanh niên" : "Ngày mai tôi muốn đi khám tim ở Bạch Mai.";
        const repairedTranscript = protectedRepair ? "Tôi muốn đi từ Ocean Park 1 đến cung thanh niên" : rawTranscript;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
            rawTranscript,
            repairedTranscript,
            repair: { rawTranscript, repairedTranscript, status: protectedRepair ? "confirmation_required" : "unchanged", candidates: protectedRepair ? [{ correctedText: repairedTranscript, confidence: 0.95, protectedSpanChanges: [{ kind: "place", original: "osion bắc một", replacement: "Ocean Park 1" }] }] : [] },
            audioQuality: { durationSec: 1, rms: 0.2 },
        }) });
    });
    await page.route("**/proxy/agent/api/demo/text-turn", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ response: "Kề cần biết bác muốn đi lúc mấy giờ.", state: emptyState }) }));
    await page.route("**/proxy/agent/api/tts", (route) => route.fulfill({ status: options.ttsUnavailable ? 503 : 200, contentType: options.ttsUnavailable ? "application/json" : "audio/wav", body: options.ttsUnavailable ? JSON.stringify({ error: "tts_unavailable" }) : "RIFF" }));
    return { setTranscriptMode(value) { transcriptMode = value; } };
}

try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["microphone"] });
    const page = await context.newPage();
    const controls = await mockDemo(page, { consent: false, ttsUnavailable: true });
    await page.goto(`${baseURL}/demo`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "Dùng câu mẫu" }).click();
    assert.match(await page.locator(".composer-input").inputValue(), /Bạch Mai/);

    await page.getByRole("button", { name: "Dùng microphone" }).click();
    await page.getByRole("button", { name: "Đồng ý và mở microphone" }).click();
    await page.getByRole("button", { name: "Dừng và gửi bản ghi" }).waitFor();
    await page.waitForTimeout(250);
    await page.getByRole("button", { name: "Dừng và gửi bản ghi" }).click();
    await page.getByText("Kề cần biết bác muốn đi lúc mấy giờ.").waitFor();

    controls.setTranscriptMode("protected");
    await page.getByRole("button", { name: "Thu âm lần nữa" }).click();
    await page.waitForTimeout(250);
    await page.getByRole("button", { name: "Dừng và gửi bản ghi" }).click();
    await page.getByText("Kề cần bác xác nhận điều đã nghe").waitFor();
    await page.getByRole("button", { name: "Không đúng, thu lại" }).click();

    controls.setTranscriptMode("unavailable");
    await page.waitForTimeout(250);
    await page.getByRole("button", { name: "Dừng và gửi bản ghi" }).click();
    await page.getByText(/Voice unavailable/).waitFor();
    assert.equal(await page.locator(".composer-input").isEnabled(), true);

    await page.getByRole("checkbox", { name: "Đọc câu trả lời" }).check();
    await page.locator(".composer-input").fill("Khoảng chín giờ sáng.");
    await page.getByRole("button", { name: "Gửi" }).click();
    await page.getByText("Kề cần biết bác muốn đi lúc mấy giờ.").last().waitFor();
    await page.getByText(/TTS chưa sẵn sàng/).waitFor();
    await context.close();

    const deniedContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await deniedContext.addInitScript(() => {
        Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
    });
    const deniedPage = await deniedContext.newPage();
    await mockDemo(deniedPage, { consent: true });
    await deniedPage.goto(`${baseURL}/demo`, { waitUntil: "networkidle" });
    await deniedPage.getByRole("button", { name: "Dùng microphone" }).click();
    await deniedPage.getByText(/Quyền microphone đã bị từ chối/).waitFor();
    assert.equal(await deniedPage.locator(".composer-input").isEnabled(), true);
    await deniedContext.close();

    const unsupportedContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await unsupportedContext.addInitScript(() => { Object.defineProperty(window, "AudioContext", { value: undefined }); });
    const unsupportedPage = await unsupportedContext.newPage();
    await mockDemo(unsupportedPage, { consent: true });
    await unsupportedPage.goto(`${baseURL}/demo`, { waitUntil: "networkidle" });
    await unsupportedPage.getByRole("button", { name: "Dùng microphone" }).click();
    await unsupportedPage.getByText(/không hỗ trợ thu âm phù hợp/).waitFor();
    assert.equal(await unsupportedPage.locator(".composer-input").isEnabled(), true);
    await unsupportedContext.close();
} finally {
    await browser.close();
}

console.log("PASS  voice allowed, denied, protected, degraded, TTS, text, sample, and mobile fallback smoke checks");
