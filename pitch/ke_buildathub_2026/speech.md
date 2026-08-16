# Kề — 7-minute pitch script

## Slide 1: Kề

Good afternoon. We are Kề. In Vietnamese, *kề bên* means staying close beside someone. Kề is a voice-first assistant that helps an older adult complete everyday tasks independently, while the right family member confirms anything sensitive. The elder speaks. Kề coordinates. The right human confirms.

## Slide 2: She owns a smartphone. She still has to wait for help.

This started with a woman we interviewed in Vinh. She is 68, uses a smartphone and Zalo, and follows videos online. But she still needed family to set medication reminders and help her share her location. Her problem is not access to technology. It is that every useful action is hidden behind steps she may forget.

Across eight interviews, all eight used smartphones and Zalo, all eight described forgetting basic operations, and seven had recently needed a family member or neighbor for a concrete task. This is small, directional research—not a national survey—but the pattern was consistent: more features did not create more independence.

## Slide 3: One voice for the elder. One clear list for the family.

Kề gives each person the interface they need. On the left, the older adult gets one large button, natural Vietnamese voice, and one next step. On the right, the family sees only coordination state: what happened, what is waiting, and what needs approval.

They do not receive a transcript of a private life. Kề is not a diagnostic system or a surveillance dashboard. It is a coordination layer that lets the older adult act and lets the family help at the right moment.

## Slide 4: Safety is the workflow, not a warning label.

Here is what makes Kề different. A spoken goal becomes durable task state, so the system remembers what is known, what is missing, and what changed. Then every possible action passes through a deterministic safety gate.

The language model can have the conversation, but code decides whether Kề may proceed, must ask for confirmation, or must block and escalate. Family approval cannot bypass that gate. And Kề distinguishes prepared, handed off, waiting, and completed. It never calls a simulation “done.”

## Slide 5: Start with the families already carrying the care load.

Vietnam had 12.6 million people aged 60 or older in 2021, projected to reach 22 million by 2038. But our first market is deliberately narrower: a smartphone-using older adult and an adult child who coordinates care from another home or city.

We start with Zalo-connected urban and peri-urban households, where the behavior already exists and the pain is visible. The older adult is the user. The adult child is the initial payer.

## Slide 6: Trust is the go-to-market channel.

Older adults do not adopt a new care product because of an advertisement. They adopt it because someone they trust introduces it. We begin with pilot households recruited through caregiver communities and trusted referrals. Then we validate distribution through geriatric clinics, elder-care centers, pharmacies, and community health networks. Later, employers and insurers can reach workers caring for aging parents.

Every partner category on this slide is a target, not a signed deal. The next step is a consented 14-day household pilot.

## Slide 7: Kề is coordination, not another health dashboard.

Families already use calls and Zalo, but the work is manual and context disappears. Generic voice assistants are convenient, but they are not designed around Vietnamese elder interaction and family approval. Reminder apps solve one narrow task. Monitoring products inform the caregiver, but can take autonomy away from the elder.

Kề occupies a different position: high elder autonomy with family coordination. Our defensible mechanism combines local Vietnamese speech, durable task state, and one confirmation gate shared by both sides.

## Slide 8: A household subscription, with commerce only after consent.

Our first revenue model is a household subscription paid by the adult child. We will test 99, 199, and 299 thousand dong per month in the pilot. A second line can come from a completed pharmacy delivery, ride, home-care visit, or similar service—but only after family approval and only after a real partner completes it.

The equation is transparent: one thousand households at a blended 159 thousand dong gives 159 million dong in monthly subscription revenue. This is an illustrative scenario, not traction. And one revenue line is explicitly excluded: we will not sell personal or conversation data.

## Slide 9: Built by technologists, checked by geriatrics.

Our team covers the core work. Thế Trường studies Data Science at VinUniversity and leads NLP and evaluation. Phước Sơn studies IT at VNU-UET and built the full-stack product and agent system. Hoàng Giang brings customer discovery and the business model.

We are advised on clinical scope and elder-safety language by BSCKII Nguyễn Thị Thanh Bình, Vice Head of Neurology and Alzheimer Disease at the National Geriatric Hospital. We are young builders, but we know which decisions require clinical judgment.

## Slide 10: The prototype is real. The clinical claims are not.

What exists today is a working five-scenario demo, local Vietnamese voice, durable task state, the deterministic safety gate, and both elder and family interfaces. We also ran eight interviews and reproducible synthetic benchmarks; after routing guidance, the system completed all 32 benchmark cases correctly.

What does not exist is equally important: no customers, no revenue, no clinical-effectiveness claim, and no real provider execution. In the next 90 days, we will test real elder speech with consent, run the 14-day household pilot, validate pricing, and secure one partner letter of interest.

## Slide 11: Live demo: one request, five moments of truth.

Let me show you one request: “Kề ơi, đặt lịch khám cho bà tuần sau.” Watch for five moments. Kề captures the goal. It asks only for missing information. It confirms any meaningful detail it may have heard incorrectly. The safety gate requests the correct human decision. Then the system labels the handoff and final status honestly.

[Switch to the live demo. Run the appointment scenario. If time is short, show the final task state and evidence.]

That same state machine also handles a changed plan, being lost outside, a suspicious request, and the emergency boundary without pretending that opening a map means arriving home or that showing 115 means a call was placed.

## Slide 12: Let older adults ask for help without giving up control.

Return to the woman from Vinh. The next time she forgets the steps, she should not have to wait for someone to take over her phone. She should be able to speak, understand what will happen, and remain the person making the decision.

We are asking for introductions to 20 to 30 pilot households, one trusted distribution partner, and support to run a measured 14-day pilot. Kề means close beside—never taking over. Thank you.

## Q&A preparation

**Is Kề a medical device?** No. It does not diagnose, prescribe, recommend medication changes, or claim clinical effectiveness. It coordinates tasks and applies deterministic safety boundaries.

**Why will families pay?** This is a hypothesis to validate. The payer is the adult child already spending time coordinating repeated tasks. The pilot will test willingness to pay at three price points and measure repeat use.

**What is technically defensible?** The moat is not a chatbot. It is the combination of local Vietnamese speech, durable task state, truthful evidence-backed action states, and the same bidirectional confirmation gate for elder and family.

**What happens if speech recognition is wrong?** Spelling-only repairs can apply silently. Any repair involving medication, dose, date, time, phone number, address, person, place, or emergency language pauses and asks the elder to confirm exactly what Kề heard.

**What data do families see?** Coordination state, not private conversation transcripts. They see what is waiting or requires action. Personal data is not a revenue line.

**What evidence is real today?** The product, tests, and eight discovery interviews are real. Benchmarks are synthetic or text/TTS-based. There is no clinical validation or real elder-speech corpus yet; that is the next study.
