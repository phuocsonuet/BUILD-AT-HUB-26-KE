import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { scopeDb, getScopedDb } from "../src/scopedDb.js";

test("scoped DB forces household on representative read/write/delete operations", async () => {
    const calls: Array<{ op: string; args: any[] }> = [];
    const collection = new Proxy({}, {
        get: (_target, op: string) => (...args: any[]) => {
            calls.push({ op, args });
            return op === "find" ? { toArray: async () => [] } : Promise.resolve({ matchedCount: 1 });
        },
    });
    const raw = { collection: () => collection } as any;
    const db: any = scopeDb(raw, "household-a");
    await db.collection("items").find({ household_id: "household-b", name: "x" }).toArray();
    await db.collection("items").insertOne({ household_id: "household-b", name: "new" });
    await db.collection("items").updateOne({ household_id: "household-b", name: "x" }, { $set: { value: 2 } });
    await db.collection("items").deleteOne({ household_id: "household-b", name: "x" });
    for (const call of calls) {
        if (call.op === "insertOne") assert.equal(call.args[0].household_id, "household-a");
        else assert.equal(call.args[0].household_id, "household-a");
    }
    assert.equal(calls.find((c) => c.op === "updateOne")!.args[1].$set.household_id, "household-a");
});

test("tool DB access fails without trusted request context", async () => {
    await assert.rejects(() => getScopedDb(), /trusted household context/i);
});

test("mechanical audit forbids raw DB imports in tool modules", () => {
    const toolsDir = join(process.cwd(), "src", "tools");
    for (const file of readdirSync(toolsDir).filter((name) => name.endsWith(".ts"))) {
        const source = readFileSync(join(toolsDir, file), "utf8");
        assert.doesNotMatch(source, /from\s+["']\.\.\/db\.js["']/, `${file} bypasses household scoping`);
    }
});
