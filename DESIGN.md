# Design

Recorded from the shipped build, not from intentions. Where this file and the
code disagree, the code is right and this file is stale.

Three surfaces share one token set and one typeface. They do not share a
composition: `/` persuades, `/caregiver` and `/elder` are operated. The tokens
below are the contract between them; everything under "Surfaces" is local.

## Tokens

All colour lives in `frontend/src/app/globals.css` as CSS custom properties,
declared three times — `:root`, `@media (prefers-color-scheme: dark)` on
`:root:not(.light)`, and `.dark` for a manual toggle. The last two must stay
identical; `frontend/tests/contrast.test.mjs` asserts it, then checks 32 pairs
per theme against WCAG AA. **No component hard-codes a hex value or a Tailwind
colour ramp.** Adding a colour means adding a token and a pair to that test.

| Role | Light | Dark | Used for |
|---|---|---|---|
| `background` | `#ffffff` | `#0d1614` | the page |
| `foreground` | `#12211d` | `#e9f1ee` | body text |
| `surface` | `#f4f7f6` | `#14211e` | a band set off from the page; the dashboard ground |
| `surface-alt` | `#e9efed` | `#1c2c28` | a track behind a fill |
| `card` | `#ffffff` | `#1b2b27` | a card, always a step above `surface`, never equal |
| `primary` | `#1f6f5c` | `#5fc2a4` | the action colour, links, figures |
| `accent` | `#e6f2ee` | `#16302a` | a tinted fill inside a drawing or a chip; **not** a ground behind one |
| `muted-foreground` | `#5c6e68` | `#9aada7` | secondary text |
| `border` | `#c4d0cc` | `#2d3f3a` | every hairline |
| `border-strong` | `#7c8c87` | `#6d827c` | a border that must read as an edge |
| `field` / `field-foreground` / `field-muted` | `#1a5c4c` / `#ffffff` / `#b9d8ce` | `#14332c` / `#e9f1ee` / `#93b8ac` | a saturated band that owns a whole region and carries its own foreground |
| `ok` · `attention` · `urgent` (+ `-soft`) | see file | see file | state, **never colour alone** |
| `wash` · `primary-dark` · `urgent-foreground` | see file | see file | elder app only |

`--radius` is `0.75rem`. Pills (`rounded-full`) are for controls only.

**Status is never a hue on its own.** Every state carries a word, and usually a
dot. This product reports on someone's health and red/green is the commonest
form of colour blindness.

## Type

**Be Vietnam Pro** (400/500/600/700), self-hosted through `next/font`. This is a
functional commitment, not a stylistic one: it ships a real `vietnamese` subset
with correctly drawn stacked diacritics, and faces without one fall back
per-glyph mid-word.

- Body leading is **1.6**, set on `body`. Headings floor at **1.25**. Both exist
  because Vietnamese stacks two marks on one vowel (ế, ộ, ữ) and anything
  tighter collides with the line above.
- **The leading floor is enforced in `@theme`, not in `@layer base`.** It has to
  be. Tailwind welds a line-height to every font-size utility — `text-4xl` is
  36/40, `text-5xl` and up are 1.0 — and a utility beats `@layer base` in the
  cascade regardless of selector. The `h1 { line-height: 1.25 }` this file
  described lived in that base block and had **never once applied**: every
  display heading on the landing page shipped between 1.0 and 1.2, the hero
  worst at exactly 1.0, for as long as the page existed. Overriding
  `--text-3xl--line-height` through `--text-7xl--line-height` fixes every caller
  in all three surfaces at once. An unlayered `h1, h2, h3` rule does not survive:
  the build's optimizer folds it back into the base block it was written to
  escape.
- Tracking tightens as size grows and is never positive: `-0.035em` at display,
  `-0.03em` at section headings, `-0.02em` at sub-headings, `0` at body.
  Tracking moves letters sideways, so it never endangers a diacritic.
