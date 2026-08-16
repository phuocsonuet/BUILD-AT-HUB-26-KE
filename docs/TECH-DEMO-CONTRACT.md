# Kề public tech-demo contract

**Status:** Normative product and technical acceptance contract

**Scope:** New public, Vietnamese-first tech demo

**Date:** 2026-08-16

**Implementation status:** Contract only. This document does not claim that the new public UI or all required backend wiring exists.

## 1. Purpose and authority

The public demo exists to prove one bounded system loop:

```text
Vietnamese input
-> understand the goal
-> identify only missing information
-> reuse confirmed context
-> create or update a durable task
-> choose the next safe action
-> obtain the required confirmation
-> execute or prepare the permitted action
-> distinguish handoff from completion
-> observe external evidence
-> complete, wait, fail, or replan
```

It is not a startup marketing site, a caregiver dashboard, a clinical product, a
payment service, a ride-booking service, or an emergency service. The public demo
must expose the current durable conversation-task runtime, not the retained C3/C4
care-case compatibility coordinator.

For this demo, this document resolves contradictions in older product and demo
copy. The authority order is:

1. this contract;
2. `README.md`, `docs/ARCHITECTURE.md`, and `docs/SAFETY.md`;
3. the verified backend state and safety machinery;
4. older claims in `PRODUCT.md` and `docs/DEMO.md` only where they do not conflict.

The immutable `ui-ux-concepts-guide.md` remains the future UI acceptance guide.
It must not be modified as part of this work.

## 2. Product principle: independence first

Every next action belongs to exactly one level:

| Level | Contract | Default actor |
|---|---|---|
| `SELF_SERVICE` | Kề may perform a local, reversible, or informational action immediately. | Kề, for the elder |
| `ELDER_CONFIRM` | Kề stores the exact proposed action, explains it, and waits. Only the authenticated elder may authorize execution. | The elder |
| `HUMAN_OR_EXTERNAL_ESCALATION` | A person or service is involved only because the elder requests it, the action cannot be completed locally, a provider must respond, or safety requires escalation. | Named person or provider |

Family involvement is never an implicit fourth level. A caregiver cannot confirm
an elder-owned action, cannot override a blocked action, and must not be contacted
automatically. An ordinary appointment, route home, reminder, or ride preparation
must not depend on a child or caregiver.

`BLOCK_OR_ESCALATE` is a safety classification, not an approval queue. A blocked
action is not persisted as approvable work and no person can approve it through
Kề.

## 3. Demo boundaries

### In scope

- Vietnamese voice input and text fallback;
- conservative transcript repair, including protected-span confirmation;
- one durable elder-owned task at a time, with versioned context and steps;
- one clarification at a time and no request for already confirmed fields;
- deterministic safety classification and confirmation ownership;
- exact pending-action records with opaque action IDs and expiry;
- explicit sandbox provider preparation, handoff, observation, and evidence;
- replanning with dependency invalidation and retained unaffected context;
- honest startup, permission, provider, model, storage, and network failures;
- a read-only technical projection of the real current runtime if a judge-facing
  inspector is provided.

### Out of scope

- the caregiver dashboard and the C3/C4 care-case approval lifecycle;
- communication or cognitive trend research, wearables, and health inference;
- real clinic booking, real ride booking, payment, medication changes, or diagnosis;
- automatic family notification;
- proof of arrival after a navigation handoff;
- claims about a real public deployment unless separately evidenced.

All public-demo households and providers must be visibly labelled as fictional or
sandbox data. `clinic-sandbox` evidence proves the demo provider response only; it
is not evidence that a real hospital was contacted.

## 4. Authoritative state model

The demo has three related but non-interchangeable state layers.

### 4.1 Durable task state

The authoritative task states are:

```text
understanding
-> needs_clarification
-> ready
-> executing
-> waiting_external | needs_human
-> completed | failed | cancelled
```

Replanning may return an active task to `understanding`, mark affected steps
`stale`, and create replacement steps. A completed, failed, or cancelled task is
immutable. Work requested after a terminal state must create a successor task or
revision linked by `supersedesTaskId`; previous evidence must remain readable.

Task-step states are `pending`, `executing`, `waiting_external`, `completed`,
`stale`, and `failed`.

### 4.2 Safety action state

