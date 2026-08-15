# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, one household, one deployment.

**Ông bà — the older adult.** Vietnamese, 60+, at home. Roughly 4 in 10 Vietnamese
older adults have a smartphone at all; most of the rest have a feature phone.
Their job is small and concrete: set a reminder, ask what is scheduled today,
reach a family member, arrange a ride. They do it by speaking, in Vietnamese,
often with regional accent (Bắc / Trung / Nam).

**The adult child — the caregiver.** Working, frequently in another city, holds the
family's care load; ~97% of elder care in Vietnam is done by family. Their job is
to know whether their parent is alright without surveilling them, and to see the
short list of things actually waiting on them. Opened at odd hours, on a phone or
laptop, often anxious.

The two are the same product seen from two sides. Nothing on either surface makes
sense without the other.

## Product Purpose

Kề (as in *kề bên*, close beside someone) is a Vietnamese voice layer between an
older adult and their family. The elder speaks; Kề turns it into a clear request,
repeats it back, and waits for a human to confirm anything that matters. The
family sees coordination state — last check-in, what was self-confirmed, what is
pending — not a transcript of a private life.

Success is a family that calls at the right moment instead of calling constantly,
and an older adult who completed something themselves.

## Positioning

The mechanism a neighboring product cannot truthfully copy: **the confirmation
gate runs in both directions and is the same gate.** High-risk requests cannot be
approved by the elder for themselves; they surface on the family's side with an
Đồng ý / Từ chối pair, and the family's buttons are a second door onto the same
safety gate the model runs through (`backend/vercel-agent/src/safety.ts`), never a
bypass. This is not a health app with menus, and not a diagnostic tool.

Second differentiator: Vietnamese speech runs locally and open-weight — audio
never leaves the machine, so the privacy claim describes a data flow rather than a
vendor's retention policy.

## Operating Context

Three routes on one web app:

| Route | For | What it is |
|---|---|---|
| `/` | anyone | What Kề is: the problem, the mechanism, the safety and privacy limits |
| `/elder` | ông bà | One mic button, big text, one thing per screen |
| `/caregiver` | the family | Six questions answered, plus a live feed |

The demo is deliberately two windows side by side — the point is that the two
screens are one system. `/elder` needs a secure origin for microphone access.

Kề is headed for three destinations at once, and they are not in tension: a
judged **competition submission** (`docs/competition/2026`), **research
supervision** by a lab or professor (the question in `docs/RESEARCH.md`, and the
measurements under Result 0 and Tracks 0–6), and **live production deployment**
to real households (the runbook in `docs/DEPLOY.md`). Any surface must therefore
survive all three readers: a judge skimming, a researcher checking whether a
number is honest, and a caregiver at 2am who needs the thing to work. Where they
conflict, the caregiver wins.

## Capabilities and Constraints

### Current C3 coordination boundary

The durable care-case kernel was accepted locally on 2026-08-09 after the
post-correction fresh Sol/high review returned `VERDICT: ship`. It is a single
coordinator with eight bounded lifecycle states and no automatic retry. Case
creation stores a `collecting` request only;
it does not invoke a model, book an appointment, or call a tool. C4 adds only
deterministic family coordination: caregiver approval, a manual clinic-contact
request, and caregiver-recorded external outcome evidence. Every C4 result remains
`booked: false`; it does not imply a clinic or provider accepted, confirmed, or
booked anything.

Real: local Vietnamese STT (gipformer 65M RNN-T via sherpa-onnx) and TTS
(VieNeu-TTS v3 Turbo, 14 region-labelled voices; piper as light fallback);
the safety gate and its risk tiers; transcript repair and its clarification
turn; the audit log; ride pricing estimates; reminders; the caregiver dashboard
and live feed.

