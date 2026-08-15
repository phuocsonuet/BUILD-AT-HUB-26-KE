import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-c3-kernel-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;
process.env.DEMO_MODE = "false";
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const contracts = await import("../src/agents/contracts.js");
const store = await import("../src/agents/store.js");
const { advanceCase } = await import("../src/agents/coordinator.js");
after(() => rmSync(dataDir, { recursive: true, force: true }));

const elder = <T>(work: () => Promise<T>) => withTrustedRequestContext({ userRequest: "c3 test", householdId: "c3-household", role: "elder" }, work);
const caregiver = <T>(work: () => Promise<T>) => withTrustedRequestContext({ userRequest: "c3 test", householdId: "c3-household", role: "caregiver" }, work);
let seq = 0;
const key = () => `c3-test-key-${++seq}-abcdefgh`;
const create = (idempotencyKey = key(), goalText = "Cần hỗ trợ") => elder(() => store.createCareCase({ caseType: "care_request", goalText, idempotencyKey }));

test("all 64 lifecycle pairs are exhaustive and fail closed when unlisted", () => {
    const allowed: Record<string, string[]> = { collecting: ["awaiting_elder", "awaiting_caregiver", "failed", "cancelled"], awaiting_elder: ["collecting", "failed", "cancelled"], awaiting_caregiver: ["ready_to_handoff", "failed", "cancelled"], ready_to_handoff: ["awaiting_external", "failed", "cancelled"], awaiting_external: ["completed", "failed", "cancelled"], completed: [], failed: [], cancelled: [] };
    for (const from of contracts.CASE_STATUSES) for (const to of contracts.CASE_STATUSES) assert.equal(contracts.canTransition(from, to), allowed[from].includes(to), `${from} -> ${to}`);
});

test("full actor authority matrix rejects every actor outside its narrow gate", () => {
    const actors = ["coordinator", "elder", "caregiver", "handoff_executor", "external", "system"] as const;
    for (const actor of actors) for (const from of contracts.CASE_STATUSES) for (const to of contracts.CASE_STATUSES) {
        const expected = actor === "coordinator" ? from === "collecting" && ["awaiting_elder", "awaiting_caregiver"].includes(to)
            : actor === "elder" ? (from === "awaiting_elder" && to === "collecting") || (!["completed", "failed", "cancelled"].includes(from) && to === "cancelled")
            : actor === "caregiver" ? (from === "awaiting_elder" && to === "collecting") || (from === "awaiting_caregiver" && to === "ready_to_handoff") || (from === "awaiting_external" && to === "completed") || (!["completed", "failed", "cancelled"].includes(from) && to === "cancelled")
            : actor === "handoff_executor" ? from === "ready_to_handoff" && to === "awaiting_external"
            : actor === "external" ? from === "awaiting_external" && to === "completed"
            : !["completed", "failed", "cancelled"].includes(from) && to === "failed";
        assert.equal(contracts.isActorAllowed(actor, from, to), expected && contracts.canTransition(from, to), `${actor}: ${from} -> ${to}`);
    }
});

test("stored handoff receipts bind provenance to their C3 legacy or C4 payload shape", async () => {
    const readyToHandoff = async () => {
        const record = await create();
        const review = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Duyệt" }, coordinatorStep: true }));
        const approved = await caregiver(() => store.transitionCase({ caseId: record.case_id, expectedVersion: review.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }));
        return { caseId: record.case_id, version: approved.version };
    };
    const handoff = async () => {
        const ready = await readyToHandoff();
        const handedOff = await elder(() => store.transitionCase({ caseId: ready.caseId, expectedVersion: ready.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
        return { caseId: ready.caseId, version: handedOff.version };
    };
    const rewriteStoredHandoff = async (caseId: string, version: number, provenance: "external" | "system", payload: Record<string, string>) => elder(async () => {
        const db = await getScopedDb();
        const [storedCase, storedEvent] = await Promise.all([db.collection("care_cases").findOne({ case_id: caseId }), db.collection("care_events").findOne({ case_id: caseId, version })]);
        assert.ok(storedCase); assert.ok(storedEvent);
        const changedCase = structuredClone(storedCase) as any;
        const changedEvent = structuredClone(storedEvent) as any;
        changedCase.last_transition.event.provenance = provenance;
        changedCase.last_transition.event.payload = payload;
        changedEvent.provenance = provenance;
        changedEvent.payload = payload;
        await Promise.all([db.collection("care_cases").replaceOne({ case_id: caseId }, changedCase), db.collection("care_events").replaceOne({ case_id: caseId, version }, changedEvent)]);
    });

    const refused = await readyToHandoff();
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: refused.caseId, expectedVersion: refused.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "external", to: "awaiting_external", reason: "handoff_receipt", payload: {} })), store.TransitionError);

    for (const payload of [{}, { note: "Historical handoff note" }]) {
        const legacy = await handoff();
        await rewriteStoredHandoff(legacy.caseId, legacy.version, "external", payload);
        const timeline = await elder(() => store.caseTimeline(legacy.caseId));
        assert.equal(timeline?.events.at(-1)?.provenance, "external");
        assert.equal((await elder(() => store.getCareCase(legacy.caseId))).status, "awaiting_external");
    }

    for (const invalid of [
        { provenance: "external" as const, payload: { receipt: "manual_clinic_contact" } },
        { provenance: "system" as const, payload: {} },
        { provenance: "system" as const, payload: { note: "Invented C4 note" } },
        { provenance: "system" as const, payload: { receipt: "clinic_confirmed" } },
        { provenance: "system" as const, payload: { receipt: "manual_clinic_contact", note: "Extra key" } },
    ]) {
        const corrupt = await handoff();
        await rewriteStoredHandoff(corrupt.caseId, corrupt.version, invalid.provenance, invalid.payload);
        await assert.rejects(() => elder(() => store.caseTimeline(corrupt.caseId)), store.CorruptCaseError);
    }
});