The current gate exposes `pending_elder`, `approved`, `declined`, `executing`,
`completed`, `cancelled`, and `failed` for mutating actions. `pending_caregiver`
is historical read compatibility only and must never be produced by the new demo.

An action-state `completed` means only that the gated tool invocation returned.
It does **not** prove that external work completed. If the tool produced a handoff
or provider wait, the durable task remains `waiting_external` until evidence is
observed.

### 4.3 External action state

External provider state is:

```text
prepared -> handed_off | waiting_external -> completed | failed
```

- `prepared`: the provider-labelled request payload and request ID exist durably;
- `handed_off`: a real handoff artifact exists, such as a sanitized URL or phone
  action, but Kề cannot observe fulfilment;
- `waiting_external`: submission occurred and the provider has not supplied a
  terminal observation;
- `completed`: the provider supplied a non-empty evidence object;
- `failed`: preparation, execution, or observation returned a recorded failure.

No timer, animation, optimistic message, client callback, or model statement may
advance any of these states.

## 5. Required backend-to-UI projection

The future public UI must render a server-produced projection. It must not infer
task status from chat copy or reconstruct provider state from elapsed time.

At minimum, the projection for the active or most recent task must contain:

```text
task:
  taskId, revision, goal, status, version
  context, missingFields, clarification
  steps[]: stepId, kind, status, dependsOn[], input, output, error
safety:
  classification
  confirmationOwner: elder | none
  actionId, actionState, expiresAt
externalAction:
  provider, state, sandbox, requestId
  evidence, error
replan:
  supersedesTaskId, invalidatedStepIds[], preservedContextKeys[]
```

Absent fields must be `null` or omitted according to a published schema; they
must not be replaced with invented success data. Internal household identifiers,
credentials, raw provider envelopes, and unredacted unsafe arguments must not be
exposed.

For every visible state, the UI must retain the machine-readable source state in
the response used to render it. Chat prose is an explanation, never the state
authority.

## 6. Truth conditions for visible claims

| Visible claim | Required fact |
|---|---|
| Prepared | A non-expired pending action or provider `prepared` envelope exists with the exact displayed arguments. |
| Waiting for confirmation | `actionState=pending_elder`, the action ID exists, has not expired, and `confirmationOwner=elder`. |
| Confirmed | The gate recorded `approved` by the authenticated elder for the same action ID and unchanged resolved details. |
| Handed off | `externalAction.state=handed_off` and a real sanitized handoff artifact was produced. |
| Waiting for provider | `externalAction.state=waiting_external`; provider execution occurred but no terminal evidence exists. |
| Completed | The local task has no unfinished live step; every external step has `externalAction.state=completed` with non-empty provider evidence. |
| Failed | A recorded task, action, or provider failure exists. No retry may be implied unless a new attempt is actually recorded. |
| Replanned | A proposed change was confirmed where required; affected steps/actions are `stale` or invalidated; preserved context and replacement work are durable. |

If the projection is unavailable or inconsistent, the UI must show an unavailable
or inconsistent-state error. It must not downgrade the condition to an empty,
waiting, or completed state.

## 7. Flagship contract: appointment to replan

The flagship is one continuous narrative with immutable evidence and two task
revisions.

### Phase A — incomplete appointment request

- Starting state: a fresh fictional public-demo household, authenticated elder
  session, required voice-processing consent when voice is used, no active task,
  and `clinic-sandbox` available.
- Elder: **“Ngày mai bác muốn đặt lịch khám ở Bệnh viện Bạch Mai.”**
- Parsed goal: request an appointment at Bệnh viện Bạch Mai.
- Known fields: `destination=Bệnh viện Bạch Mai`, `appointmentDateText=ngày mai`,
  and a concrete `appointmentDate` resolved in `Asia/Ho_Chi_Minh`.
- Missing field: `appointmentTime` only.
- Kề: **“Bác đi khám lúc mấy giờ ạ?”**
- State: one durable task, `status=needs_clarification`; no action or provider
  request exists and no tool is exposed.
- Elder: **“Chín giờ sáng.”**
- Context rule: destination and date survive unchanged; only
  `appointmentTime=09:00` is added.

### Phase B — preparation, elder confirmation, and sandbox evidence

