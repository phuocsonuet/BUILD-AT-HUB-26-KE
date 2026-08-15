import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

const dataDir = mkdtempSync(join(tmpdir(), "ke-location-recovery-"));
process.env.XYZ_AGENT_DATA_DIR = dataDir;

const {
    prepareConversationTurn,
    recordTaskToolResults,
    toolsForTaskTurn,
} = await import("../src/conversationTasks.js");
const { currentLocation, savedHomeAddress } = await import("../src/tools/location.js");
const { withTrustedRequestContext } = await import("../src/requestContext.js");
const { getScopedDb } = await import("../src/scopedDb.js");
const { allTools } = await import("../src/tools/index.js");

type Executable = { execute: (args: Record<string, unknown>) => Promise<Record<string, unknown>> };
const neverClassify = async (): Promise<never> => { throw new Error("generic classifier should not run"); };
const turn = <T>(householdId: string, work: () => Promise<T>) => withTrustedRequestContext(
    { householdId, role: "elder" },
    work,
);

after(() => rmSync(dataDir, { recursive: true, force: true }));

test("location adapter distinguishes available, unavailable, and permission denied", () => {
    const available = currentLocation({
        LOCATION_DEMO_STATE: "available",
        LOCATION_DEMO_LATITUDE: "21.0285",
        LOCATION_DEMO_LONGITUDE: "105.8542",
        LOCATION_DEMO_LABEL: "Hồ Gươm",
    });
    assert.deepEqual(available, {
        status: "available",
        latitude: 21.0285,
        longitude: 105.8542,
        accuracyMeters: 50,
        label: "Hồ Gươm",
        source: "demo_adapter",
    });
    assert.equal(currentLocation({}).status, "unavailable");
    assert.equal(currentLocation({ LOCATION_DEMO_STATE: "permission_denied" }).status, "permission_denied");
});

test("saved home is reused for a navigation handoff without claiming success", async () => {
    await turn("location-home", async () => {
        await (await getScopedDb()).collection("user_profile").insertOne({
            address: "Phường Kim Liên, Quận Đống Đa, Hà Nội",
        });
        assert.equal(await savedHomeAddress(), "Phường Kim Liên, Quận Đống Đa, Hà Nội");

        const lost = await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        assert.equal(lost.task?.context.locationStatus, "unavailable");
        assert.match(lost.responseHint ?? "", /không đọc được vị trí điện thoại/i);

        const home = await prepareConversationTurn("Bác muốn về nhà.", neverClassify);
        assert.equal(home.task?.taskId, lost.task?.taskId);
        assert.equal(home.task?.context.destination, "Phường Kim Liên, Quận Đống Đa, Hà Nội");
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, home)), ["prepareNavigation"]);

        const navigation = await (allTools.prepareNavigation as unknown as Executable).execute(
            home.task?.steps[0]?.input as Record<string, unknown>,
        );
        assert.equal(navigation.navigationStarted, false);
        assert.equal(navigation.handoffAvailable, true);
        assert.match(JSON.stringify(navigation), /google\.com\/maps\/dir/i);
        const waiting = await recordTaskToolResults(home.task!.taskId, [{
            toolName: "prepareNavigation",
            result: navigation,
        }]);
        assert.equal(waiting?.status, "waiting_external");
        assert.notEqual(waiting?.status, "completed");
    });
});

test("missing saved home asks for an address instead of inventing one", async () => {
    await turn("location-no-home", async () => {
        assert.equal(await savedHomeAddress(), null);
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        const home = await prepareConversationTurn("Bác muốn về nhà.", neverClassify);

        assert.equal(home.task?.context.homeAddressStatus, "missing");
        assert.equal(home.task?.status, "needs_clarification");
        assert.match(home.task?.clarification ?? "", /chưa có địa chỉ nhà/i);
        assert.deepEqual(toolsForTaskTurn(allTools, home), {});
    });
});

