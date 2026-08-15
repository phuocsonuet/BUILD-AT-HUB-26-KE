"use client";

/*
 * The two screens, side by side, on the landing page.
 *
 * PRODUCT.md principle 5 says the two surfaces are one system and that any
 * surface showing only one of them is describing half the product. docs/DEMO.md
 * says the demo is deliberately two windows side by side. The landing page was
 * doing neither: it offered two doors, described each in a list, and made the
 * reader pick one without seeing either.
 *
 * Three decisions worth stating, because each was the cheaper option too:
 *
 * 1. REAL COMPONENTS, NOT SCREENSHOTS. The elder column is built from
 *    `elder/ElderUI.tsx` and the family column from `dashboard/Primitives.tsx` —
 *    the same components the two apps render. So it themes correctly in dark
 *    mode, costs no image, needs no capture pipeline, and cannot drift into
 *    showing a version of the product that no longer exists. DESIGN.md already
 *    records what a raster asset does here: a white plate with no token to sit on.
 *
 * 2. THE READER PRESSES THE BUTTONS. Not an autoplaying loop. The mechanism this
 *    product is built on is a confirmation gate, and a gate you watch someone
 *    else pass through is a claim; a gate you are stopped at is the thing itself.
 *    It also means no timers, no autoplay to keep in sync, and nothing for
 *    `prefers-reduced-motion` to disable beyond the one row arrival, which
 *    `.arriving` in globals.css already handles in both branches.
 *
 * 3. NO BACKEND. Every string below is canned. The analytics service runs on a
 *    Render container that the free plan spins down, so the live demo can be a
 *    minute away from answering. This section is the part of the product a
 *    visitor can always reach.
 *
 * The strings are the product's own, taken from shared/locales/vi.json and
 * elder/Conversation.tsx, not written for the page.
 *
 * The honest detail, and the reason this section earns its space: confirming the
 * reminder does NOT flip the medication row. A reminder is something ông bà set;
 * taking medicine is something only ông bà can confirm. The row that stays put
 * is the product's thesis, and any illustration that moved it would be the exact
 * overclaim PRODUCT.md forbids.
 */

import type { CSSProperties } from "react";
import { useState } from "react";
import { Check, Mic, RotateCcw } from "lucide-react";

import { Button as ElderButton, Card as ElderCard, StatusPill, T } from "./elder/ElderUI";
import { Chip, Row, Rows } from "./dashboard/Primitives";
import type { LandingCopy } from "@/content/landing";

/** The elder app's own "normal" base size. Sizing the column down would show a
    product whose whole argument is that the type and the targets are large. */
const ELDER_SCALE = { "--e": "20px" } as CSSProperties;

/*
 * The spoken sentence and the reminder it becomes stay Vietnamese in both
 * languages, and so do the four words on the elder screen.
 *
 * Kề's speech stack is Vietnamese — the STT model, the fourteen TTS voices, the
 * agent prompt, the safety gate's phrase lists. An English reader is being shown
 * what actually happens on that screen, and an English mock-up of it would be a
 * picture of a product that does not exist. The surrounding explanation
 * translates; the screen does not.
 */
const SPOKEN = "Nhắc tôi uống thuốc lúc 8 giờ tối.";
const REMINDER = "20:00 · nhắc uống thuốc";

type Step = "ask" | "confirm" | "done";

