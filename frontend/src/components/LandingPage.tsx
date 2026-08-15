/*
 * DIRECTION CONTRACT — the landing surface
 *
 * THESIS: the page is the family's own questions, each answered twice — once by
 * what Kề actually does, once by the evidence and its stated limit. It refuses
 * the marketing scaffold this page used to be: no eyebrow above any heading, no
 * grid of icon-chip cards, no numbered step row, and no six-of-the-same beat —
 * the six questions are deliberately six different shapes.
 * OWN-WORLD: the incumbent Kề palette committed at page scale — --field deep
 * green owns whole bands rather than tinting chips, --surface takes bands of its
 * own, white owns the rest. Be Vietnam Pro across four weights with a real scale
 * and tightened display tracking. Hairlines instead of card borders. The seven
 * authored SVGs at size, never inside a container.
 * STORY: a family member arrives already holding a question. They read it in
 * their own words, then what Kề does, then the evidence and its caveat. They try
 * the confirmation gate themselves. They leave knowing Kề coordinates and never
 * decides.
 * FIRST VIEWPORT: one full-bleed green band. Headline left at display scale, the
 * promise under it, the primary action first, the safety line last; the
 * photograph bleeds to the edge with no frame and no shadow, and the whole band
 * settles once on arrival.
 * FORM: question-led double answer — candidate 4 of 6 after re-roll, seed key
 * 31a21b33.
 * FINISH: unreviewed and undocumented is unfinished; this build ends with the
 * finish review, the verdict, and DESIGN.md.
 *
 * Every factual sentence, statistic, caveat and safety statement is the copy this
 * page already shipped. What is authored is the questions that carry them — a
 * family member's own words, which make no claim of their own.
 *
 * WHERE THE WORDS LIVE. Not here. `content/landing.tsx` holds both languages;
 * this file is the composition and nothing else. The page carried its Vietnamese
 * inline until an English version was needed and there was no seam to translate
 * at. A sentence added here rather than there ships in one language only.
 */

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import DemoRoleLink from "./DemoRoleLink";
import TwoScreens from "./TwoScreens";

import { LANDING, LOCALE_PATH, SourceMarker, type Locale } from "@/content/landing";
import { PRODUCT_NAME, t } from "@/lib/i18n";
import { DEFAULT_MARKET } from "../../../shared/market";
import {
    ConversationFadingOut,
    FamilyDashboard,
    PreparedThenConfirmed,
    RisingNeed,
    SpeakInstead,
    SpeechPattern,
    TooManyButtons,
} from "./Illustrations";

const btn =
    "pressable inline-flex min-h-13 items-center justify-center gap-2 whitespace-nowrap rounded-full px-6 py-3.5 text-base font-semibold";
const btnPrimary = `${btn} bg-primary text-primary-foreground hover:bg-primary/90`;
const btnSecondary = `${btn} border border-border-strong bg-background text-foreground hover:bg-surface`;
/* On the green bands the product's own primary green all but disappears, so the
   filled button borrows the band's foreground and the band becomes its label. */
const btnOnField = `${btn} bg-field-foreground text-field hover:bg-field-foreground/90`;
const btnOnFieldQuiet = `${btn} border border-field-muted text-field-foreground hover:bg-field-foreground/10`;

/* One display treatment for the six questions, so the varying shapes still read
   as one voice. Tracking tightens as the size grows; leading is the 1.25 floor
   two stacked Vietnamese diacritics need, and it comes from the font-size
   utilities themselves — see the note in globals.css @theme.

   A step up from the 3xl/4xl/2.5rem this ran at. The six questions are the spine
   of the page — a family member's own words, in their own voice — and they were
   set two full steps below the hero, which left the longest stretch of the page
   with no display type in it at all. */
const askClass = "text-balance text-4xl font-semibold tracking-[-0.025em] sm:text-5xl";
/* Full --foreground, not 80% of it. What Kề does is the answer the reader came
   for; an opacity tier invented a fourth text colour that no contrast check
   covers and set the most important paragraph on the page in it. */
const answerClass = "text-pretty text-lg leading-relaxed text-foreground sm:text-xl";
const evidenceClass = "text-pretty text-base text-muted-foreground";