test("an elder who cannot continue may choose or decline a trusted contact", async () => {
    await turn("location-contact", async () => {
        const db = await getScopedDb();
        await db.collection("user_profile").insertOne({ address: "Nhà bác Lan" });
        await db.collection("emergency_contacts").insertOne({
            name: "Trần Minh Anh",
            phone: "+84000000002",
            relation: "Con gái",
            is_primary: true,
        });
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        const home = await prepareConversationTurn("Bác muốn về nhà.", neverClassify);
        const navigation = await (allTools.prepareNavigation as unknown as Executable).execute(
            home.task?.steps[0]?.input as Record<string, unknown>,
        );
        await recordTaskToolResults(home.task!.taskId, [{ toolName: "prepareNavigation", result: navigation }]);

        const stopped = await prepareConversationTurn("Bác không đi được.", neverClassify);
        assert.match(stopped.responseHint ?? "", /Trần Minh Anh/);
        assert.match(stopped.responseHint ?? "", /không tự gọi hay báo vị trí/i);
        assert.equal(stopped.task?.steps[0]?.status, "stale");

        const chosen = await prepareConversationTurn("Gọi cho cô ấy giúp bác.", neverClassify);
        assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, chosen)), ["prepareTrustedContactCall"]);
        const pending = await (allTools.prepareTrustedContactCall as unknown as Executable).execute(
            chosen.task?.steps[chosen.task.currentStep]?.input as Record<string, unknown>,
        );
        assert.equal(pending.state, "pending_elder");
        assert.equal(pending.actions, undefined);
    });

    await turn("location-contact-decline", async () => {
        const db = await getScopedDb();
        await db.collection("emergency_contacts").insertOne({
            name: "Bà Hòa",
            phone: "+84000000003",
            is_primary: true,
        });
        await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
        await prepareConversationTurn("Bác không đi được.", neverClassify);
        const declined = await prepareConversationTurn("Không, bác không cần.", neverClassify);

        assert.equal(declined.task?.context.contactDeclined, "true");
        assert.equal(declined.task?.context.contactOffer, undefined);
        assert.match(declined.responseHint ?? "", /không liên lạc với ai/i);
        assert.equal((await db.collection("pending_actions").find().toArray()).length, 0);
    });
});

test("location sharing requires elder confirmation and remains a manual handoff", async () => {
    const previousState = process.env.LOCATION_DEMO_STATE;
    const previousLabel = process.env.LOCATION_DEMO_LABEL;
    process.env.LOCATION_DEMO_STATE = "available";
    process.env.LOCATION_DEMO_LABEL = "Cổng Bệnh viện Bạch Mai";
    try {
        await turn("location-share", async () => {
            await (await getScopedDb()).collection("emergency_contacts").insertOne({
                name: "Trần Minh Anh",
                phone: "+84000000002",
                is_primary: true,
            });
            await prepareConversationTurn("Kề ơi, bác không biết đang ở đâu.", neverClassify);
            await prepareConversationTurn("Bác không đi được.", neverClassify);
            const share = await prepareConversationTurn("Chia sẻ vị trí cho cô ấy.", neverClassify);
            assert.deepEqual(Object.keys(toolsForTaskTurn(allTools, share)), ["prepareLocationShare"]);

            const pending = await (allTools.prepareLocationShare as unknown as Executable).execute(
                share.task?.steps[share.task.currentStep]?.input as Record<string, unknown>,
            );
            assert.equal(pending.state, "pending_elder");
            assert.equal(pending.result, undefined);

            const confirmed = await (allTools.confirmAction as unknown as Executable).execute({
                actionId: pending.actionId,
            });
            assert.equal(confirmed.state, "completed");
            assert.equal((confirmed.result as Record<string, unknown>).locationShared, false);
            assert.equal((confirmed.result as Record<string, unknown>).sharingIsManual, true);
            assert.match(JSON.stringify(confirmed), /has not shared the location/i);
        });
    } finally {
        if (previousState === undefined) delete process.env.LOCATION_DEMO_STATE;
        else process.env.LOCATION_DEMO_STATE = previousState;
        if (previousLabel === undefined) delete process.env.LOCATION_DEMO_LABEL;
        else process.env.LOCATION_DEMO_LABEL = previousLabel;
    }
});
