import assert from "node:assert/strict";
import test from "node:test";

import { repairTranscript } from "../src/voiceText.js";

test("auto-applies an allow-listed Vietnamese spelling repair", () => {
    const result = repairTranscript("Sáng nay tôi đã uống thuốc trừ");
    assert.equal(result.status, "auto_applied");
    assert.equal(result.repairedTranscript, "Sáng nay tôi đã uống thuốc chưa");
    assert.equal(result.candidates[0]?.edits[0]?.kind, "spelling");
    assert.equal(result.candidates[0]?.confidence, 0.98);
    assert.deepEqual(result.candidates[0]?.protectedSpanChanges, []);
});

test("repairs a safe diacritic variant with deterministic edit offsets", () => {
    const raw = "Tôi muốn nói toi muon goi cho con gai cho con nghe";
    const result = repairTranscript(raw);
    assert.equal(result.status, "auto_applied");
    const edit = result.candidates[0]?.edits[0];
    assert.ok(edit);
    assert.equal(raw.slice(edit.start, edit.end), "toi muon goi cho con gai");
    assert.equal(edit.replacement, "Tôi muốn gọi cho con gái");
});

test("does not rewrite ordinary speech", () => {
    const raw = "Tôi muốn đi từ nhà đến Cung Thanh Niên";
    const result = repairTranscript(raw);
    assert.equal(result.status, "unchanged");
    assert.equal(result.repairedTranscript, raw);
    assert.deepEqual(result.candidates, []);
});

test("place-name repairs require explicit confirmation", () => {
    const result = repairTranscript("Tôi muốn đi từ osion bắc một đến cung thanh niên");
    assert.equal(result.status, "confirmation_required");
    assert.equal(result.repairedTranscript, "Tôi muốn đi từ Ocean Park 1 đến cung thanh niên");
    assert.equal(result.candidates[0]?.protectedSpanChanges[0]?.kind, "place");
});

test("low-confidence candidates require explicit confirmation", () => {
    const result = repairTranscript("Xin loi toi khong nho");
    assert.equal(result.status, "confirmation_required");
    assert.equal(result.candidates[0]?.confidence, 0.72);
    assert.deepEqual(result.candidates[0]?.protectedSpanChanges, []);
});

test("household medication and dose spans are protected", () => {
    const result = repairTranscript("Tôi đã uống Amlodipine 5mg trừ", {
        medications: ["Amlodipine"],
    });
    // No rule is allowed to silently turn a sentence containing a medication
    // entity into a different action-bearing sentence.
    assert.equal(result.status, "unchanged");
    assert.equal(result.repairedTranscript, "Tôi đã uống Amlodipine 5mg trừ");
});