/*
 * The six questions share a placement rule, not a shape.
 *
 * Grid order is set per cell rather than by DOM order, which lets the source
 * read in the order a phone needs — question, then what Kề does, then the
 * evidence, then the drawing — while a wide screen puts the reader's side
 * (question and evidence) in the left column and Kề's side (answer and art) in
 * the right. What each cell contains, how tall it is, and what ground it sits on
 * is decided per question below.
 */
const askCell = "lg:col-start-1 lg:row-start-1";
const answerCell = "lg:col-start-2 lg:row-start-1";
/* Row two bottom-aligns. The two cells hold a paragraph and a drawing, which
   never agree on height, and top-aligned the shorter one left its slack at the
   foot of the section where it reads as the page running out. Anchored to the
   row's baseline, the same slack sits between the rows and reads as spacing. */
const evidenceCell = "lg:col-start-1 lg:row-start-2 lg:self-end";
const artCell = "lg:col-start-2 lg:row-start-2 lg:self-end";
const splitRow =
    "grid gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-y-9";

function PointList({ items }: { items: string[] }) {
    return (
        <ul className="mt-8 divide-y divide-border border-y border-border text-base">
            {items.map((item) => (
                <li key={item} className="py-3.5 text-pretty">
                    {item}
                </li>
            ))}
        </ul>
    );
}

/* `width` is its own prop rather than something a caller appends to `className`.
   Both are the same Tailwind utility, so a caller passing `max-w-[62rem]` was
   not narrowing anything — whichever of the two the stylesheet emitted last
   won, and it was the hardcoded one. The lead-in to the six questions has been
   rendering at 86rem while asking for 62rem. */
function Container({
    children,
    className,
    width = "max-w-[86rem]",
}: {
    children: ReactNode;
    className?: string;
    width?: string;
}) {
    return <div className={`mx-auto ${width} px-5 sm:px-8 ${className ?? ""}`}>{children}</div>;
}