- Uppercase is not used for Vietnamese UI labels. At 12px the marks collapse
  into the cap height — `Cập nhật` reads, `CẬP NHẬT` does not.
- Body measure sits between 44 and 60ch depending on column; `text-pretty` on
  paragraphs, `text-balance` on headings.

## Chrome and motion

`.chrome` is a translucent layer content scrolls under: `background` at 88%,
`blur(20px) saturate(140%)`. 88% rather than 72% because content passes beneath
it. `.scroll-edge` fades the boundary instead of drawing a divider.

`.pressable` is the one press treatment: colour eases over 150ms, the scale
snaps instantly, because feedback that fades in arrives late. The elder app is
deliberately out of scope — a 64px target does not move under the finger.

`.overlay` is the one panel treatment. Enter and exit are a single declaration,
so a panel leaves by the path it arrived on; `display` rides the transition with
`allow-discrete`, which is why the elder drawer is mounted always and switched
with `data-open` rather than rendered conditionally. Every overlay in the elder
app is `absolute` and bound to the app root — none of them are `fixed`, because
the app is a region of a page, not the page.

`prefers-reduced-motion`, `prefers-reduced-transparency` and `prefers-contrast`
all have real branches, not stubs. Reduced motion is a gentler equivalent rather
than a stop: a panel still cross-fades and a spinner still spins, and only travel
across the screen is removed. A visible focus ring at 3:1 is global.

## Surfaces

### `/` — the landing page (Persuade)

The page is the family's own questions, each answered twice: once by what Kề
does, once by the evidence and its stated limit.

The page exists in two languages. `/` is Vietnamese and canonical; `/en` is the
same composition with `locale="en"`. Every word lives in
`frontend/src/content/landing.tsx` and nothing but structure lives in the
component — a sentence written into `LandingPage.tsx` ships in one language only.
`content-safety.test.mjs` asserts eight named limits in both languages, because a
translation is the cheapest place to lose a caveat. Only this surface is
translated: the speech models, agent prompt and safety-gate phrase lists are
Vietnamese, so an English `/elder` would advertise a product that does not exist.

- **Refused by name**, because this page shipped all of them once: an eyebrow
  above any heading; a grid of icon-chip cards; a numbered step row; a hero stat
  strip; alternating image-left/image-right feature rows; one uniform section
  rhythm. All still refused.
- **Colour commits at page scale — now at three points, not two.** `field` owns
  three full-bleed bands: the first viewport, the medication question at the
  midpoint of the run, and the limits section. `surface` owns three more. Roughly
  40% of the page is a saturated field, up from 25%.

  The middle band is what changed and why. Colour used to commit only at the two
  ends of the reading, which left the entire spine of the page — six questions
  of it — as black text on white separated by hairlines. That is restraint
  applied to the visual register, where it buys nothing: a page can commit its
  own colour at page scale without claiming one thing more than its sentences
  do. The medication question takes it because it is the one whose figure is
  hoisted and whose caveat is the point. On the band that figure is
  `field-foreground`, not `primary` — the product's green all but disappears
  there, which the `btnOnField` note already recorded for buttons.
- **The six questions are set at `text-4xl sm:text-5xl`**, one step under the
  hero rather than two. They are a family member's own words and they are the
  page's spine; two steps down left the longest stretch of the page with no
  display type in it at all.
- `accent` appears only as the ground inside the drawings.
- **The six questions are six shapes**, not one component called six times:
  a split, a quiet full-width sequence, a focal row with the page's one hoisted
  display figure, a mirrored split, a row on its own `surface` band, and a
  tightest close. Padding varies from `py-14` to `py-24`.
- **Figures are quoted inside their sentences** at `font-semibold
  text-foreground`. Exactly one figure on the page is hoisted out and set at
  display scale, and it is the one whose caveat is the point.
- **Every statistic carries a `[n]` marker** linking to `#source-n`, and any
  statistic from a narrow sample carries its limit as visible copy. The seven
  sources live in `frontend/src/content/landing.ts`; the page never states a
  number the file does not source.
