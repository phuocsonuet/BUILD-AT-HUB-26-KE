"use client";

/**
 * What the elder is doing, as it happens — and the family's decision on
 * anything the elder is not allowed to approve alone.
 *
 * Polls rather than streams. The dashboard is a server component that already
 * refetches everything on `router.refresh()`, so a three-second poll on one
 * cheap endpoint reuses that machinery; an SSE route would be a second way to
 * move the same rows.
 *
 * The approve/decline buttons post to the agent, which runs the decision
 * through the same safety gate the model goes through. This component does not
 * decide anything — it asks, and shows the answer.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Phone, X } from "lucide-react";

import {
    decidePendingAction,
    fetchActionLog,
    fetchPendingActions,
    normalizePartnerActions,
    recordReferralHandoff,
    type ActionLogEntry,
    type PendingAction,
    type PartnerAction,
} from "@/lib/api";
import { formatTime, t } from "@/lib/i18n";
import { Card, Chip, Section, type Tone } from "./Primitives";

const POLL_MS = 3000;

/** The overview is a glance, not the full audit trail. */
const MAX_VISIBLE_ITEMS = 4;
const MAX_VISIBLE_PENDING = 2;

/** Action state -> how the caregiver should read it. Never colour alone. */
const STATE_TONE: Record<string, Tone> = {
    completed: "ok",
    info_retrieved: "neutral",
    cancelled: "neutral",
    declined: "neutral",
    pending_elder: "attention",
    pending_caregiver: "attention",
    approved: "attention",
    executing: "attention",
    failed: "urgent",
};

/**
 * Every state the gate emits has a label in shared/locales. There used to be an
 * inline Vietnamese map here as well, which meant `approved` and `executing`
 * had no entry in either place and a caregiver watching their own approval go
 * through was told only "Đã cập nhật". The fallback stays for an unrecognised
 * state — a caregiver seeing something vague beats a caregiver seeing a raw
 * enum — but it should no longer be reachable for anything safety.ts produces.
 */
function stateLabel(state: string, elderName: string): string {
    const key = `action.state.${state}`;
    const translated = t(key, { name: elderName });
    return translated === key ? "Đã cập nhật" : translated;
}

/**
 * Tool name -> what actually happened, in Vietnamese. The agent sends the tool
 * name because it does not own caregiver-facing wording. An unmapped tool falls
 * back to its own name rather than being hidden: a caregiver seeing something
 * they don't recognise is better than a caregiver seeing nothing.
 */
const TOOL_LABELS: Record<string, string> = {
    getVietnamRidePrices: "Xem giá xe",
    getLastVietnamRideLookup: "Xem lại giá xe đã tìm",
    requestRide: "Đặt xe",
    getMedications: "Xem danh sách thuốc",
    logMedicationTaken: "Tự xác nhận dùng thuốc",
    addMedication: "Thêm thuốc mới",
    requestRefill: "Xin cấp lại thuốc",
    getUpcomingAppointments: "Xem lịch khám",
    // This route only records a request for the family to contact a clinic.
    // Never shorten that into a claim that an appointment exists.
    bookAppointment: "Yêu cầu liên hệ phòng khám",
    getEmergencyContacts: "Xem danh bạ người thân",
    sendEmail: "Nhắn tin cho người thân",
    getBillReminders: "Xem hoá đơn",
    markBillPaid: "Đánh dấu đã trả hoá đơn",
    addBillReminder: "Thêm nhắc hoá đơn",
    getWeather: "Xem thời tiết",
    recordCheckin: "Ghi nhận hỏi thăm hôm nay",
    getTodayCheckin: "Xem hỏi thăm hôm nay",
};

const toolLabel = (name: string) => TOOL_LABELS[name] ?? name;

/**
 * The resolved values a caregiver is actually approving.
 *
 * The card used to show the tool label and two buttons, so the family member
 * the decision was escalated *to* saw less than the elder had been told. An
 * unmapped key is shown under its own name rather than hidden — the same rule
 * as TOOL_LABELS, for the same reason.
 */