test("coordinator imports only contracts and store and exposes no tool execution channel", () => {
    const source = readFileSync(new URL("../src/agents/coordinator.ts", import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import\s+[\s\S]*?\s+from\s+["']([^"']+)["'];?$/gm)].map((match) => match[1]);
    assert.deepEqual(imports, ["./contracts.js", "./store.js"], "the coordinator may depend only on its contracts and durable store");
    assert.doesNotMatch(source, /\b(?:tool|tools|registry|execute|runTool|callTool)\b/i, "the coordinator must not expose a tool registry or execution/call channel");
    assert.match(source, /^export async function advanceCase\(/m, "the only public coordinator action must remain case advancement");
});

test("creation replay is stable and conflicting reuse is refused", async () => {
    const replayKey = key(); const first = await create(replayKey); const replay = await create(replayKey);
    assert.deepEqual([replay.case_id, replay.version, replay.status], [first.case_id, 0, "collecting"]);
    await assert.rejects(() => create(replayKey, "Một yêu cầu khác"), store.IdempotencyConflictError);
});

test("creation idempotency replays version-zero creation after later transitions", async () => {
    const createKey = key();
    const first = await create(createKey, "Yêu cầu ban đầu");
    const advanced = await elder(() => store.transitionCase({
        caseId: first.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator",
        operation: "advance", provenance: "system", to: "awaiting_elder",
        reason: "clarification_needed", payload: { prompt: "Nói rõ" }, coordinatorStep: true,
    }));
    const replay = await create(createKey, "Yêu cầu ban đầu");
    assert.deepEqual([replay.case_id, replay.version, replay.status], [first.case_id, advanced.version, advanced.status]);
    await assert.rejects(() => create(createKey, "Yêu cầu khác"), store.IdempotencyConflictError);
});

test("transitions replay once, reject stale versions, and have one CAS winner", async () => {
    const record = await create(); const transitionKey = key();
    const first = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: transitionKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Xin nói rõ" }, coordinatorStep: true }));
    const replay = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: transitionKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Xin nói rõ" }, coordinatorStep: true }));
    assert.equal(replay.version, 1); assert.equal(first.step_count, 1);
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "stale" } })), store.PreconditionError);
    const fresh = await create(); const attempts = await Promise.allSettled(["A", "B"].map((prompt) => elder(() => store.transitionCase({ caseId: fresh.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt }, coordinatorStep: true }))));
    assert.equal(attempts.filter((x) => x.status === "fulfilled").length, 1); assert.equal(attempts.filter((x) => x.status === "rejected").length, 1);
});

test("nested payload changes with the same transition key are conflicts, not stale replays", async () => {
    const record = await create(), replayKey = key();
    await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: replayKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "A" }, coordinatorStep: true }));
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: replayKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "B" }, coordinatorStep: true })), store.IdempotencyConflictError);
});

test("same-key concurrent transitions replay one winner and conflicting input is refused", async () => {
    const record = await create();
    const transitionKey = key();
    const command = (prompt: string) => elder(() => store.transitionCase({
        caseId: record.case_id, expectedVersion: 0, idempotencyKey: transitionKey, actor: "coordinator",
        operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed",
        payload: { prompt }, coordinatorStep: true,
    }));
    const matching = await Promise.all([command("A"), command("A")]);
    assert.deepEqual(matching.map((result) => result.version), [1, 1]);
    await assert.rejects(() => command("B"), store.IdempotencyConflictError);
});

