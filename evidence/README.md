# Evidence registry

This directory is the machine-readable gate for claims made about Kề. It is
deliberately separate from editorial pitch documents: a sentence may be useful
in a draft, but it is not submission-ready until its registry record and
provenance are complete.

Run the gates from the repository root:

```bash
npm run validate:evidence
npm run test:evidence
npm run validate:evidence:strict
```

The normal validator checks schema, cross-references, repository paths, and
SHA-256 fingerprints of the frozen metadata artifacts. It accepts the current
truthful state: one cited external fact is still unverified, the demo is
synthetic, and the pilot is only planned. The strict command is intentionally
expected to fail until every submission claim is verified or an explicitly
synthetic demo claim. It rejects unverified/planned claims and unresolved
placeholder text, including `[ĐIỀN]` fields in the numbered 2026 submission and
compliance documents (`01`–`06`).

## Registry contract

- `claims.json` records the exact statement, claim class, verification status,
  disclosure requirements, datasets, runs, metric definition, and repository
  evidence paths.
- `datasets.json` records data provenance: source and publication dates,
  observation interval, geography, age band/population scope, synthetic/demo
  status, metric definition, numerator/denominator (or explicit `null`), method
  and version, plus an artifact path and SHA-256.
- `runs.json` records a method/version, run timestamp, inputs, metrics,
  limitations, synthetic/demo status, and a frozen artifact hash.
- `artifacts/` contains small, shareable provenance snapshots. It does **not**
  contain participant data or copies of unreviewed external publications.

Supported claim classes are `external_fact`, `observed_pilot`,
`evaluated_outcome`, `synthetic_demo`, and `planned`. Current records must not
invent people, accuracy, clinical outcomes, traction, revenue, bookings,
partners, advisors, or team qualifications.

## Future pilot: from raw data to a promoted claim

Do not put identifiable raw pilot data in this repository. Use approved storage
with access control, consent records, and the approved retention/deletion path.
Before computing an aggregate:

1. Freeze an immutable raw-data export. Record its storage URI or opaque ID,
   byte size, SHA-256, export timestamp, consent/approval version, source and
   observation dates, geography, inclusion/exclusion rules, age band, and
   population scope in a new dataset record. Do not replace a frozen export in
   place.
2. Store a versioned data dictionary and metric plan. Each metric needs an exact
   definition, unit, numerator and denominator when it is a rate, missing-data
   rule, and a statement of whether the data are synthetic/demo. A denominator
   of `null` is allowed only when a denominator does not apply.
3. Run a deterministic aggregation against that frozen input. Add a run record
   with the code/method version, command or immutable container reference, run
   timestamp, input hashes, aggregate artifact hash, metric values, and known
   limitations. Commit only safe aggregate artifacts after privacy review.
4. Register an `observed_pilot` claim only for what was directly observed. It
   must link a non-synthetic dataset with a real observation interval and retain
   its limitations; it is not an efficacy result.
5. Promote to `evaluated_outcome` only after the evaluation question, comparator
   (if any), analysis method, frozen input, recorded run, and aggregate metric
   artifact are all present and reviewed. The validator requires a recorded run
   with metrics for this class. Update `verification_status` to `verified` only
   after that review, then run strict mode.

Never relabel a synthetic fixture as pilot evidence. If a source cannot be
archived and reviewed, retain `unverified` and keep it out of a strict
submission claim set.
