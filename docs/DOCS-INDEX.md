# Documentation map

**Status:** active C0–C4 navigation map, 2026-08-09. Code and tests outrank
prose; C3 and C4 are accepted locally. C4's post-correction fresh Sol/high review
returned `VERDICT: ship`.

## Current authorities

| Document | Owns |
|---|---|
| `README.md` | Setup and repository entry point. |
| `PRODUCT.md` | Product purpose and boundaries. |
| `docs/ARCHITECTURE.md` | Current C3 topology, lifecycle, storage, and public contract. |
| `docs/SAFETY.md` | C3 authority, bounds, and safety limits. |
| `docs/PRIVACY.md` | C3 data, redaction, and deletion boundary. |
| `docs/IMPLEMENTATION-STATUS.md` | Local implementation state and exact evidence limits. |
| `docs/DEMO.md` / `docs/DEPLOY.md` | Demo and deployment procedures, not live proof. |
| `docs/EVAL-PROTOCOL.md` | Current v1.1 C3 evaluation governance. |
| `docs/RESEARCH.md` | Research records and their stated limits. |
| `docs/agent/MASTER-PLAN.md` | Current C4 local-acceptance record and limits; C5 is not started or authorized. |
| `docs/agent/DECISIONS.md` | Historical decisions plus DEC-026 hard cut and DEC-027 C4 boundary. |
| `docs/agent/RELEASE-STATUS.md` / `BLOCKERS.md` | Release posture and open blockers. |

## Historical artifacts

`evidence/generated/agentic-e2e.json` is a historical 2026-08-05 multi-agent
artifact. Its generator, root command, and `agentic-e2e.test.ts` were retired
with C3; it is neither reproducible nor current C3 evidence. Historical task
reports, task packets, decisions, and competition material remain provenance,
not current runtime authority.

## Evidence reading order

For C3/C4, start with checked-out source and the focused `c3-kernel`,
`cases-http`, `appointments`, and `c4-appointment-http` tests, then the active
architecture/safety/privacy/status records. C4 is accepted locally after its
post-correction fresh Sol/high `VERDICT: ship` review. Use M/S
results only with their declared configuration block and limitations. BLK-011
means no local-LFM quality or live-inference conclusion is available.