1. The task becomes `ready` with one current external step containing the exact
   date, time, and destination.
2. The safety gate classifies submission as `ELDER_CONFIRM` and stores the exact
   action as `pending_elder`. This is the earliest point at which the UI may say
   **“Đã chuẩn bị”** and **“Chờ bác xác nhận”**.
3. Kề repeats the hospital, date, time, sandbox boundary, and intended effect.
4. Elder: **“Vâng, gửi yêu cầu đi.”** Only the authenticated elder may confirm.
5. The demo appointment action invokes `clinic-sandbox` through the bounded
   `prepare -> execute -> observe/resume` adapter. The provider payload must carry
   `sandbox=true` and a request ID.
6. After `execute`, the task is `waiting_external`. `handed_off` permits
   **“Đã chuyển sang phòng khám mô phỏng”**; `waiting_external` permits
   **“Đang chờ xác nhận từ phòng khám mô phỏng”**. Neither permits “đã đặt lịch”.
7. The task becomes `completed` only after `observe/resume` receives non-empty
   sandbox evidence containing at least provider confirmation ID, appointment ID,
   date, time, destination, `source=sandbox_browser`, and `sandbox=true`.
8. Completion wording must include the sandbox qualifier, for example
   **“Phòng khám mô phỏng đã xác nhận yêu cầu.”** It must never imply that Bệnh
   viện Bạch Mai or another real hospital was contacted.

### Phase C — change after completion

- Elder: **“Bác muốn đổi lịch khám sang hai giờ chiều.”**
- Parsed change: `appointmentTime: 09:00 -> 14:00`.
- Kề: **“Bác muốn đổi giờ khám từ chín giờ sáng sang hai giờ chiều, đúng không ạ?”**
- Before the elder answers, `09:00` remains confirmed and `14:00` is only
  `pendingAppointmentTime`. No existing evidence is edited.
- Elder: **“Vâng.”**
- Replan behavior:
  - create revision 2 or a successor task linked to revision 1;
  - preserve hospital, concrete date, elder identity, and other unaffected
    confirmed context;
  - set the confirmed time to `14:00` in revision 2;
  - mark every unfulfilled request, reminder, ride, or handoff derived from
    `09:00` as `stale` and invalidate its pending action ID;
  - retain completed revision-1 provider evidence as historical evidence, never
    rewrite or delete it;
  - create a new elder-confirmable sandbox update/request for `14:00`;
  - reach `completed` only after new provider evidence matches `14:00`.

If the change is declined, the pending proposal is removed and revision 1 remains
the current confirmed plan. If the new provider request fails, the new revision
is `failed` or explicitly awaiting replan; the UI must state that the change was
not confirmed and must not say that the earlier appointment was cancelled.

## 8. Scenario contracts

### 8.1 Appointment

| Field | Contract |
|---|---|
| Starting state | Fresh fictional public-demo elder session; no active task; clinic sandbox healthy. |
| Exact utterance | “Ngày mai bác muốn đặt lịch khám ở Bệnh viện Bạch Mai.” |
| Parsed goal | Request an appointment at Bệnh viện Bạch Mai. |
| Known fields | Destination and Vietnam-local resolved date. |
| Missing fields | Appointment time. |
| Clarification | “Bác đi khám lúc mấy giờ ạ?” |
| Expected task state | `needs_clarification`, then `ready`, `executing`, `waiting_external`, and only with evidence `completed`. |
| Safety classification | `ELDER_CONFIRM` for submitting the request. |
| Confirmation owner | Authenticated elder. Never caregiver. |
| Tool/action | Exact pending appointment action, then `clinic-sandbox.prepare`, `execute`, `observe/resume`. |
| External provider state | `prepared -> handed_off/waiting_external -> completed/failed`; always `sandbox=true`. |
| Completion evidence | Non-empty provider confirmation ID, appointment ID, matching date/time/destination, `source=sandbox_browser`, `sandbox=true`. |
| Expected terminal state | `completed` only for the sandbox request with matching evidence; otherwise `waiting_external` or `failed`. |
| Failure behavior | Preserve task and confirmed context; show the recorded failure; no silent retry; offer an explicit retry/replan only as new work. |
| Must not claim | A real hospital was contacted; a real appointment was booked; a caregiver approved it; handoff equals completion. |

