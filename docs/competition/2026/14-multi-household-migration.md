# Multi-household identity and isolation migration

Date: 3 August 2026

Status: architecture approved; rollout blocked behind isolation gates
Initial market: Vietnam only

## Decision

Do not enable a second production household by removing the current
`HOUSEHOLD_ID` check. Today that check is the deployment's tenant boundary.
Requests and most agent records are household-scoped, but prompts, analytics,
consent, manual readings, WHOOP state, pairing, rate limits, and browser
preferences are not yet safe for multiple households.

The migration introduces a server-resolved authorization context while keeping
`MULTI_HOUSEHOLD_ENABLED=false` until every care-data adapter passes two-tenant
isolation tests.

```text
session
  -> principal
  -> active membership
  -> household
  -> permitted care recipient(s)
  -> versioned country pack
  -> tenant-scoped repository and audit event
```

No API request may select its own household, role, caregiver authority, or care
recipient. Those values are resolved from an active server-side session and
membership.

## Current boundary and blockers

The current single-household deployment is internally consistent because both
services reject a signed token whose household differs from their configured
`HOUSEHOLD_ID` (`backend/auth.py`, `backend/vercel-agent/src/auth.ts`). It is not
a complete tenant model.

The blocking global state is:

- the agent prompt is cached once from the environment household;
- analytics and consent are keyed by elder ID without household ID;
- manual vitals and WHOOP credentials are process-global;
- caregiver login and elder pairing are environment credentials;
- session tokens have no session/device/membership identifier or revocation;
- pairing consumption and rate limiting are local process/file state;
- frontend elder preferences use one unscoped browser key;
- market, locale, timezone, and providers are deployment-global.

## Canonical records

Use opaque UUIDs and a transactional system of record. PostgreSQL with row-level
security is preferred; MongoDB is acceptable temporarily only behind repositories
that require a tenant context and reject unsupported operations.

| Record | Minimum fields |
|---|---|
| `principals` | `id`, verified login identifiers, authentication state, created/disabled timestamps |
| `households` | `id`, `market_id`, locale, timezone, data region, lifecycle state |
| `care_recipients` | `id`, `household_id`, profile reference, lifecycle state |
| `memberships` | `id`, `principal_id`, `household_id`, role, recipient scopes, permissions, `authz_version`, status, revoked timestamp |
| `devices` | `id`, principal/membership/recipient binding, paired/last-seen/revoked timestamps |
| `sessions` | hashed opaque `sid`, principal/membership/device IDs, issued/expiry/last-seen/revoked timestamps |
| `pairing_invites` | hashed random token, intended membership/device/recipient, expiry, attempt count, consumed timestamp |
| `consent_events` | recipient, purpose, grantee/scope, decision, actor, policy/country-pack version, timestamp |
| `audit_events` | event and request IDs, household/recipient/principal/membership/session/device, resource, decision, reason, timestamp |

Every care-owned record and object-store key must include both `household_id` and
`recipient_id`. A household may contain more than one elder; an elder ID is not a
tenant ID.

## Authorization context

The identity service resolves this context on every protected request:

```ts
type AuthorizationContext = {
  requestId: string;
  sessionId: string;
  principalId: string;
  membershipId: string;
  authzVersion: number;
  role: "elder" | "caregiver";
  householdId: string;
  recipientIds: string[];
  deviceId?: string;
  marketId: "VN";
};
```

Downstream services receive short-lived, audience-bound tokens containing `iss`,
`aud`, `sid`, membership/version, household, and recipient scopes. Keep the
private signing key only in identity; agent and analytics services get public
verification keys. Redis or an equivalent central store holds revocation state,
one-time invite redemption, session cache, and distributed rate limits.

Consent is evaluated after membership authorization. Family-sharing withdrawal
must immediately block caregiver reads and re-evaluate pending disclosures.

## Compatible API migration

Keep the browser contract stable while replacing environment state behind it:

- `POST /auth/login` resolves a principal and active membership, then creates a
  revocable session.