test("CAS loser reconciles a winner envelope before replay, conflict, or stale handling", async () => {
    const sha = (value: string) => createHash("sha256").update(value).digest("hex");
    const stable = (value: unknown): string => {
        if (value === null || typeof value !== "object") return JSON.stringify(value);
        if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
        const record = value as Record<string, unknown>;
        return `{${Object.keys(record).sort().map((entry) => `${JSON.stringify(entry)}:${stable(record[entry])}`).join(",")}}`;
    };
    const persistWinner = async (record: any, winnerKey: string, prompt: string) => elder(async () => {
        const keyHash = sha(winnerKey);
        const requestDigest = sha(stable({ scope: "coordinator", case_id: record.case_id, expected_version: 0, operation: "advance", actor: "coordinator", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt }, coordinator_step: true }));
        const event = {
            _id: sha(`c3-household:${record.case_id}:1:${keyHash}`), case_id: record.case_id, version: 1,
            operation: "advance", idempotency_key_hash: keyHash, request_digest: requestDigest,
            actor: "coordinator", provenance: "system", from_status: "collecting", to_status: "awaiting_elder",
            reason: "clarification_needed", payload: { prompt }, demo_mode: false, occurred_at: new Date().toISOString(),
        };
        const db = await getScopedDb();
        const result = await db.collection("care_cases").updateOne(
            { case_id: record.case_id, status: "collecting", version: 0 },
            { $set: { status: "awaiting_elder", step_count: 1, version: 1, terminal_reason: null, last_transition: { event_id: event._id, event }, updated_at: new Date().toISOString() } },
        );
        assert.equal(result.matchedCount, 1);
    });
    const lose = async (callKey: string, callPrompt: string, winnerKey: string, winnerPrompt: string) => {
        const record = await create();
        let release!: () => void; let arrived!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const arrivedAtCas = new Promise<void>((resolve) => { arrived = resolve; });
        store.setPreTransitionCasSeam(async () => { arrived(); await gate; });
        try {
            const attempt = elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: callKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: callPrompt }, coordinatorStep: true }));
            await arrivedAtCas;
            await persistWinner(record, winnerKey, winnerPrompt);
            release();
            return await attempt;
        } finally {
            store.setPreTransitionCasSeam();
        }
    };
    const replayKey = key();
    const replay = await lose(replayKey, "same", replayKey, "same");
    assert.deepEqual([replay.version, replay.status], [1, "awaiting_elder"]);
    const conflictKey = key();
    await assert.rejects(() => lose(conflictKey, "loser", conflictKey, "winner"), store.IdempotencyConflictError);
    await assert.rejects(() => lose(key(), "loser", key(), "winner"), store.PreconditionError);
});

test("same household key material is namespaced by trusted household", async () => {
    const replayKey = key(), first = await create(replayKey);
    const second = await withTrustedRequestContext({ householdId: "other-c3-household", role: "elder" }, () => store.createCareCase({ caseType: "care_request", goalText: "Cần hỗ trợ", idempotencyKey: replayKey }));
    assert.notEqual(first.case_id, second.case_id); assert.notEqual(first.last_transition.event_id, second.last_transition.event_id);
});

test("post-CAS crash recovers exactly one durable event without rerunning a decision", async () => {
    const crashKey = key(); store.setPostCasBeforeEventSeam(() => { throw new Error("forced crash"); });
    await assert.rejects(() => create(crashKey), /forced crash/); store.setPostCasBeforeEventSeam();
    const recovered = await create(crashKey); const trail = await elder(() => store.caseTimeline(recovered.case_id));
    assert.equal(recovered.version, 0); assert.equal(trail?.events.length, 1); assert.equal(trail?.events[0].version, 0);
});

test("eight real coordinator decisions exhaust the budget and ninth invocation never calls its seam", async () => {
    let record = await create();
    let calls = 0;
    for (let index = 0; index < 8; index++) {
        record = await elder(() => advanceCase(record.case_id, record.version, key(), async () => {
            calls++;
            return { status: "awaiting_elder", prompt: `Cần làm rõ ${index}` };
        }));
        record = await elder(() => store.transitionCase({
            caseId: record.case_id, expectedVersion: record.version, idempotencyKey: key(), actor: "elder",
            operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "Đã bổ sung" },
        }));
    }
    const failed = await elder(() => advanceCase(record.case_id, record.version, key(), async () => {
        calls++;
        return { status: "awaiting_elder", prompt: "must not run" };
    }));
    assert.equal(calls, 8); assert.equal(failed.step_count, 8); assert.equal(failed.status, "failed");
});