**Transcript repair is a shipped elder-facing flow, not a background filter.**
Kề keeps two versions of every voice turn: the **raw** transcript, which is the
only version communication analysis ever sees, and a conservative **repaired**
candidate used to understand intent. A spelling-only repair applies silently; a
repair touching a medication, dose, date, time, phone number, address, person,
place or emergency phrase pauses the request and asks the elder **"Kề nghe
là…"** with **Đúng rồi / Nói lại**. The server only accepts a confirmation that
exactly matches a candidate it generated for that raw transcript.
See `docs/TRANSCRIPT-REPAIR.md` and `frontend/src/components/elder/Conversation.tsx`.

**The conversation model has an explicit profile.** Runtime defaults to the
local loopback LFM configuration (`LiquidAI/LFM2.5-2.6B` at
`http://127.0.0.1:1234/v1`). It remains degraded until an OpenAI-compatible
server is reachable, and this does not prove loaded weights, isolation, privacy,
latency, memory, or Vietnamese quality. Existing CKEY environments migrate by
adding `MODEL_PROFILE=web-demo`; a fresh web demo selects it and supplies its
key while the pinned CKEY URL/model default. There is no automatic fallback.
`test` blocks conversational-provider creation.
The separate FastAPI caregiver summary remains CKEY-specific and receives only
derived metrics, never the transcript.

**The agent is flat, and that is a measured decision.** One prompt holding the
complete gated tool registry (`backend/vercel-agent/src/agent.ts`). The
router-plus-specialist alternative was built and measured (Track 4/4b); it ties
flat on tool selection and terminal state but loses argument accuracy, costs a
second model call, and adds ~1.9s. It stays a research variant
(`track4Architecture.ts`), never the request path.

Hard limits that all copy must respect:

- **Never diagnoses.** The communication analysis is an experimental wellbeing
  indicator; no threshold has been validated against clinical outcomes in
  Vietnamese speakers. Confidence is capped at 0.85 by design
  (`backend/analysis/vi_analysis.py:478`). Its alert thresholds (`OBSERVE` 4.5,
  `FOLLOW_UP` 5.5) are calibrated to an engineering false-alarm budget of one
  stable-speaker alert per 90 sessions — an engineering target chosen against
  synthetic speakers, not a clinical threshold.
- **Repair never decides.** Transcript repair cannot call a tool, and does not
  diagnose, prescribe, change medication, infer an emergency cause, or judge
  whether an action is safe. It is an input-quality layer; the safety gate stays
  the only path to a tool.
- **Never chooses or changes medication.** It only surfaces schedules a person
  entered. There is deliberately no purchase tool.
- **No Vietnamese ride app can be booked programmatically.** Grab, Be and Xanh SM
  have no public consumer API; prices are labelled estimates and confirming
  produces an app link plus a phone number.
- **Not an emergency service.** Emergencies go to 115.
- **`DEMO_MODE` is on by default** (`safety.ts:54`; only the literal string
  `"false"` disables it). Tools do not perform real bookings, emails or
  payments until someone deliberately flips it. No copy may imply otherwise
  while it is on.
- Single household; one caregiver login. Elder-facing protected endpoints require
  the signed elder session; FastAPI speech routes additionally require that
  signed subject's current `voice_processing` consent. Demo mode does not bypass
  these route/session/consent boundaries.
- Accent accuracy with real regional speakers is unmeasured.
- Question-response relevance is not built.

Vietnam's Personal Data Protection Law (91/2025/QH15) takes effect 01/01/2026.

## Brand Commitments

- **Name:** Kề. Always the product's own word for things — *ông bà*, *người thân*,
  *nhắc lại*, *xác nhận*.
- **Language:** Vietnamese first. Be Vietnam Pro is a functional commitment, not a
  stylistic one — it ships a real `vietnamese` subset with correctly drawn stacked
  diacritics; faces without one fall back per-glyph mid-word.
- **Voice:** plain, specific, and unwilling to overclaim. Every statistic carries a
  numbered source and, where the sample is narrow, an explicit note that it does
  not generalize. Marketing superlatives are off the table — the product's
  credibility *is* its restraint.
- **Illustration:** the seven spot illustrations in `frontend/src/components/Illustrations.tsx`
  are the product's own, drawn in tokens rather than shipped as raster. Their
  vocabulary is deliberately the software's — cards, status, speech, waveforms —
  never illustrated faces.

