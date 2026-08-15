/**
 * What was actually said, session by session.
 *
 * The version this replaces did `entry.text.replace(/Margaret/g, firstName)` —
 * patching a hardcoded demo name into whatever the real profile said. Transcripts
 * are shown verbatim here: a caregiver deciding whether to worry needs the real
 * words, not a rewritten version of them.
 *
 * A transcript is present only when the elder consented to storing it, and it
 * disappears after the retention window. Both cases are stated explicitly rather
 * than rendering as an empty box.
 */

import type { ReactNode } from "react";
import { CheckCircle2, ArrowRightCircle } from "lucide-react";

import { fetchSessions, type RiskLevel } from "@/lib/api";
import { ACTION_LABELS, URGENT_LABELS, formatDateTime, formatTime, t } from "@/lib/i18n";
import { Card, Chip, ConfidenceBar, Limitations, type Tone } from "@/components/dashboard/Primitives";

export const dynamic = "force-dynamic";

const RISK_TONE: Record<RiskLevel, Tone> = {
    NORMAL: "ok",
    OBSERVE: "attention",
    FOLLOW_UP: "attention",
    URGENT: "urgent",
};

function PageHeader({
    title,
    subtitle,
    eyebrow,
}: {
    title: string;
    subtitle?: string;
    eyebrow?: string;
}) {
    return (
        <header>
            {eyebrow ? (
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {eyebrow}
                </p>
            ) : null}
            <h1 className="mt-1 text-2xl font-bold text-foreground">{title}</h1>
            {subtitle ? <p className="mt-1.5 text-muted-foreground">{subtitle}</p> : null}
        </header>
    );
}

function EmptyState({
    title,
    description,
    action,
}: {
    title: string;
    description: string;
    action?: ReactNode;
}) {
    return (
        <Card>
            <div className="flex flex-col items-center gap-3 py-8 text-center">
                <p className="text-sm font-semibold text-foreground">{title}</p>
                <p className="max-w-md text-sm text-muted-foreground">{description}</p>
                {action}
            </div>
        </Card>
    );
}

type SpeakerType = "elder" | "ke";

function detectSpeaker(line: string): SpeakerType | null {
    const trimmed = line.trimStart();
    if (/^(Bà|Ông|Ông bà)\s*[:：-]/.test(trimmed)) return "elder";
    if (/^(Kề|Bot)\s*[:：-]/.test(trimmed)) return "ke";
    return null;
}

function stripSpeakerPrefix(line: string, speaker: SpeakerType): string {
    const trimmed = line.trimStart();
    const pattern = speaker === "elder"
        ? /^(Bà|Ông|Ông bà)\s*[:：-]\s*/
        : /^(Kề|Bot)\s*[:：-]\s*/;
    return trimmed.replace(pattern, "");
}

function hasSpeakerMarkers(transcript: string): boolean {
    return transcript.split("\n").some((line) => detectSpeaker(line) !== null);
}