const SUMMARY_LABELS: Record<string, string> = {
    recipientName: "Gửi cho",
    recipientEmail: "Địa chỉ email",
    subject: "Tiêu đề",
    body: "Nội dung",
};

const capitalise = (value: string) => (value ? value[0].toLocaleUpperCase("vi-VN") + value.slice(1) : value);

function eventLabel(entry: ActionLogEntry, elderName: string): string {
    if (entry.state === "cancelled") return `${capitalise(elderName)} đã hủy yêu cầu`;
    if (entry.state === "pending_elder") return `Đang chờ ${elderName} xác nhận`;
    if (entry.state === "pending_caregiver") return "Yêu cầu đã được gửi cho người thân";
    if (entry.toolName === "bookAppointment" && entry.state === "completed") {
        return "Đã lưu yêu cầu liên hệ phòng khám — chưa có lịch hẹn";
    }
    if (entry.toolName === "logMedicationTaken" && entry.state === "completed") {
        return `${capitalise(elderName)} đã xác nhận lời nhắc`;
    }
    if (entry.state === "completed") return "Người thân đã đánh dấu hoàn tất";
    return toolLabel(entry.toolName);
}

/** Completion results are untrusted wire data even when restored from our log. */
function handoffActions(entry: ActionLogEntry): PartnerAction[] {
    if (!entry.result || typeof entry.result !== "object" || Array.isArray(entry.result)) return [];
    return normalizePartnerActions((entry.result as Record<string, unknown>).actions, "caregiver");
}

/**
 * Rows used to appear between two frames of a three-second poll, which reads as
 * a flicker rather than as news arriving.
 *
 * No state tracks which row is new, and none needs to: keys are stable, so a CSS
 * animation runs when an element mounts and never again. Only genuinely new rows
 * mount on a poll.
 *
 * One authored class rather than the utility trio it used to be: under
 * `prefers-reduced-motion` the blanket stop in globals.css killed the whole
 * `animate-in` animation, fade included, and the flicker this exists to prevent
 * came back. `.arriving` is defined in both branches — travel and fade normally,
 * fade alone under the preference.
 */
const ARRIVING = "arriving";

/**
 * The first rows come from the server render, so the feed is populated on the
 * first paint and the poll only ever carries updates.
 *
 * `elderName` is threaded through for the same reason: several action strings
 * address the elder by name ("Chờ bà Lan xác nhận"), and without it they render
 * with a raw {{name}} placeholder.
 */
