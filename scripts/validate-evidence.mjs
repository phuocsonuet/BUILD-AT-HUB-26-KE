#!/usr/bin/env node

/**
 * Deterministic evidence-registry gate.
 *
 * Normal mode protects the structure and frozen artifacts while allowing the
 * repository to truthfully carry planned and explicitly unverified claims.
 * `--strict` is the submission gate: it rejects those claims until their
 * provenance is complete and reviewed.
 */

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EVIDENCE_DIR = resolve(REPOSITORY_ROOT, "evidence");
const CLAIM_CLASSES = new Set(["external_fact", "observed_pilot", "evaluated_outcome", "synthetic_demo", "planned"]);
const CLAIM_STATUSES = new Set(["verified", "unverified", "synthetic", "planned"]);
const RUN_STATUSES = new Set(["recorded", "planned"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const SHA256 = /^[a-f0-9]{64}$/;
const PLACEHOLDER = /\b(?:tbd|todo|to_be_filled|fill[_ -]?me|unknown)\b|\[\s*fill|\[\s*điền\b[^\]]*\]|\[\.\.\.\]/i;
const SUBMISSION_DOCS_DIR = resolve(REPOSITORY_ROOT, "docs", "competition", "2026");
// Documents the strict gate requires to exist and to be free of placeholders.
//
// Empty since TASK-006: the round-one submission package these named was
// deleted after its July deadline elapsed and its content was migrated into the
// canonical docs. The check itself is kept — repopulate this list when the
// Phase 5 judge pack exists, so its placeholders fail the gate the same way.
const SUBMISSION_DOCUMENTS = [];

function usage() {
    console.log("Usage: node scripts/validate-evidence.mjs [--strict]");
    console.log("  default   validate registry structure, references, and artifact hashes");
    console.log("  --strict  additionally reject planned or unverified claims and placeholders");
}

function readJson(relativePath, errors) {
    const filename = resolve(EVIDENCE_DIR, relativePath);
    try {
        return JSON.parse(readFileSync(filename, "utf8"));
    } catch (error) {
        errors.push(`${relative(EVIDENCE_DIR, filename)}: cannot parse JSON (${error.message})`);
        return null;
    }
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasText(value) {
    return typeof value === "string" && value.trim().length > 0;
}

function validDateOrNull(value) {
    return value === null || (typeof value === "string" && DATE.test(value));
}

function repositoryPath(pathValue) {
    if (!hasText(pathValue)) return null;
    const target = resolve(REPOSITORY_ROOT, pathValue);
    const fromRoot = relative(REPOSITORY_ROOT, target);
    return fromRoot && !fromRoot.startsWith("..") && !fromRoot.includes(":") ? target : null;
}

function checkText(record, field, label, errors, { nullable = false } = {}) {
    if (nullable && record[field] === null) return;
    if (!hasText(record[field])) errors.push(`${label}.${field} must be a non-empty string${nullable ? " or null" : ""}`);
}

function checkMetric(metric, label, errors) {
    if (!isObject(metric)) {
        errors.push(`${label} must be an object`);
        return;
    }
    checkText(metric, "id", label, errors);
    checkText(metric, "definition", label, errors);
    checkText(metric, "unit", label, errors);
    for (const field of ["numerator", "denominator"]) {
        if (!(field in metric)) errors.push(`${label}.${field} must be present (use null when not applicable)`);
    }
}

function checkArtifact(artifact, label, errors) {
    if (!isObject(artifact)) {
        errors.push(`${label}.artifact must be an object with path and SHA-256`);
        return;
    }
    checkText(artifact, "path", `${label}.artifact`, errors);
    checkText(artifact, "sha256", `${label}.artifact`, errors);
    checkText(artifact, "content_type", `${label}.artifact`, errors);
    if (!SHA256.test(artifact.sha256 ?? "")) {
        errors.push(`${label}.artifact.sha256 must be a lowercase SHA-256 digest`);
        return;
    }
    const target = repositoryPath(artifact.path);
    if (!target || !existsSync(target)) {
        errors.push(`${label}.artifact.path must name an existing repository file: ${artifact.path}`);
        return;
    }
    const actual = createHash("sha256").update(readFileSync(target)).digest("hex");
    if (actual !== artifact.sha256) {
        errors.push(`${label}.artifact hash mismatch for ${artifact.path}; expected ${artifact.sha256}, got ${actual}`);
    }
}

function checkProvenance(provenance, label, errors) {
    if (!isObject(provenance)) {
        errors.push(`${label}.provenance must be an object`);
        return;
    }
    const source = provenance.source;
    const observation = provenance.observation;
    const scope = provenance.scope;
    if (!isObject(source)) {
        errors.push(`${label}.provenance.source must be an object`);
    } else {
        checkText(source, "name", `${label}.provenance.source`, errors);
        if (!(source.url === null || hasText(source.url))) errors.push(`${label}.provenance.source.url must be a URL string or null`);
        for (const field of ["source_date", "publication_date"]) {
            if (!(field in source) || !validDateOrNull(source[field])) {
                errors.push(`${label}.provenance.source.${field} must be YYYY-MM-DD or null`);
            }
        }
        checkText(source, "date_note", `${label}.provenance.source`, errors);
    }
    if (!isObject(observation)) {
        errors.push(`${label}.provenance.observation must be an object`);
    } else {
        for (const field of ["start_date", "end_date", "recorded_at"]) {
            if (!(field in observation) || !validDateOrNull(observation[field])) {
                errors.push(`${label}.provenance.observation.${field} must be YYYY-MM-DD or null`);
            }
        }
        checkText(observation, "date_note", `${label}.provenance.observation`, errors);
    }
    if (!isObject(scope)) {
        errors.push(`${label}.provenance.scope must be an object`);
    } else {
        for (const field of ["geography", "age_band", "population_scope"]) checkText(scope, field, `${label}.provenance.scope`, errors);
    }
    if (typeof provenance.synthetic_demo !== "boolean") errors.push(`${label}.provenance.synthetic_demo must be boolean`);
    if (!isObject(provenance.method)) {
        errors.push(`${label}.provenance.method must be an object`);
    } else {
        checkText(provenance.method, "name", `${label}.provenance.method`, errors);
        checkText(provenance.method, "version", `${label}.provenance.method`, errors);
    }
    checkArtifact(provenance.artifact, `${label}.provenance`, errors);
}

function checkNoPlaceholders(value, label, errors) {
    if (typeof value === "string") {
        if (PLACEHOLDER.test(value)) errors.push(`${label} contains an unresolved placeholder: ${JSON.stringify(value)}`);
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((child, index) => checkNoPlaceholders(child, `${label}[${index}]`, errors));
        return;
    }
    if (isObject(value)) Object.entries(value).forEach(([key, child]) => checkNoPlaceholders(child, `${label}.${key}`, errors));
}

function checkSubmissionDocuments(errors) {
    if (!existsSync(SUBMISSION_DOCS_DIR)) return;
    for (const filename of SUBMISSION_DOCUMENTS) {
        const target = resolve(SUBMISSION_DOCS_DIR, filename);
        if (!existsSync(target)) {
            errors.push(`${relative(REPOSITORY_ROOT, target)} is missing from the submission package`);
            continue;
        }
        const contents = readFileSync(target, "utf8");
        if (PLACEHOLDER.test(contents)) {
            errors.push(`${relative(REPOSITORY_ROOT, target)} contains an unresolved submission placeholder`);
        }
    }
}

function validateRegistry({ strict }) {
    const errors = [];
    const claimsDocument = readJson("claims.json", errors);
    const datasetsDocument = readJson("datasets.json", errors);
    const runsDocument = readJson("runs.json", errors);
    if (!claimsDocument || !datasetsDocument || !runsDocument) return errors;

    for (const [name, document, field] of [
        ["claims.json", claimsDocument, "claims"],
        ["datasets.json", datasetsDocument, "datasets"],
        ["runs.json", runsDocument, "runs"],
    ]) {
        if (document.schema_version !== "1.0") errors.push(`${name}.schema_version must be "1.0"`);
        if (!Array.isArray(document[field])) errors.push(`${name}.${field} must be an array`);
    }
    if (errors.length) return errors;

    if (!isObject(claimsDocument.claim_class_definitions)) {
        errors.push("claims.json.claim_class_definitions must be an object");
    } else {
        for (const claimClass of CLAIM_CLASSES) {
            if (!hasText(claimsDocument.claim_class_definitions[claimClass])) {
                errors.push(`claims.json.claim_class_definitions.${claimClass} must describe the claim class`);
            }
        }
    }

    const claims = claimsDocument.claims;
    const datasets = datasetsDocument.datasets;
    const runs = runsDocument.runs;
    const datasetById = new Map();
    const runById = new Map();
    const seenIds = new Set();

    for (const [kind, records, byId] of [["dataset", datasets, datasetById], ["run", runs, runById]]) {
        for (const [index, record] of records.entries()) {
            const label = `${kind}s[${index}]`;
            if (!isObject(record)) {
                errors.push(`${label} must be an object`);
                continue;
            }
            checkText(record, "id", label, errors);
            if (hasText(record.id)) {
                if (seenIds.has(record.id)) errors.push(`duplicate evidence id: ${record.id}`);
                seenIds.add(record.id);
                byId.set(record.id, record);
            }
            if (kind === "dataset") {
                checkText(record, "title", label, errors);
                checkProvenance(record.provenance, label, errors);
                if (!Array.isArray(record.metrics)) {
                    errors.push(`${label}.metrics must be an array`);
                } else {
                    record.metrics.forEach((metric, metricIndex) => checkMetric(metric, `${label}.metrics[${metricIndex}]`, errors));
                }
            } else {
                if (!Array.isArray(record.dataset_ids) || record.dataset_ids.length === 0) errors.push(`${label}.dataset_ids must be a non-empty array`);
                if (!RUN_STATUSES.has(record.status)) errors.push(`${label}.status must be one of ${[...RUN_STATUSES].join(", ")}`);
                if (typeof record.synthetic_demo !== "boolean") errors.push(`${label}.synthetic_demo must be boolean`);
                if (!isObject(record.method)) {
                    errors.push(`${label}.method must be an object`);
                } else {
                    checkText(record.method, "name", `${label}.method`, errors);
                    checkText(record.method, "version", `${label}.method`, errors);
                }
                if (record.status === "recorded" && !(typeof record.run_timestamp === "string" && TIMESTAMP.test(record.run_timestamp))) {
                    errors.push(`${label}.run_timestamp must be an ISO-8601 timestamp when status is recorded`);
                }
                if (!Array.isArray(record.metrics)) errors.push(`${label}.metrics must be an array`);
                else record.metrics.forEach((metric, metricIndex) => checkMetric(metric, `${label}.metrics[${metricIndex}]`, errors));
                if (!Array.isArray(record.limitations) || record.limitations.length === 0) errors.push(`${label}.limitations must be a non-empty array`);
                checkArtifact(record.artifact, label, errors);
            }
        }
    }

    for (const [index, run] of runs.entries()) {
        if (!isObject(run) || !Array.isArray(run.dataset_ids)) continue;
        for (const datasetId of run.dataset_ids) if (!datasetById.has(datasetId)) errors.push(`runs[${index}].dataset_ids references unknown dataset: ${datasetId}`);
        for (const datasetId of run.dataset_ids) {
            const dataset = datasetById.get(datasetId);
            if (dataset && dataset.provenance.synthetic_demo !== run.synthetic_demo) {
                errors.push(`runs[${index}].synthetic_demo must match ${datasetId}.provenance.synthetic_demo`);
            }
        }
    }

    for (const [index, claim] of claims.entries()) {
        const label = `claims[${index}]`;
        if (!isObject(claim)) {
            errors.push(`${label} must be an object`);
            continue;
        }
        checkText(claim, "id", label, errors);
        if (hasText(claim.id)) {
            if (seenIds.has(claim.id)) errors.push(`duplicate evidence id: ${claim.id}`);
            seenIds.add(claim.id);
        }
        if (!CLAIM_CLASSES.has(claim.claim_class)) errors.push(`${label}.claim_class must be one of ${[...CLAIM_CLASSES].join(", ")}`);
        checkText(claim, "statement", label, errors);
        if (!CLAIM_STATUSES.has(claim.verification_status)) errors.push(`${label}.verification_status must be one of ${[...CLAIM_STATUSES].join(", ")}`);
        if (!(claim.unverified_reason === null || hasText(claim.unverified_reason))) errors.push(`${label}.unverified_reason must be a string or null`);
        if (!Array.isArray(claim.dataset_ids) || claim.dataset_ids.length === 0) errors.push(`${label}.dataset_ids must be a non-empty array`);
        if (!Array.isArray(claim.run_ids)) errors.push(`${label}.run_ids must be an array`);
        if (!Array.isArray(claim.evidence_paths) || claim.evidence_paths.length === 0) errors.push(`${label}.evidence_paths must be a non-empty array`);
        for (const evidencePath of claim.evidence_paths ?? []) {
            const target = repositoryPath(evidencePath);
            if (!target || !existsSync(target)) errors.push(`${label}.evidence_paths includes a missing or out-of-repository path: ${evidencePath}`);
        }
        if (!(claim.metric === null || isObject(claim.metric))) errors.push(`${label}.metric must be an object or null`);
        if (isObject(claim.metric)) checkMetric(claim.metric, `${label}.metric`, errors);
        if (!validDateOrNull(claim.claim_date)) errors.push(`${label}.claim_date must be YYYY-MM-DD or null`);
        if (!Array.isArray(claim.required_disclosures) || claim.required_disclosures.length === 0) errors.push(`${label}.required_disclosures must be a non-empty array`);

        const linkedDatasets = (claim.dataset_ids ?? []).map((id) => datasetById.get(id)).filter(Boolean);
        for (const datasetId of claim.dataset_ids ?? []) if (!datasetById.has(datasetId)) errors.push(`${label}.dataset_ids references unknown dataset: ${datasetId}`);
        for (const runId of claim.run_ids ?? []) if (!runById.has(runId)) errors.push(`${label}.run_ids references unknown run: ${runId}`);

        if (claim.claim_class === "synthetic_demo") {
            if (claim.verification_status !== "synthetic") errors.push(`${label} synthetic_demo claims must have verification_status "synthetic"`);
            if (!linkedDatasets.some((dataset) => dataset.provenance?.synthetic_demo === true)) errors.push(`${label} synthetic_demo claims must link a synthetic_demo dataset`);
            if (!claim.required_disclosures?.some((disclosure) => /synthetic|demo/i.test(disclosure))) errors.push(`${label} synthetic_demo claims must disclose that status`);
        }
        if (claim.claim_class === "planned" && claim.verification_status !== "planned") errors.push(`${label} planned claims must have verification_status "planned"`);
        if (claim.claim_class === "observed_pilot") {
            if (!linkedDatasets.some((dataset) => dataset.provenance?.synthetic_demo === false && dataset.provenance?.observation?.start_date && dataset.provenance?.observation?.end_date)) {
                errors.push(`${label} observed_pilot claims need a non-synthetic dataset with an observation interval`);
            }
        }
        if (claim.claim_class === "evaluated_outcome") {
            const linkedRuns = (claim.run_ids ?? []).map((id) => runById.get(id)).filter(Boolean);
            if (!linkedRuns.some((run) => run.status === "recorded" && run.metrics?.length > 0)) {
                errors.push(`${label} evaluated_outcome claims need a recorded run with one or more metrics`);
            }
        }
        if (strict) {
            checkNoPlaceholders(claim, label, errors);
            if (claim.verification_status === "unverified" || claim.verification_status === "planned") {
                errors.push(`${label} is ${claim.verification_status}; strict mode permits only verified claims or explicitly synthetic demo claims`);
            }
        }
    }

    if (strict) {
        checkNoPlaceholders(claimsDocument.claim_class_definitions, "claims.claim_class_definitions", errors);
        for (const [index, dataset] of datasets.entries()) checkNoPlaceholders(dataset, `datasets[${index}]`, errors);
        for (const [index, run] of runs.entries()) checkNoPlaceholders(run, `runs[${index}]`, errors);
        checkSubmissionDocuments(errors);
    }
    return errors.sort();
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
    usage();
    process.exit(0);
}
if (args.some((arg) => arg !== "--strict")) {
    usage();
    process.exit(2);
}

const strict = args.includes("--strict");
const errors = validateRegistry({ strict });
if (errors.length > 0) {
    console.error(`Evidence validation failed (${strict ? "strict" : "normal"} mode):`);
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
} else {
    const claims = JSON.parse(readFileSync(resolve(EVIDENCE_DIR, "claims.json"), "utf8")).claims;
    const counts = claims.reduce((accumulator, claim) => {
        accumulator[claim.verification_status] = (accumulator[claim.verification_status] ?? 0) + 1;
        return accumulator;
    }, {});
    const summary = Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)).map(([status, count]) => `${status}=${count}`).join(", ");
    console.log(`PASS  evidence registry (${strict ? "strict" : "normal"} mode; ${summary})`);
}

export { validateRegistry };