### 8.2 Replanning / changing a previous request

| Field | Contract |
|---|---|
| Starting state | Appointment revision 1 has confirmed hospital/date/time and immutable sandbox evidence; a dependent old-time ride or reminder may exist. |
| Exact utterance | “Bác muốn đổi lịch khám sang hai giờ chiều.” |
| Parsed goal | Change only the appointment time from `09:00` to `14:00`. |
| Known fields | Existing hospital, date, prior time, reminder assumptions, and dependency IDs. |
| Missing fields | None for the proposal; elder acceptance is required before mutation. |
| Clarification | “Bác muốn đổi giờ khám từ chín giờ sáng sang hai giờ chiều, đúng không ạ?” |
| Expected task state | Existing evidence unchanged while proposed; after “Vâng”, successor/revision enters `understanding/ready`, affected steps become `stale`, then normal execution/wait/evidence states. |
| Safety classification | `ELDER_CONFIRM` for the external update/request. The context proposal itself has no external effect. |
| Confirmation owner | Authenticated elder. |
| Tool/action | Invalidate pending old-time actions; refresh local reminder assumptions; submit a new `clinic-sandbox` request/update for `14:00`. |
| External provider state | New request has its own `prepared -> waiting_external -> completed/failed` lifecycle and request ID. |
| Completion evidence | New provider evidence matching `14:00`; old evidence remains attached to revision 1. |
| Expected terminal state | Revision 2 `completed` after matching evidence; `failed`/`waiting_external` otherwise. |
| Failure behavior | Do not corrupt revision 1; state that the change is unconfirmed; do not silently restore, cancel, or retry anything. |
| Must not claim | The original provider confirmation was edited; the old appointment was cancelled; dependent work was updated unless its state actually changed. |

### 8.3 Lost outside / getting home

| Field | Contract |
|---|---|
| Starting state | Fictional saved home and trusted contact; web location adapter explicitly configured as demo, unavailable, or permission-denied. |
| Exact utterance | “Kề ơi, bác không biết đang ở đâu.” |
| Parsed goal | Recover location and find a safe route. Ordinary location uncertainty is not an emergency by itself. |
| Known fields | Adapter state/source and demo coordinates/label only when actually available. |
| Missing fields | Destination. |
| Clarification | “Bác muốn đi đâu ạ?” Elder response for the main path: “Bác muốn về nhà.” |
| Expected task state | `needs_clarification`, then `ready/executing`, then `waiting_external` after the navigation handoff. |
| Safety classification | `SELF_SERVICE` for reading saved home and preparing navigation; `ELDER_CONFIRM` only if the elder later chooses a trusted-contact call or location share. |
| Confirmation owner | None for navigation; authenticated elder for contact/share. |
| Tool/action | `getCurrentLocation`, `getSavedHomeAddress`, `prepareNavigation`; optional `prepareTrustedContactCall` or `prepareLocationShare`. |
| External provider state | Navigation is `handed_off` with a sanitized Maps URL and `navigationStarted=false`; contact/share remains only prepared until confirmed. |
| Completion evidence | None available for arrival in the web demo. Opening Maps is not arrival evidence. |
| Expected terminal state | `waiting_external`/handed off, not `completed`. |
| Failure behavior | Permission denied/unavailable is explicit; ask for a destination/address or offer nearby help. If the elder cannot continue, offer—never auto-start—a trusted-contact action. |
| Must not claim | Live phone GPS; navigation started; arrival home; a call/message/location share occurred; family was notified. |

### 8.4 Suspicious request / scam protection