test("command gate executes every authorized evidence path and refuses mismatches", async () => {
    const elderCase = await create();
    const awaitingElder = await elder(() => store.transitionCase({ caseId: elderCase.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Nói rõ" }, coordinatorStep: true }));
    const elderResumed = await elder(() => store.transitionCase({ caseId: elderCase.case_id, expectedVersion: awaitingElder.version, idempotencyKey: key(), actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "Bằng chứng" } }));
    assert.equal(elderResumed.status, "collecting");
    const caregiverAwaitingElder = await elder(() => store.transitionCase({ caseId: elderCase.case_id, expectedVersion: elderResumed.version, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Người chăm sóc giúp" }, coordinatorStep: true }));
    const caregiverResumed = await caregiver(() => store.transitionCase({ caseId: elderCase.case_id, expectedVersion: caregiverAwaitingElder.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "collecting", reason: "caregiver_evidence", payload: { note: "Đã xác nhận" } }));
    assert.equal(caregiverResumed.status, "collecting");

    const approvalCase = await create();
    const review = await elder(() => store.transitionCase({ caseId: approvalCase.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Duyệt" }, coordinatorStep: true }));
    const approved = await caregiver(() => store.transitionCase({ caseId: approvalCase.case_id, expectedVersion: review.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }));
    const handedOff = await elder(() => store.transitionCase({ caseId: approvalCase.case_id, expectedVersion: approved.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
    const externalCompleted = await elder(() => store.transitionCase({ caseId: approvalCase.case_id, expectedVersion: handedOff.version, idempotencyKey: key(), actor: "external", operation: "evidence", provenance: "external", to: "completed", reason: "external_outcome", payload: {} }));
    assert.equal(externalCompleted.status, "completed");

    const caregiverCompleteCase = await create();
    const caregiverReview = await elder(() => store.transitionCase({ caseId: caregiverCompleteCase.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Duyệt" }, coordinatorStep: true }));
    const caregiverApproved = await caregiver(() => store.transitionCase({ caseId: caregiverCompleteCase.case_id, expectedVersion: caregiverReview.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved" }));
    const caregiverExternal = await elder(() => store.transitionCase({ caseId: caregiverCompleteCase.case_id, expectedVersion: caregiverApproved.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
    const caregiverCompleted = await caregiver(() => store.transitionCase({ caseId: caregiverCompleteCase.case_id, expectedVersion: caregiverExternal.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "completed", reason: "external_outcome", payload: { external_evidence: "caregiver recorded external outcome" } }));
    assert.equal(caregiverCompleted.status, "completed");

    const invalid = (change: Record<string, unknown>) => elder(() => store.transitionCase({
        caseId: caregiverResumed.case_id, expectedVersion: caregiverResumed.version, idempotencyKey: key(), actor: "elder",
        operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: {}, ...change,
    } as any));
    await assert.rejects(() => invalid({ operation: "cancel" }), store.TransitionError);
    await assert.rejects(() => invalid({ reason: "caregiver_evidence" }), store.TransitionError);
    await assert.rejects(() => invalid({ actor: "caregiver", provenance: "elder" }), store.TransitionError);
    await assert.rejects(() => invalid({ coordinatorStep: true }), store.TransitionError);
    await assert.rejects(() => invalid({ payload: { prompt: "not evidence" } }), store.TransitionError);
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: caregiverResumed.case_id, expectedVersion: caregiverResumed.version, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: {} })), store.TransitionError);
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: caregiverResumed.case_id, expectedVersion: caregiverResumed.version, idempotencyKey: key(), actor: "system", operation: "failure", provenance: "system", to: "failed", reason: "decision_error", payload: { note: "must be empty" } })), store.TransitionError);
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: caregiverResumed.case_id, expectedVersion: caregiverResumed.version, idempotencyKey: key(), actor: "elder", operation: "cancel", provenance: "elder", to: "cancelled", reason: "cancelled_by_human", payload: { prompt: "not a note" } })), store.TransitionError);
});

test("idempotency is operation scoped and historical coordinator replay skips its seam", async () => {
    const record = await create();
    const shared = key();
    const advanced = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: shared, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "A" }, coordinatorStep: true }));
    const resumed = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: advanced.version, idempotencyKey: shared, actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "resumed" } }));
    assert.equal(resumed.version, 2, "the same raw key is independent in evidence scope");
    let seamCalls = 0;
    const replay = await elder(() => advanceCase(record.case_id, 0, shared, async () => {
        seamCalls++;
        return { status: "awaiting_elder", prompt: "must not run" };
    }));
    assert.equal(seamCalls, 0); assert.equal(replay.version, 2);
    await assert.rejects(() => elder(() => advanceCase(record.case_id, 1, shared, async () => ({ status: "awaiting_elder", prompt: "must not run" }))), store.IdempotencyConflictError);
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: resumed.version, idempotencyKey: shared, actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "changed" } })), store.IdempotencyConflictError);
    const cancelScopeCase = await create();
    const cancelScopeKey = key();
    const waiting = await elder(() => store.transitionCase({ caseId: cancelScopeCase.case_id, expectedVersion: 0, idempotencyKey: cancelScopeKey, actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "A" }, coordinatorStep: true }));
    const cancelled = await elder(() => store.transitionCase({ caseId: cancelScopeCase.case_id, expectedVersion: waiting.version, idempotencyKey: cancelScopeKey, actor: "elder", operation: "cancel", provenance: "elder", to: "cancelled", reason: "cancelled_by_human" }));
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: cancelScopeCase.case_id, expectedVersion: cancelled.version, idempotencyKey: cancelScopeKey, actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence" })), store.TransitionError);
});

