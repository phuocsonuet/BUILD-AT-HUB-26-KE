# Kề

**A Vietnamese voice-first task assistant for older adults.**

*Kề* — as in *kề bên*, to be close beside someone.

Built for Build@Hub 2026.

---

## The problem

In Vietnam, about 97% of elder care is carried by family. The adult child usually
works in another city. The parent usually has a feature phone, or a smartphone
they don't really use — roughly 4 in 10 Vietnamese older adults have one at all.

So ordinary tasks — remembering an appointment, getting home, arranging a ride,
or responding safely to a suspicious request — often become somebody else's job.

Apps aimed at this problem usually ask the older adult to learn menus, or ask the
family to accept surveillance. Kề does neither.

## What Kề does

The older adult **speaks, in Vietnamese**. One microphone button, big text, one
thing per screen. They say what they need — set a reminder, ask what's scheduled
today, reach someone, arrange a ride, flag that medicine is running low.

Kề understands the outcome, reuses confirmed context, asks only what is missing,
and takes or prepares the next safe action. Ordinary low-risk tasks do not require
family approval. Sensitive elder-owned actions wait for the elder's confirmation.

Success looks like: a family that calls at the right moment instead of calling
constantly, and an older adult who completed something themselves.

## What makes it different

**1. Safety and task state do not live only in the prompt.**

One deterministic gate classifies tools as self-service, elder-confirmable, or
blocked. Durable task state records what is known, what is waiting, and what must
be replanned. A caregiver cannot substitute for the elder's confirmation or
override a blocked action.

**2. Vietnamese speech runs locally, on open weights.**

Speech recognition (gipformer 65M RNN-T) and speech synthesis (VieNeu-TTS, 14
region-labelled voices covering Bắc / Trung / Nam accents) run on the machine.
The audio doesn't leave it. That makes the privacy claim a description of a data
flow, not a promise about someone's retention policy.

**3. Misheard words stop the conversation instead of silently passing through.**

Kề keeps the raw transcript and a conservative repaired version. A spelling fix
applies quietly. But a repair that touches a *medication, dose, date, time, phone
number, address, person, place, or emergency phrase* pauses everything and asks
the elder — **"Kề nghe là…"** — with *Đúng rồi / Nói lại*. Getting a dose wrong
silently is the failure mode that matters most here, so it is designed out.

## What Kề is not

This part is deliberately explicit, because the honest boundary is part of the
product.

Kề is **not** a diagnostic or treatment tool. It does not prescribe or change
medicine, and it does not replace clinicians, family, or emergency services.

Kề distinguishes local work, preparation, handoff, and observed completion.
Nothing is silently completed on someone's behalf:

| Request | What Kề actually does | What it never claims |
|---|---|---|
| Appointment | Remembers the elder's schedule and prepares a reminder or explicit clinic handoff | That a clinic confirmed or booked anything |
| Ride | Shows an estimate, then hands off to the ride app or a phone number | That a car was ordered or a ride happened |
| Pharmacy refill | Prepares an elder-confirmed request where supported | That medicine was bought, ordered, or delivered |
| Bill | Updates Kề's own reminder record | That a bill was paid anywhere in the real world |

## Product scope

### CORE HACKATHON PATH: Voice-first task assistant

The current demo is the elder speaking a goal in Vietnamese, Kề maintaining one
durable task, applying deterministic safety and confirmation policy, using the
available tool or handoff, observing what can actually be observed, and replanning
when circumstances change. The five final stories are appointment, replanning,
lost outside, scam protection, and emergency response.

### OUTSIDE CURRENT DEMO

Cognitive and wellbeing research, wearable/WHOOP integrations, companionship,
the caregiver coordination prototype, and other future integrations remain in
the repository but are not part of the current hackathon product claim.

## Try it

The core demo runs through `/elder`. The existing `/caregiver` surface remains
available for compatibility and research demonstrations but is not required for
the five final task stories.

```sh
npm install
npm run setup
npm run dev
```

Requires Node.js 20+ and [`uv`](https://docs.astral.sh/uv/) for the Python
analytics service. Copy configuration names from [`.env.example`](.env.example).
`/elder` needs a secure origin (HTTPS or localhost) for microphone access.

Full walkthrough: **[docs/DEMO.md](docs/DEMO.md)**.

## How it's built

Three services, one household, one deployment:

| Service | Location | Role |
|---|---|---|
| Web | `frontend/` | Next.js elder and caregiver experiences |
| Agent | `backend/vercel-agent/` | Conversation, tools, and the safety gate |
| Analytics & voice | `backend/` | FastAPI speech, communication analysis, consent |

The conversation model runs against a local, open-weight LLM by default
(`LiquidAI/LFM2.5-2.6B` over an OpenAI-compatible loopback endpoint). A hosted
profile exists for web demos and must be opted into explicitly — there is no
silent fallback between the two.

The runtime is intentionally **single-agent**. Deterministic task orchestration,
safety gates, transcript repair, and completion evidence surround the existing
conversation model; specialist routing remains a measured research variant.

## Documentation

Start at the **[documentation map](docs/DOCS-INDEX.md)**. Each topic has exactly
one canonical owner:

- [Architecture](docs/ARCHITECTURE.md) — services, the care-case kernel, contracts
- [Safety](docs/SAFETY.md) — risk tiers and the confirmation gate
- [Privacy](docs/PRIVACY.md) — what is stored, what is never seen
- [Research record](docs/RESEARCH.md) — the question and the measurements
- [Implementation status](docs/IMPLEMENTATION-STATUS.md) — what is real today
- [Evidence registry](evidence/README.md) — claims and their backing
- [Demo runbook](docs/DEMO.md) · [Release status](docs/agent/RELEASE-STATUS.md)

Contributors and reviewers: verification commands, configuration boundaries, and
environment-variable semantics live in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and
[docs/DEMO.md](docs/DEMO.md).
