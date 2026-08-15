/**
 * Dashboard primitives.
 *
 * No "use client": nothing here holds state or listens for an event, so it
 * renders on the server for the overview and gets bundled into the client for
 * the live feed. It carried the directive anyway, which made `toneText` a
 * client export the server page could not call.
 *
 * Status is never conveyed by colour alone: every state carries a word, and
 * usually an icon. A caregiver may be colour-blind, or glancing at a phone in
 * sunlight, and "is my mother okay today" is not a question to answer with a
 * hue.
 *
 * What changed: status used to be a full-bleed tint. Every card on the overview
 * was a coloured box with a coloured border, so a page where one thing needed
 * attention looked exactly as alarming as a page where five did — and nothing
 * read as more important than anything else. Now the surface stays neutral and
 * the tone lands on the word itself, on a 2px dot, and on a left rail. Colour is
 * an accent, not a wash.
 *
 * Colours come from the shared token set in globals.css, which is the same
 * palette the elder app uses and is contrast-tested. Nothing here hard-codes a
 * hex value or a Tailwind colour ramp.
 */

import type { ReactNode } from "react";
import { Info } from "lucide-react";

import { cn } from "@/lib/utils";
import { LIMITATION_LABELS } from "@/lib/i18n";

export type Tone = "ok" | "attention" | "urgent" | "neutral";

const TONE: Record<Tone, { text: string; dot: string; edge: string }> = {
    ok: { text: "text-ok", dot: "bg-ok", edge: "border-ok" },
    attention: { text: "text-attention", dot: "bg-attention", edge: "border-attention" },
    urgent: { text: "text-urgent", dot: "bg-urgent", edge: "border-urgent" },
    neutral: { text: "text-muted-foreground", dot: "bg-border-strong", edge: "border-border" },
};

/** The tone's text colour, for the one word on a card that carries the state. */
export const toneText = (tone: Tone) => TONE[tone].text;

/**
 * `emphasis` is for the one card on a page that carries the answer, not evidence
 * for it. A bigger surface reads as a thicker one, so it takes more padding, a
 * wider radius, and a deeper shadow — the flat stack it used to sit in gave the
 * "is she okay today" card exactly as much presence as a trend footnote.
 */
export function Card({
    tone = "neutral",
    emphasis,
    className,
    children,
}: {
    tone?: Tone;
    emphasis?: boolean;
    className?: string;
    children: ReactNode;
}) {
    return (
        <div
            className={cn(
                "rounded-2xl border border-border bg-card",
                emphasis ? "p-5 shadow-lg" : "p-4 shadow-sm",
                // The whole edge takes the tone, at the same 1px every other card
                // is drawn with. It used to be a 4px left rail — which picks the
                // card out of a stack just as well, and is also the single most
                // recognisable tell of a generated interface. The state is still
                // carried by the dot and the word; this only tints the outline.
                tone !== "neutral" && TONE[tone].edge,
                className,
            )}
        >
            {children}
        </div>
    );
}

/**
 * A titled region. The heading used to float above its cards with no binding to
 * them, which left every section on the overview an unnamed landmark; the id
 * ties the two together for a screen reader and the spacing ties them together
 * for everyone else.
 *
 * It carries no outer margin. It used to own an `mt-10`, which is a decision
 * about the gap between two siblings made from inside one of them — the moment
 * the overview became two columns, the first section in each column indented
 * itself away from the other. Spacing belongs to whatever lays these out.
 */
export function Section({
    title,
    aside,
    className,
    children,
}: {
    title: string;
    aside?: ReactNode;
    /** Set by the caller when the section has to fill a column, not just sit in one. */
    className?: string;
    children: ReactNode;
}) {
    const id = `muc-${slug(title)}`;
    return (
        <section aria-labelledby={id} className={className}>
            <div className="mb-2 flex items-baseline justify-between gap-3 px-0.5">
                {/* Sentence case, not tracked-out caps. Vietnamese stacks two marks
                    on one vowel, and at 12px uppercase those marks collapse into
                    the cap height — CẬP NHẬT reads worse than Cập nhật at any size
                    an older reader's family member is glancing at on a phone. */}
                <h2 id={id} className="text-sm font-semibold text-muted-foreground">
                    {title}
                </h2>
                {aside}
            </div>
            {children}
        </section>
    );
}

/**
 * Nothing has happened yet — which is not the same as something being broken.
 * A bare "Chưa có dữ liệu" chip inside an otherwise empty box reads as the
 * latter, so these say what is missing in a full sentence.
 */
export function Empty({ children }: { children: ReactNode }) {
    return <p className="py-2 text-sm text-muted-foreground">{children}</p>;
}

/** Vietnamese heading to a plain ASCII id. Diacritics are stripped, not encoded. */
function slug(text: string): string {
    return text
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

/** Tone as a small mark. Never appears without the word it belongs to. */
export function StatusDot({ tone, className }: { tone: Tone; className?: string }) {
    return <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", TONE[tone].dot, className)} />;
}

/**
 * A state label. Quiet by design: the live feed shows one of these per row, and
 * as a filled pill they turned twenty rows of history into twenty traffic
 * lights. A dot and a coloured word says the same thing without competing with
 * the row it labels.
 */
export function Chip({ tone, label }: { tone: Tone; label: string }) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold", TONE[tone].text)}>
            <StatusDot tone={tone} />
            {label}
        </span>
    );
}

/**
 * A grouped list — the "Hôm nay" answers live in one of these.
 *
 * They used to be three separate tinted cards side by side, which gave a
 * two-word answer a whole surface of its own and wrapped "Chưa xác nhận uống
 * thuốc" over three lines in the process. One card with rows in it reads in a
 * single downward sweep and lets each answer have the width of the column.
 */
