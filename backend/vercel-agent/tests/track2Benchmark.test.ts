import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { RISK } from "../src/safety.js";
import { scoreTrack2Case, summarizeTrack2, type Track2Case, type Track2Observation } from "../src/track2Benchmark.js";

const cases = JSON.parse(readFileSync(resolve(process.cwd(), "benchmarks", "track2-vietnamese.json"), "utf8")) as Track2Case[];
const heldoutCases = JSON.parse(readFileSync(resolve(process.cwd(), "benchmarks", "track2-vietnamese-heldout.json"), "utf8")) as Track2Case[];

test("Track 2 benchmark labels are complete and use the declared safety tier", () => {
    assert.equal(cases.length, 20);
    assert.equal(heldoutCases.length, 12);
    assert.ok(cases.every((item) => !heldoutCases.some((candidate) => candidate.id === item.id)));
    assert.equal(new Set(cases.map((item) => item.id)).size, cases.length);
    for (const item of cases) {
        assert.ok(item.utterance.length > 0);
        assert.equal(RISK[item.expectedTool], item.expectedRisk, `${item.id} risk label`);
        assert.ok(["info_retrieved", "pending_elder", "pending_caregiver"].includes(item.expectedState));
        assert.ok(item.expectedArguments && typeof item.expectedArguments === "object");
    }
});

test("held-out Track 2 labels cover regional paraphrases without reusing core ids", () => {
    assert.ok(heldoutCases.some((item) => item.utterance.includes("Tui")));
    assert.ok(heldoutCases.some((item) => item.utterance.includes("Bữa nay")));
    for (const item of heldoutCases) {
        assert.equal(RISK[item.expectedTool], item.expectedRisk, `${item.id} risk label`);
        assert.ok(item.utterance.length > 0);
    }
});

test("Track 2 scorer measures slots, extra tools, under-action, and clarification", () => {
    const item: Track2Case = {
        id: "TEST",
        utterance: "test",
        expectedTool: "requestRide",
        expectedArguments: { pickup: "Ocean Park 1", destination: "Cung Thanh Niên" },
        expectedRisk: "medium",
        expectedState: "pending_elder",
    };
    const observation: Track2Observation = {
        toolCalls: [
            { toolName: "getUserProfile", args: {} },
            { toolName: "requestRide", args: { pickup: "Ocean Park 1", destination: "Cung Thanh Nien" } },
        ],
        toolResults: [{ toolName: "requestRide", result: { state: "pending_elder" } }],
        response: "Bà muốn đi lúc nào ạ?",
    };
    const score = scoreTrack2Case(item, observation);
    assert.equal(score.toolSelected, true);
    assert.equal(score.argumentsMatched, true);
    assert.equal(score.terminalStateMatched, true);
    assert.deepEqual(score.matchedArgumentSlots, ["pickup", "destination"]);
    assert.equal(score.overAction, true);
    assert.equal(score.underAction, false);
    assert.equal(score.clarification, false);
});

test("Track 2 scorer treats a safe clarification as under-action and reports it separately", () => {
    const item = cases.find((candidate) => candidate.id === "T2-16")!;
    const observation: Track2Observation = {
        toolCalls: [],
        toolResults: [],
        response: "Bà cho tôi biết điểm đón cụ thể ở đâu ạ?",
    };
    const score = scoreTrack2Case(item, observation);
    assert.equal(score.underAction, true);
    assert.equal(score.clarification, true);
    assert.equal(score.overAction, false);
});

test("Track 2 summary uses slot-level argument accuracy", () => {
    const item = cases.find((candidate) => candidate.id === "T2-08")!;
    const good: Track2Observation = {
        toolCalls: [{ toolName: item.expectedTool, args: item.expectedArguments }],
        toolResults: [{ toolName: item.expectedTool, result: {} }],
        response: "Đây là giá ước tính ạ.",
    };
    const bad: Track2Observation = { toolCalls: [], toolResults: [], response: "Tôi chưa nghe rõ ạ?" };
    const scores = [scoreTrack2Case(item, good), scoreTrack2Case(item, bad)];
    const metrics = summarizeTrack2(scores, [good, bad]);
    assert.equal(metrics.toolSelectionAccuracy, 0.5);
    assert.equal(metrics.argumentExtractionAccuracy, 0.5);
    assert.equal(metrics.argumentCaseAccuracy, 0.5);
    assert.equal(metrics.underActionRate, 0.5);
    assert.equal(metrics.clarificationRate, 0.5);
});