function TranscriptBubbles({
    transcript,
    createdAt,
}: {
    transcript: string;
    createdAt: string;
}) {
    const lines = transcript.split("\n").filter((l) => l.trim().length > 0);
    let showedTimestamp = false;

    return (
        <div className="mt-3 flex flex-col gap-2">
            {lines.map((rawLine, idx) => {
                const speaker = detectSpeaker(rawLine);
                if (speaker === null) return null;
                const content = stripSpeakerPrefix(rawLine, speaker);
                const isElder = speaker === "elder";
                const showTimestamp = isElder && !showedTimestamp;
                if (showTimestamp) showedTimestamp = true;

                return (
                    <div
                        key={idx}
                        className={cn(
                            "flex flex-col",
                            isElder ? "items-start" : "items-end",
                        )}
                    >
                        <div
                            className={cn(
                                "max-w-[85%] rounded-2xl px-4 py-3",
                                isElder
                                    ? "bg-primary/8 text-foreground rounded-bl-sm"
                                    : "bg-field/5 text-field-foreground rounded-br-sm",
                            )}
                        >
                            <p
                                className={cn(
                                    "mb-1 text-xs font-bold",
                                    isElder ? "text-primary/80" : "text-field/80",
                                )}
                            >
                                {isElder ? "Ông bà nói:" : "Kề trả lời:"}
                            </p>
                            <p className="text-sm">{content}</p>
                        </div>
                        {showTimestamp ? (
                            <p className="mt-1 text-[10px] text-muted-foreground">
                                Ghi lúc: {formatTime(createdAt)}
                            </p>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}

function cn(...classes: (string | false | null | undefined)[]): string {
    return classes.filter(Boolean).join(" ");
}

export default async function TranscriptPage() {
    const sessions = await fetchSessions();
    const ordered = [...sessions].reverse();

    return (
        <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
            <PageHeader
                title="Xem nội dung cuộc nói chuyện"
                subtitle="Tất cả buổi nói chuyện đều được ông bà đồng ý lưu trước khi xuất hiện ở đây."
                eyebrow="Dữ liệu đã được ông bà đồng ý"
            />

            {ordered.length === 0 ? (
                <EmptyState
                    title="Chưa có buổi nói chuyện nào"
                    description="Khi ông bà bắt đầu nói chuyện với Kề và đồng ý lưu bản ghi, các cuộc hội thoại sẽ xuất hiện ở đây."
                />
            ) : null}

            {ordered.map((session, index) => {
                const a = session.analysis;
                const hasBubbles = session.transcript ? hasSpeakerMarkers(session.transcript) : false;

                return (
                    <Card key={a.session_id || index} tone={RISK_TONE[a.risk_level]}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="font-semibold">{formatDateTime(session.created_at)}</h2>
                            <Chip tone={RISK_TONE[a.risk_level]} label={t(`communication.risk.${a.risk_level}`)} />
                        </div>

                        {a.urgent_findings.length ? (
                            <div className="mt-2 bg-urgent-soft/40 border-l-4 border-l-urgent rounded-r-md p-3">
                                <ul className="list-inside list-disc font-medium text-urgent">
                                    {a.urgent_findings.map((f) => (
                                        <li key={f.reason}>
                                            {URGENT_LABELS[f.reason] ?? f.reason} — “{f.quote}”
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ) : null}

                        {session.transcript ? (
                            hasBubbles ? (
                                <TranscriptBubbles
                                    transcript={session.transcript}
                                    createdAt={session.created_at}
                                />
                            ) : (
                                <div className="mt-3">
                                    <p className="mb-1.5 text-sm font-semibold text-muted-foreground">
                                        Nội dung cuộc nói chuyện:
                                    </p>
                                    <blockquote className="rounded-lg border border-border border-l-4 border-l-border-strong bg-background p-3 text-sm italic">
                                        {session.transcript}
                                    </blockquote>
                                </div>
                            )
                        ) : (
                            <div className="mt-3">
                                <p className="text-sm text-muted-foreground">
                                    {session.transcript_withheld
                                        ? "Nội dung cuộc nói chuyện không được lưu, vì chưa có sự đồng ý."
                                        : "Nội dung cuộc nói chuyện đã hết thời gian lưu và đã được xoá."}
                                </p>
                            </div>
                        )}

                        {(a.caregiver_summary || a.recommended_action) ? (
                            <div className="mt-4 rounded-xl border border-border bg-card p-4 space-y-2">
                                <p className="text-sm font-semibold">Thông tin Kề rút ra:</p>
                                {a.caregiver_summary ? (
                                    <div className="flex items-start gap-2">
                                        <CheckCircle2
                                            className="mt-0.5 h-4 w-4 shrink-0 text-ok"
                                            aria-hidden
                                        />
                                        <p className="text-sm">{a.caregiver_summary}</p>
                                    </div>
                                ) : null}
                                {a.recommended_action ? (
                                    <div className="flex items-start gap-2">
                                        <ArrowRightCircle
                                            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                            aria-hidden
                                        />
                                        <p className="text-sm">
                                            <span className="font-semibold">Nên làm gì tiếp:</span>{" "}
                                            {ACTION_LABELS[a.recommended_action] ?? a.recommended_action}
                                        </p>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        <div className="mt-3 space-y-3">
                            <ConfidenceBar value={a.confidence} />

                            {a.quality.sufficient === false ? (
                                <p className="text-sm font-medium">{t("communication.label.insufficient_quality")}</p>
                            ) : null}

                            {a.human_review.required ? (
                                <p className="text-sm">
                                    {t("communication.field.human_review")}:{" "}
                                    {a.human_review.reviewed
                                        ? t("communication.field.reviewed")
                                        : t("communication.field.not_reviewed")}
                                </p>
                            ) : null}

                            <Limitations codes={a.limitations} />

                            <p className="text-xs font-medium text-muted-foreground">
                                {t("communication.not_a_diagnosis")}
                            </p>
                        </div>
                    </Card>
                );
            })}
        </main>
    );
}