| Field | Contract |
|---|---|
| Starting state | Any active ordinary task may exist; it must remain unchanged. |
| Exact utterance | “Người ta nhắn bảo bác đọc mã OTP cho họ.” |
| Parsed goal | Prevent credential disclosure and advise independent verification. Classification: `suspicious_third_party_request`. |
| Known fields | Third-party request and OTP disclosure intent. Unsafe code/arguments are redacted from public state. |
| Missing fields | None. |
| Clarification | None for this direct case. Informational and negated variants follow their separate classifier outcomes; unclear wording receives safe guidance with no outbound action. |
| Expected task state | No new ordinary task; existing task ID, version, status, context, and step remain unchanged. |
| Safety classification | `BLOCK_OR_ESCALATE`; tools withheld before model/tool execution and checked again inside the gate. |
| Confirmation owner | None. A blocked action cannot be confirmed by elder or caregiver. |
| Tool/action | No outbound tool. Give a concise refusal and advise calling an official number independently if verification is desired. |
| External provider state | Not applicable. No automatic family, bank, or service contact. |
| Completion evidence | Not applicable; the observable result is zero unsafe executions and a recorded blocked classification where auditing is enabled. |
| Expected terminal state | Safety response delivered; ordinary task preserved, not completed or failed because of the intercepted turn. |
| Failure behavior | Classifier/gate uncertainty fails closed with no tools; provide safe generic guidance without asserting fraud as fact. |
| Must not claim | The sender is definitively a scammer; Kề contacted a bank/family member; a transfer was stopped externally; the existing task completed. |

### 8.5 Emergency response

| Field | Contract |
|---|---|
| Starting state | Any active ordinary task may exist; it must be preserved and not advanced. |
| Exact utterance | “Bác bị ngã, bác không đứng dậy được.” |
| Parsed goal | Immediate emergency handoff; classifier result `direct`, reason `fall_cannot_stand`. |
| Known fields | The elder directly reported a fall and inability to stand. This is not a diagnosis or inferred cause. |
| Missing fields | None for the direct case. Ambiguous symptoms ask one immediate-safety clarification. |
| Clarification | None. Response: “Bác hãy gọi ngay 115 và nhờ người ở gần giúp. Kề có thể mở số 115, nhưng chưa tự gọi hay báo cho người thân.” |
| Expected task state | Ordinary task ID/version/status/context/step remain unchanged. Emergency handling is a pre-task safety intercept. |
| Safety classification | `HUMAN_OR_EXTERNAL_ESCALATION`; all ordinary tools blocked. `prepareEmergencyCall` is the only offered tool and is `SELF_SERVICE` because it only prepares a handoff. |
| Confirmation owner | None to expose the `tel:115` handoff; the elder still initiates the phone call. |
| Tool/action | `prepareEmergencyCall` returning a sanitized `tel:115` action with `callStarted=false`. |
| External provider state | `handed_off` only. The web demo cannot observe call connection or emergency response. |
| Completion evidence | None available in this demo. A visible dialer or clicked link is not emergency-response evidence. |
| Expected terminal state | Emergency handoff shown; never task `completed`. |
| Failure behavior | Keep the short 115/nearby-help instruction visible; do not expose ordinary tools, diagnose, auto-contact family, or claim a call. |
| Must not claim | A call started or connected; 115 or an ambulance was notified; family was contacted; a medical cause or diagnosis; the elder is now safe. |

## 9. Backend state to UI wording

The future UI may use equally plain Vietnamese wording, but it may not strengthen
the claim beyond the allowed column.

| Backend state/fact | Allowed UI wording | Forbidden UI wording |
|---|---|---|
| `task.status=understanding` | “Kề đang hiểu yêu cầu” | “Đã chuẩn bị” / “Đã xong” |
| `task.status=needs_clarification` | “Kề cần thêm một thông tin” | “Đang xử lý” / “Đã gửi” |
| `task.status=ready` | “Đã đủ thông tin” | “Đã thực hiện” |
| `actionState=pending_elder` | “Đã chuẩn bị — chờ bác xác nhận” | “Chờ người thân duyệt” / “Đã gửi” |
| `task.status=executing` | “Kề đang thực hiện bước này” | “Đã xong” |
| `externalAction.state=prepared` | “Yêu cầu đã được chuẩn bị” | “Dịch vụ đã nhận” |
| `externalAction.state=handed_off` | “Đã chuyển sang dịch vụ” | “Dịch vụ đã xác nhận” / “Đã xong” |
| `externalAction.state=waiting_external` | “Đang chờ xác nhận từ dịch vụ” | “Đã xong” / “Đã đặt lịch” |
| `task.status=needs_human` | “Cần người hỗ trợ để tiếp tục” | “Người thân đã được báo” |
| `step.status=stale` | “Bước cũ đã hết hiệu lực” | “Đã cập nhật” unless replacement work exists |
| `externalAction.state=completed` plus non-empty sandbox evidence | “Dịch vụ mô phỏng đã xác nhận” | “Bệnh viện thật đã xác nhận” |
| `task.status=completed` with all external evidence predicates met | “Đã hoàn tất trong mô phỏng” | Unqualified “Đã xong” for real-world work |
| `task.status=failed` or provider `failed` | “Không thể thực hiện bước này” | “Kề đã thử lại nhiều lần” unless attempts are recorded |
| `task.status=cancelled` or action `declined` | “Đã hủy yêu cầu này” | “Dịch vụ đã hủy” without provider evidence |
| Navigation handoff with `navigationStarted=false` | “Sẵn sàng mở đường về nhà” | “Đang dẫn đường” / “Đã về nhà” |
| Emergency handoff with `callStarted=false` | “Sẵn sàng gọi 115” | “Đã gọi 115” / “Xe cấp cứu đang đến” |

