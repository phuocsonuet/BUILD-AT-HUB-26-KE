# Round 1 feedback → remediation plan

**Result:** division rank 8, overall rank 16. Judges liked the market and the
timing. Everything they criticised traces to one cause.

## The root cause

`PRODUCT.md` says every surface must survive three readers: a judge skimming, a
researcher checking whether a number is honest, and a caregiver at 2am. We built
for readers 2 and 3. The submission is a research artifact wearing a pitch deck.

Judges are reader 1, and reader 1 got lost. That single miss produced four of the
six comments. The other two — no clinical person on the team, no revenue model —
are real gaps, not presentation problems.

| Judge said | Real cause | Fix |
|---|---|---|
| No medical/mental-health expertise on the team | True. All-engineering team. | F1 |
| Missing monetization of doctor visits, medicine delivery | Deliberately omitted — the ledger forbids claiming what `DEMO_MODE` can't do | F3 |
| Tone down complex medical specs | Built for the researcher-reader | F4 |
| Show why this team, and how it scales in SEA | Never written. `[ĐIỀN]` placeholders throughout. | F5 |
| Swap mock/simulated data for verifiable research | Tracks 1–5 are synthetic speakers; Track 6 unexecuted | F2 |
| Slides visually messy | Bullet dump, six dense slides | F6 |

## What does not change

The claim discipline stays exactly as strict. (The former `00-claim-ledger.md`
was deleted in TASK-006; the evidence registry under `evidence/` and
`docs/agent/RELEASE-STATUS.md` now own claim state.) Restraint is not
what cost us the round — burying the business under the restraint did. Nothing
below authorises a claim we cannot evidence. A *plan* labelled as a plan has
always been allowed; we simply never wrote one for revenue.

---

## F1 — Clinical authority (highest leverage, lowest cost)

Fixes the most damaging line in the feedback. Two actions:

1. **Accept the mentor offer.** A judge volunteered. Reply within the week, with
   a specific ask, not a thank-you note. Ask: intro to a geriatrician, and a
   review of the wellbeing-indicator thresholds.
2. **Recruit one clinical advisor with a named role.** Targets, in order:
   Bệnh viện Lão khoa Trung ương (national geriatric hospital), geriatrics or
   nursing faculty at ĐH Y Hà Nội / ĐH Y Dược TP.HCM, or a clinical
   psychologist for the communication-analysis side.

   The role is concrete, not decorative: reviews the `OBSERVE` 4.5 / `FOLLOW_UP`
   5.5 thresholds, signs off on all elder-facing safety copy, and **co-authors
   Track 6**.

That last clause is the point. Track 6 is currently "committed work seeking a
speech/AI lab and a qualified clinical partner." One signature converts it to
"has a clinical partner," which is a different sentence entirely.

**Done when:** advisor named on the team slide with affiliation and role, and
Track 6 lists a clinical co-author.

**Effort:** a week of outreach. Start today — this one has a lead time we don't
control.

## F2 — Real primary research

"Mock/simulated data" is the fair hit. Every number we have comes from synthetic
speakers or TTS round-trips. Three things, cheapest first:

1. **25–30 semi-structured caregiver interviews.** Recruit through Vietnamese
   caregiver Facebook groups, university alumni networks, ward health stations
   (trạm y tế phường). Ask what they actually do today, what they pay for today,
   and what they'd stop doing if a tool existed. Output: a coded findings doc
   with quotes.

   This is verifiable primary research, it costs two weeks and no money, and it
   converts the whole deck from "we think" to "we asked 30 families." It also
   feeds F3 — pricing comes out of these interviews, not out of a spreadsheet.

2. **8–12 real elder voice sessions**, with consent, under the Track 6 protocol.
   Even n=10 gives a real syllable WER to put beside the 6.63% synthetic figure,
   and kills the "simulated" objection at its source. Needs F1's advisor for
   the consent process.

3. **One letter of interest** from a pharmacy chain, clinic, or elder-care
   centre. Verifiable, external, and doubles as business-feasibility evidence.

**Done when:** the deck's evidence line reads "30 caregiver interviews, 10 elder
speech sessions, 1 partner LOI" instead of a test-pass count.

**Effort:** 3–4 weeks, mostly recruitment latency. Second-highest priority after F1.

## F3 — Revenue architecture

The judge pointed exactly at what we already touch and refuse to monetise: rides,
medicine, doctor visits. The asset is not the voice interface. **The asset is the
confirmation gate** — a family-approved, qualified intent to transact, which is
the most expensive thing to acquire in any commerce funnel and we generate it as
a byproduct of safety.

Four lines, written as a model with unit economics, all labelled as plan:

| Line | Mechanism | Status |
|---|---|---|
| Household subscription | Adult child pays, not the elder. Existing 99k/199k/299k hypothesis — now priced against F2 interviews. | Hypothesis, needs pilot |
| Fulfilment take-rate | Approved request → pharmacy delivery, ride, home-nursing visit, at-home lab draw. Referral fee or commission per completed order. | Design only. No partner signed. |
| B2B2C distribution | Per-seat to insurers, hospital loyalty programmes, corporate benefits for employees with aging parents. | Design only |
| Data licensing | **Explicitly declined.** Say so on the slide. | Not pursued |

Declining the data line out loud is a credibility move, not a lost opportunity —
it is the one moment where our privacy positioning becomes a business statement
instead of a constraint.

Numbers we must produce: ARPU, orders per household per month, take-rate per
category, CAC by channel, and gross margin. Margin is our quiet advantage —
speech runs locally at near-zero marginal cost; only the LLM call is variable.

Every partner name stays a *category* until someone signs. `DEMO_MODE` stays on.

**Done when:** one revenue slide plus a two-page model in the proposal, with
every unsigned partner labelled.

**Effort:** 2–3 days desk work, after F2 interviews land.

## F4 — Two-layer narrative

Stop making one document serve the judge and the researcher. Split it.

**Layer 1 — the pitch.** No safety-gate architecture, no consent versioning, no
WCAG, no WER, no track numbers. The technical rigour appears as exactly one
sentence of *consequence*: "Nothing risky happens until a family member says yes
— and the riskiest things, the elder cannot approve for themselves." That single
line sells the whole safety system to an investor. The other 40 lines do not.

**Layer 2 — the appendix.** Everything currently on the slides moves here intact.
Nothing is deleted; the tracks are our defence the moment a judge probes.

Rule of thumb for layer 1: if a sentence contains a file path, a percentage
without a plain-language consequence, or a term the judge would have to look up,
it belongs in layer 2.

**Effort:** 1 day. Do it after F3 so the business content exists to promote.

## F5 — Team and SEA scaling

Two slides that were never written.

**Why this team.** Fill every `[ĐIỀN]`. For each member, one line of relevant
proof, not a job title. The all-engineering composition stops being a weakness
the moment F1's advisor is on the slide beside them — show the gap as closed,
not as absent.

**How it scales.** The honest thesis: what's hard to build is the Vietnamese
speech layer plus the two-sided coordination model. The coordination model and
the gate are language-independent; the speech layer is the per-market cost. So
the expansion unit is "swap the speech layer and the kinship/honorific model" —
one measurable engineering cost per country, not a rebuild.

The market argument is stronger than "Asia is aging," which every deck says:
SEA combines high adult-children-living-apart rates with undiminished family care
obligation and large overseas-worker populations. That is precisely the customer
we already serve — the remote adult child who pays.

Suggested sequence, each with a stated reason: Vietnam → Philippines (overseas-
worker children, high willingness to pay, English-adjacent) → Indonesia (largest
absolute) → Thailand (most aged in SEA). **Verify each statistic before it goes
on a slide** — ledger rules apply to expansion claims too.

**Effort:** 1 day plus stat verification.

## F6 — Deck rebuild

Current deck is six dense slides of bullets. Target:

- One idea per slide. If it needs two ideas, it's two slides.
- One large number or one screenshot per slide, not both, never a table.
- The `/elder` and `/caregiver` screenshots side by side get a full slide of
  their own — the two-screens-are-one-system point is the strongest visual we
  have and it currently shares a slide with a tech stack list.
- Sources as small numbered superscripts, not inline URLs.

Reuse the product's existing design system rather than inventing a deck style:
Be Vietnam Pro, the shipped palette, the seven spot illustrations in
`frontend/src/components/Illustrations.tsx`. The deck should look like the
product, which also silently answers "did they really build this."

**Effort:** 3 days. Last, because it renders the other five.

---

## Sequencing

Ordered by lead time, not by importance — F1 and F2 have latency we don't control
and must start immediately even though F3–F6 are what the judges will read.

| Order | Item | Blocking? | Effort |
|---|---|---|---|
| 1 | F1 — mentor reply + advisor outreach | Blocks F2's elder sessions and Track 6 | Start day 1 |
| 2 | F2 — caregiver interviews | Blocks F3 pricing | 3–4 weeks |
| 3 | F3 — revenue model | Blocks F4 | 2–3 days |
| 4 | F5 — team + SEA | Independent | 1 day |
| 5 | F4 — narrative split | Needs F3 | 1 day |
| 6 | F6 — deck rebuild | Needs all | 3 days |

## Open items for the team lead

- Confirm whether we advanced, and the round-2 deadline. Everything above scales
  to the calendar; F2's interview count is the first thing to cut if it is short.
- Confirm which competition this feedback came from. The English, investor and
  SEA framing does not match the Sáng tạo trẻ 2026 rules in this folder. If it is
  a separate track, these fixes still apply, but the Vietnamese submission docs
  need mirroring rather than replacing.