- **Structure is hairlines**, not cards — everywhere except `#thu-truoc`. That
  section renders the two apps, and the two apps are made of cards; drawing them
  as hairlines would be a picture of a product that does not exist. It is the one
  place on this page where a bordered surface is correct, and the refusal stands
  everywhere else.
- **`#thu-truoc` — the two screens, working.** PRODUCT.md principle 5 says the
  two surfaces are one system; the page used to offer two doors and make the
  reader pick one without seeing either. The section is built from
  `elder/ElderUI.tsx` and `dashboard/Primitives.tsx` — the real components, not
  screenshots, so it themes in both modes, costs no asset, needs no capture
  pipeline, and cannot drift. Every string is canned and no backend is touched,
  which is what makes it the part of the product a visitor can always reach while
  the Render container is asleep.

  The reader presses the buttons; it does not autoplay. A gate you watch someone
  else pass through is a claim, and a gate you are stopped at is the thing
  itself.

  **Confirming the reminder does not flip the medication row.** A reminder is
  something ông bà set; taking medicine is something only ông bà can confirm. The
  row that stays put is the product's thesis, and an illustration that moved it
  would be exactly the overclaim PRODUCT.md forbids.

  The elder column is `background` on the section's `surface`, not `wash`. `wash`
  is the elder home's ground, but in the app it sits on `background` — on
  `surface` it measures 1.05:1 in dark mode, a fill doing no work with a hairline
  carrying the column. `/elder/page.tsx` frames the running app as `background`
  on `surface`, which is the relationship this mirrors. **The contrast suite
  cannot catch this class of problem: it asks whether text is legible, not
  whether a surface is distinguishable from the one beneath it.**
- **One authored moment**: the first viewport settles on arrival — a four-step
  stagger on the text, the photograph resting from a 1.06 scale a beat later,
  `cubic-bezier(0.16, 1, 0.3, 1)`. Nothing else on the page moves, apart from the
  one row that arrives in `#thu-truoc` on `.arriving`, which is the same class
  the caregiver feed uses and has a reduced-motion branch already. The keyframes
  describe only the origin, so a browser that never runs them shows a finished
  hero rather than an empty one.

  A scroll-driven reveal was built for the hoisted figure and **removed rather
  than shipped**. `animation-timeline: view()` needs no observer and no
  main-thread work, `CSS.supports` answers true, and every computed style
  resolves — but the ViewTimeline reports a null `currentTime` and the effect
  never applies. An entrance that cannot be shown to run is decoration in the
  stylesheet and nothing on the page. Motion below the fold needs an
  IntersectionObserver, which is a client component on a server-rendered page and
  should be chosen deliberately, not acquired as a side effect.
- **Photography** bleeds to the viewport edge with no frame, no radius and no
  shadow.

Stable anchors — `#evidence`, `#how-it-works`, `#safety`, `#sources` — are
asserted by `frontend/tests/content-safety.test.mjs` along with the safety
strings. They survive any restructuring. `#thu-truoc` joins them in the nav.
Below `lg` they are reachable from a scrollable strip under the hero, because the
header nav is a desktop row; the language switch rides in that strip too, since
it is hidden in the header below `sm`.

**Entering the demo.** Both doors open the real app with a fictional household,
and the screen for ông bà needs a microphone permission — both stated as visible
copy above the buttons rather than in a modal that interrupts a click the reader
already decided to make. The analytics service is a Render container the free
plan spins down, so `PublicDemoBootstrap` sends a HEAD to its health route from
any page that is not already an app surface, and both the demo links and the
bootstrap overlay explain the wait after four seconds instead of spinning
indefinitely. Four seconds because a warm start finishes well inside it, and a
message that appears when nothing was wrong teaches people to distrust the next
one.

