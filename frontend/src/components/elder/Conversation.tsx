"use client";

/**
 * The conversation — and the whole home surface of the elder app.
 *
 * It does not navigate anywhere, because it is what everything else appears
 * over. Press once to talk, press again to stop. The recording goes to the
 * agent, which transcribes it locally, runs the tools through the safety gate,
 * and sends back the reply as both text and speech.
 *
 * The layout is three fixed bands: who you are and the way to urgent help at
 * the top, the conversation scrolling in the middle, and the microphone plus
 * the four calm places at the bottom. Only the middle band scrolls, so the one
 * control this app exists for is never scrolled off the screen — including at
 * the largest font scale, which is exactly when it would be.
 *
 * Two rules here are load-bearing rather than cosmetic:
 *   1. A card whose state says the action has not happened renders as pending.
 *   2. A pending card has nothing to tap. Buttons appear only once the action
 *      has actually gone through.
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
    Check,
    CircleHelp,
    Clock,
    Hourglass,
    Keyboard,
    List,
    Loader2,
    Mic,
    Phone,
    Send,
    Siren,
    Smartphone,
    Square,
    TriangleAlert,
    Users,
    Volume2,
    X,
} from "lucide-react";

import { Button, Card, StatusPill, T, TOUCH_TARGET, type IconType } from "./ElderUI";
import { usePreferences } from "./Preferences";
import { capitalizeVi, formatTime } from "@/lib/i18n";
import {
    ApiError,
    analyzeTranscript,
    decideElderAction,
    fetchActionStatus,
    fetchAgentHealth,
    fetchAuthStatus,
    pairElder,
    recordReferralHandoff,
    speak,
    syncConsent,
    textChat,
    voiceChat,
    type ActionState,
    type ChatMessage,
    type ConsentChoices,
    type PairElderResult,
    type ResponseCard,
    type VoiceChatResult,
} from "@/lib/api";
import {
    isRecordingSupported,
    playBase64,
    requestPermission,
    startRecording,
    stopPlayback,
    type Recorder,
} from "@/lib/audio";

/**
 * `preparing` is the window between the press and the microphone actually
 * opening — a consent sync, a permission prompt and getUserMedia, which on a
 * first use is a second or two. It exists because without it the press had no
 * feedback that outlived the finger: the button's :active scale ends on release,
 * and the live region announces `phase`, so a screen reader was silent too. The
 * one control this app exists for read as broken on a slow connection.
 */
type Phase = "idle" | "preparing" | "listening" | "thinking" | "speaking";

interface Turn {
    id: string;
    role: "user" | "assistant";
    text: string;
    at: Date;
    cards?: ResponseCard[];
    rawTranscript?: string;
    /** Set on error turns so they render as guidance rather than as Kề speaking. */
    isError?: boolean;
}

interface ActionProgress {
    state: ActionState;
    result?: unknown;
}

/**
 * Action states that have NOT happened yet. Rendering these as anything other
 * than pending would be the single most harmful bug in this app, so the mapping
 * lives here as data rather than being decided inline per card.
 */
const PENDING_STATES: Record<
    string,
    { Icon: IconType; tone: "warning" | "neutral"; labelKey?: string; label?: string }
> = {
    pending_elder: { Icon: CircleHelp, tone: "warning", labelKey: "action.state.pending_elder" },
    pending_caregiver: { Icon: Users, tone: "warning", labelKey: "action.state.pending_caregiver" },
    approved: { Icon: Hourglass, tone: "warning", labelKey: "action.state.approved" },
    executing: { Icon: Hourglass, tone: "warning", labelKey: "action.state.executing" },
    cancelled: { Icon: X, tone: "neutral", labelKey: "action.state.cancelled" },
    failed: { Icon: TriangleAlert, tone: "warning", labelKey: "action.state.failed" },
};

const CAREGIVER_PROGRESS_STATES = new Set<ActionState>(["pending_caregiver", "approved", "executing"]);
const TERMINAL_ACTION_STATES = new Set<ActionState>(["completed", "cancelled", "failed"]);

/**
 * Tool name -> Vietnamese heading. The server sends the tool name because it
 * does not own elder-facing wording; an unmapped tool falls back to a neutral
 * heading rather than showing an English identifier to a 72-year-old.
 */
const CARD_TITLE_KEYS: Record<string, string> = {
    getVietnamRidePrices: "ride.title",
    getLastVietnamRideLookup: "ride.title",
    requestRide: "ride.title",
    getMedications: "medication.title",
    addMedication: "medication.title",
    logMedicationTaken: "medication.title",
    requestRefill: "medication.title",
    getUpcomingAppointments: "appointment.title",
    bookAppointment: "appointment.title",
    getEmergencyContacts: "family.title",
    sendEmail: "family.message",
    getWeather: "common.today",
    getBillReminders: "common.today",
    markBillPaid: "common.today",
};

/** How often to ask the agent whether the family has decided yet. */
const DECISION_POLL_MS = 3000;