export default function LiveFeed({
    elderName,
    initialLog,
    initialPending,
    illustrated = false,
}: {
    elderName: string;
    initialLog: ActionLogEntry[];
    initialPending: PendingAction[];
    /** The demo must never make a seeded action look like a real family event. */
    illustrated?: boolean;
}) {
    const router = useRouter();
    const [log, setLog] = useState(initialLog);
    const [pending, setPending] = useState(initialPending);
    const [deciding, setDeciding] = useState<string | null>(null);
    const [decisionError, setDecisionError] = useState<{ actionId: string; decision: "confirm" | "cancel" } | null>(null);
    /** Newest actionId already reflected in the server-rendered cards above. */
    const seen = useRef<string | null>(initialLog[0]?.actionId ?? null);
    /** Referral telemetry is privacy-minimal and idempotent, but do not spam it while polling. */
    const reportedReferralEvents = useRef(new Set<string>());

    const load = useCallback(async () => {
        const [entries, waiting] = await Promise.all([fetchActionLog(20), fetchPendingActions()]);
        setLog(entries);
        setPending(waiting);

        // Something new happened, so the check-in, medication and Q1 cards
        // rendered on the server are now stale too.
        const newest = entries[0]?.actionId ?? null;
        if (newest && newest !== seen.current) router.refresh();
        seen.current = newest;
    }, [router]);

    useEffect(() => {
        const id = setInterval(load, POLL_MS);
        return () => clearInterval(id);
    }, [load]);

    const decide = useCallback(
        async (actionId: string, decision: "confirm" | "cancel") => {
            setDeciding(actionId);
            setDecisionError(null);
            // Drop the row only once the server has accepted the decision. A
            // failed request must leave it in the queue, not silently vanish.
            const outcome = await decidePendingAction(actionId, decision);
            if (outcome) {
                const resolved = pending.find((action) => action.actionId === actionId);
                setPending((prev) => prev.filter((p) => p.actionId !== actionId));
                // A caregiver should get the usable, safe handoff as soon as
                // their approval is accepted, not only after the next poll or
                // a slow action-log reload. `load()` replaces this temporary
                // row with the append-only persisted completion event.
                if (outcome.state === "completed" && outcome.result !== undefined) {
                    const createdAt = new Date().toISOString();
                    setLog((previous) => [
                        {
                            actionId,
                            toolName: outcome.toolName ?? resolved?.toolName ?? "",
                            risk: resolved?.risk ?? "high",
                            state: outcome.state,
                            confirmedBy: "caregiver",
                            result: outcome.result,
                            demoMode: outcome.demoMode ?? false,
                            createdAt,
                            resolvedAt: createdAt,
                        },
                        ...previous.filter((entry) => entry.actionId !== actionId),
                    ]);
                }
                void load();
                router.refresh();
            } else {
                setDecisionError({ actionId, decision });
            }
            setDeciding(null);
        },
        [load, pending, router],
    );

    const { visiblePending, visibleLog, hiddenCount, visibleHandoffs } = useMemo(() => {
        const coherentLog = log.filter(
            (entry, index, entries) => entries.findIndex((candidate) => candidate.actionId === entry.actionId) === index,
        );
        const visiblePending = pending.slice(0, MAX_VISIBLE_PENDING);
        const logSlots = Math.max(0, MAX_VISIBLE_ITEMS - visiblePending.length);
        const visibleLog = coherentLog.slice(0, logSlots);
        return {
            visiblePending,
            visibleLog,
            hiddenCount: pending.length + coherentLog.length - visiblePending.length - visibleLog.length,
            visibleHandoffs: visibleLog.flatMap((entry) => handoffActions(entry)),
        };
    }, [log, pending]);

    // These events contain only the opaque referral id and lifecycle state.
    // Clinic handoffs currently have no referral metadata, so they make no
    // attribution request at all.
    useEffect(() => {
        for (const action of visibleHandoffs) {
            const referralId = action.referral?.referralId;
            const key = referralId ? `${referralId}:handoff_shown` : null;
            if (!referralId || !key || reportedReferralEvents.current.has(key)) continue;
            reportedReferralEvents.current.add(key);
            void recordReferralHandoff(referralId, "handoff_shown");
        }
    }, [visibleHandoffs]);

    return (
        <Section
            title={pending.length ? "Phê duyệt đang chờ" : t("caregiver.live_feed")}
            aside={illustrated ? <Chip tone="neutral" label="Dữ liệu minh họa" /> : undefined}
            className="flex min-h-0 grow flex-col"
        >
            <div className="flex min-h-0 flex-1 flex-col gap-3">
                {visiblePending.map((action) => (
                    <div key={action.actionId} className={ARRIVING}>
                        <Card tone="attention">
                            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-attention">
                                {t("caregiver.waiting_on_you")}
                            </p>
                            <p className="mt-1 text-lg font-semibold">{toolLabel(action.toolName)}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {t("action.not_done_yet", { name: elderName })}
                            </p>

                            {action.summary ? (
                                <dl className="mt-3 space-y-1 text-sm">
                                    {Object.entries(action.summary).map(([key, value]) => (
                                        <div key={key} className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                                            <dt className="shrink-0 font-semibold sm:w-32">
                                                {SUMMARY_LABELS[key] ?? key}
                                            </dt>
                                            <dd className="whitespace-pre-wrap break-words">{String(value)}</dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : null}

                            {action.influencedBy?.length ? (
                                <p className="mt-3 text-sm font-semibold">
                                    Việc này được chuẩn bị sau khi Kề đọc email từ người ngoài gia đình.
                                    Hãy đọc kỹ nội dung và địa chỉ ở trên trước khi đồng ý.
                                </p>
                            ) : null}

                            <div className="mt-4 flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    disabled={deciding === action.actionId}
                                    onClick={() => decide(action.actionId, "confirm")}
                                    className="pressable inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                                >
                                    <Check className="h-4 w-4" strokeWidth={2} aria-hidden />
                                    {t("caregiver.approve")}
                                </button>
                                <button
                                    type="button"
                                    disabled={deciding === action.actionId}
                                    onClick={() => decide(action.actionId, "cancel")}
                                    className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-surface disabled:opacity-50"
                                >
                                    <X className="h-4 w-4" strokeWidth={2} aria-hidden />
                                    {t("caregiver.decline")}
                                </button>
                            </div>
                            {decisionError?.actionId === action.actionId ? (
                                <div role="alert" className="mt-3 text-sm text-urgent">
                                    Không gửi được quyết định. Việc này vẫn đang chờ.
                                    <button
                                        type="button"
                                        onClick={() => decide(action.actionId, decisionError.decision)}
                                        className="ml-2 font-semibold underline underline-offset-4"
                                    >
                                        Thử lại
                                    </button>
                                </div>
                            ) : null}
                        </Card>
                    </div>
                ))}

                <Card className="flex min-h-0 flex-1 flex-col p-2 sm:p-3">
                    {visibleLog.length ? (
                        <ol>{visibleLog.map(row)}</ol>
                    ) : (
                        <div className="flex flex-1 items-center justify-center px-4 py-8 text-center">
                            <p className="text-sm text-muted-foreground">Chưa có hoạt động mới.</p>
                        </div>
                    )}
                    {hiddenCount > 0 ? (
                        <p className="mt-auto border-t border-border px-2 pt-3 text-sm font-medium text-muted-foreground">
                            Còn {hiddenCount} hoạt động khác
                        </p>
                    ) : null}
                </Card>
            </div>
        </Section>
    );

    /**
     * One thing that happened, as a timeline row: when, what, and how it ended.
     *
     * The time sits in its own column so twenty rows share one left edge, and
     * the state is a coloured word rather than a filled pill — a log of routine
     * activity should read as a log, not as twenty warnings.
     */
    function row(entry: ActionLogEntry) {
        const actions = handoffActions(entry);
        const isManualClinicRequest = entry.toolName === "bookAppointment" && entry.state === "completed";
        return (
            <li
                key={`${entry.actionId}-${entry.createdAt}`}
                className={`flex gap-3 rounded-lg px-2 py-2.5 hover:bg-surface ${ARRIVING}`}
            >
                <time className="w-11 shrink-0 pt-px text-sm tabular-nums text-muted-foreground" dateTime={entry.createdAt}>
                    {formatTime(entry.createdAt)}
                </time>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                        <span className="text-sm font-medium">
                            {eventLabel(entry, elderName)}
                            {illustrated || entry.demoMode ? (
                                <span className="ml-2 text-xs font-semibold text-attention">Dữ liệu minh họa</span>
                            ) : null}
                        </span>
                        <Chip
                            tone={STATE_TONE[entry.state] ?? "neutral"}
                            label={isManualClinicRequest ? "Cần liên hệ trực tiếp" : stateLabel(entry.state, elderName)}
                        />
                    </div>
                    {isManualClinicRequest ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                            Gia đình cần liên hệ phòng khám trực tiếp. Chưa có lịch hẹn được xác nhận.
                        </p>
                    ) : null}
                    {actions.map((action) => (
                        <a
                            key={`${entry.actionId}-${action.provider}-${action.url}`}
                            href={action.url}
                            onClick={() => {
                                if (action.referral?.referralId) {
                                    void recordReferralHandoff(action.referral.referralId, "handoff_opened");
                                }
                            }}
                            className="pressable mt-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 py-2 text-sm font-semibold hover:bg-surface"
                        >
                            {action.kind === "phone" ? (
                                <Phone className="h-4 w-4" strokeWidth={2} aria-hidden />
                            ) : (
                                <ExternalLink className="h-4 w-4" strokeWidth={2} aria-hidden />
                            )}
                            {action.kind === "phone" ? `Gọi ${action.name}` : `Mở liên hệ ${action.name}`}
                        </a>
                    ))}
                </div>
            </li>
        );
    }
}