**No `openGraph.images` yet, and that is a decision.** Title, description,
canonical and hreflang are set on both locales, which is what an unfurl leads
with. The image is missing because the only photograph is 1122×1402 and 1.8MB —
portrait where a card wants 1200×630 — and a generated card needs the Be Vietnam
Pro file at build time; without it the Vietnamese title renders through a
fallback face that draws stacked diacritics per-glyph, which is the exact failure
this product self-hosts a Vietnamese subset to avoid.

### `/caregiver` — the dashboard (Operate)

Expression never obscures the task. Brand lives in precision.

- One question per row, its answer in the tone colour, a dot beside it.
- A card's tone is a **1px full border** in that tone, at the same weight every
  other card is drawn with — never a thick side rail.
- No card inside a card. A group of readings is a `divide-y` list.
- Section headings are sentence case at `text-sm`, not tracked-out caps.
- Illustrative data is labelled `Dữ liệu minh họa` wherever it appears.
- Uncertainty is never collapsed: `Limitations` renders every code it is given.

### `/elder` — the elder app (Operate)

One thing per screen. 64px targets, big type, colour-only press feedback.
Borders stay at 1px even on the drawer, whose `shadow-2xl` already separates it.
`prefers-contrast: more` is where weight is added, not the default.

The four calm screens are one right-edge drawer, not four routes and not a
bottom sheet — the app fills the browser window rather than a phone frame, and a
sheet capped at 92% height across a 100rem container is the wrong shape for it.
Urgent help is deliberately not the drawer: it covers the app, has no gesture,
and dismisses only from a labelled control, because a screen someone reaches for
after a fall must not be throwable by a stray swipe. It also does not animate —
on that one path, arriving instantly is the feature.

## Illustration

Seven spot drawings in `frontend/src/components/Illustrations.tsx`, authored as
inline SVG rather than shipped as raster. Every colour is a token, so they read
correctly in both themes and there is no white plate to hide a PNG on; each
costs under a kilobyte.

Their vocabulary is deliberately the software's own — cards, status, speech,
waveforms — **never people**. A diagram that says what the software does is
honest about being a diagram; illustrated faces would claim a warmth the drawing
has not earned.

**They sit on the page with no ground behind them.** The seven used to share one
`--accent` blob, on the theory that a common field made them read as one set. It
did in light mode, where `#e6f2ee` on white is nearly invisible. In dark mode the
same token pair is `#16302a` on `#0d1614`, and it landed as a loud organic
splotch behind every drawing — a reminder that `contrast.test.mjs` asks whether
text is legible, not whether decoration is quiet. **Check both themes by eye; the
contrast suite cannot see this class of problem.** Each drawing now carries a
`viewBox` cut to its own geometry rather than a shared `320x240` that was up to
42% empty margin, so a drawing's rendered height is real and a row can be
balanced against it.

**One scale for the set: `SCALE` css pixels per viewBox unit, never a per-call
`max-w-*`.** A width set per call site scales that drawing by its own factor,
and a factor scales the strokes with it — the same `strokeWidth={3}` rendered
at 3.7px in one drawing and 6px in the one beside it, which is what made two
drawings in one row read as mismatched rather than as different sizes. At a
fixed scale every stroke on the page carries the same weight and a small object
draws small. A column that cannot fit a drawing at scale is the column to
widen; clamping the drawing puts it back at its own factor.

On the landing page they sit free, never inside a container. `max-w-lg` is the
ceiling and it is set once, on the shared `Frame`, not per call site — six call
sites each naming their own width is how the run once held a 128px drawing and a
628px one in the same section. A call site may constrain its wrapper to ask for
less; it cannot ask for more.

## The rules that outrank taste

1. A colour that is not a token does not exist. A token without a contrast pair
   in the test does not exist either.
2. Status is colour **and** a word.
3. A number without its source marker, or a narrow sample without its caveat, is
   an overclaim.
4. Nothing in the copy may say Kề detects, diagnoses, or warns.
5. Vietnamese sets the typographic floors — leading, case, and tracking direction
   are not stylistic choices here.
