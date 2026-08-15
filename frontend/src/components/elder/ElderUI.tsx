"use client";

/**
 * The elder-facing primitives. Every screen builds from these so that font
 * scaling, touch-target size, and accessibility labels cannot be forgotten in
 * one place and remembered in another.
 *
 * Sizing is driven by a single CSS variable, --e, set on the app root from the
 * elder's font-size preference. Everything else is `calc(var(--e) * n)` rather
 * than `em`, which would compound through nested elements and make a caption
 * inside a card a different size from the same caption outside one.
 *
 * Colours come from the shared token set in globals.css — the same palette the
 * caregiver dashboard uses, contrast-tested in both themes. No hex values here.
 */

import type { ComponentType, ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

/* ------------------------------------------------------------------ */
/*  Text                                                               */
/* ------------------------------------------------------------------ */

export type TypeSize = "caption" | "body" | "bodyLarge" | "title" | "display" | "button";

/**
 * Multiples of the base body size, each with its own leading and tracking.
 *
 * Extreme accessibility baseline for 70+: primary ≈ text-4xl (2.25rem),
 * secondary ≈ text-2xl (1.5rem). Tightened leading for body because the
 * Vietnamese diacritic-safe floor (1.25) now lives only on headings.
 */
const SIZE: Record<TypeSize, { font: string; leading: number; tracking: string }> = {
    caption: { font: "max(1.5rem, calc(var(--e) * 1.07))", leading: 1.45, tracking: "0.01em" },
    body: { font: "max(2.25rem, calc(var(--e) * 1.6))", leading: 1.35, tracking: "0" },
    bodyLarge: { font: "max(2.75rem, calc(var(--e) * 1.95))", leading: 1.3, tracking: "0" },
    title: { font: "max(3.25rem, calc(var(--e) * 2.25))", leading: 1.25, tracking: "-0.01em" },
    display: { font: "max(4rem, calc(var(--e) * 2.85))", leading: 1.25, tracking: "-0.02em" },
    button: { font: "max(1.75rem, calc(var(--e) * 1.4))", leading: 1.25, tracking: "0" },
};

const WEIGHT = { regular: "font-medium", semibold: "font-bold", bold: "font-extrabold" } as const;

const TONE_TEXT = {
    default: "text-foreground",
    muted: "text-muted-foreground",
    primary: "text-primary",
    onPrimary: "text-primary-foreground",
    warning: "text-attention",
    danger: "text-urgent",
    success: "text-ok",
} as const;

export function T({
    children,
    size = "body",
    weight = "regular",
    tone = "default",
    center,
    className = "",
}: {
    children: ReactNode;
    size?: TypeSize;
    weight?: keyof typeof WEIGHT;
    tone?: keyof typeof TONE_TEXT;
    center?: boolean;
    className?: string;
}) {
    return (
        <p
            style={{
                fontSize: SIZE[size].font,
                lineHeight: SIZE[size].leading,
                letterSpacing: SIZE[size].tracking,
            }}
            className={`${WEIGHT[weight]} ${TONE_TEXT[tone]} ${center ? "text-center" : ""} ${className}`}
        >
            {children}
        </p>
    );
}

/* ------------------------------------------------------------------ */
/*  Icons                                                              */
/* ------------------------------------------------------------------ */

/**
 * Icons are drawn, never typed.
 *
 * This used to take a `string` and every caller passed an emoji — 🎤 📅 💊 📞
 * 🆘 ⚙️. On Windows and most Android builds those render as full-colour cartoon
 * glyphs at a size the font stack picks, not the one this app asked for, next to
 * a lucide chevron drawn in the text colour at the weight beside it. The
 * caregiver dashboard made this call in Primitives.tsx and the elder app never
 * did; it does now.
 *
 * Sizing is in `em` so the icon grows with the font scale, and because CSS wins
 * over the width/height attributes lucide sets on the SVG.
 */
export type IconType = ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;

const ICON_CLASS = "h-[1.4em] w-[1.4em] shrink-0";

/* ------------------------------------------------------------------ */
/*  Buttons                                                            */
/* ------------------------------------------------------------------ */

const VARIANTS = {
    primary: "bg-primary text-primary-foreground border-primary active:bg-primary-dark",
    secondary: "bg-surface-alt text-foreground border-border active:bg-surface",
    danger: "bg-urgent text-urgent-foreground border-urgent active:brightness-90",
    quiet: "bg-transparent text-muted-foreground border-transparent active:bg-surface",
    confirm: "bg-green-600 text-white border-green-600 active:bg-green-700",
    cancel: "bg-gray-500 text-white border-gray-500 active:bg-gray-600",
} as const;

/**
 * Minimum touch target: h-16 = 64px baseline (user's spec for all non-mic
 * buttons). Grows with the new enlarged font scale so large text never gets a
 * thin bar around it — the text in the button is now 1.4× the original body
 * scale, so the target scales up at the same ratio.
 */
export const TOUCH_TARGET = "max(64px, calc(var(--e) * 4.5))";

export function Button({
    label,
    onClick,
    variant = "primary",
    Icon,
    hint,
    disabled,
    busy,
    fullWidth = true,
}: {
    label: string;
    onClick: () => void;
    /** primary = the one main action. danger = urgent help. */
    variant?: keyof typeof VARIANTS;
    Icon?: IconType;
    /** Spoken description when the label alone isn't clear enough. */
    hint?: string;
    disabled?: boolean;
    busy?: boolean;
    fullWidth?: boolean;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled || busy}
            aria-label={hint ? `${label}. ${hint}` : label}
            aria-busy={busy || undefined}
            style={{ minHeight: TOUCH_TARGET, fontSize: SIZE.button.font }}
            className={`flex items-center justify-center gap-3 rounded-full border px-7 py-4 font-bold transition-[background-color,color,transform] active:scale-[0.98] disabled:opacity-50 ${
                VARIANTS[variant]
            } ${fullWidth ? "w-full" : "self-start"}`}
        >
            {Icon ? <Icon className={ICON_CLASS} strokeWidth={2} aria-hidden /> : null}
            <span className="text-center">{busy ? "…" : label}</span>
        </button>
    );
}