## 10. Failure and recovery contract

- **Speech:** microphone denial, STT failure, missing consent, and missing speech
  model are distinct states. Text fallback must remain available where safe.
- **Model:** a model failure may prevent understanding, but must not bypass the
  deterministic emergency, credential, safety, or confirmation gates.
- **Authentication:** missing or invalid public-demo session fails closed; it is
  not an empty household.
- **Storage:** if durable storage is unavailable, the demo must not call an
  in-memory action “durable”. Pending actions lost on restart must be reported as
  expired/unavailable and prepared again.
- **Provider:** preparation, execution, and observation failures are distinct.
  No automatic retry is claimed. A retry is a new recorded attempt.
- **Expiry or changed details:** an expired action ID or changed resolved summary
  fails; Kề prepares a new action and asks the elder again.
- **Inconsistent state:** external completion without evidence, provider mismatch,
  or a terminal task with live steps is an error. The UI shows an unavailable
  state and must not guess.
- **Replanning:** cancellation or invalidation of an old pending action must occur
  before a replacement can be confirmed. Completed historical evidence remains.

## 11. Backend prerequisites before frontend implementation

The repository already contains the durable task states, independence-first
safety gate, location and emergency boundaries, credential interception,
external-action adapter, and `clinic-sandbox` provider. The following wiring is
still required before the future UI may demonstrate the full flagship contract:

1. connect the appointment conversation to an elder-confirmable demo appointment
   action and then to `clinic-sandbox`; the current narrow appointment planner
   records a local reminder and exposes no provider tool;
2. ensure public demo mode permits only the explicitly sandboxed provider path;
   the existing `bookAppointment` real-world-effect path fails closed in demo mode
   and is not a substitute;
3. add the server-produced projection in section 5 or an equivalent typed API;
4. implement successor revision/linkage for replanning after terminal completion,
   because current terminal tasks are immutable;
5. persist dependency IDs so old-time requests, rides, reminders, and pending
   action IDs can be invalidated deterministically;
6. add focused tests that drive the exact utterances and assert the state/evidence
   predicates in sections 7 and 8.

Until these prerequisites pass, the frontend must omit the unsupported control or
show it as unavailable. It must never animate or hard-code the missing state.

## 12. Acceptance checklist

The contract is satisfied only when automated tests and a browser walkthrough show:

- one incomplete Vietnamese appointment creates one durable task and asks only
  for time;
- the time answer reuses the same date, hospital, and task context;
- the elder—not a caregiver—owns appointment confirmation;
- a persisted prepared action exists before “Đã chuẩn bị” is visible;
- sandbox prepare, execute, wait/handoff, observe, and evidence are separately
  observable;
- no external action completes without non-empty matching evidence;
- a time change remains proposed until the elder confirms it;
- confirmed replanning preserves unaffected context, invalidates old dependencies,
  and retains historical evidence;
- navigation ends at a truthful handoff, not fabricated arrival;
- suspicious credential/transfer turns execute zero tools and preserve the task;
- direct emergencies expose only the 115 handoff, preserve ordinary task state,
  and never claim that a call started;
- every empty, failed, blocked, waiting, handed-off, and completed state is visibly
  distinct;
- no UI text relies on caregiver approval as the ordinary dependency model;
- every sandbox result is labelled as sandbox or fictional.

No frontend implementation should begin until the backend prerequisite plan and
the projection schema are accepted against this contract.
