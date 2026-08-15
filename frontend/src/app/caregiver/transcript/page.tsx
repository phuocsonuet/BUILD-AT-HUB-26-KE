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

import { fetchSessions, type RiskLevel } from "@/lib/api";
import { ACTION_LABELS, URGENT_LABELS, formatDateTime, t } from "@/lib/i18n";
import { Card, Chip, ConfidenceBar, Limitations, type Tone } from "@/components/dashboard/Primitives";

export const dynamic = "force-dynamic";

const RISK_TONE: Record<RiskLevel, Tone> = {
    NORMAL: "ok",
    OBSERVE: "attention",
    FOLLOW_UP: "attention",
    URGENT: "urgent",
};

export default async function TranscriptPage() {
    const sessions = await fetchSessions();
    // Newest first — a caregiver opens this to see what just happened.
    const ordered = [...sessions].reverse();

    return (
        <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-6">
            <header>
                <h1 className="text-2xl font-bold text-foreground">{t("caregiver.view_transcript")}</h1>
                <p className="text-muted-foreground">{t("communication.subtitle")}</p>
            </header>

            {ordered.length === 0 ? (
                <Card>
                    <p>{t("common.no_data")}</p>
                </Card>
            ) : null}

            {ordered.map((session, index) => {
                const a = session.analysis;
                return (
                    <Card key={a.session_id || index} tone={RISK_TONE[a.risk_level]}>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 className="font-semibold">{formatDateTime(session.created_at)}</h2>
                            <Chip tone={RISK_TONE[a.risk_level]} label={t(`communication.risk.${a.risk_level}`)} />
                        </div>

                        {a.urgent_findings.length ? (
                            <ul className="mt-2 list-inside list-disc font-medium text-urgent">
                                {a.urgent_findings.map((f) => (
                                    <li key={f.reason}>
                                        {URGENT_LABELS[f.reason] ?? f.reason} — “{f.quote}”
                                    </li>
                                ))}
                            </ul>
                        ) : null}

                        <div className="mt-3">
                            {session.transcript ? (
                                <blockquote className="rounded-lg border border-border border-l-4 border-l-border-strong bg-background p-3 text-sm italic">
                                    {session.transcript}
                                </blockquote>
                            ) : (
                                <p className="text-sm text-muted-foreground">
                                    {session.transcript_withheld
                                        ? "Nội dung cuộc nói chuyện không được lưu, vì chưa có sự đồng ý."
                                        : "Nội dung cuộc nói chuyện đã hết thời gian lưu và đã được xoá."}
                                </p>
                            )}
                        </div>

                        <div className="mt-3 space-y-3">
                            <ConfidenceBar value={a.confidence} />

                            {a.caregiver_summary ? (
                                <p className="rounded-lg border border-border bg-background p-3 text-sm">{a.caregiver_summary}</p>
                            ) : null}

                            {a.quality.sufficient === false ? (
                                <p className="text-sm font-medium">{t("communication.label.insufficient_quality")}</p>
                            ) : null}

                            <p className="text-sm font-semibold">
                                {t("communication.field.next_action")}:{" "}
                                {ACTION_LABELS[a.recommended_action] ?? a.recommended_action}
                            </p>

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