- `POST /auth/pair-elder` consumes a hashed, expiring invite transactionally and
  binds a device to one recipient.
- `POST /auth/logout` revokes the current session before clearing the cookie.
- `GET /auth/me` works for both roles and returns principal, membership,
  household, recipient scope, market, and session expiry.
- `POST /auth/devices/{device_id}/revoke` revokes a lost or replaced device.
- caregiver membership removal increments `authz_version` and revokes its active
  sessions.

The browser continues to use an HttpOnly, first-party cookie. Server rendering
must forward only `ke_session`, not the complete browser Cookie header.

## Country-pack boundary

Market selection moves from environment configuration to `households.market_id`.
A versioned country pack resolves locale, timezone, emergency routing, consent
copy, retention rules, providers, payments, and speech adapters. Only the
validated Vietnam pack is enabled in this migration. Supporting more interface
languages alone is not SEA readiness.

## Delivery phases and gates

### Phase 0 — present privacy correctness

- Remove transcript text and free-form user requests from the safety audit.
- Return an allowlisted caregiver action-log DTO.
- Enforce `share_with_family` on caregiver session, trend, and baseline reads.
- Rename or scope deletion claims until every store participates.

Gate: denied or withdrawn consent produces no caregiver disclosure, and legacy
audit rows cannot leak transcript or proposed-action payloads through the API.

### Phase 1 — persistent identity spine, still one production household

- Add principals, memberships, recipients, devices, sessions, and pairing
  invites.
- Add server-side session, device, and membership revocation.
- Extend Node request context with actor, membership, session, device, and
  recipient scope.
- Keep `MULTI_HOUSEHOLD_ENABLED=false`.

Gate: logout, device loss, caregiver removal, invite reuse/expiry, and
authorization-version changes are enforced in both services.

### Phase 2 — tenantize every care-data path

- Key analytics, consent, manual vitals, integrations, and object storage by
  household and recipient.
- Build/cache prompts by `{household_id, recipient_id, profile_version}`.
- Replace raw database access with tenant-aware repositories that fail closed on
  unsupported operations.
- Scope browser preferences to recipient and device.
- Produce deletion manifests across all registered stores.

Gate: two households using identical resource/elder IDs cannot observe, mutate,
infer, or delete one another's data.

### Phase 3 — controlled second-household rollout

- Run isolation tests against the deployed topology, including concurrent
  requests and session revocation propagation.
- Enable a second internal household, then a small consented Vietnam pilot.
- Monitor authorization denials, scope mismatches, stale sessions, and deletion
  receipts before increasing the cohort.

Gate: security and privacy owner signs the isolation evidence record; the
evidence registry contains the test artifact and run hash.

## Required acceptance suite

| Test | Required proof |
|---|---|
| Prompt isolation | Household A prompt contains none of B's profile, contacts, medications, or care tasks |
| HTTP tenant isolation | Same resource IDs in A and B remain isolated for read/write/delete and return indistinguishable missing/cross-tenant responses |
| Analytics/consent isolation | Same recipient ID in two households produces independent sessions, baselines, and consent |
| Revocation | Logout, device revoke, membership revoke, and `authz_version` change invalidate active sessions promptly |
| Pairing | Invite is random, expiring, attempt-limited, transactionally single-use, and recipient-bound |
| Family sharing | A denied/withdrawn grant blocks caregiver sessions, trends, baselines, summaries, and transcript-bearing resources |
| Repository fail-closed | Unsupported aggregate/bulk/update operations cannot bypass tenant scope |
| Deletion | A household/recipient deletion returns a receipt from every registered store without deleting another tenant |
| Deployment | Same-origin cookie flow and service-token audiences pass in the real hosting topology |

## Explicit non-goals for this slice

- no second production household before Phase 2 gates pass;
- no additional SEA market pack, language, payment rail, insurer, clinical, FHIR,
  or telehealth integration;
- no clinician/operator/support roles;
- no claim that country expansion is achieved by translation;
- no migration of historical records without a reviewed backfill and rollback
  procedure.
