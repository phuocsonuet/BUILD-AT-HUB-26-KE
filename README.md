# Kề

**A Vietnamese voice layer between an older adult and their family.**

*Kề* — as in *kề bên*, to be close beside someone.

Built for Build@Hub 2026.

---

## The problem

In Vietnam, about 97% of elder care is carried by family. The adult child usually
works in another city. The parent usually has a feature phone, or a smartphone
they don't really use — roughly 4 in 10 Vietnamese older adults have one at all.

So care coordination happens by phone call. Either too many calls, or one too
late. And the small things — a reminder, a refill, a ride to the clinic — either
wait for the weekend or don't happen.

Apps aimed at this problem usually ask the older adult to learn menus, or ask the
family to accept surveillance. Kề does neither.

## What Kề does

The older adult **speaks, in Vietnamese**. One microphone button, big text, one
thing per screen. They say what they need — set a reminder, ask what's scheduled
today, reach someone, arrange a ride, flag that medicine is running low.

Kề turns that into a clear, explicit request, **repeats it back**, and waits.

The family sees a dashboard of **coordination state** — last check-in, what the
parent handled themselves, what is actually waiting on a family decision. Not a
transcript of their parent's private life.

Success looks like: a family that calls at the right moment instead of calling
constantly, and an older adult who completed something themselves.

## What makes it different

**1. The confirmation gate runs in both directions, and it is the same gate.**

Anything high-risk cannot be approved by the elder for themselves. It surfaces on
the family's side with an *Đồng ý / Từ chối* pair — and those buttons are a second
door onto the exact same safety gate the AI model has to pass through, never a way
around it. One gate, two doors.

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

Every action stops at **coordination or a handoff**. Nothing is silently completed
on someone's behalf:

| Request | What Kề actually does | What it never claims |
|---|---|---|
| Appointment | Records a clinic-contact request after family approval; may show a phone/link handoff | That a clinic confirmed or booked anything |
| Ride | Shows an estimate, then hands off to the ride app or a phone number | That a car was ordered or a ride happened |
| Pharmacy refill | Records for the family that medicine is running low | That medicine was bought, ordered, or delivered |
| Bill | Updates Kề's own reminder record | That a bill was paid anywhere in the real world |

## Try it

Kề is a web app with two surfaces meant to be seen side by side — `/elder` in one
window, `/caregiver` in another. The point of the demo is that they are one
system.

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

The agent is intentionally **flat**: one prompt holding the whole gated tool
registry. The router-plus-specialist alternative was built and measured; it ties
on tool selection, loses on argument accuracy, and costs an extra model call and
~1.9 seconds. It stayed a research variant.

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
