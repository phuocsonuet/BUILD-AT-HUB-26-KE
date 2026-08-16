# Kề — Build@HUB Hackathon 2026 Pitch

Status: outline approved by the user on 2026-08-16. No slide images or PPTX have been generated.

Language assumption: English deck and English speaker script, with Vietnamese product UI shown unchanged.

Pitch format: 12 slides, 7:00 total pitch, followed by 3:00 Q&A.

## Slide 1 — Kề: Stay independent. Stay close. (0:20)

- Introduce Kề as a Vietnamese voice-first task assistant for older adults and their families.
- Positioning line: "The elder speaks. Kề coordinates. The right human confirms."
- Team: Thế Trường, Phước Sơn, Hoàng Giang.
- Role: cover; establish the product promise in one sentence.
- Visual idea: one strong product photograph, logo, and the two-sided promise; minimal text.
- Required image:
  - Kề hero photograph; strict input asset; preserve the person, device, and natural photographic treatment.

    ![Kề hero photograph](../../frontend/public/images/landing/ke-listens-hero.png)

## Slide 2 — She owns a smartphone. She still has to wait for help. (0:45)

- Open with an anonymized real interview: a 68-year-old woman in Vinh uses a smartphone and Zalo, but needed family to set medication reminders and still needs help sharing her location.
- Widen from one person to the research pattern: 8/8 interviewees used smartphones and Zalo; 8/8 described forgetting basic operations; 7/8 gave a concrete recent example of relying on family or a neighbor for help.
- Problem statement: current apps give older adults more features, but not more independence.
- Source/limit: team interviews, n=8, women aged 64–84 in Hà Tĩnh/Vinh; directional discovery, not a representative survey.
- Role: problem and opportunity; emotional opening followed by original evidence.
- Visual idea: a large quote/story card leading into three evidence numbers.

## Slide 3 — One voice for the elder. One clear list for the family. (0:35)

- Older adult: speak naturally in Vietnamese, see one next step, and keep control.
- Family: see only coordination state—what is done, waiting, or needs approval—not a private transcript.
- Value: fewer confusing taps, fewer repetitive support calls, and safer follow-through.
- Boundary: Kề does not diagnose, prescribe, surveil, or claim that a handoff is complete without evidence.
- Role: value proposition / product reveal.
- Visual idea: the elder and caregiver screens side by side with a single connection line between them.
- Required images:
  - Elder main screen; strict input asset; preserve Vietnamese UI text and proportions.

    ![Elder main screen](../../docs/competition/2026/screenshots/02-elder-main-mobile-390x844.png)

  - Caregiver dashboard; strict input asset; preserve Vietnamese UI text and proportions.

    ![Caregiver dashboard](../../docs/competition/2026/screenshots/06-caregiver-dashboard-auth-desktop-1440x900.png)

## Slide 4 — Safety is the workflow, not a warning label. (0:40)

- Flow: Vietnamese voice/text → durable task state → deterministic safety gate → sandbox provider/human handoff → evidence-backed status.
- The model can converse, but code decides whether an action is self-service, requires confirmation, or must be blocked/escalated.
- Differentiator: the elder and family meet the same confirmation gate; family approval cannot bypass safety.
- Product truth: prepared, handed off, waiting, and completed are different states.
- Role: system design / mechanism.
- Visual idea: one clean left-to-right architecture with a highlighted confirmation gate and two human approval paths.

## Slide 5 — Start with the families already carrying the care load. (0:30)

- Market context: Vietnam had 12.6 million people aged 60+ in 2021 and is projected to reach 22 million by 2038.
- Initial user: Vietnamese adults aged 60+ who use a smartphone but struggle with multi-step tasks.
- Initial payer: an adult child living or working away from the parent and coordinating care remotely.
- Beachhead: urban and peri-urban households already using Zalo, reached through trusted family and clinical/community channels.
- Source/limit: UNFPA Vietnam population figures are external market context, not Kề traction.
- Role: target market / beachhead.
- Visual idea: concentric target rings—older adult user, remote adult-child payer, trusted distribution partners.

## Slide 6 — Trust is the go-to-market channel. (0:30)

- Phase 1: recruit pilot households through caregiver communities, alumni networks, and referrals from people already trusted by families.
- Phase 2: distribute through geriatric clinics, elder-care centers, pharmacies, and community health networks; all are target categories until signed.
- Phase 3: B2B2C through employers and insurers supporting employees with aging parents.
- Activation loop: family introduces Kề → elder completes one useful voice task → family sees truthful status → both invite another household.
- Next validation: a consented 14-day household pilot testing comprehension, regional speech, repeat use, and willingness to pay.
- Role: marketing / go-to-market strategy.
- Visual idea: three-stage trust funnel with the household at the center.

## Slide 7 — Kề is coordination, not another health dashboard. (0:35)

- Zalo/family calls: trusted and familiar, but manual and easy to lose context.
- Generic voice assistants: convenient, but not designed for Vietnamese elder UX or family approval.
- Medication/reminder apps: useful but narrow and still menu-driven.
- Remote monitoring: informs caregivers, but can reduce elder autonomy and raise privacy concerns.
- Kề's position: Vietnamese voice-first family coordination where sensitive actions require the correct human confirmation.
- Defensible mechanism: local Vietnamese speech + durable task state + one deterministic, bidirectional confirmation gate.
- Role: market analysis / competitive positioning.
- Visual idea: a simple 2×2 map—elder autonomy vs caregiver control; generic utility vs family coordination—with Kề alone in the autonomy + coordination corner.