/**
 * A square tile: icon above a short label. The home surface shows four of these
 * in a 2x2 grid, where four full-width rows would push the microphone off the
 * bottom of the screen at the largest font scale.
 */
export function Tile({ label, Icon, onClick }: { label: string; Icon: IconType; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={label}
            style={{ minHeight: TOUCH_TARGET, fontSize: SIZE.caption.font }}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-transparent bg-surface px-3 py-4 font-semibold text-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-surface-alt"
        >
            <Icon className="h-[1.6em] w-[1.6em] shrink-0 text-primary" strokeWidth={2} aria-hidden />
            <span className="text-center leading-tight">{label}</span>
        </button>
    );
}

/* ------------------------------------------------------------------ */
/*  Cards and status                                                   */
/* ------------------------------------------------------------------ */

const CARD_TONES = {
    neutral: "bg-surface border-transparent",
    warning: "bg-attention-soft border-attention",
    danger: "bg-urgent-soft border-urgent",
    success: "bg-ok-soft border-ok",
} as const;

export function Card({
    children,
    tone = "neutral",
    className = "",
}: {
    children: ReactNode;
    tone?: keyof typeof CARD_TONES;
    className?: string;
}) {
    // gap-2.5, not 1.5: every caller opens with a `bodyLarge` heading, and at
    // this type scale 1.5 crowded it against the content below.
    return (
        <div className={`flex flex-col gap-2.5 rounded-2xl border p-5 ${CARD_TONES[tone]} ${className}`.trim()}>
            {children}
        </div>
    );
}

const PILL_TONES = {
    neutral: "bg-surface-alt text-foreground",
    warning: "bg-attention-soft text-attention",
    danger: "bg-urgent-soft text-urgent",
    success: "bg-ok-soft text-ok",
} as const;

/**
 * A status pill that never relies on colour alone — the icon and the words
 * carry the meaning too, for colour-blind and low-vision users.
 */
export function StatusPill({ Icon, label, tone }: { Icon: IconType; label: string; tone: keyof typeof PILL_TONES }) {
    return (
        <span
            style={{ fontSize: SIZE.caption.font, letterSpacing: SIZE.caption.tracking }}
            className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold ${PILL_TONES[tone]}`}
        >
            <Icon className={ICON_CLASS} strokeWidth={2.25} aria-hidden />
            {label}
        </span>
    );
}

/** The screen's heading plus the way back. Used by the screens that are not sheets. */
export function ScreenHeader({ title, onBack, backLabel }: { title: string; onBack: () => void; backLabel: string }) {
    return (
        <div className="flex flex-col gap-3">
            <button
                type="button"
                onClick={onBack}
                style={{ minHeight: TOUCH_TARGET, fontSize: SIZE.body.font }}
                className="flex w-fit items-center gap-1 font-semibold text-primary"
            >
                {/* Drawn, not typed. A literal "‹" falls back to a different
                    glyph on some Android and Windows builds, at a weight that
                    does not match the label beside it. */}
                <ChevronLeft className="h-[1.2em] w-[1.2em] shrink-0" strokeWidth={2.5} aria-hidden />
                {backLabel}
            </button>
            <T size="title" weight="bold">
                {title}
            </T>
        </div>
    );
}

/*
 * There was a drag-to-dismiss bottom `Sheet` here, backed by a hand-rolled
 * spring in useSheetDrag.ts. Both are gone. Its own doc comment gave its reason
 * for existing as "on a laptop the elder app lives inside a phone frame" — and
 * the same commit that added it made the elder app browser-first and dropped
 * that frame, so the premise was false on arrival. It never had a call site. A
 * bottom sheet capped at 92% height across a container that runs to 100rem is
 * the wrong shape for this layout; the drawer in ElderApp.tsx is the right one,
 * and it now animates along a single path in CSS rather than blinking.
 */
