import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

type Doc = Record<string, unknown>;

function writeCollection(dir: string, name: string, rows: Doc[]): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${name}.json`), JSON.stringify(rows), "utf8");
}

function readCollection(dir: string, name: string): Doc[] {
    return JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8")) as Doc[];
}

test("seeded caregiver rows are household-scoped and other households survive reseed", () => {
    const dir = mkdtempSync(join(tmpdir(), "ke-seed-scope-"));
    try {
        const other = { _id: "other-1", household_id: "household-b", marker: "preserve" };
        for (const name of ["user_profile", "checkins", "action_log"]) {
            writeCollection(dir, name, [other]);
        }

        const run = spawnSync(process.execPath, ["--import", "tsx", "src/seed.ts"], {
            cwd: process.cwd(),
            env: {
                ...process.env,
                XYZ_AGENT_DATA_DIR: dir,
                HOUSEHOLD_ID: "household-a",
                DEMO_MODE: "true",
            },
            encoding: "utf8",
        });
        assert.equal(run.status, 0, run.stderr || run.stdout);
        const rerun = spawnSync(process.execPath, ["--import", "tsx", "src/seed.ts"], {
            cwd: process.cwd(),
            env: {
                ...process.env,
                XYZ_AGENT_DATA_DIR: dir,
                HOUSEHOLD_ID: "household-a",
                DEMO_MODE: "true",
            },
            encoding: "utf8",
        });
        assert.equal(rerun.status, 0, rerun.stderr || rerun.stdout);

        const profiles = readCollection(dir, "user_profile");
        const checkins = readCollection(dir, "checkins");
        const actions = readCollection(dir, "action_log");
        assert.equal(profiles.filter((row) => row.household_id === "household-a").length, 1);
        assert.equal(checkins.filter((row) => row.household_id === "household-a").length, 1);
        assert.equal(actions.filter((row) => row.household_id === "household-a").length, 3);
        assert.equal(profiles.filter((row) => row.household_id === "household-b").length, 1);
        assert.equal(checkins.filter((row) => row.household_id === "household-b").length, 1);
        assert.equal(actions.filter((row) => row.household_id === "household-b").length, 1);

        for (const name of ["medications", "emergency_contacts", "bill_reminders"]) {
            assert.ok(
                readCollection(dir, name).every((row) => row.household_id === "household-a"),
                `${name} contains an unscoped seeded row`,
            );
        }
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});

test("non-demo seed fails closed without HOUSEHOLD_ID", () => {
    const dir = mkdtempSync(join(tmpdir(), "ke-seed-fail-"));
    try {
        const env = { ...process.env, XYZ_AGENT_DATA_DIR: dir, DEMO_MODE: "false" };
        delete env.HOUSEHOLD_ID;
        const run = spawnSync(process.execPath, ["--import", "tsx", "src/seed.ts"], {
            cwd: process.cwd(),
            env,
            encoding: "utf8",
        });
        assert.notEqual(run.status, 0);
        assert.match(run.stderr, /HOUSEHOLD_ID is required/);
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