## Slide 8 — A household subscription, with commerce only after consent. (0:35)

- Subscription hypothesis paid by the adult child: 99k / 199k / 299k VND per month, to be tested in the pilot.
- Planned second line: referral or fulfilment fee only when a family-approved request is actually completed by a partner.
- Planned B2B2C line: per-household pricing for employers, insurers, and hospital loyalty programs.
- Explicitly declined: selling personal or conversation data.
- Illustrative economics—not traction: at 1,000 households and a 159k VND blended monthly ARPU, subscription MRR would be 159 million VND before partner revenue; local speech limits variable cloud cost.
- Role: financial model / business model.
- Visual idea: revenue stack on the left, transparent 1,000-household scenario on the right, with "hypothesis" labels visible.

## Slide 9 — Built by technologists, checked by geriatrics. (0:25)

- Thế Trường — BSc Data Science student, VinUniversity; NLP and evaluation.
- Phước Sơn — IT student, VNU-UET; full-stack product and agent engineering.
- Hoàng Giang — incoming BBA student; customer discovery and business model.
- Clinical advisor: BSCKII Nguyễn Thị Thanh Bình — Vice Head, Department of Neurology and Alzheimer Disease, National Geriatric Hospital; clinical scope and elder-safety review.
- Role: team / why us.
- Visual idea: four concise profile cards; proof of role instead of long biographies.

## Slide 10 — The prototype is real. The clinical claims are not. (0:35)

- Built now: interactive five-scenario demo; Vietnamese text and local voice; durable task state; deterministic safety gate; elder and family interfaces.
- Evidence now: 8 discovery interviews; reproducible synthetic Vietnamese benchmarks and red-team tests; 32/32 benchmark cases correct after routing guidance, with limitations visible.
- Not claimed: customers, revenue, clinical effectiveness, production integrations, or a real Vietnamese elder-speech corpus.
- Next 90 days: consented elder voice sessions, 14-day household pilot, pricing interviews, and one partner letter of interest.
- Next 6–12 months: validate retention and unit economics, then expand through B2B2C distribution.
- Role: current status and roadmap.
- Visual idea: a three-column "Built / Proven / Next" timeline with a visible line between product evidence and future clinical validation.

## Slide 11 — Live demo: one request, five moments of truth. (1:00)

- Demo request: "Kề ơi, đặt lịch khám cho bà tuần sau."
- Moment 1: Kề captures the goal and asks only for missing information.
- Moment 2: it repeats back any meaningful detail that speech recognition may have changed.
- Moment 3: the safety gate requests the correct confirmation.
- Moment 4: Kề performs a sandbox handoff and labels it honestly.
- Moment 5: the family sees whether the task is waiting, handed off, or completed—with evidence.
- Backup scenarios for Q&A: change the plan, lost outside, suspicious request, emergency/115 boundary.
- Role: technical demo transition and narration; the live product carries the visual proof.
- Visual idea: five numbered states with a large "LIVE DEMO" cue and a small fallback screenshot if the live path fails.

## Slide 12 — Let older adults ask for help without giving up control. (0:30)

- Close the opening story: next time she forgets the steps, she can speak—and remain the person making the decision.
- Ask 1: introductions to 20–30 pilot households and one trusted distribution partner.
- Ask 2: support to run the consented 14-day pilot and validate willingness to pay.
- Ask 3: incubation and clinical/product mentorship to move from a safe prototype to a measured service.
- Final line: "Kề — close beside, never taking over."
- Role: closing / call to action / Q&A holding frame.
- Visual idea: return to the hero image with three concise asks and the closing line.
- Required image:
  - Kề hero photograph; strict input asset; may be cropped differently from Slide 1 but must preserve the original subject and device.

    ![Kề hero photograph](../../frontend/public/images/landing/ke-listens-hero.png)

## Evidence and claim notes

- Competition-required 12-slide content and scoring: user-provided Build@HUB rules Google Doc.
- Original discovery evidence: user-provided interview Google Sheet; n=8, all women, ages 64–84, concentrated in Hà Tĩnh/Vinh; use only as directional research.
- Market context: UNFPA Vietnam, "UNFPA’s interventions towards the development of a care ecosystem for older persons in Vietnam" (12.6 million aged 60+ in 2021; projection of 22 million by 2038).
- Advisor title: official National Geriatric Hospital profile and department page for BSCKII Nguyễn Thị Thanh Bình.
- Product mechanism and limitations: repository `README.md`, `PRODUCT.md`, `docs/RESEARCH.md`, and evidence registry.
- Any financial number is an explicitly labeled scenario or hypothesis, not traction.

## Required source-image mapping for approval

- Slide 1: `frontend/public/images/landing/ke-listens-hero.png` — strict content asset.
- Slide 3: `docs/competition/2026/screenshots/02-elder-main-mobile-390x844.png` — strict UI asset.
- Slide 3: `docs/competition/2026/screenshots/06-caregiver-dashboard-auth-desktop-1440x900.png` — strict UI asset.
- Slide 12: `frontend/public/images/landing/ke-listens-hero.png` — strict content asset, alternate crop allowed.