export default function LandingPage({ locale = "vi" }: { locale?: Locale }) {
    const c = LANDING[locale];
    const other: Locale = locale === "vi" ? "en" : "vi";
    const emergency = t(
        "elder.help.emergency_disclaimer",
        { emergencyNumber: DEFAULT_MARKET.medicalEmergencyNumber },
        locale,
    );

    /* The fifth limit is the emergency disclaimer, appended here rather than
       written into the copy file because its body is read from the shared locale
       bundle — the same string the elder app shows on the same subject, so the
       two cannot drift apart. */
    const safetyItems = [
        ...c.safety.items,
        { title: c.safety.emergencyTitle, body: emergency as ReactNode },
    ];

    return (
        /* `lang` on the wrapper, not on <html>: only a root layout owns the
           document element in the App Router, and a subtree lang legitimately
           overrides it for everything inside — which is every word on this page.
           ponytail: split into route-group root layouts if a third locale lands;
           two do not earn the duplication. */
        <div lang={c.htmlLang} className="min-h-[100dvh] bg-background text-foreground">
            <a href="#noi-dung" className="skip-link">
                {c.skipToContent}
            </a>

            <header className="chrome scroll-edge sticky top-0 z-40">
                <div className="mx-auto flex h-16 max-w-[86rem] items-center justify-between gap-4 px-5 sm:px-8">
                    {/* Same mark, same height, same type as the two app surfaces.
                        The landing page used to carry the wordmark alone at a
                        taller bar, so the logo appeared and the header jumped the
                        moment you crossed into /elder or /caregiver. */}
                    <Link href={LOCALE_PATH[locale]} className="flex shrink-0 items-center gap-2.5">
                        <Image
                            src="/images/logo-dark.png"
                            alt=""
                            width={30}
                            height={30}
                            priority
                            className="rounded-lg"
                        />
                        <span className="whitespace-nowrap text-lg font-bold tracking-tight">{PRODUCT_NAME}</span>
                    </Link>

                    <nav
                        aria-label={c.navLabel}
                        className="hidden items-center gap-7 whitespace-nowrap text-sm font-medium lg:flex"
                    >
                        {c.sectionLinks.map((link) => (
                            <a key={link.href} href={link.href} className="pressable hover:text-primary">
                                {link.label}
                            </a>
                        ))}
                    </nav>

                    <div className="flex shrink-0 items-center gap-2">
                        {/* The language switch names the language it goes to, in
                            that language. A flag would be wrong twice: Vietnamese
                            is not a flag, and English is not one either. */}
                        <Link
                            href={LOCALE_PATH[other]}
                            hrefLang={LANDING[other].htmlLang}
                            lang={LANDING[other].htmlLang}
                            aria-label={c.switchLabel}
                            className="pressable hidden min-h-11 items-center whitespace-nowrap rounded-full border border-border px-3.5 text-sm font-semibold hover:bg-surface sm:inline-flex"
                        >
                            {c.otherLocaleName}
                        </Link>
                        <DemoRoleLink
                            role="caregiver"
                            href="/caregiver"
                            className="pressable hidden min-h-11 items-center whitespace-nowrap px-2 text-sm font-semibold underline decoration-border-strong underline-offset-4 hover:decoration-primary md:inline-flex"
                        >
                            {c.cta.caregiver}
                        </DemoRoleLink>
                        <DemoRoleLink
                            role="elder"
                            href="/elder"
                            className="pressable inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                            {c.cta.elder}
                        </DemoRoleLink>
                    </div>
                </div>
            </header>

            <main id="noi-dung">
                {/* ---------------------------------------------------------- */}
                {/*  The green band: the whole first viewport, edge to edge.    */}
                {/* ---------------------------------------------------------- */}
                <section className="overflow-hidden bg-field text-field-foreground">
                    <div className="grid items-stretch lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                        <div className="flex flex-col justify-center px-5 py-16 sm:px-8 lg:min-h-[calc(100dvh-4.5rem)] lg:py-20 lg:pl-[max(2rem,calc((100vw-86rem)/2+2rem))] lg:pr-16">
                            <h1 className="rise max-w-[15ch] text-balance text-5xl font-bold tracking-[-0.035em] sm:text-6xl lg:text-7xl">
                                {c.hero.heading}
                            </h1>
                            <p className="rise rise-2 mt-8 max-w-[52ch] text-pretty text-lg leading-relaxed text-field-muted sm:text-xl">
                                {c.hero.lead}
                            </p>
                            <div className="rise rise-3 mt-10 flex flex-col gap-3 sm:flex-row">
                                <DemoRoleLink role="elder" href="/elder" className={btnOnField}>
                                    {c.cta.elder}
                                    <ArrowRight className="h-4 w-4" strokeWidth={2.25} aria-hidden />
                                </DemoRoleLink>
                                <DemoRoleLink role="caregiver" href="/caregiver" className={btnOnFieldQuiet}>
                                    {c.cta.caregiver}
                                </DemoRoleLink>
                            </div>
                            <p className="rise rise-4 mt-8 border-t border-field-muted/35 pt-5 text-pretty text-sm font-medium text-field-muted">
                                {c.hero.assurance}
                            </p>
                        </div>

                        {/* No frame, no radius, no halo: the photograph is the wall. */}
                        <div className="hero-photo relative min-h-[22rem] lg:min-h-full">
                            <Image
                                src="/images/landing/ke-listens-hero.png"
                                alt="Một người phụ nữ lớn tuổi Việt Nam đang nói chuyện thoải mái với điện thoại tại nhà"
                                fill
                                priority
                                sizes="(min-width: 1024px) 48vw, 100vw"
                                className="object-cover object-center"
                            />
                        </div>
                    </div>
                </section>

                {/* The anchors, reachable on a phone — the header nav is a
                    desktop row, and without this the sections were unreachable
                    from chrome on every handset. The language switch rides along,
                    because below `sm` it is hidden in the header too. */}
                <nav aria-label={c.inPageNavLabel} className="border-b border-border lg:hidden">
                    <ul className="flex gap-1 overflow-x-auto px-3 py-1.5 text-sm font-medium [scrollbar-width:none]">
                        {c.sectionLinks.map((link) => (
                            <li key={link.href}>
                                <a
                                    href={link.href}
                                    className="pressable inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-3 hover:bg-surface"
                                >
                                    {link.label}
                                </a>
                            </li>
                        ))}
                        <li>
                            <Link
                                href={LOCALE_PATH[other]}
                                hrefLang={LANDING[other].htmlLang}
                                lang={LANDING[other].htmlLang}
                                aria-label={c.switchLabel}
                                className="pressable inline-flex min-h-11 items-center whitespace-nowrap rounded-full border border-border px-3 font-semibold sm:hidden"
                            >
                                {c.otherLocaleName}
                            </Link>
                        </li>
                    </ul>
                </nav>

                {/* ---------------------------------------------------------- */}
                {/*  Six questions, each answered twice — and each a different  */}
                {/*  shape, because six of one shape is the beat this rebuild   */}
                {/*  exists to break.                                           */}
                {/* ---------------------------------------------------------- */}
                <section id="evidence" className="scroll-mt-24">
                    {/* The rising-population chart draws exactly the stat this block
                        states, so it sits with it. It used to sit under the medication
                        question, illustrating an adherence figure with a chart about
                        how many people turn 60 — and being the tallest element on the
                        page, it set a row height nothing beside it could fill. */}
                    <Container width="max-w-[62rem]" className="py-20 lg:py-24">
                        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)] lg:items-center">
                            <div>
                                <p className="max-w-[26ch] text-balance text-4xl font-bold tracking-[-0.03em] sm:text-5xl">
                                    {c.leadIn.stat.value} {c.leadIn.stat.description}
                                    <SourceMarker sourceId={c.leadIn.stat.sourceId} label={c.sourceMarkerLabel} />
                                </p>
                                <p className="mt-7 max-w-[52ch] text-pretty text-lg text-muted-foreground">
                                    {c.leadIn.body}
                                </p>
                            </div>
                            <RisingNeed />
                        </div>
                    </Container>

                    {/* 1 — the split. Two drawings, one per side: the barrier on
                        the reader's side, the answer on Kề's. */}
                    <Container className="border-t border-border pt-14 pb-10 lg:pt-16 lg:pb-12">
                        <div className={splitRow}>
                            <h3 className={`${askClass} ${askCell}`}>{c.q1.ask}</h3>
                            <p className={`${answerClass} ${answerCell} max-w-[54ch]`}>{c.q1.answer}</p>
                            {/* The barrier stacks under its sentence rather than beside it. Beside
                                it, the drawing took 128px plus a gutter out of a column that is
                                377px wide at lg, leaving the paragraph a 28-character measure and
                                shrinking the drawing to a smudge — a 4x4 grid of buttons rendered
                                4px each. Stacked, the sentence keeps its measure and the barrier is
                                legible; the hole this arrangement was avoiding is closed by
                                bottom-aligning the answer drawing instead, so the two land on one
                                baseline. */}
                            <div className={evidenceCell}>
                                <p className={`${evidenceClass} max-w-[46ch]`}>{c.q1.evidence}</p>
                                <div className="mt-7">
                                    <TooManyButtons />
                                </div>
                            </div>
                            <div className={artCell}>
                                <SpeakInstead />
                            </div>
                        </div>
                    </Container>

                    {/* 2 — the quiet one. No hoisted figure and the smallest of the
                        seven drawings: the sequence itself is the answer, so it
                        runs full width in three columns and the page takes a
                        breath. */}
                    <div id="how-it-works" className="scroll-mt-24 border-t border-border">
                        <Container className="pt-14 pb-12 lg:pt-20 lg:pb-14">
                            {/* Three beats across the row, not two pinned to the edges. With
                                `justify-between` and only two children, a 320px question and a
                                460px answer left roughly 530px of nothing between them, and the
                                drawing that belongs to this sequence was centred on its own below
                                — the one centred object in a run that is otherwise left-aligned,
                                which is what made it read as an island. The drawing fills the gap
                                it was exiled from. */}
                            <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,4fr)_minmax(0,4fr)] lg:items-center">
                                <h3 className={askClass}>{c.q2.ask}</h3>
                                <div>
                                    <p className={`${answerClass} max-w-[46ch]`}>{c.q2.answer}</p>
                                    {/* The one question on the page the reader can
                                        answer for themselves instead of reading
                                        about. Without this, the working product is
                                        two thirds of the way down a long page and
                                        nothing above it points there. */}
                                    <a
                                        href="#thu-truoc"
                                        className="pressable mt-5 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                                    >
                                        {c.q2.tryIt}
                                        <ArrowRight className="h-4 w-4" strokeWidth={2.25} aria-hidden />
                                    </a>
                                </div>
                                <div>
                                    <PreparedThenConfirmed />
                                </div>
                            </div>

                            <ol className="mt-12 grid gap-x-12 gap-y-8 border-t border-border pt-9 md:grid-cols-3">
                                {c.q2.steps.map((step) => (
                                    <li key={step.title} className="text-pretty">
                                        <p className="text-lg font-semibold">{step.title}</p>
                                        <p className="mt-1.5 text-base text-muted-foreground">{step.body}</p>
                                    </li>
                                ))}
                            </ol>
                        </Container>
                    </div>

                    {/*
                      * 3 — the focal one, and the page's third full-bleed --field
                      * band.
                      *
                      * Colour used to commit twice, at the two ends of the
                      * reading: the first viewport and the limits section, with
                      * one --surface row between them. Everything from the hero
                      * to the limits — the whole spine of the page, six
                      * questions of it — was black text on white separated by
                      * hairlines. The restraint this product's copy is built on
                      * had leaked into the visual register, where it buys
                      * nothing: a page can commit its own colour at page scale
                      * without claiming one thing more than its sentences do.
                      *
                      * This question is where it belongs. It is the one whose
                      * figure is hoisted out of its sentence, the one whose
                      * caveat is the point of the page, and it sits at the
                      * midpoint of the run — so the three bands land at the
                      * start, the middle and the end rather than only at the
                      * edges.
                      *
                      * On the band the figure takes --field-foreground rather
                      * than --primary. The header comment on btnOnField above
                      * records why: the product's own green all but disappears
                      * against the band, and the band becomes the emphasis
                      * instead.
                      */}
                    <div className="bg-field text-field-foreground">
                        <Container className="py-20 lg:py-28">
                            <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
                                <div>
                                    <h3 className={askClass}>{c.q3.ask}</h3>
                                    <p className="mt-7 max-w-[54ch] text-pretty text-lg leading-relaxed text-field-foreground sm:text-xl">
                                        {c.q3.answer}
                                    </p>
                                </div>

                                {/* No drawing on this row. The hoisted figure is the visual, which is
                                    the whole reason this question is the focal one; a chart under the
                                    answer was a second visual competing with it, and anchoring the
                                    caveat to the chart's baseline to hide the height difference only
                                    turned a 170px hole into a 440px one. The measure is 48ch so the
                                    rule above the caveat spans its column instead of stopping at
                                    336px of a 523px one. */}
                                <div className="lg:pt-2">
                                    <p className="text-6xl font-bold tracking-[-0.04em] lg:text-7xl">{c.q3.figure}</p>
                                    <p className="mt-4 max-w-[48ch] text-pretty text-base text-field-muted">
                                        {c.q3.evidence}
                                    </p>
                                    <p className="mt-5 max-w-[48ch] border-t border-field-muted/35 pt-5 text-pretty text-base font-medium text-field-muted">
                                        {c.q3.caveat}
                                    </p>
                                </div>
                            </div>
                        </Container>
                    </div>

                    {/* 4 — the split, mirrored. Kề's drawing leads from the left
                        and the reading runs right, so the run never settles into
                        one direction.

                        No `border-t`: the band above ends on a hard colour edge,
                        and a hairline drawn a pixel under it is a second divider
                        for a boundary that already has one. */}
                    <Container className="pt-16 pb-12 lg:pt-20 lg:pb-14">
                        <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:items-center">
                            <div className="lg:order-2">
                                <h3 className={askClass}>{c.q4.ask}</h3>
                                <p className={`${answerClass} mt-6 max-w-[50ch]`}>{c.q4.answer}</p>
                                <p className={`${evidenceClass} mt-7 max-w-[50ch] border-t border-border pt-6`}>
                                    {c.q4.evidence}
                                </p>
                            </div>
                            <div className="lg:order-1 lg:self-center">
                                <ConversationFadingOut />
                            </div>
                        </div>
                    </Container>

                    {/* 5 — its own ground. The privacy question is the one a
                        family hesitates over, so it gets a band of its own
                        rather than another white row. */}
                    <div className="border-y border-border bg-surface">
                        <Container className="py-16 lg:py-20">
                            <div className="grid gap-x-14 gap-y-9 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:items-center">
                                <FamilyDashboard />
                                <div>
                                    <h3 className={askClass}>{c.q5.ask}</h3>
                                    <p className={`${answerClass} mt-6 max-w-[50ch]`}>{c.q5.answer}</p>
                                    <p className={`${evidenceClass} mt-7 max-w-[50ch] border-t border-border pt-6`}>
                                        {c.q5.evidence}
                                    </p>
                                </div>
                            </div>
                        </Container>
                    </div>

                    {/* 6 — the close of the run. Tightest of the six: the answer
                        is a refusal, and it does not need help. */}
                    <Container className="py-14 lg:py-16">
                        <div className={splitRow}>
                            <h3 className={`${askClass} ${askCell}`}>{c.q6.ask}</h3>
                            <p className={`${answerClass} ${answerCell} max-w-[54ch]`}>{c.q6.answer}</p>
                            <p className={`${evidenceClass} ${evidenceCell} max-w-[46ch]`}>{c.q6.evidence}</p>
                            <div className={artCell}>
                                <SpeechPattern />
                            </div>
                        </div>
                    </Container>
                </section>

                {/* ---------------------------------------------------------- */}
                {/*  The limits, on the page's other green band. Deliberately   */}
                {/*  the loudest passage here: the restraint is the pitch.      */}
                {/* ---------------------------------------------------------- */}
                <section id="safety" className="scroll-mt-24 bg-field text-field-foreground">
                    <Container className="py-20 lg:py-32">
                        <h2 className="max-w-[20ch] text-balance text-4xl font-bold tracking-[-0.035em] sm:text-5xl lg:text-6xl">
                            {c.safety.heading}
                        </h2>
                        <p className="mt-6 max-w-[60ch] text-pretty text-lg text-field-muted sm:text-xl">
                            {c.safety.lead}
                        </p>

                        <dl className="mt-14 divide-y divide-field-muted/30 border-y border-field-muted/30">
                            {safetyItems.map((item) => (
                                <div
                                    key={item.title}
                                    className="grid gap-2 py-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16 lg:py-9"
                                >
                                    <dt className="text-balance text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
                                        {item.title}
                                    </dt>
                                    <dd className="max-w-[60ch] text-pretty text-base text-field-muted sm:text-lg">
                                        {item.body}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    </Container>
                </section>

                {/* ---------------------------------------------------------- */}
                {/*  The two screens, working, before either door is opened.    */}
                {/*  Everything above describes the confirmation gate; here the */}
                {/*  reader is stopped at it and has to press through.          */}
                {/*                                                             */}
                {/*  --surface, not the page. Each column then stands on the    */}
                {/*  exact ground its own app stands on: the dashboard lays     */}
                {/*  cards on --surface, and the elder home sits on --wash. On  */}
                {/*  white both columns had to invent a container to be visible.*/}
                {/* ---------------------------------------------------------- */}
                <section id="thu-truoc" className="scroll-mt-24 border-b border-border bg-surface">
                    <Container className="py-20 lg:py-28">
                        <TwoScreens copy={c.twoScreens} />
                    </Container>
                </section>

                {/* ---------------------------------------------------------- */}
                {/*  Two doors. One split, one hairline, no cards.              */}
                {/* ---------------------------------------------------------- */}
                <section id="san-pham" className="scroll-mt-24">
                    <Container className="pt-20 lg:pt-28">
                        <h2 className="max-w-[24ch] text-balance text-4xl font-bold tracking-[-0.03em] sm:text-5xl">
                            {c.doors.heading}
                        </h2>
                        {/* What the two buttons below actually open. Someone
                            clicking into /elder meets a browser microphone prompt
                            as their first experience of the product, and the
                            household they land in is invented. Both belong here,
                            in the open, rather than in a modal that interrupts the
                            click they already decided to make. */}
                        <p className="mt-6 max-w-[62ch] text-pretty text-base text-muted-foreground">
                            {c.doors.note}
                        </p>
                    </Container>

                    <Container className="mt-14 grid gap-12 pb-20 lg:grid-cols-2 lg:gap-0 lg:pb-28">
                        <article id="ong-ba" className="scroll-mt-24 lg:pr-14">
                            <h3 className="text-balance text-3xl font-semibold tracking-[-0.02em]">
                                {c.doors.elder.title}
                            </h3>
                            <p className="mt-4 max-w-[44ch] text-pretty text-lg text-muted-foreground">
                                {c.doors.elder.body}
                            </p>
                            <PointList items={c.doors.elder.points} />
                            <DemoRoleLink role="elder" href="/elder" className={`${btnPrimary} mt-9`}>
                                {c.doors.elder.cta}
                            </DemoRoleLink>
                        </article>

                        <article
                            id="nguoi-than"
                            className="scroll-mt-24 border-t border-border pt-12 lg:border-l lg:border-t-0 lg:pl-14 lg:pt-0"
                        >
                            <h3 className="text-balance text-3xl font-semibold tracking-[-0.02em]">
                                {c.doors.family.title}
                            </h3>
                            <p className="mt-4 max-w-[48ch] text-pretty text-lg text-muted-foreground">
                                {c.doors.family.body}
                            </p>
                            <PointList items={c.doors.family.points} />
                            <DemoRoleLink role="caregiver" href="/caregiver" className={`${btnSecondary} mt-9`}>
                                {c.doors.family.cta}
                            </DemoRoleLink>
                        </article>
                    </Container>
                </section>

                {/* ---------------------------------------------------------- */}
                {/*  Close.                                                     */}
                {/* ---------------------------------------------------------- */}
                <section className="bg-surface">
                    <Container className="grid items-end gap-8 py-20 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-x-16 lg:py-28">
                        <h2 className="max-w-[20ch] text-balance text-4xl font-bold tracking-[-0.03em] sm:text-5xl">
                            {c.close.heading}
                        </h2>
                        <div>
                            <p className="max-w-[46ch] text-pretty text-lg text-muted-foreground">{c.close.body}</p>
                            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                                <DemoRoleLink role="elder" href="/elder" className={btnPrimary}>
                                    {c.close.primary}
                                    <ArrowRight className="h-4 w-4" strokeWidth={2.25} aria-hidden />
                                </DemoRoleLink>
                                <a href="#safety" className={btnSecondary}>
                                    {c.close.secondary}
                                </a>
                            </div>
                        </div>
                    </Container>
                </section>

                {/* ---------------------------------------------------------- */}
                {/*  The reference apparatus. Every figure above lands here.    */}
                {/* ---------------------------------------------------------- */}
                <section id="sources" className="scroll-mt-24 border-t border-border">
                    <Container className="py-20 lg:py-24">
                        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16">
                            <div className="lg:sticky lg:top-28 lg:self-start">
                                <h2 className="text-balance text-3xl font-bold tracking-[-0.02em] sm:text-4xl">
                                    {c.sources.heading}
                                </h2>
                                <p className="mt-4 max-w-[46ch] text-pretty text-muted-foreground">{c.sources.body}</p>
                            </div>

                            <ol className="divide-y divide-border border-y border-border">
                                {c.sources.records.map((source) => (
                                    <li
                                        key={source.id}
                                        id={`source-${source.id}`}
                                        className="scroll-mt-28 grid gap-x-4 gap-y-1 py-7 sm:grid-cols-[2.5rem_1fr]"
                                    >
                                        <span className="text-lg font-bold tabular-nums text-primary">
                                            [{source.id}]
                                        </span>
                                        <div>
                                            <h3 className="text-balance text-lg font-semibold">{source.title}</h3>
                                            {/* Not text-sm. Every caveat on this page
                                                resolves here, so the reference
                                                apparatus is read, not just cited. */}
                                            <p className="mt-1.5 text-pretty text-base text-muted-foreground">
                                                {source.citation}
                                            </p>
                                            <p className="mt-2 text-pretty text-base text-muted-foreground">
                                                {source.detail}
                                            </p>
                                            <a
                                                href={source.href}
                                                target="_blank"
                                                rel="noreferrer noopener"
                                                className="pressable mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                                            >
                                                {c.sources.open} {source.id}
                                            </a>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </Container>
                </section>
            </main>

            <footer className="border-t border-border bg-surface">
                <Container className="flex flex-col gap-2 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                    <p className="font-semibold text-foreground">{PRODUCT_NAME}</p>
                    <p className="text-pretty">{emergency}</p>
                </Container>
            </footer>
        </div>
    );
}