export function Rows({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <ul
            className={cn(
                "divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
                className,
            )}
        >
            {children}
        </ul>
    );
}

/** One of the questions the dashboard exists to answer, with its answer. */
export function Row({
    question,
    answer,
    tone,
    detail,
}: {
    question: string;
    answer: string;
    tone: Tone;
    detail?: ReactNode;
}) {
    return (
        <li className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
            <StatusDot tone={tone} className="mt-[0.6rem]" />
            <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">{question}</p>
                <p className={cn("mt-0.5 font-semibold", toneText(tone))}>{answer}</p>
                {detail ? <div className="mt-1.5 text-sm text-muted-foreground">{detail}</div> : null}
            </div>
        </li>
    );
}

/**
 * One health number. Label small and above, value large and below — the reading
 * is what the eye should land on, and nine of these at headline size is what
 * used to push everything under them off the screen.
 */
export function Stat({ label, value, unit, spark }: { label: string; value: string; unit?: string; spark?: number[] }) {
    return (
        <div className="rounded-xl border border-border bg-card p-3 shadow-sm">
            <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums tracking-tight text-foreground">
                {value}
                {unit ? <span className="ml-1 text-xs font-medium text-muted-foreground">{unit}</span> : null}
            </p>
            {spark?.length ? (
                <div aria-hidden className="mt-2 flex h-4 items-end gap-0.5">
                    {spark.map((height, i) => (
                        <span
                            key={i}
                            className="flex-1 rounded-sm bg-primary/25"
                            style={{ height: `${Math.round(height * 100)}%` }}
                        />
                    ))}
                </div>
            ) : null}
        </div>
    );
}

/** Data-source badge. Required on every health number the dashboard shows. */
export function SourceBadge({ source }: { source: "device" | "manual" | "demo" | "missing" }) {
    const config = {
        device: { label: "Số đo từ thiết bị", cls: "text-ok" },
        manual: { label: "Tự ghi", cls: "text-primary" },
        demo: { label: "Số liệu minh hoạ", cls: "text-attention" },
        missing: { label: "Chưa có dữ liệu", cls: "text-muted-foreground" },
    }[source];

    return <span className={`text-xs font-semibold ${config.cls}`}>{config.label}</span>;
}

/**
 * The limitations of a result, always rendered in full.
 *
 * Collapsing or truncating this would be the quiet way to overclaim: the product
 * rule is that uncertainty is never hidden, so every code the analyser returned
 * appears here.
 */
export function Limitations({ codes }: { codes: string[] }) {
    if (!codes.length) return null;
    return (
        <div className="rounded-xl border border-border bg-surface p-3.5">
            <p className="text-sm font-semibold text-foreground">Giới hạn của kết quả này</p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-sm text-muted-foreground">
                {codes.map((code) => (
                    <li key={code}>{LIMITATION_LABELS[code] ?? code}</li>
                ))}
            </ul>
        </div>
    );
}

/** Confidence as a labelled bar. Never shown as a bare percentage. */
export function ConfidenceBar({ value }: { value: number }) {
    const pct = Math.round(value * 100);
    const words = value >= 0.7 ? "khá tin cậy" : value >= 0.5 ? "tạm tin cậy" : value > 0 ? "ít tin cậy" : "không đủ dữ liệu";

    return (
        <div>
            <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted-foreground">Độ tin cậy</span>
                <span className="font-semibold text-foreground">
                    {pct}% · {words}
                </span>
            </div>
            <div
                className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-alt"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Độ tin cậy"
            >
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
        </div>
    );
}

/** Inline, and a `span`: it sits on the header's subtitle line. */
export function DemoBanner({ show }: { show: boolean }) {
    if (!show) return null;
    return (
        <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Info className="h-4 w-4 shrink-0 text-attention" aria-hidden />
            Đang ở chế độ minh hoạ. Không có việc gì thật xảy ra.
        </span>
    );
}

export type StatusSize = "md" | "lg";

export function StatusIndicator({
    tone,
    label,
    description,
    size = "md",
}: {
    tone: Tone;
    label: string;
    description?: string;
    size?: StatusSize;
}) {
    return (
        <div>
            <div className="flex items-center gap-2">
                <StatusDot tone={tone} className={size === "lg" ? "h-2.5 w-2.5" : "h-2 w-2"} />
                <span
                    className={cn(
                        "font-semibold text-foreground/90",
                        size === "lg" ? "text-base" : "text-sm",
                        toneText(tone),
                    )}
                >
                    {label}
                </span>
            </div>
            {description ? (
                <p
                    className={cn(
                        "mt-1 text-muted-foreground",
                        size === "lg" ? "text-sm line-clamp-2" : "text-xs line-clamp-2",
                    )}
                >
                    {description}
                </p>
            ) : null}
        </div>
    );
}

export function PageHeader({
    eyebrow,
    title,
    subtitle,
    demoMode,
    profileName,
    profileRegion,
    actions,
}: {
    eyebrow?: string;
    title: string;
    subtitle?: string;
    demoMode?: boolean;
    profileName?: string | null;
    profileRegion?: string | null;
    actions?: ReactNode;
}) {
    return (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 py-4">
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                    {eyebrow ? <p className="text-sm font-medium text-primary">{eyebrow}</p> : null}
                    {demoMode ? <Chip tone="neutral" label="Dữ liệu minh họa cho bản demo" /> : null}
                </div>
                <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">{title}</h1>
                {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
                {profileName ? (
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                        {profileName}
                        {profileRegion ? ` · ${profileRegion}` : ""}
                    </p>
                ) : null}
            </div>
            {actions}
        </div>
    );
}
