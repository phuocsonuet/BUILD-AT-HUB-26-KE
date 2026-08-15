import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const validator = resolve(root, "scripts", "validate-evidence.mjs");

const normal = execFileSync(process.execPath, [validator], { cwd: root, encoding: "utf8" });
assert.match(normal, /PASS\s+evidence registry \(normal mode;/, "normal mode must accept the truthful current registry");

const strict = spawnSync(process.execPath, [validator, "--strict"], { cwd: root, encoding: "utf8" });
assert.equal(strict.status, 1, "strict mode must stop submission while claims remain unverified or planned");
assert.match(strict.stderr, /is unverified/, "strict output must identify unverified claims");
assert.match(strict.stderr, /is planned/, "strict output must identify planned claims");

// A third assertion used to require "unresolved submission placeholder" here.
// TASK-006 deleted the round-one submission package it depended on, so the
// validator's SUBMISSION_DOCUMENTS list is empty and nothing can trigger it.
// The guard itself is still wired in validate-evidence.mjs. Restore this
// assertion when the Phase 5 judge pack repopulates that list.

console.log("PASS  evidence registry normal and strict gates");