export default function Conversation({
    onHelp,
    onOpenUtilities,
}: {
    onHelp: () => void;
    onOpenUtilities: () => void;
}) {
    const { t, greeting, name, title, speechSpeed, readAloud, consent, update } = usePreferences();

    const bottomRef = useRef<HTMLDivElement>(null);
    const recorderRef = useRef<Recorder | null>(null);

    const [turns, setTurns] = useState<Turn[]>([]);
    const [history, setHistory] = useState<ChatMessage[]>([]);
    const [phase, setPhase] = useState<Phase>("idle");
    const [micDenied, setMicDenied] = useState(false);
    const [offline, setOffline] = useState(false);
    const [typedOpen, setTypedOpen] = useState(false);
    const [typedText, setTypedText] = useState("");
    const [showConsent, setShowConsent] = useState(false);
    const [retryVoice, setRetryVoice] = useState(false);
    const [consentSyncStatus, setConsentSyncStatus] = useState<"unknown" | "synced" | "pending">("unknown");
    const [authMode, setAuthMode] = useState<"checking" | "ready" | "pairing" | "setup_required" | "unavailable">("checking");
    const [showPairing, setShowPairing] = useState(false);
    const [decidingAction, setDecidingAction] = useState<string | null>(null);
    /**
     * How a waiting action turned out, once the family decided. Keyed by
     * actionId so a card can be corrected in place without re-running the turn.
     */
    const [decisions, setDecisions] = useState<Record<string, ActionProgress>>({});
    const [pendingRepair, setPendingRepair] = useState<{
        rawTranscript: string;
        repairedTranscript: string;
        audioQuality: { durationSec: number; rms: number } | null;
    } | null>(null);
    /** Last spoken reply, so the repeat button never needs a second round trip. */
    const lastAudio = useRef<{ base64: string; format: string } | null>(null);
    const lastText = useRef<string | null>(null);

    useEffect(() => {
        setMicDenied(!isRecordingSupported());
        fetchAgentHealth().then((report) => {
            setOffline(report === null);
        });
        fetchAuthStatus().then((status) => {
            if (!status) {
                setAuthMode("unavailable");
                return;
            }
            if (!status.elder_pairing_configured) {
                setAuthMode("setup_required");
                return;
            }
            setAuthMode(status.role === "elder" ? "ready" : "pairing");
        });
        return () => {
            void stopPlayback();
            void recorderRef.current?.cancel();
        };
    }, []);

    useEffect(() => {
        if (turns.length === 0 && phase === "idle") return;

        // scrollIntoView's `behavior` overrides the CSS scroll-behavior that
        // globals.css sets under prefers-reduced-motion, so the preference has
        // to be read here or a reduced-motion user still gets a smooth scroll.
        const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
        const id = setTimeout(() => bottomRef.current?.scrollIntoView({ behavior }), 80);
        return () => clearTimeout(id);
    }, [turns, phase]);

    /* ---------------- waiting on the family ---------------- */

    /** Action ids still sitting on a card that says the family has to decide. */
    const waitingIds = turns
        .flatMap((turn) => turn.cards ?? [])
        .filter((card) => card.state === "pending_caregiver")
        .map((card) => String(card.data?.actionId ?? ""))
        .filter((id) => id && (!decisions[id] || CAREGIVER_PROGRESS_STATES.has(decisions[id].state)));

    // Poll only while something is actually waiting. An idle conversation
    // screen should not be talking to the server at all.
    const waitingKey = waitingIds.join(",");
    useEffect(() => {
        if (!waitingKey) return;
        const actionIds = waitingKey.split(",");

        const check = async () => {
            const statuses = await Promise.all(actionIds.map((actionId) => fetchActionStatus(actionId)));
            const updates: Record<string, ActionProgress> = {};
            for (const status of statuses) {
                if (!status || (!CAREGIVER_PROGRESS_STATES.has(status.state) && !TERMINAL_ACTION_STATES.has(status.state))) continue;
                updates[status.actionId] = {
                    state: status.state,
                    ...(status.result === undefined ? {} : { result: status.result }),
                };
            }
            if (Object.keys(updates).length) setDecisions((prev) => ({ ...prev, ...updates }));
        };

        const id = setInterval(check, DECISION_POLL_MS);
        void check();
        return () => clearInterval(id);
    }, [waitingKey]);

    /* ---------------- recording ---------------- */

    const addTurn = useCallback((turn: Omit<Turn, "id" | "at">) => {
        setTurns((prev) => [...prev, { ...turn, id: `${turn.role}-${Date.now()}-${prev.length}`, at: new Date() }]);
    }, []);

    const ensureElderSession = useCallback(async (): Promise<"ready" | null> => {
        if (authMode === "ready") return "ready";
        if (authMode === "checking") {
            const status = await fetchAuthStatus();
            if (status?.elder_pairing_configured && status.role === "elder") {
                setAuthMode("ready");
                return "ready";
            }
            if (status && !status.elder_pairing_configured) {
                setAuthMode("setup_required");
                setShowPairing(true);
                return null;
            }
            setAuthMode(status ? "pairing" : "unavailable");
        }
        setShowPairing(true);
        return null;
    }, [authMode]);

    const beginListening = useCallback(async (consentAlreadyGranted = false) => {
        // Set before the first await, so the press has feedback in the same
        // frame it happened. Every way out below either reaches "listening" or
        // is returned to idle by the finally — one guard rather than one per
        // early return, none of which can then be forgotten.
        setPhase("preparing");
        try {
            await stopPlayback();

            const sessionMode = await ensureElderSession();
            if (!sessionMode) {
                setShowPairing(true);
                return;
            }

            if (!consentAlreadyGranted && !consent.voiceProcessing) {
                setShowConsent(true);
                return;
            }

            if (!consentAlreadyGranted && consentSyncStatus !== "synced") {
                const sync = await syncConsent(consent);
                setConsentSyncStatus(sync.synced ? "synced" : "pending");
                // A local decision can keep the competition demo usable, but a
                // non-demo session waits for the authenticated server to confirm.
                if (!sync.synced) return;
            }

            if (!(await requestPermission())) {
                setMicDenied(true);
                return;
            }
            setMicDenied(false);

            try {
                recorderRef.current = await startRecording();
                setRetryVoice(false);
                setPhase("listening");
            } catch (err) {
                console.error("start recording failed", err);
                addTurn({ role: "assistant", text: t("elder.error.try_again"), isError: true });
            }
        } finally {
            setPhase((current) => (current === "preparing" ? "idle" : current));
        }
    }, [addTurn, consent, consentSyncStatus, ensureElderSession, t]);

    const acceptResult = useCallback(
        async (result: VoiceChatResult, source: "voice" | "typed") => {
            if (result.reason === "did_not_hear" || !result.transcript.trim()) {
                addTurn({ role: "assistant", text: t("elder.error.did_not_hear"), isError: true });
                return;
            }

            if (result.reason === "transcript_confirmation_required") {
                addTurn({
                    role: "user",
                    text: result.rawTranscript,
                    rawTranscript: result.rawTranscript,
                });
                if (result.response) {
                    addTurn({ role: "assistant", text: result.response, isError: true });
                    lastText.current = result.response;
                    if (result.audioBase64) {
                        lastAudio.current = { base64: result.audioBase64, format: result.audioFormat ?? "wav" };
                        if (readAloud) {
                            setPhase("speaking");
                            await playBase64(result.audioBase64, result.audioFormat ?? "wav");
                        }
                    }
                }
                setPendingRepair({
                    rawTranscript: result.rawTranscript,
                    repairedTranscript: result.repairedTranscript,
                    audioQuality: result.audioQuality ?? null,
                });
                return;
            }

            const effectiveTranscript = result.repairedTranscript || result.transcript;
            addTurn({
                role: "user",
                text: effectiveTranscript,
                rawTranscript:
                    result.rawTranscript && result.rawTranscript !== effectiveTranscript ? result.rawTranscript : undefined,
            });
            setHistory((prev) => [...prev, { role: "user", content: effectiveTranscript }]);

            if (result.response) {
                addTurn({ role: "assistant", text: result.response, cards: result.cards });
                setHistory((prev) => [...prev, { role: "assistant", content: result.response }]);
                lastText.current = result.response;

                if (result.audioBase64) {
                    lastAudio.current = { base64: result.audioBase64, format: result.audioFormat ?? "wav" };
                    if (readAloud) {
                        setPhase("speaking");
                        await playBase64(result.audioBase64, result.audioFormat ?? "wav");
                    }
                }
            }

            // Analysis is an independent consent, never a side effect of
            // speaking to Kề. A recorded turn uses only server-returned STT
            // quality, so a missing quality report cannot become invented data.
            if (!consent.communicationTrends) return;
            const quality = result.audioQuality ?? null;
            if (source === "voice" && !quality) {
                addTurn({
                    role: "assistant",
                    text: "Kề chưa nhận được thông tin chất lượng âm thanh, nên chưa ghi nhận xu hướng giao tiếp lần này.",
                    isError: true,
                });
                setRetryVoice(true);
                return;
            }
            if (quality && (quality.durationSec < 2 || quality.rms < 0.01)) {
                addTurn({
                    role: "assistant",
                    text: "Âm thanh hơi ngắn hoặc nhỏ. Nếu Kề nghe chưa đúng, bà hãy nói lại ở nơi yên tĩnh hơn.",
                    isError: true,
                });
                setRetryVoice(true);
            }

            // Typed messages have no voice metrics and are intentionally sent
            // without duration/rms. Voice messages carry only STT's values.
            void analyzeTranscript(result.rawTranscript || result.transcript, quality, consent.transcriptStorage);
        },
        [addTurn, consent.communicationTrends, consent.transcriptStorage, readAloud, t],
    );

    const reportChatError = useCallback(
        (err: unknown) => {
            const offlineNow = err instanceof ApiError && err.kind === "offline";
            addTurn({
                role: "assistant",
                text: offlineNow ? t("elder.error.no_internet") : t("elder.error.try_again"),
                isError: true,
            });
            setRetryVoice(true);
        },
        [addTurn, t],
    );

    const confirmRepair = useCallback(async () => {
        const repair = pendingRepair;
        if (!repair || phase !== "idle") return;
        setPendingRepair(null);
        setPhase("thinking");
        try {
            await acceptResult(
                await textChat(repair.repairedTranscript, history, speechSpeed, {
                    rawTranscript: repair.rawTranscript,
                    audioQuality: repair.audioQuality,
                }),
                "voice",
            );
        } catch (err) {
            reportChatError(err);
        } finally {
            setPhase("idle");
        }
    }, [acceptResult, history, pendingRepair, phase, reportChatError, speechSpeed]);

    const retryRepair = useCallback(async () => {
        if (!pendingRepair || phase !== "idle") return;
        setPendingRepair(null);
        setRetryVoice(false);
        await beginListening();
    }, [beginListening, pendingRepair, phase]);

    const finishListening = useCallback(async () => {
        const recorder = recorderRef.current;
        recorderRef.current = null;
        if (!recorder) return;

        setPhase("thinking");
        const clip = await recorder.stop();
        if (!clip) {
            addTurn({ role: "assistant", text: t("elder.error.did_not_hear"), isError: true });
            setRetryVoice(true);
            setPhase("idle");
            return;
        }

        try {
            await acceptResult(await voiceChat(clip, history, speechSpeed), "voice");
        } catch (err) {
            reportChatError(err);
        } finally {
            setPhase("idle");
        }
    }, [acceptResult, addTurn, history, reportChatError, speechSpeed, t]);

    const sendTypedText = useCallback(
        async (text: string) => {
            const trimmed = text.trim();
            if (!trimmed || phase !== "idle") return;
            if (!(await ensureElderSession())) return;

            setTypedText("");
            setPhase("thinking");
            try {
                await acceptResult(await textChat(trimmed, history, speechSpeed), "typed");
            } catch (err) {
                reportChatError(err);
            } finally {
                setPhase("idle");
            }
        },
        [acceptResult, ensureElderSession, history, phase, reportChatError, speechSpeed],
    );

    const submitTyped = useCallback(
        (event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void sendTypedText(typedText);
        },
        [sendTypedText, typedText],
    );

    const saveConsent = useCallback(
        async (next: typeof consent) => {
            update({ consent: next, consentReviewed: true });
            const sync = await syncConsent(next);
            setConsentSyncStatus(sync.synced ? "synced" : "pending");
            if (next.voiceProcessing) {
                setShowConsent(false);
                if (sync.synced) await beginListening(true);
            } else {
                setShowConsent(false);
            }
        },
        [beginListening, update],
    );

    const completePairing = useCallback(async (pairingCode: string) => {
        const result = await pairElder(pairingCode);
        if (!result.ok) return result;
        const status = await fetchAuthStatus();
        if (status?.role !== "elder") return { ok: false, reason: "server" } as const;
        setAuthMode("ready");
        setShowPairing(false);
        return { ok: true } as const;
    }, []);

    /* ---------------- repeat ---------------- */

    const repeat = useCallback(async () => {
        setPhase("speaking");
        try {
            if (lastAudio.current) {
                await playBase64(lastAudio.current.base64, lastAudio.current.format);
            } else if (lastText.current) {
                if (!(await ensureElderSession())) return;
                // Read-aloud was off when the reply arrived, so synthesize now.
                const base64 = await speak(lastText.current, speechSpeed);
                lastAudio.current = { base64, format: "wav" };
                await playBase64(base64, "wav");
            }
        } catch {
            /* silence is the right failure here — the text is already on screen */
        } finally {
            setPhase("idle");
        }
    }, [ensureElderSession, speechSpeed]);

    const answerPreparedAction = useCallback(
        async (card: ResponseCard, decision: "confirm" | "cancel", retry = false) => {
            const actionId = String(card.data?.actionId ?? "");
            if (!actionId || decidingAction) return;
            if (!(await ensureElderSession())) return;

            setDecidingAction(actionId);
            const result = await decideElderAction(actionId, decision);
            if (result) {
                setDecisions((prev) => ({ ...prev, [actionId]: { state: result.state } }));
                if (decision === "confirm" && result.cards?.length) {
                    addTurn({
                        role: "assistant",
                        text: "Kề đã ghi nhận xác nhận của bà.",
                        cards: result.cards,
                    });
                }
                if (retry) {
                    setTypedOpen(false);
                    await beginListening();
                }
            } else {
                addTurn({ role: "assistant", text: t("elder.error.try_again"), isError: true });
            }
            setDecidingAction(null);
        },
        [addTurn, beginListening, decidingAction, ensureElderSession, t],
    );

    /* ---------------- render ---------------- */

    const statusText = {
        idle: t("elder.voice.tap_to_talk"),
        preparing: t("elder.voice.preparing"),
        listening: t("elder.voice.listening"),
        thinking: t("elder.voice.thinking"),
        speaking: t("elder.voice.speaking"),
    }[phase];

    // `preparing` counts as busy so the microphone is not tappable a second
    // time while the first press is still opening it — two presses used to
    // start two recorders and orphan the first.
    const busy = phase === "preparing" || phase === "thinking" || phase === "speaking";
    const canRepeat = phase === "idle" && (lastAudio.current !== null || lastText.current !== null);
    const listening = phase === "listening";
    const microphoneLabel = listening ? t("elder.voice.stop") : statusText;
    const statusHeading = {
        idle: "Kề sẵn sàng nghe bác",
        preparing: "Kề đang mở micro cho bác",
        listening: "Kề đang nghe bác đây...",
        thinking: "Kề đang kiểm tra lại",
        speaking: "Kề đang trả lời bác",
    }[phase];
    /*
     * The household's own honorific, not a hardcoded "Bà". These four lines
     * assumed every elder was a grandmother, which also put them at odds with
     * the greeting three lines above — that one has always used the real address
     * form. Capitalised here because each opens its sentence.
     */
    const Title = capitalizeVi(title);
    const statusHint = {
        idle: `${Title} có thể nói một việc ngắn, ví dụ: “Nhắc tôi lúc 8 giờ tối.”`,
        preparing: "Một chút thôi ạ.",
        listening: `${Title} cứ nói chậm và tự nhiên ạ.`,
        thinking: "Một chút thôi ạ.",
        speaking: `${Title} có thể bấm Dừng lại nếu không muốn nghe tiếp.`,
    }[phase];
    const examplePrompts = [
        "Nhắc tôi lúc 8 giờ tối.",
        "Gọi cho con gái tôi.",
        "Ngày mai tôi có lịch gì?",
    ];

    return (
        <section className="grid h-full min-h-0 min-w-0 w-full grid-rows-[auto_minmax(0,1fr)_auto] bg-background" aria-labelledby="elder-conversation-title">
            <header className="z-10 bg-background px-5 pb-3 pt-5 sm:px-7 lg:px-10 lg:pt-7">
                <div className="mx-auto flex w-full max-w-[54rem] items-start justify-between gap-5">
                    <div className="min-w-0">
                        <T size="caption" tone="muted">
                            {greeting()}
                        </T>
                        <T
                            size="title"
                            weight="bold"
                            tone="default"
                            className="mt-0.5"
                        >
                            <span id="elder-conversation-title">{name}</span>
                        </T>
                    </div>

                    <button
                        type="button"
                        onClick={onHelp}
                        aria-label={t("elder.help.title")}
                        style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 0.75)" }}
                        className="flex shrink-0 items-center gap-2 rounded-full border border-urgent bg-urgent-soft px-5 font-semibold text-urgent transition-[background-color,color,transform] active:scale-[0.98] active:bg-urgent active:text-urgent-foreground"
                    >
                        <Siren className="h-[1.25em] w-[1.25em] shrink-0" strokeWidth={2.25} aria-hidden />
                        {t("elder.help.title")}
                    </button>
                </div>
            </header>

            <div
                className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-3 pt-2 sm:px-7 lg:px-10"
                aria-label={t("elder.home.talk", { product: "Kề" })}
            >
                {offline ? (
                    <div role="alert">
                        <Card tone="warning">
                            <StatusPill Icon={TriangleAlert} label={t("common.no_data")} tone="warning" />
                            <T>{t("elder.error.no_internet")}</T>
                        </Card>
                    </div>
                ) : null}

                {authMode === "setup_required" ? (
                    <div role="status">
                        <Card tone="warning">
                            <StatusPill Icon={CircleHelp} label="Chế độ xem cục bộ" tone="warning" />
                            <T>
                                Thiết bị chưa được thiết lập mã kết nối. {Title} vẫn có thể xem thông tin trên máy,
                                nhưng chưa thể gửi yêu cầu cho Kề.
                            </T>
                        </Card>
                    </div>
                ) : null}

                {consentSyncStatus === "pending" ? (
                    <div role="status">
                        <Card tone="warning">
                            <StatusPill Icon={CircleHelp} label="Đã lưu trên thiết bị này" tone="warning" />
                            <T>
                                Máy chủ chưa đồng bộ được lựa chọn riêng tư. Kề sẽ thử lại khi {title} dùng micro lần
                                sau.
                            </T>
                        </Card>
                    </div>
                ) : null}

                {micDenied ? (
                    <div role="alert">
                        <Card tone="danger">
                            <StatusPill Icon={TriangleAlert} label={t("elder.error.microphone")} tone="danger" />
                            <T>{t("elder.error.microphone_help")}</T>
                            <Button
                                label="Nhập thay cho nói"
                                Icon={Keyboard}
                                variant="secondary"
                                onClick={() => setTypedOpen(true)}
                            />
                        </Card>
                    </div>
                ) : null}

                {turns.length === 0 || phase !== "idle" ? (
                    <div className="flex flex-1 items-start justify-center sm:items-center sm:py-4">
                        <div className={`w-full max-w-[48rem] rounded-[2rem] px-6 py-8 text-center shadow-md sm:rounded-[2.25rem] sm:px-12 sm:py-10 ${
                            phase === "idle"
                                ? "bg-surface ring-2 ring-border"
                                : phase === "preparing"
                                ? "bg-green-50 ring-4 ring-green-600/40 motion-safe:animate-pulse"
                                : phase === "listening"
                                ? "bg-green-100 ring-4 ring-green-600/60 motion-safe:animate-pulse"
                                : phase === "thinking"
                                ? "bg-green-50 ring-4 ring-green-600/40"
                                : "bg-field/5 ring-4 ring-field/40"
                        }`}>
                            <div className="flex justify-center mb-8">
                                {phase === "idle" ? (
                                    <Mic className="h-[6rem] w-[6rem] text-green-600" strokeWidth={2} aria-hidden />
                                ) : phase === "preparing" ? (
                                    <Loader2 className="h-[6rem] w-[6rem] text-green-600 motion-safe:animate-spin" aria-hidden />
                                ) : phase === "listening" ? (
                                    <div className="flex flex-col items-center gap-4">
                                        <Mic className="h-[7rem] w-[7rem] text-green-600" strokeWidth={2.25} aria-hidden />
                                        <div className="flex items-end gap-3 h-[1.6rem]">
                                            <span className="h-[0.9rem] w-[0.9rem] rounded-full bg-green-600 motion-safe:animate-bounce" style={{ animationDelay: "0ms" }} />
                                            <span className="h-[1.3rem] w-[0.9rem] rounded-full bg-green-600 motion-safe:animate-bounce" style={{ animationDelay: "150ms" }} />
                                            <span className="h-[1.6rem] w-[0.9rem] rounded-full bg-green-600 motion-safe:animate-bounce" style={{ animationDelay: "300ms" }} />
                                            <span className="h-[1.3rem] w-[0.9rem] rounded-full bg-green-600 motion-safe:animate-bounce" style={{ animationDelay: "450ms" }} />
                                            <span className="h-[0.9rem] w-[0.9rem] rounded-full bg-green-600 motion-safe:animate-bounce" style={{ animationDelay: "600ms" }} />
                                        </div>
                                    </div>
                                ) : phase === "thinking" ? (
                                    <Hourglass className="h-[6rem] w-[6rem] text-green-700" aria-hidden />
                                ) : (
                                    <Volume2 className="h-[6rem] w-[6rem] text-foreground" strokeWidth={2} aria-hidden />
                                )}
                            </div>
                            <T size="title" center weight="bold" tone={phase === "listening" ? "primary" : "default"}>
                                {statusHeading}
                            </T>
                            <p className="mt-4 text-center text-[clamp(1.5rem,4.5vw,1.75rem)] leading-tight text-muted-foreground sm:hidden">
                                {statusHint}
                            </p>
                            <T size="body" center tone="muted" className="mt-4 hidden sm:block">
                                {statusHint}
                            </T>

                            {turns.length === 0 && phase === "idle" ? (
                                <div className="mt-6 hidden gap-2 text-left sm:grid">
                                    {examplePrompts.map((prompt) => (
                                        <button
                                            key={prompt}
                                            type="button"
                                            onClick={() => void sendTypedText(prompt)}
                                            style={{ minHeight: TOUCH_TARGET, fontSize: "max(1.5rem, calc(var(--e) * 1.2))" }}
                                            className="rounded-3xl border-2 border-green-600/25 bg-green-50 px-6 py-5 text-left font-bold text-foreground transition-[background-color,transform] active:scale-[0.99] active:bg-green-100"
                                        >
                                            "{prompt}"
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    </div>
                ) : null}

                <div className="mx-auto flex w-full max-w-[54rem] flex-col gap-5">
                    {turns.map((turn) => (
                        <div
                            key={turn.id}
                            className={`flex flex-col gap-2 ${turn.role === "user" ? "items-end" : "items-stretch"}`}
                        >
                            <div
                                role={turn.isError ? "alert" : undefined}
                                className={`max-w-[88%] px-6 py-5 ${
                                    turn.role === "user"
                                        ? "shadow-sm rounded-2xl rounded-tr-sm bg-primary text-primary-foreground"
                                        : turn.isError
                                          ? "ring-2 ring-attention/20 rounded-2xl rounded-tl-sm border border-attention bg-attention-soft"
                                          : "rounded-2xl rounded-tl-sm border border-border bg-surface"
                                }`}
                            >
                                <T tone={turn.role === "user" ? "onPrimary" : "default"}>{turn.text}</T>
                                {turn.rawTranscript && turn.rawTranscript !== turn.text ? (
                                    <div className="mt-3 rounded-xl bg-background/50 px-3 py-2 border border-border/60">
                                        <T size="body" tone={turn.role === "user" ? "onPrimary" : "muted"}>
                                            Âm thanh ban đầu: {turn.rawTranscript}
                                        </T>
                                    </div>
                                ) : null}
                                <div className="mt-[1em] inline-flex items-center gap-1">
                                    <Clock className="h-[0.9em] w-[0.9em]" aria-hidden />
                                    <span
                                        className={`text-xs ${
                                            turn.role === "user" ? "text-primary-foreground/80" : "text-muted-foreground"
                                        }`}
                                    >
                                        {formatTime(turn.at)}
                                    </span>
                                </div>
                            </div>

                            {turn.cards?.map((card, i) => (
                                <ActionCard
                                    key={`${card.type}-${i}`}
                                    card={card}
                                    decision={decisions[String(card.data?.actionId ?? "")]}
                                    deciding={decidingAction === String(card.data?.actionId ?? "")}
                                    onConfirm={() => void answerPreparedAction(card, "confirm")}
                                    onRetry={() => void answerPreparedAction(card, "cancel", true)}
                                    onCancel={() => void answerPreparedAction(card, "cancel")}
                                />
                            ))}
                        </div>
                        ))}
                    {pendingRepair ? (
                        <TranscriptRepairPrompt
                            candidate={pendingRepair.repairedTranscript}
                            onConfirm={() => void confirmRepair()}
                            onRetry={() => void retryRepair()}
                            busy={busy}
                        />
                    ) : null}
                    <div ref={bottomRef} />
                </div>
            </div>

            <footer className="chrome min-w-0 shrink-0 px-5 pb-5 pt-3 sm:px-7 lg:px-10 lg:pb-7">
                <p className="sr-only" aria-live="polite" aria-atomic="true">
                    {statusText}
                </p>

                {typedOpen ? (
                    <form
                        onSubmit={submitTyped}
                        className="mx-auto mb-3 flex w-full min-w-0 max-w-full flex-col gap-3 rounded-[1.5rem] border border-border bg-background p-3 sm:max-w-[46rem] sm:flex-row"
                    >
                        <label htmlFor="elder-text-request" className="sr-only">
                            Nhập điều bà muốn Kề giúp
                        </label>
                        <input
                            id="elder-text-request"
                            value={typedText}
                            onChange={(event) => setTypedText(event.target.value)}
                            placeholder="Ví dụ: Nhắc tôi lúc 8 giờ tối."
                            autoComplete="off"
                            style={{ minHeight: TOUCH_TARGET, fontSize: "var(--e)" }}
                            className="w-full min-w-0 max-w-full flex-1 rounded-2xl border border-input bg-background px-5 text-foreground placeholder:text-muted-foreground"
                        />
                        <button
                            type="submit"
                            disabled={!typedText.trim() || busy || listening}
                            aria-label="Gửi yêu cầu đã nhập cho Kề"
                            style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 1.2)" }}
                            className="flex items-center justify-center gap-3 rounded-full border border-primary bg-primary px-7 py-3 font-semibold text-primary-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-primary-dark disabled:opacity-50"
                        >
                            <Send className="h-[1.15em] w-[1.15em] shrink-0" strokeWidth={2} aria-hidden />
                            Gửi
                        </button>
                    </form>
                ) : null}

                <div className="mx-auto flex w-full max-w-[46rem] flex-col items-center justify-center gap-5">
                    {retryVoice && !listening && !busy ? (
                        <button
                            type="button"
                            onClick={() => void beginListening()}
                            style={{ minHeight: TOUCH_TARGET, fontSize: "max(1.5rem, calc(var(--e) * 1.2))" }}
                            className="w-full flex items-center justify-center gap-3 rounded-full border-2 border-green-600 bg-background px-7 py-4 font-bold text-green-700 transition-[background-color,transform] active:scale-[0.98] active:bg-green-50"
                        >
                            <Mic className="h-[1.4em] w-[1.4em] shrink-0" strokeWidth={2.25} aria-hidden />
                            Thử nói lại với Kề
                        </button>
                    ) : null}

                    {/*
                     * Giant microphone: w-48 h-48 = 192px centered circle.
                     * Always positioned as its own centred row; never shares a row
                     * with secondary actions so it is never orphaned or squeezed.
                     * Ripple ring overlays render only while phase === listening.
                     */}
                    <div className="relative flex items-center justify-center w-48 h-48 shrink-0">
                        {listening ? (
                            <>
                                <span className="mic-ripple mic-ripple-1" aria-hidden />
                                <span className="mic-ripple mic-ripple-2" aria-hidden />
                            </>
                        ) : null}
                        <button
                            type="button"
                            onClick={() => void (listening ? finishListening() : beginListening())}
                            disabled={busy || micDenied}
                            aria-label={listening ? t("elder.voice.stop") : t("elder.voice.tap_to_talk")}
                            aria-busy={busy || undefined}
                            className={`relative flex w-48 h-48 shrink-0 flex-col items-center justify-center gap-2 rounded-full border-4 px-4 py-2 font-extrabold transition-[background-color,transform,border-color] active:scale-[0.97] disabled:opacity-55 ${
                                listening
                                    ? "bg-urgent text-urgent-foreground border-urgent"
                                    : "bg-green-600 text-white border-green-600 active:bg-green-700"
                            }`}
                        >
                            <span className={`flex ${listening ? "h-[3.6rem] w-[3.6rem]" : "h-[4.2rem] w-[4.2rem]"} shrink-0 items-center justify-center rounded-full ${listening ? "bg-background/20" : "bg-green-500/25"}`}>
                                {listening ? (
                                    <Square className="h-[2rem] w-[2rem]" strokeWidth={2.75} aria-hidden />
                                ) : (
                                    <Mic className="h-[2.6rem] w-[2.6rem]" strokeWidth={2.25} aria-hidden />
                                )}
                            </span>
                            <span className="leading-tight text-center" style={{ fontSize: "max(1.25rem, calc(var(--e) * 1))" }}>
                                {listening ? t("elder.voice.stop") : microphoneLabel}
                            </span>
                        </button>
                    </div>

                    <div className="w-full flex flex-row flex-wrap items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap">
                        {canRepeat ? (
                            <Button
                                label={t("elder.voice.repeat")}
                                hint={t("elder.voice.repeat_hint")}
                                Icon={Volume2}
                                variant="secondary"
                                fullWidth={false}
                                onClick={repeat}
                            />
                        ) : null}

                        <button
                            type="button"
                            onClick={onOpenUtilities}
                            style={{ minHeight: TOUCH_TARGET, fontSize: "max(1.5rem, calc(var(--e) * 1.1))" }}
                            className="flex min-w-0 flex-[1_1_minmax(10rem,auto)] items-center justify-center gap-3 rounded-full border-2 border-border bg-surface-alt px-6 py-4 font-bold text-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-surface"
                        >
                            <List className="h-[1.4em] w-[1.4em] shrink-0 text-green-700" strokeWidth={2.25} aria-hidden />
                            {t("elder.navigation.open")}
                        </button>

                        <button
                            type="button"
                            onClick={() => setTypedOpen((open) => !open)}
                            aria-expanded={typedOpen}
                            aria-controls="elder-text-request"
                            style={{ minHeight: TOUCH_TARGET, fontSize: "max(1.5rem, calc(var(--e) * 1.1))" }}
                            className="flex min-w-0 flex-[1_1_minmax(10rem,auto)] items-center justify-center gap-3 rounded-full border-2 border-border bg-surface-alt px-6 py-4 font-bold text-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-surface"
                        >
                            <Keyboard className="h-[1.4em] w-[1.4em] shrink-0 text-green-700" strokeWidth={2.25} aria-hidden />
                            {typedOpen ? "Đóng ô nhập" : "Nhập thay cho nói"}
                        </button>
                    </div>
                </div>
            </footer>
            {showConsent ? <VoiceConsent initial={consent} onSave={saveConsent} onClose={() => setShowConsent(false)} /> : null}
            {showPairing ? (
                <ElderPairing
                    onPair={completePairing}
                    onClose={() => setShowPairing(false)}
                    unavailable={authMode === "unavailable"}
                    setupRequired={authMode === "setup_required"}
                />
            ) : null}
        </section>
    );
}

function TranscriptRepairPrompt({
    candidate,
    onConfirm,
    onRetry,
    busy,
}: {
    candidate: string;
    onConfirm: () => void;
    onRetry: () => void;
    busy: boolean;
}) {
    return (
        <div className="rounded-3xl shadow-lg p-8 sm:p-10 border-4 border-green-600/30 bg-green-50">
            <StatusPill Icon={CircleHelp} label="Kề muốn xác nhận lại với bác" tone="warning" />
            <T size="bodyLarge" tone="default" weight="bold" className="mt-5">
                Có đúng ý bác không?
            </T>
            <T size="body" tone="muted" className="mt-3">
                Kề chưa thực hiện bất kỳ yêu cầu nào cho bác cả. Nếu đúng những gì bác nói, bấm Đúng rồi. Nếu chưa đúng, bấm Nói lại.
            </T>
            <div className="mt-6 rounded-3xl bg-white p-6 sm:p-8 border-2 border-green-600/40 shadow-sm">
                <T size="bodyLarge" weight="bold">
                    Kề nghe là: “{candidate}”
                </T>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
                <button
                    type="button"
                    onClick={onConfirm}
                    disabled={busy}
                    aria-label="Đúng rồi"
                    style={{ minHeight: "min(5rem, calc(var(--e) * 5))", fontSize: "max(1.85rem, calc(var(--e) * 1.55))" }}
                    className="flex items-center justify-center gap-3 rounded-3xl border-2 border-green-600 bg-green-600 px-7 py-5 font-extrabold text-white transition-colors active:bg-green-700 disabled:opacity-50"
                >
                    <Check className="h-[1.5em] w-[1.5em] shrink-0" strokeWidth={2.5} aria-hidden />
                    Đúng rồi
                </button>
                <button
                    type="button"
                    onClick={onRetry}
                    disabled={busy}
                    aria-label="Nói lại"
                    style={{ minHeight: "min(5rem, calc(var(--e) * 5))", fontSize: "max(1.85rem, calc(var(--e) * 1.55))" }}
                    className="flex items-center justify-center gap-3 rounded-3xl border-2 border-gray-500 bg-gray-500 px-7 py-5 font-extrabold text-white transition-colors active:bg-gray-600 disabled:opacity-50"
                >
                    <Mic className="h-[1.5em] w-[1.5em] shrink-0" strokeWidth={2.5} aria-hidden />
                    Nói lại
                </button>
            </div>
        </div>
    );
}

function ElderPairing({
    onPair,
    onClose,
    unavailable,
    setupRequired,
}: {
    onPair: (pairingCode: string) => Promise<PairElderResult>;
    onClose: () => void;
    unavailable: boolean;
    setupRequired: boolean;
}) {
    const [pairingCode, setPairingCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    // `absolute`, not `fixed`: every other overlay in this app is bound to the
    // app root, and a fixed one covered the page around it on a laptop —
    // including the header the elder uses to get back.
    return (
        <div className="absolute inset-0 z-[75] flex items-end bg-foreground/45 p-3 sm:items-center sm:justify-center sm:p-6" role="presentation">
            <section role="dialog" aria-modal="true" aria-labelledby="elder-pairing-title" className="max-h-full w-full max-w-xl overflow-y-auto rounded-[1.75rem] border border-border bg-background p-5 shadow-2xl sm:p-7">
                <T size="title" weight="bold"><span id="elder-pairing-title">Kết nối thiết bị này</span></T>
                <T className="mt-2" tone="muted">
                    {setupRequired
                        ? "Gia đình cần thiết lập mã kết nối trước. Bà vẫn có thể xem các mục trên máy, nhưng chưa thể gửi yêu cầu cho Kề."
                        : unavailable
                        ? "Kề chưa kiểm tra được phiên kết nối. Hãy kiểm tra mạng hoặc nhờ người thân hỗ trợ trước khi tiếp tục."
                        : "Nhập mã kết nối do người thân cung cấp. Mã này chỉ dùng để thiết lập phiên đăng nhập an toàn."}
                </T>
                {!unavailable && !setupRequired ? (
                    <form
                        className="mt-5 space-y-3"
                        onSubmit={async (event) => {
                            event.preventDefault();
                            if (pairingCode.trim().length < 12 || busy) return;
                            setBusy(true);
                            setError("");
                            const result = await onPair(pairingCode.trim());
                            if (!result.ok) {
                                setError({
                                    invalid_or_expired: "Mã không đúng hoặc đã hết hạn. Hãy xin người thân một mã mới.",
                                    already_used: "Mã này đã được dùng. Hãy xin người thân một mã mới.",
                                    rate_limited: "Đã thử quá nhiều lần. Vui lòng chờ rồi nhập một mã mới.",
                                    server: "Chưa thể kết nối lúc này. Mã chưa được gửi lại tự động.",
                                }[result.reason]);
                                setBusy(false);
                            }
                        }}
                    >
                        <label htmlFor="elder-pairing-code" className="sr-only">Mã kết nối</label>
                        <input
                            id="elder-pairing-code"
                            value={pairingCode}
                            onChange={(event) => setPairingCode(event.target.value.toUpperCase())}
                            autoComplete="off"
                            minLength={12}
                            required
                            placeholder="Nhập mã kết nối"
                            style={{ minHeight: TOUCH_TARGET, fontSize: "var(--e)", letterSpacing: "0.3em", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace", textTransform: "uppercase" }}
                            className="w-full rounded-2xl border border-input bg-background px-5 text-center text-foreground"
                        />
                        {error ? (
                            <div role="alert" className="rounded-2xl border border-attention bg-attention-soft p-4">
                                <StatusPill Icon={TriangleAlert} label="Lỗi kết nối" tone="danger" />
                                <T tone="danger" className="mt-2">{error}</T>
                            </div>
                        ) : null}
                        <button
                            type="submit"
                            disabled={busy || pairingCode.trim().length < 12}
                            style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 1.2)" }}
                            className="flex w-full items-center justify-center rounded-full border border-primary bg-primary px-7 py-3 font-semibold text-primary-foreground disabled:opacity-50"
                        >
                            {busy ? "Đang kết nối" : "Kết nối và tiếp tục"}
                        </button>
                    </form>
                ) : null}
                <Button label="Để sau" variant="secondary" onClick={onClose} />
            </section>
        </div>
    );
}

/** A short, explicit disclosure shown before the microphone is ever opened. */
function VoiceConsent({
    initial,
    onSave,
    onClose,
}: {
    initial: ConsentChoices;
    onSave: (next: ConsentChoices) => Promise<void>;
    onClose: () => void;
}) {
    const [draft, setDraft] = useState(initial);
    const [saving, setSaving] = useState(false);
    const choices: Array<[keyof ConsentChoices, string, string]> = [
        ["voiceProcessing", "Xử lý giọng nói", "Kề nghe và đổi lời nói thành văn bản để trả lời."],
        ["transcriptStorage", "Lưu nội dung nói", "Lưu chữ của cuộc nói chuyện để xem lại sau."],
        ["familySharing", "Chia sẻ với người thân", "Cho người thân xem thông tin Kề được phép chia sẻ."],
        ["communicationTrends", "Xem xu hướng giao tiếp", "So sánh các lần trò chuyện theo thời gian, không chẩn đoán bệnh."],
    ];

    // `absolute` for the same reason as the pairing dialog above.
    return (
        <div className="absolute inset-0 z-[70] flex items-end bg-foreground/45 p-3 sm:items-center sm:justify-center sm:p-6" role="presentation">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="voice-consent-title"
                // Bounded by the app root now that the backdrop is, not by the
                // viewport — the two stopped being the same thing.
                className="max-h-full w-full max-w-2xl overflow-y-auto rounded-[1.75rem] border border-border bg-background p-5 shadow-2xl sm:p-7"
            >
                <T size="title" weight="bold">
                    <span id="voice-consent-title">Trước khi nói với Kề</span>
                </T>
                <T className="mt-2" tone="muted">
                    Bà chọn riêng từng việc. Mặc định đều chưa cho phép và có thể đổi trong phần Cài đặt.
                </T>
                <div className="mt-5 flex flex-col gap-3">
                    {choices.map(([key, title, detail], idx) => (
                        <label
                            key={key}
                            className={`flex cursor-pointer items-start gap-4 rounded-2xl border p-4 text-left ${
                                draft[key]
                                    ? "bg-primary/10 border-primary/50 ring-1 ring-primary/30"
                                    : "border-border bg-surface"
                            }`}
                        >
                            <span className="flex h-[2em] w-[2em] shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-base mt-0.5">
                                {idx + 1}
                            </span>
                            <input
                                type="checkbox"
                                checked={draft[key]}
                                onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))}
                                className="mt-1 h-6 w-6 shrink-0 rounded border-border-strong accent-primary"
                            />
                            <span>
                                <T weight="semibold">{title}</T>
                                <T size="caption" tone="muted">
                                    {detail}
                                </T>
                            </span>
                        </label>
                    ))}
                </div>
                {!draft.voiceProcessing ? (
                    <T className="mt-4" tone="muted">
                        Bà cần cho phép xử lý giọng nói nếu muốn dùng micro. Bà vẫn có thể nhập chữ thay cho nói.
                    </T>
                ) : null}
                <div className="mt-6 grid gap-4 sm:grid-cols-2 py-2">
                    <Button label="Để sau" variant="secondary" disabled={saving} onClick={onClose} />
                    <Button
                        label={draft.voiceProcessing ? "Lưu và bắt đầu nói" : "Lưu lựa chọn"}
                        busy={saving}
                        onClick={async () => {
                            setSaving(true);
                            await onSave(draft);
                            setSaving(false);
                        }}
                    />
                </div>
                <T size="caption" tone="muted" className="mt-4">
                    Kề hỗ trợ liên lạc và việc hằng ngày, không chẩn đoán bệnh hoặc thay thế cấp cứu.
                </T>
            </section>
        </div>
    );
}

const ACTION_RESULT_TEXT_KEYS = ["message", "summary", "notice"] as const;

function safeActionResultText(result: unknown): string | null {
    const value =
        typeof result === "string"
            ? result
            : result && typeof result === "object" && !Array.isArray(result)
              ? ACTION_RESULT_TEXT_KEYS.map((key) => (result as Record<string, unknown>)[key]).find(
                    (candidate): candidate is string => typeof candidate === "string",
                )
              : undefined;
    const text = value?.replace(/\s+/g, " ").trim();
    return text ? text.slice(0, 240) : null;
}

/**
 * A tool result. When the backend says the action is only prepared, the card
 * says so in words — it never looks like something that already happened.
 *
 * `decision` is the action's targeted status, arriving after the fact from the
 * least-privilege status endpoint. It replaces the card's original state so
 * the elder sees the outcome on the card they were told to wait on.
 */
function ActionCard({
    card,
    decision,
    deciding,
    onConfirm,
    onRetry,
    onCancel,
}: {
    card: ResponseCard;
    decision?: ActionProgress;
    deciding?: boolean;
    onConfirm: () => void;
    onRetry: () => void;
    onCancel: () => void;
}) {
    const { t } = usePreferences();
    const reportedReferralEvents = useRef(new Set<string>());

    const state = decision?.state ?? card.state;
    const pending = state ? PENDING_STATES[state] : undefined;
    const settled = state === "completed";
    const resultText = state && TERMINAL_ACTION_STATES.has(state)
        ? safeActionResultText(decision?.result)
              : null;

    // Partner actions remain generic UI links. Only actions that the server has
    // explicitly marked as a ride referral send an idempotent, privacy-minimal
    // "shown" event; retries/remounts are harmless server-side as well.
    useEffect(() => {
        for (const action of card.actions ?? []) {
            const referralId = action.referral?.referralId;
            const key = referralId ? `${referralId}:handoff_shown` : null;
            if (!referralId || !key || reportedReferralEvents.current.has(key)) continue;
            reportedReferralEvents.current.add(key);
            void recordReferralHandoff(referralId, "handoff_shown");
        }
    }, [card.actions]);

    // A raw tool name would leak an English identifier into the elder's UI.
    const titleKey = CARD_TITLE_KEYS[card.type];
    const heading = titleKey ? t(titleKey) : /^[a-z][a-zA-Z]*$/.test(card.title) ? t("common.ok") : card.title;

    let safetyFootnote = "[ Kề hỗ trợ ghi nhớ và liên lạc, không thay thế người thật ]";
    if (card.type === "getUpcomingAppointments" || card.type === "bookAppointment" || titleKey === "appointment.title") {
        safetyFootnote = "[ Không phải lịch đã được phòng khám xác nhận · Kề chỉ ghi nhận yêu cầu ]";
    } else if (titleKey === "ride.title") {
        safetyFootnote = "[ KHÔNG phải xe đã được gọi · Kề chỉ mở yêu cầu cho người thân ]";
    } else if (titleKey === "medication.title") {
        if (card.type === "requestRefill") {
            safetyFootnote = "[ KHÔNG phải thuốc đã được mua · Kề chỉ ghi nhắc nhở nội bộ ]";
        } else if (card.type === "logMedicationTaken") {
            safetyFootnote = "[ Trạng thái do ông bà tự xác nhận · Kề không đo hoặc kiểm chứng việc uống thuốc ]";
        }
    } else if ((card.type === "getBillReminders" || card.type === "markBillPaid") && titleKey === "common.today") {
        safetyFootnote = "[ KHÔNG phải hoá đơn đã được thanh toán · Kề chỉ đánh dấu trạng thái nội bộ ]";
    }

    return (
        <Card tone={pending?.tone === "warning" ? "warning" : settled ? "success" : "neutral"}>
            <T weight="semibold">{heading}</T>

            {pending ? (
                state === "pending_elder" ? (
                    <>
                        <div className="flex flex-col gap-3 rounded-3xl p-6 bg-green-50 border-2 border-green-600/40 mt-4 mb-4">
                            <StatusPill
                                Icon={pending.Icon}
                                label={pending.label ?? t(pending.labelKey ?? "action.not_done_yet")}
                                tone={pending.tone}
                            />
                            <T size="bodyLarge" weight="bold">
                                Có đúng ý bác không?
                            </T>
                        </div>
                        <div className="mt-3 grid gap-4 sm:grid-cols-3">
                            <Button label="Đồng ý" Icon={Check} variant="confirm" busy={deciding} onClick={onConfirm} />
                            <Button
                                label="Nói lại"
                                Icon={Mic}
                                variant="cancel"
                                disabled={deciding}
                                onClick={onRetry}
                            />
                            <Button
                                label="Hủy"
                                Icon={X}
                                variant="cancel"
                                disabled={deciding}
                                onClick={onCancel}
                            />
                        </div>
                    </>
                ) : state === "pending_caregiver" ? (
                    <div className="flex flex-col gap-3 rounded-3xl p-6 bg-accent/20 border-2 border-accent/40 mt-4 mb-4">
                        <StatusPill
                            Icon={pending.Icon}
                            label={pending.label ?? t(pending.labelKey ?? "action.not_done_yet")}
                            tone={pending.tone}
                        />
                        <T size="body" tone="muted">
                            Yêu cầu đã được gửi cho người thân. Việc này chưa được thực hiện.
                        </T>
                    </div>
                ) : state === "approved" || state === "executing" ? (
                    <div className="flex flex-col gap-3 rounded-3xl p-6 bg-accent/20 border-2 border-accent/40 mt-4 mb-4">
                        <StatusPill
                            Icon={pending.Icon}
                            label={pending.label ?? t(pending.labelKey ?? "action.not_done_yet")}
                            tone={pending.tone}
                        />
                        <T size="body" tone="muted">
                            Việc này đang được xử lý và chưa hoàn tất.
                        </T>
                    </div>
                ) : state === "cancelled" ? (
                    <div className="flex flex-col gap-3 rounded-3xl p-6 bg-accent/20 border-2 border-accent/40 mt-4 mb-4">
                        <StatusPill
                            Icon={pending.Icon}
                            label={pending.label ?? t(pending.labelKey ?? "action.not_done_yet")}
                            tone={pending.tone}
                        />
                        <T size="body" tone="muted">
                            Yêu cầu đã được hủy.
                        </T>
                    </div>
                ) : (
                    <div className="flex flex-col gap-3 rounded-3xl p-6 bg-accent/20 border-2 border-accent/40 mt-4 mb-4">
                        <StatusPill
                            Icon={pending.Icon}
                            label={pending.label ?? t(pending.labelKey ?? "action.not_done_yet")}
                            tone={pending.tone}
                        />
                        <T size="body" tone="muted">
                            {t("action.not_done_yet")}
                        </T>
                    </div>
                )
            ) : settled ? (
                <div className="flex flex-col gap-3 rounded-3xl p-6 bg-green-50 border-2 border-green-600/40 mt-4 mb-4">
                    <StatusPill Icon={Check} label={t("action.state.completed")} tone="success" />
                </div>
            ) : null}

            {resultText ? (
                <T size="caption" tone="muted">
                    {resultText}
                </T>
            ) : null}

            {card.items?.map((item, i) => (
                <div key={item.id ?? i} className="py-1.5">
                    <T>{item.title}</T>
                    {item.subtitle ? (
                        <T size="caption" tone="muted">
                            {item.subtitle}
                        </T>
                    ) : null}
                </div>
            ))}

            {/*
             * The whole point of the card for an elder: something to press.
             * A phone action reaches a person who does the booking, which is why
             * it needs no account, no OTP and no password. Never rendered for a
             * pending card — nothing is tappable until the action is confirmed.
             */}
            {!pending
                ? card.actions?.map((action) => (
                      <a
                          key={action.url}
                          href={action.url}
                          onClick={() => {
                              if (action.referral?.referralId) {
                                  void recordReferralHandoff(action.referral.referralId, "handoff_opened");
                              }
                          }}
                          style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 1.3)" }}
                          className={`mt-1.5 flex items-center justify-center gap-3 rounded-3xl border-2 px-7 py-3 font-semibold transition-[background-color,color,border-color,transform] active:scale-[0.98] ${
                              action.kind === "phone"
                                  ? "border-primary bg-primary text-primary-foreground hover:bg-primary-dark active:bg-primary-dark"
                                  : "border-border-strong bg-surface text-foreground hover:bg-surface-alt active:bg-surface-alt"
                          }`}
                      >
                          {action.kind === "phone" ? (
                              <Phone className="h-[1.15em] w-[1.15em] shrink-0" strokeWidth={2} aria-hidden />
                          ) : (
                              <Smartphone className="h-[1.15em] w-[1.15em] shrink-0" strokeWidth={2} aria-hidden />
                          )}
                          {action.kind === "phone"
                              ? t("ride.call_taxi", { phone: action.url.replace("tel:", "") })
                              : t("ride.open_app", { provider: action.name })}
                      </a>
                  ))
                : null}
            <div className="text-[0.62rem] uppercase tracking-[0.14em] font-semibold text-muted-foreground mt-4 border-t border-border pt-3">
                {safetyFootnote}
            </div>
        </Card>
    );
}