export default function TwoScreens({ copy }: { copy: LandingCopy["twoScreens"] }) {
    const [step, setStep] = useState<Step>("ask");

    return (
        /*
         * The words sit above the screens, not beside them.
         *
         * They were a 5fr sidebar with the two screens in the remaining 7fr,
         * which left each screen 324px at a 1280px viewport. The elder app's
         * primary control needs 333px to set "Bấm vào đây để nói" on one line at
         * this type scale, so it wrapped onto two — a 102px-tall button that is
         * one line in the real app. An illustration of the product that
         * misdraws the product is worse than no illustration, and no `fr` split
         * fixes it: the same column is 292px at 1024px, where it wraps again.
         *
         * Full width gives the screens 1216px at desktop and keeps them side by
         * side down to roughly 740px, which is the whole point of the section.
         */
        <div>
            <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,6fr)] lg:items-start">
                <h3 className="text-balance text-3xl font-semibold tracking-[-0.02em] sm:text-4xl lg:text-[2.5rem]">
                    {copy.heading}
                </h3>
                <div>
                    <p className="max-w-[52ch] text-pretty text-lg leading-relaxed text-foreground sm:text-xl">
                        {copy.note}
                    </p>
                    <p className="mt-6 max-w-[52ch] border-t border-border pt-5 text-pretty text-base text-muted-foreground">
                        {copy.disclaimer}
                    </p>
                </div>
            </div>

            {/* `auto-fit` with a hard floor rather than a breakpoint: the two
                screens sit side by side exactly when there is room to draw them
                honestly, and stack when there is not. `min(100%, …)` keeps the
                floor from overflowing a phone.

                24rem, not 22: the floor has to cover the elder card's own p-5 and
                border, not just the button inside it. At 22rem a 740px container
                still handed the card 358px, the button 316px, and the label went
                back to two lines — the measurement that set this floor was taken
                on the section and the padding was not in it. */}
            <div className="mt-12 grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,24rem),1fr))]">
                {/* -------------------------------------------------- */}
                {/*  Ông bà                                             */}
                {/* -------------------------------------------------- */}
                <section aria-label={copy.elderColumn} className="flex flex-col">
                    <ColumnLabel>{copy.elderColumn}</ColumnLabel>
                    {/* --background, not --wash.

                        --wash is the elder home screen's own ground, so it looked
                        like the right token — but in the app it sits on
                        --background, and here it would be sitting on --surface.
                        That pairing occurs nowhere in the product and measures
                        1.05:1 in dark mode and barely more in light: a fill doing
                        no work, with a hairline carrying the whole column.
                        `/elder/page.tsx` frames the running app as --background
                        on --surface with a border, which is the relationship this
                        mirrors. The contrast suite cannot catch this — it asks
                        whether text is legible, not whether a surface is
                        distinguishable from the one under it. */}
                    <div
                        style={ELDER_SCALE}
                        className="flex flex-1 flex-col justify-between gap-5 rounded-2xl border border-border bg-background p-5"
                    >
                        {step === "ask" ? (
                            <>
                                <div className="flex flex-col gap-2">
                                    <T size="title" weight="bold">
                                        {copy.ready}
                                    </T>
                                    <T size="body" tone="muted">
                                        {copy.speakHint}
                                    </T>
                                </div>
                                <ElderButton
                                    label={copy.tapToTalk}
                                    hint={`${copy.tapHint}: ${SPOKEN}`}
                                    Icon={Mic}
                                    onClick={() => setStep("confirm")}
                                />
                            </>
                        ) : null}

                        {step === "confirm" ? (
                            <>
                                <div className="flex flex-col gap-3">
                                    <T size="body" tone="muted">
                                        {copy.youSaid}
                                    </T>
                                    {/* The gate, exactly as Conversation.tsx renders it. */}
                                    <ElderCard>
                                        <T size="bodyLarge" weight="semibold">
                                            {copy.heardAsPrefix} “{SPOKEN}”
                                        </T>
                                    </ElderCard>
                                </div>
                                <div className="flex flex-col gap-3">
                                    <ElderButton label={copy.yes} Icon={Check} onClick={() => setStep("done")} />
                                    <ElderButton
                                        label={copy.repeat}
                                        variant="secondary"
                                        onClick={() => setStep("ask")}
                                    />
                                </div>
                            </>
                        ) : null}

                        {step === "done" ? (
                            <>
                                <div className="flex flex-col gap-3">
                                    <ElderCard tone="success">
                                        <StatusPill Icon={Check} label={copy.reminderSet} tone="success" />
                                        <T size="bodyLarge" weight="semibold">
                                            {REMINDER}
                                        </T>
                                    </ElderCard>
                                    <T size="caption" tone="muted">
                                        {copy.reminderCaveat}
                                    </T>
                                </div>
                                <ElderButton
                                    label={copy.restart}
                                    variant="quiet"
                                    Icon={RotateCcw}
                                    onClick={() => setStep("ask")}
                                />
                            </>
                        ) : null}
                    </div>
                </section>

                {/* -------------------------------------------------- */}
                {/*  Người thân                                         */}
                {/* -------------------------------------------------- */}
                <section aria-label={copy.familyColumn} className="flex flex-col">
                    <ColumnLabel>{copy.familyColumn}</ColumnLabel>
                    {/* No ground of its own: the section is already --surface,
                        which is what the dashboard lays its cards on. Giving this
                        column a second surface would be the one thing the
                        dashboard's own rules forbid — a card inside a card.

                        Polite, not assertive: the change is news, not an alarm,
                        and the reader pressed the button that caused it. */}
                    <div aria-live="polite" className="flex flex-1 flex-col gap-4">
                        <div className="flex items-center justify-between gap-3">
                            <p className="text-sm font-semibold text-muted-foreground">{copy.today}</p>
                            <Chip tone="neutral" label={copy.illustrative} />
                        </div>

                        <Rows>
                            <Row
                                question={copy.reminderRow}
                                answer={step === "done" ? REMINDER : copy.noReminder}
                                tone={step === "done" ? "ok" : "neutral"}
                            />
                            {/* Deliberately unchanged by the interaction above. */}
                            <Row
                                question={copy.medicationRow}
                                answer={copy.medicationAnswer}
                                tone="attention"
                            />
                        </Rows>

                        {step === "done" ? (
                            <p className="arriving text-pretty text-sm text-muted-foreground">
                                {copy.afterNote}
                            </p>
                        ) : (
                            <p className="text-pretty text-sm text-muted-foreground">
                                {copy.beforeNote}
                            </p>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}

function ColumnLabel({ children }: { children: string }) {
    return <p className="mb-2.5 px-0.5 text-sm font-semibold text-muted-foreground">{children}</p>;
}