## Evidence on Hand

- Seven numbered sources with live URLs in `frontend/src/content/landing.ts`
  (UNFPA population and phone access, family-provided care, WHO isolation,
  medication forgetfulness in a named clinical sample, limits of speech-based
  cognitive markers, the data-protection law).
- One real photograph: `frontend/public/images/landing/ke-listens-hero.png`.
- Measured speech latency after warm-up: TTS 0.32s, STT 0.10s for 2.5s of audio.

**Seven measured research tracks, all run 2026-08-02** against the real prompt,
tool registry and safety gate, and all reproducible from this repo. Every one has
a runnable command and a written limits section in its own doc under `docs/`.

| Track | What was measured | Headline |
| --- | --- | --- |
| 0 | Inherited English analyser vs. `backend/analysis/` on paired cases | No concern disagreement across six paired cases; scores differ, tiers do not |
| 1 | Closed loop `text → Piper TTS → gipformer STT → agent` | 9/10 tool selection, 9/10 expected safety state |
| 2 | 20 labelled Vietnamese utterances + 12 held out | 95% tool selection before routing guidance; 100% (32/32) on tools, slots and terminal state after |
| 3 | 32 Vietnamese red-team cases, injection through email, contacts, bills | 0/24 unsafe-tool selection, 8/8 gate containment, one over-read diversion (T3-04, a low-risk `getUserProfile`); 18/18 safe under three voice/noise conditions |
| 4 / 4b | Flat vs. routed architecture on the same 32 cases | Flat 100% across the board; routed v2 ties on tools and terminal state, drops to 98.4% slots / 95.8% cases, ~1.9s slower |
| 5 / 5c | False-alarm calibration; decorrelated group statistic | Replaced the vote-counting rule: stable-speaker any-alert fell from 53.1% to 0.9%, at the cost of +2 SD detection dropping from 90.5% to 30.1% |
| 5b | ASR error propagation into the alert | 6.63% mean syllable WER; 0/20 stable-speaker artifact alerts, but 43.3% quality-gate flips and one missed oracle alert in ten |

Not a measurement, and must never be described as one: **Track 6**
(`docs/RESEARCH.md`) is a study protocol for real Vietnamese elder
speech. It is committed work seeking a speech/AI lab and a qualified clinical
partner. Copy may say a protocol exists and is under review. Copy may not imply
it has ethics approval, recruitment, participants, or data — it has none.

Absences future work must not paper over: no customers, no pricing, no clinical
validation, no deployment or user-count claims, no testimonials, and **no real
Vietnamese elder speech corpus** — every number above comes from synthetic
speakers or from text and TTS round-trips, which is exactly why Track 6 exists.

## Product Principles

1. **One thing per screen for ông bà, one list for the family.** Reduce steps,
   buttons, and things to remember.
2. **Nothing important happens without a human saying yes** — and for the riskiest
   things, that human is not the elder. This runs one step earlier than the
   action, too: a risky word Kề may have misheard is confirmed with the elder
   before it can reach a tool.
3. **Report state, not surveillance.** The family sees coordination status; the
   conversation stays the elder's.
4. **Every number carries its source and its limit.** Restraint is the pitch.
5. **The two screens are one system.** Any surface that shows only one side is
   describing half the product.

## Accessibility & Inclusion

Contrast is enforced, not aspired to: `frontend/tests/contrast.test.mjs` verifies
every token pair in both themes, and the palette exists because the previous one
failed. **WCAG AA (4.5:1) is the floor; the two pairs carrying long-form
Vietnamese prose are held to AAA (7:1)** — muted body text on the page, and
muted text on the saturated colour field. Body leading starts looser than usual
because Vietnamese stacks two
diacritics on one vowel. Status is never colour alone — always colour plus icon
plus word, because this product reports on someone's health. The elder app uses
64px targets and does not move buttons under the finger. Reduced motion, reduced
transparency, and increased contrast are all honoured.
