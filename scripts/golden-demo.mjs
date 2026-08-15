#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const AGENT = resolve(ROOT, "backend", "vercel-agent");
const SEQUENCE_PATH = resolve(ROOT, "docs", "golden-demo.json");
const REQUIRED_FILES = [
    SEQUENCE_PATH,
    resolve(AGENT, "tests", "demo-regression.test.ts"),
    resolve(AGENT, "src", "appointmentWorkflow.ts"),
    resolve(AGENT, "src", "locationRecovery.ts"),
    resolve(AGENT, "src", "credentialSafety.ts"),
    resolve(AGENT, "src", "providers", "clinicSandbox.ts"),
    resolve(AGENT, "sandbox", "demo-clinic.html"),
    resolve(AGENT, "node_modules", "tsx"),
];
const GOLDEN_TESTS = "A01|A02|B01|C01|C03|C05|D01|D02";

function health() {
    const missing = REQUIRED_FILES.filter((path) => !existsSync(path));
    const nodeMajor = Number(process.versions.node.split(".")[0]);
    const sequence = JSON.parse(readFileSync(SEQUENCE_PATH, "utf8"));
    const caseIds = sequence.cases?.map(({ id }) => id);
    const safe = sequence.mode === "DEMO/SANDBOX"
        && sequence.fictionalDataOnly === true
        && sequence.realTransaction === false
        && sequence.realPayment === false
        && sequence.realMedicalBooking === false
        && JSON.stringify(caseIds) === JSON.stringify(["CASE_1", "CASE_2", "CASE_3", "CASE_4", "CASE_5"]);

    if (nodeMajor < 20 || missing.length || !safe) {
        const detail = [
            nodeMajor < 20 ? `Node ${process.versions.node}; Node 20+ is required` : null,
            missing.length ? `missing: ${missing.map((path) => path.replace(`${ROOT}\\`, "")).join(", ")}` : null,
            !safe ? "docs/golden-demo.json has invalid safety guarantees or case IDs" : null,
        ].filter(Boolean).join("; ");
        throw new Error(detail);
    }

    console.log("GOLDEN_DEMO_HEALTH_OK: 5 cases; fictional isolated data; no network, provider, microphone, browser, or model required");
}

function runPass(pass, total) {
    const result = spawnSync(process.execPath, [
        "--import", "tsx",
        "--import", "./tests/model-profile-test-bootstrap.ts",
        "--test",
        `--test-name-pattern=${GOLDEN_TESTS}`,
        "tests/demo-regression.test.ts",
    ], {
        cwd: AGENT,
        env: { ...process.env, DEMO_MODE: "true", MODEL_PROFILE: "test" },
        encoding: "utf8",
        windowsHide: true,
    });

    if (result.status !== 0) {
        const detail = result.stderr.trim() || result.stdout.trim() || `exit ${result.status}`;
        throw new Error(`pass ${pass}/${total} failed\n${detail}`);
    }
    console.log(`GOLDEN_DEMO_PASS ${pass}/${total}: CASE_1..CASE_5`);
}

try {
    health();
    if (!process.argv.includes("--health")) {
        const passes = 3;
        for (let pass = 1; pass <= passes; pass += 1) runPass(pass, passes);
        console.log("GOLDEN_DEMO_OK: 3/3 deterministic passes; temporary state reset after every pass; nothing real happened");
    }
} catch (error) {
    console.error(`GOLDEN_DEMO_FAIL: ${error.message}. Run \`npm run demo:golden:health\`, then retry.`);
    process.exitCode = 1;
}