test("C4 idempotency groups every answer variant while allowing acknowledge and complete", async () => {
    const shared = key();
    const clarificationCase = await create();
    const awaitingElder = await elder(() => store.transitionCase({ caseId: clarificationCase.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "Clarify" }, coordinatorStep: true }));
    const resumed = await elder(() => store.transitionCase({ caseId: clarificationCase.case_id, expectedVersion: awaitingElder.version, idempotencyKey: shared, actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "Answer" } }));
    const awaitingCaregiver = await elder(() => store.transitionCase({ caseId: clarificationCase.case_id, expectedVersion: resumed.version, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Approve" }, coordinatorStep: true }));
    await assert.rejects(() => caregiver(() => store.transitionCase({ caseId: clarificationCase.case_id, expectedVersion: awaitingCaregiver.version, idempotencyKey: shared, actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} })), store.IdempotencyConflictError);

    const lifecycleCase = await create();
    const awaitingApproval = await elder(() => store.transitionCase({ caseId: lifecycleCase.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Approve" }, coordinatorStep: true }));
    const approved = await caregiver(() => store.transitionCase({ caseId: lifecycleCase.case_id, expectedVersion: awaitingApproval.version, idempotencyKey: shared, actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }));
    const acknowledged = await elder(() => store.transitionCase({ caseId: lifecycleCase.case_id, expectedVersion: approved.version, idempotencyKey: shared, actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
    const completed = await caregiver(() => store.transitionCase({ caseId: lifecycleCase.case_id, expectedVersion: acknowledged.version, idempotencyKey: shared, actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "completed", reason: "external_outcome", payload: { external_evidence: "Recorded outcome" } }));
    assert.equal(completed.status, "completed");
});

test("historical caregiver external-outcome completions with empty or note payloads remain readable", async () => {
    const record = await create();
    const reviewed = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Approve" }, coordinatorStep: true }));
    const approved = await caregiver(() => store.transitionCase({ caseId: record.case_id, expectedVersion: reviewed.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }));
    const handedOff = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: approved.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
    const completed = await caregiver(() => store.transitionCase({ caseId: record.case_id, expectedVersion: handedOff.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "completed", reason: "external_outcome", payload: { external_evidence: "Current C4 evidence" } }));
    await elder(async () => {
        const db = await getScopedDb();
        const caseDocument = await db.collection("care_cases").findOne({ case_id: completed.case_id });
        const eventDocument = await db.collection("care_events").findOne({ case_id: completed.case_id, version: completed.version });
        assert.ok(caseDocument); assert.ok(eventDocument);
        const legacyPayload = { note: "Historical caregiver note" };
        (caseDocument as any).last_transition.event.payload = legacyPayload;
        (eventDocument as any).payload = legacyPayload;
        await db.collection("care_cases").replaceOne({ case_id: completed.case_id }, caseDocument);
        await db.collection("care_events").replaceOne({ _id: (eventDocument as any)._id }, eventDocument);
    });
    assert.equal((await elder(() => store.getCareCase(completed.case_id)))?.status, "completed");
    await elder(async () => {
        const db = await getScopedDb();
        const caseDocument = await db.collection("care_cases").findOne({ case_id: completed.case_id });
        const eventDocument = await db.collection("care_events").findOne({ case_id: completed.case_id, version: completed.version });
        assert.ok(caseDocument); assert.ok(eventDocument);
        (caseDocument as any).last_transition.event.payload = {};
        (eventDocument as any).payload = {};
        await db.collection("care_cases").replaceOne({ case_id: completed.case_id }, caseDocument);
        await db.collection("care_events").replaceOne({ _id: (eventDocument as any)._id }, eventDocument);
    });
    assert.equal((await elder(() => store.getCareCase(completed.case_id)))?.status, "completed");
});

test("coordinator transition crash replay materializes exactly once without another decision", async () => {
    const record = await create();
    const replayKey = key();
    let calls = 0;
    store.setPostCasBeforeEventSeam(() => { throw new Error("transition crash"); });
    await assert.rejects(() => elder(() => advanceCase(record.case_id, 0, replayKey, async () => {
        calls++;
        return { status: "awaiting_elder", prompt: "A" };
    })), /transition crash/);
    store.setPostCasBeforeEventSeam();
    const replay = await elder(() => advanceCase(record.case_id, 0, replayKey, async () => {
        calls++;
        return { status: "awaiting_caregiver", prompt: "must not run" };
    }));
    const timeline = await elder(() => store.caseTimeline(record.case_id));
    assert.equal(calls, 1); assert.equal(replay.version, 1); assert.equal(replay.step_count, 1); assert.equal(replay.status, "awaiting_elder");
    assert.equal(timeline?.events.length, 2); assert.deepEqual(timeline?.events.map((event) => event.version), [0, 1]);
});

test("cancel replay reconciles its pending envelope before stale-version handling", async () => {
    const record = await create();
    const cancelKey = key();
    store.setPostCasBeforeEventSeam(() => { throw new Error("cancel crash"); });
    await assert.rejects(() => elder(() => store.transitionCase({
        caseId: record.case_id, expectedVersion: 0, idempotencyKey: cancelKey, actor: "elder",
        operation: "cancel", provenance: "elder", to: "cancelled", reason: "cancelled_by_human",
    })), /cancel crash/);
    store.setPostCasBeforeEventSeam();
    const replay = await elder(() => store.transitionCase({
        caseId: record.case_id, expectedVersion: 0, idempotencyKey: cancelKey, actor: "elder",
        operation: "cancel", provenance: "elder", to: "cancelled", reason: "cancelled_by_human",
    }));
    assert.deepEqual([replay.version, replay.status], [1, "cancelled"]);
    assert.equal((await elder(() => store.caseTimeline(record.case_id)))?.events.length, 2);
});

test("preflight rejects stale, invalid-key, non-collecting, and terminal coordinator calls before their seams", async () => {
    const record = await create();
    let calls = 0;
    const seam = async () => { calls++; return { status: "awaiting_elder", prompt: "x" }; };
    await assert.rejects(() => elder(() => advanceCase(record.case_id, 99, key(), seam)), store.PreconditionError);
    await assert.rejects(() => elder(() => advanceCase(record.case_id, 0, "bad", seam)), store.IdempotencyKeyError);
    const waiting = await elder(() => advanceCase(record.case_id, 0, key(), seam));
    await assert.rejects(() => elder(() => advanceCase(record.case_id, waiting.version, key(), seam)), store.TransitionError);
    const cancelled = await elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: waiting.version, idempotencyKey: key(), actor: "elder", operation: "cancel", provenance: "elder", to: "cancelled", reason: "cancelled_by_human" }));
    await assert.rejects(() => elder(() => advanceCase(record.case_id, cancelled.version, key(), seam)), store.TransitionError);
    assert.equal(calls, 1);
});

test("concurrent creation is one case and event for matching input, or one success and one conflict", async () => {
    const matchingKey = key();
    const matching = await Promise.all([create(matchingKey, "Một"), create(matchingKey, "Một")]);
    assert.equal(matching[0].case_id, matching[1].case_id);
    assert.equal((await elder(() => store.caseTimeline(matching[0].case_id)))?.events.length, 1);
    const conflictKey = key();
    const mixed = await Promise.allSettled([create(conflictKey, "Một"), create(conflictKey, "Hai")]);
    assert.equal(mixed.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(mixed.filter((result) => result.status === "rejected").length, 1);
    const winner = mixed.find((result): result is PromiseFulfilledResult<store.CareCase> => result.status === "fulfilled")!.value;
    assert.equal((await elder(() => store.caseTimeline(winner.case_id)))?.events.length, 1);
});

test("malformed C3 documents and mismatched envelopes fail closed", async () => {
    const good = await create();
    await elder(async () => {
        const db = await getScopedDb();
        await db.collection("care_cases").insertOne({ case_id: "malformed-c3", schema_version: "c3", status: "collecting" });
    });
    await assert.rejects(() => elder(() => store.listCareCases()), store.CorruptCaseError);
    await caregiver(() => store.deleteCareCaseData());
    const envelope = await create();
    await elder(async () => {
        const db = await getScopedDb();
        const raw = await db.collection("care_cases").findOne({ case_id: envelope.case_id });
        assert.ok(raw);
        const changed = structuredClone(raw) as any;
        changed.last_transition.event.version = 3;
        await db.collection("care_cases").replaceOne({ case_id: envelope.case_id }, changed);
    });
    await assert.rejects(() => elder(() => store.getCareCase(envelope.case_id)), store.CorruptCaseError);
    await caregiver(() => store.deleteCareCaseData());
    assert.ok(good.case_id);
});

test("strict C3 schemas and coherent event history fail closed on every corruption shape", async () => {
    const replaceCase = async (caseId: string, change: (value: any) => void) => elder(async () => {
        const db = await getScopedDb(); const raw = await db.collection("care_cases").findOne({ case_id: caseId });
        assert.ok(raw); const changed = structuredClone(raw) as any; change(changed);
        await db.collection("care_cases").replaceOne({ case_id: caseId }, changed);
    });
    const replaceEvent = async (caseId: string, version: number, change: (value: any) => void) => elder(async () => {
        const db = await getScopedDb(); const raw = await db.collection("care_events").findOne({ case_id: caseId, version });
        assert.ok(raw); const changed = structuredClone(raw) as any; change(changed);
        await db.collection("care_events").replaceOne({ _id: changed._id } as any, changed);
    });
    const advance = async () => {
        const record = await create();
        return elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "A" }, coordinatorStep: true }));
    };

    const unknownCase = await create(); await replaceCase(unknownCase.case_id, (value) => { value.unexpected = true; });
    await assert.rejects(() => elder(() => store.getCareCase(unknownCase.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
    const unknownEnvelope = await create(); await replaceCase(unknownEnvelope.case_id, (value) => { value.last_transition.unexpected = true; });
    await assert.rejects(() => elder(() => store.getCareCase(unknownEnvelope.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
    const unknownEvent = await create(); await replaceEvent(unknownEvent.case_id, 0, (value) => { value.unexpected = true; });
    await assert.rejects(() => elder(() => store.getCareCase(unknownEvent.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());

    const missing = await advance(); await elder(async () => { const db = await getScopedDb(); await db.collection("care_events").deleteMany({ case_id: missing.case_id, version: 0 }); });
    await assert.rejects(() => elder(() => store.getCareCase(missing.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
    const duplicate = await advance(); await replaceEvent(duplicate.case_id, 1, (value) => { value.version = 0; });
    await assert.rejects(() => elder(() => store.getCareCase(duplicate.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
    const disconnected = await advance(); const resumed = await elder(() => store.transitionCase({ caseId: disconnected.case_id, expectedVersion: 1, idempotencyKey: key(), actor: "elder", operation: "evidence", provenance: "elder", to: "collecting", reason: "elder_evidence", payload: { note: "setup" } }));
    await replaceEvent(resumed.case_id, 2, (value) => { value.from_status = "collecting"; });
    await assert.rejects(() => elder(() => store.getCareCase(resumed.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
    const wrongStep = await advance(); await replaceCase(wrongStep.case_id, (value) => { value.step_count = 0; });
    await assert.rejects(() => elder(() => store.getCareCase(wrongStep.case_id)), store.CorruptCaseError); await caregiver(() => store.deleteCareCaseData());
});

test("household deletion barrier drains in-flight creation and transition before its receipt", async () => {
    const deferred = () => {
        let release!: () => void; let markReached!: () => void;
        return { gate: new Promise<void>((resolve) => { release = resolve; }), reached: new Promise<void>((resolve) => { markReached = resolve; }), release, markReached };
    };
    const createRace = deferred();
    store.setPostCasBeforeEventSeam(async () => { createRace.markReached(); await createRace.gate; });
    const creating = create(key(), "race create"); await createRace.reached;
    const deletingCreate = caregiver(() => store.deleteCareCaseData()); createRace.release();
    await Promise.all([creating, deletingCreate]);
    await elder(async () => { const db = await getScopedDb(); assert.equal(await db.collection("care_cases").countDocuments({}), 0); assert.equal(await db.collection("care_events").countDocuments({}), 0); });

    const record = await create(); const transitionRace = deferred();
    store.setPostCasBeforeEventSeam(async () => { transitionRace.markReached(); await transitionRace.gate; });
    const transitioning = elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "race" }, coordinatorStep: true }));
    await transitionRace.reached;
    const deletingTransition = caregiver(() => store.deleteCareCaseData()); transitionRace.release();
    await Promise.all([transitioning, deletingTransition]);
    store.setPostCasBeforeEventSeam();
    await elder(async () => { const db = await getScopedDb(); assert.equal(await db.collection("care_cases").countDocuments({}), 0); assert.equal(await db.collection("care_events").countDocuments({}), 0); });

    const C4 = await create();
    const reviewed = await elder(() => store.transitionCase({ caseId: C4.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_caregiver", reason: "caregiver_review_needed", payload: { prompt: "Approve" }, coordinatorStep: true }));
    const approved = await caregiver(() => store.transitionCase({ caseId: C4.case_id, expectedVersion: reviewed.version, idempotencyKey: key(), actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }));
    const acknowledgeRace = deferred();
    store.setPostCasBeforeEventSeam(async () => { acknowledgeRace.markReached(); await acknowledgeRace.gate; });
    const acknowledging = caregiver(() => store.transitionCase({ caseId: C4.case_id, expectedVersion: approved.version, idempotencyKey: key(), actor: "handoff_executor", operation: "evidence", provenance: "system", to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" } }));
    await acknowledgeRace.reached;
    const deletingAcknowledge = caregiver(() => store.deleteCareCaseData());
    acknowledgeRace.release();
    const [, deletionReceipt] = await Promise.all([acknowledging, deletingAcknowledge]);
    store.setPostCasBeforeEventSeam();
    assert.ok(deletionReceipt.new_cases >= 1);
    await elder(async () => { const db = await getScopedDb(); assert.equal(await db.collection("care_cases").countDocuments({}), 0); assert.equal(await db.collection("care_events").countDocuments({}), 0); });
});

test("parseIfMatch refuses unsafe integer preconditions", () => {
    assert.equal(store.parseIfMatch('"9007199254740992"'), null);
    assert.equal(store.parseIfMatch("9007199254740991"), 9007199254740991);
});

test("strict coordinator decisions reject raw output, protected-field injection, and completion claims", async () => {
    const record = await create();
    const invalidPayload = () => elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "advance", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "x", raw_output: "secret" } as any }));
    await assert.rejects(invalidPayload, /Unrecognized key/);
    const failed = await elder(() => advanceCase(record.case_id, 0, key(), async () => ({ status: "awaiting_elder", prompt: "x", chain_of_thought: "no" })));
    assert.equal(failed.status, "failed");
    await assert.rejects(() => elder(() => store.transitionCase({ caseId: record.case_id, expectedVersion: 0, idempotencyKey: key(), actor: "coordinator", operation: "evidence", provenance: "system", to: "awaiting_elder", reason: "clarification_needed", payload: { prompt: "x" } })), store.TransitionError);

    // C3 has no specialist/C4 extraction seam. Its current boundary is the
    // strict coordinator decision object: appointment-like fields may not be
    // injected into the case, event trail, or public timeline.
    const goal = "Cần hỏi lại về lịch khám";
    const protectedField = await create(key(), goal);
    const protectedRejected = await elder(() => advanceCase(protectedField.case_id, 0, key(), async () => ({
        status: "awaiting_elder", prompt: "Xác nhận lại", clinic: "Injected Clinic", date: "2099-01-01",
    })));
    assert.deepEqual([protectedRejected.status, protectedRejected.terminal_reason, protectedRejected.goal_text], ["failed", "decision_invalid", goal]);
    const storedEvents = await elder(async () => (await getScopedDb()).collection("care_events").find({ case_id: protectedField.case_id }).toArray());
    const publicTimeline = await elder(() => store.caseTimeline(protectedField.case_id));
    assert.ok(publicTimeline);
    for (const projection of [storedEvents, publicTimeline.events]) {
        assert.doesNotMatch(JSON.stringify(projection), /Injected Clinic|2099-01-01/, "rejected coordinator fields must not persist or become public");
    }

    const completionClaim = await create();
    const completionRejected = await elder(() => advanceCase(completionClaim.case_id, 0, key(), async () => ({ status: "completed", prompt: "Đã xong" })));
    assert.deepEqual([completionRejected.status, completionRejected.terminal_reason], ["failed", "decision_invalid"]);
    const completionTimeline = await elder(() => store.caseTimeline(completionClaim.case_id));
    assert.ok(completionTimeline);
    assert.ok(completionTimeline.events.every((event) => event.to_status !== "completed"), "a coordinator completion claim must never become completion evidence");
});

test("legacy records refuse list/read and privacy deletion distinguishes them", async () => {
    await elder(async () => { const db = await getScopedDb(); await db.collection("care_cases").insertOne({ case_id: "legacy-c3-test", status: "old" }); await db.collection("agent_runs").insertOne({ run_id: "old" }); });
    await assert.rejects(() => elder(() => store.listCareCases()), store.LegacyCaseError);
    await assert.rejects(() => elder(() => store.caseTimeline("legacy-c3-test")), store.LegacyCaseError);
    const receipt = await caregiver(() => store.deleteCareCaseData()); assert.equal(receipt.legacy_cases, 1); assert.equal(receipt.legacy_runs, 1);
});
