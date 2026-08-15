"use client";

/**
 * The elder app.
 *
 * The conversation is the app, not a place you navigate to. It is what mounts,
 * what stays mounted, and what everything else appears over — because the one
 * thing this product asks an elder to learn is that they can talk to it, and a
 * menu you have to get past first teaches the opposite.
 *
 * Everything calm — today, medicine, family, settings — is a sheet that rises
 * over the conversation and goes back down the same way. Urgent help is not:
 * it takes the whole screen and has no drag gesture, because nothing should sit
 * between someone and emergency medical services, and a mis-drag must not
 * cancel a call for help.
 *
 * The sheet bodies are small and presentational, so they live here together
 * rather than in four near-empty files. The conversation has its own file.
 */

import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import {
    Ambulance,
    CalendarDays,
    ChevronLeft,
    Clock,
    Phone,
    Pill,
    Settings as SettingsIcon,
    Siren,
    Users,
    X,
} from "lucide-react";

import Conversation from "./Conversation";
import { Button, Card, ScreenHeader, StatusPill, T, TOUCH_TARGET, type IconType } from "./ElderUI";
import { BASE_PX, PreferencesProvider, usePreferences, type FontScale } from "./Preferences";
import { capitalizeVi, formatDate } from "@/lib/i18n";
import { DEFAULT_MARKET } from "../../../../shared/market";
import {
    fetchContacts,
    fetchMedications,
    type ConsentChoices,
    type Contact,
    type Medication,
    type SpeechSpeed,
} from "@/lib/api";

/** The calm screens. Each is a sheet over the conversation. */
export type SheetName = "today" | "medication" | "family" | "settings";
type PanelName = "menu" | SheetName;

export default function ElderApp() {
    return (
        <PreferencesProvider>
            <Shell />
        </PreferencesProvider>
    );
}

function Shell() {
    const { fontScale, t } = usePreferences();
    const [panel, setPanel] = useState<PanelName | null>(null);
    /**
     * What the drawer is showing, which outlives `panel` by the length of the
     * exit. Reading the body off `panel` flipped Settings back to the menu the
     * instant close was pressed, while the drawer was still on screen sliding
     * out — the one thing an exit animation must not do is change what is
     * leaving.
     */
    const [shown, setShown] = useState<PanelName>("menu");
    const [help, setHelp] = useState(false);
    const panelRef = useRef<HTMLElement>(null);
    const closeButtonRef = useRef<HTMLButtonElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);

    const openPanel = useCallback((name: PanelName) => {
        setShown(name);
        setPanel(name);
    }, []);
    const closePanel = useCallback(() => setPanel(null), []);

    const SHEETS: Record<SheetName, { title: string; Body: ComponentType }> = {
        today: { title: t("common.today"), Body: Today },
        medication: { title: t("medication.schedule"), Body: MedicationList },
        family: { title: t("family.title"), Body: Family },
        settings: { title: t("common.settings"), Body: Settings },
    };
    const open = shown !== "menu" ? SHEETS[shown] : null;

    useEffect(() => {
        if (!panel) return;

        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        closeButtonRef.current?.focus();

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                closePanel();
                return;
            }
            if (event.key !== "Tab" || !panelRef.current) return;

            const focusable = Array.from(
                panelRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
                ),
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        document.addEventListener("keydown", onKeyDown);

        return () => {
            document.removeEventListener("keydown", onKeyDown);
            returnFocusRef.current?.focus();
        };
    }, [closePanel, panel]);

    return (
        <div
            style={{ "--e": `${BASE_PX[fontScale]}px` } as React.CSSProperties}
            className="relative grid h-full min-h-0 grid-rows-[minmax(0,1fr)] overflow-hidden bg-background"
        >
            <Conversation onHelp={() => setHelp(true)} onOpenUtilities={() => openPanel("menu")} />

            {/*
             * Mounted always, shown with `data-open`. Conditional rendering
             * cannot animate an exit — React takes the element out of the tree
             * on the same frame — and a panel that slides in but vanishes on
             * the way out is the asymmetry this was fixed to remove. `inert`
             * keeps the closed drawer out of tab order and the accessibility
             * tree for the 300ms it is still displayed.
             */}
            <button
                type="button"
                aria-label={t("common.close")}
                onClick={closePanel}
                data-open={panel ? "true" : "false"}
                inert={!panel}
                className="overlay absolute inset-0 z-40 bg-foreground/45"
            />
            <aside
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="elder-utility-title"
                data-open={panel ? "true" : "false"}
                inert={!panel}
                className="overlay overlay-right absolute inset-y-0 right-0 z-50 flex min-h-0 w-full max-w-[42rem] flex-col border-l border-border bg-background shadow-2xl"
            >
                    <div className="shrink-0 px-5 pb-4 pt-5 sm:px-7">
                        <div className="flex items-center justify-between gap-4">
                            {open ? (
                                <button
                                    type="button"
                                    onClick={() => openPanel("menu")}
                                    style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 0.8)" }}
                                    className="flex items-center gap-2 rounded-full px-3 font-semibold text-primary transition-[background-color,transform] active:scale-[0.98] active:bg-surface"
                                >
                                    <ChevronLeft
                                        className="h-[1.2em] w-[1.2em] shrink-0"
                                        strokeWidth={2.5}
                                        aria-hidden
                                    />
                                    {t("common.back")}
                                </button>
                            ) : (
                                <span />
                            )}
                            <button
                                ref={closeButtonRef}
                                type="button"
                                onClick={closePanel}
                                aria-label={t("common.close")}
                                style={{ width: TOUCH_TARGET, height: TOUCH_TARGET }}
                                className="flex shrink-0 items-center justify-center rounded-full bg-surface text-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-surface-alt"
                            >
                                <X className="h-[42%] w-[42%]" strokeWidth={2.25} aria-hidden />
                            </button>
                        </div>
                        <T size="title" weight="bold" className="mt-3">
                            <span id="elder-utility-title">
                                {open ? open.title : t("elder.navigation.title")}
                            </span>
                        </T>
                        {!open ? (
                            <T size="caption" tone="muted" className="mt-2">
                                {t("elder.navigation.hint")}
                            </T>
                        ) : null}
                    </div>

                    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-7 sm:px-7">
                        {open ? <open.Body /> : <UtilityNavigation onOpen={openPanel} onHelp={() => setHelp(true)} />}
                    </div>
            </aside>

            {help ? <Help onClose={() => setHelp(false)} /> : null}
        </div>
    );
}

const UTILITIES: { name: SheetName; Icon: IconType; labelKey: string }[] = [
    { name: "today", Icon: CalendarDays, labelKey: "elder.home.today" },
    { name: "medication", Icon: Pill, labelKey: "medication.title" },
    { name: "family", Icon: Users, labelKey: "family.title" },
    { name: "settings", Icon: SettingsIcon, labelKey: "common.settings" },
];

function UtilityNavigation({ onOpen, onHelp }: { onOpen: (sheet: SheetName) => void; onHelp: () => void }) {
    const { t } = usePreferences();

    return (
        <nav aria-label={t("elder.navigation.title")} className="flex flex-col">
                <button
                    type="button"
                    onClick={onHelp}
                    style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 0.9)" }}
                    className="mb-3 flex items-center gap-4 rounded-2xl border border-urgent bg-urgent-soft px-4 py-4 text-left font-semibold text-urgent transition-[background-color,transform] active:scale-[0.99] active:bg-urgent active:text-urgent-foreground"
                >
                    <Siren className="h-[1.3em] w-[1.3em] shrink-0" strokeWidth={2.25} aria-hidden />
                    <span>{t("elder.help.title")}</span>
                </button>
                {UTILITIES.map(({ name, Icon, labelKey }) => (
                    <button
                        key={name}
                        type="button"
                        onClick={() => onOpen(name)}
                        style={{ minHeight: TOUCH_TARGET, fontSize: "calc(var(--e) * 0.9)" }}
                        className="flex items-center gap-4 border-b border-border px-1 py-5 text-left font-semibold text-foreground transition-[background-color,transform] last:border-b-0 active:scale-[0.99] active:bg-surface"
                    >
                        <span className="flex h-[2.6em] w-[2.6em] shrink-0 items-center justify-center rounded-2xl bg-accent text-primary">
                            <Icon className="h-[1.3em] w-[1.3em]" strokeWidth={2} aria-hidden />
                        </span>
                        <span>{t(labelKey)}</span>
                    </button>
                ))}
        </nav>
    );
}

/* ------------------------------------------------------------------ */
/*  Today                                                              */
/* ------------------------------------------------------------------ */

/**
 * "Hôm nay" — what is happening today, in one glance.
 *
 * Appointments come from the agent's calendar tool rather than a config
 * collection, so this sheet shows the medication schedule and the date.
 */
function Today() {
    const { t } = usePreferences();
    const meds = useMedications();

    return (
        <>
            {/* Always DD/MM/YYYY in Vietnam time, whichever locale is picked —
                the date an elder reads is the date where they are. */}
            <T size="bodyLarge" tone="muted">
                {formatDate(new Date())}
            </T>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("medication.title")}
                </T>
                {meds === null ? (
                    <T tone="muted">{t("common.loading")}</T>
                ) : meds.length === 0 ? (
                    <T>{t("common.no_data")}</T>
                ) : (
                    meds.map((med, i) => (
                        <StatusPill
                            key={med._id ?? i}
                            Icon={Pill}
                            label={med.time_of_day ? `${med.time_of_day}, ${med.name}` : med.name}
                            tone="neutral"
                        />
                    ))
                )}
            </Card>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("appointment.title")}
                </T>
                <T>{t("appointment.none_today")}</T>
            </Card>
        </>
    );
}

/* ------------------------------------------------------------------ */
/*  Medication                                                         */
/* ------------------------------------------------------------------ */

/**
 * Today's medication schedule.
 *
 * Read-only by design. Adding, changing, or stopping a medicine is a high-risk
 * action that belongs to a doctor or caregiver, never to a tap on this screen —
 * see docs/SAFETY.md.
 */
function MedicationList() {
    const { t } = usePreferences();
    const meds = useMedications();

    return (
        <>
            {meds === null ? (
                <T tone="muted">{t("common.loading")}</T>
            ) : meds.length === 0 ? (
                <Card>
                    <T>{t("common.no_data")}</T>
                </Card>
            ) : (
                meds.map((med, i) => (
                    <Card key={med._id ?? i}>
                        <T size="bodyLarge" weight="semibold">
                            {med.name}
                        </T>
                        {med.time_of_day ? <StatusPill Icon={Clock} label={med.time_of_day} tone="neutral" /> : null}
                        {med.dosage || med.frequency ? (
                            <T tone="muted">{[med.dosage, med.frequency].filter(Boolean).join(" · ")}</T>
                        ) : null}
                        {med.notes ? (
                            <T size="caption" tone="muted">
                                {med.notes}
                            </T>
                        ) : null}
                    </Card>
                ))
            )}

        </>
    );
}

function useMedications(): Medication[] | null {
    const [meds, setMeds] = useState<Medication[] | null>(null);
    useEffect(() => {
        fetchMedications().then(setMeds);
    }, []);
    return meds;
}

/* ------------------------------------------------------------------ */
/*  Family                                                             */
/* ------------------------------------------------------------------ */

/** Family contacts, one large call button each, with a confirmation step. */
function Family() {
    const { t } = usePreferences();
    const [contacts, setContacts] = useState<Contact[] | null>(null);
    const [confirming, setConfirming] = useState<Contact | null>(null);

    useEffect(() => {
        fetchContacts().then(setContacts);
    }, []);

    if (confirming) {
        return (
            <ConfirmCall
                title={t("family.call", { name_family: confirming.name })}
                detail={confirming.relation ?? ""}
                phone={confirming.phone}
                tone="warning"
                onCancel={() => setConfirming(null)}
            />
        );
    }

    return (
        <>
            {contacts === null ? (
                <T tone="muted">{t("common.loading")}</T>
            ) : contacts.length === 0 ? (
                <Card>
                    <T>{t("common.no_data")}</T>
                </Card>
            ) : (
                contacts.map((contact, i) => (
                    <Card key={contact._id ?? i}>
                        <T size="bodyLarge" weight="semibold">
                            {contact.name}
                        </T>
                        {contact.relation ? <T tone="muted">{contact.relation}</T> : null}
                        <Button
                            label={t("family.call", { name_family: contact.name })}
                            Icon={Phone}
                            onClick={() => setConfirming(contact)}
                        />
                    </Card>
                ))
            )}
        </>
    );
}

/* ------------------------------------------------------------------ */
/*  Help                                                               */
/* ------------------------------------------------------------------ */

/**
 * The urgent-help screen.
 *
 * Deliberately not a sheet. It covers the app rather than floating over it, it
 * has no drag gesture, and it dismisses only from a labelled control — a screen
 * that can be thrown away by a stray downward swipe is the wrong shape for the
 * one screen someone reaches for when they have fallen.
 *
 * Two further rules shape it. It never diagnoses — it routes to a human. And it
 * never places a call without one confirmation step, because a mis-tap that
 * dials emergency services teaches the elder to avoid the button entirely.
 */
function Help({ onClose }: { onClose: () => void }) {
    const { t } = usePreferences();
    const emergencyVars = { emergencyNumber: DEFAULT_MARKET.medicalEmergencyNumber };
    const [confirming, setConfirming] = useState<"family" | "emergency" | null>(null);
    const [contacts, setContacts] = useState<Contact[] | null>(null);
    const dialogRef = useRef<HTMLDivElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);

    const isEmergency = confirming === "emergency";

    /*
     * The family number comes from the household's contacts — the same endpoint
     * the caregiver dashboard reads, and the same one the Family panel below
     * already used.
     *
     * This screen used to take it from `familyPhone` in local preferences, which
     * nothing in the app ever wrote. It was the empty string on every
     * deployment, so a fallback to the configured emergency number would mean
     * "Gọi người thân" dialled emergency services — an elder pressing the
     * button that says *call my family* got emergency services, with the number
     * nowhere on screen to warn them.
     *
     * There is deliberately no fallback number here. A missing contact means the
     * call is not offered; it must never quietly become a different call.
     */
    useEffect(() => {
        fetchContacts().then(setContacts);
    }, []);

    const family =
        contacts?.find((contact) => contact.is_primary && contact.phone) ??
        contacts?.find((contact) => contact.phone) ??
        null;

    useEffect(() => {
        returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        const focusFirst = () => {
            dialogRef.current
                ?.querySelector<HTMLElement>(
                    'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
                )
                ?.focus();
        };
        focusFirst();

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                onClose();
                return;
            }
            if (event.key !== "Tab" || !dialogRef.current) return;

            const focusable = Array.from(
                dialogRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
                ),
            );
            if (focusable.length === 0) return;

            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            returnFocusRef.current?.focus();
        };
    }, [onClose]);

    useEffect(() => {
        dialogRef.current
            ?.querySelector<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
            ?.focus();
    }, [confirming]);

    return (
        <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="elder-help-title"
            className="absolute inset-0 z-[60] overflow-y-auto bg-background"
        >
            <h2 id="elder-help-title" className="sr-only">
                {t("elder.help.title")}
            </h2>
            <div className="flex min-h-full flex-col gap-5 p-5 pb-12">
                {confirming ? (
                    <ConfirmCall
                        title={
                            isEmergency
                                ? t("elder.help.call_emergency", emergencyVars)
                                : t("family.call", { name_family: family?.name ?? "" })
                        }
                        detail={isEmergency ? t("elder.help.emergency_hint", emergencyVars) : t("elder.help.urgent_confirm")}
                        phone={isEmergency ? DEFAULT_MARKET.medicalEmergencyNumber : family?.phone}
                        tone={isEmergency ? "danger" : "warning"}
                        onCancel={() => setConfirming(null)}
                    />
                ) : (
                    <>
                        <ScreenHeader title={t("elder.help.title")} onBack={onClose} backLabel={t("common.back")} />

                        <Card className="rounded-3xl">
                            <T size="bodyLarge" weight="semibold">
                                Kề có thể giúp gì?
                            </T>
                            <ul className="space-y-2 pl-5 text-[var(--e)] leading-[1.45] text-foreground">
                                <li className="list-disc">Tạo và đọc lại lời nhắc.</li>
                                <li className="list-disc">Chuẩn bị cuộc gọi cho người thân.</li>
                                <li className="list-disc">Đọc lịch đã được gia đình nhập.</li>
                                <li className="list-disc">Gửi một yêu cầu để người thân xử lý.</li>
                            </ul>
                            <T size="caption" tone="muted">
                                Kề không tư vấn thuốc hoặc chẩn đoán bệnh.
                            </T>
                        </Card>

                        {/* Both of these place the same call, so neither appears
                            unless there is a number to place it to. While the
                            contacts are still loading, nothing is claimed. */}
                        {family ? (
                            <>
                                <Button
                                    label={t("elder.help.urgent")}
                                    Icon={Siren}
                                    variant="danger"
                                    onClick={() => setConfirming("family")}
                                />
                                <button
                                    type="button"
                                    onClick={() => setConfirming("family")}
                                    aria-label={t("family.call", { name_family: family.name })}
                                    style={{ minHeight: "max(96px, calc(var(--e) * 4.32))", fontSize: "calc(var(--e) * 1.5)" }}
                                    className="flex items-center justify-center gap-4 rounded-3xl border-2 border-primary bg-primary px-8 py-6 font-semibold text-primary-foreground transition-[background-color,transform] active:scale-[0.98] active:bg-primary-dark"
                                >
                                    <Phone className="h-[1.3em] w-[1.3em] shrink-0" strokeWidth={2.25} aria-hidden />
                                    {t("family.call", { name_family: family.name })}
                                </button>
                            </>
                        ) : contacts ? (
                            <Card tone="warning" className="rounded-3xl">
                                <T size="bodyLarge" weight="semibold">
                                    Chưa có số điện thoại của người thân
                                </T>
                                <T>
                                    Máy chưa lưu số của ai trong gia đình, nên Kề chưa gọi được. Nếu cần giúp ngay,
                                    dùng nút gọi cấp cứu bên dưới.
                                </T>
                            </Card>
                        ) : null}

                        <Card tone="danger" className="rounded-3xl">
                            <T>{t("elder.help.emergency_disclaimer", emergencyVars)}</T>
                            <button
                                type="button"
                                onClick={() => setConfirming("emergency")}
                                aria-label={t("elder.help.call_emergency", emergencyVars)}
                                style={{ minHeight: "max(96px, calc(var(--e) * 4.32))", fontSize: "calc(var(--e) * 1.5)" }}
                                className="mt-3 flex items-center justify-center gap-4 rounded-3xl border-2 border-urgent bg-urgent px-8 py-6 font-semibold text-urgent-foreground transition-[background-color,transform] active:scale-[0.98] active:brightness-90"
                            >
                                <Ambulance className="h-[1.3em] w-[1.3em] shrink-0" strokeWidth={2.25} aria-hidden />
                                {t("elder.help.call_emergency", emergencyVars)}
                            </button>
                        </Card>
                    </>
                )}
            </div>
        </div>
    );
}

/**
 * The one confirmation step before any call is placed.
 *
 * The confirm control is an anchor rather than a button because `tel:` is what
 * actually dials — and on a desktop browser, where nothing is registered to
 * handle it, nothing happens, which is the honest outcome. It must never look
 * like a call was made when none was.
 *
 * Plain content, framed by whoever shows it: the family sheet keeps the
 * confirmation in place rather than throwing the elder to another screen, and
 * the help screen centres it.
 */
function ConfirmCall({
    title,
    detail,
    phone,
    tone,
    onCancel,
}: {
    title: string;
    detail: string;
    phone?: string;
    tone: "warning" | "danger";
    onCancel: () => void;
}) {
    const { t } = usePreferences();

    return (
        <div className="flex flex-1 flex-col justify-center gap-5">
            <Card tone={tone} className="rounded-3xl">
                <T size="title" weight="bold" center>
                    {title}
                </T>
                {detail ? (
                    <T size="bodyLarge" tone="muted" center>
                        {detail}
                    </T>
                ) : null}
            </Card>

            {/*
             * The number, on screen, before anything dials.
             *
             * The confirmation step is only meaningful if it discloses what it
             * will do. Without this, "Gọi người thân" and an emergency-call
             * rendered as the same card with the same green Đồng ý, and an elder
             * had no way to tell which number was about to ring.
             */}
            {phone ? (
                <div className="text-center text-2xl font-bold text-foreground" style={{ fontSize: "clamp(1.5rem, 8vw, 2.25rem)" }}>
                    {phone}
                </div>
            ) : null}

            {phone ? (
                <a
                    href={`tel:${phone}`}
                    style={{ minHeight: "max(96px, calc(var(--e) * 4.32))", fontSize: "calc(var(--e) * 1.5)" }}
                    className={`flex items-center justify-center gap-4 rounded-3xl border-2 px-8 py-6 font-semibold transition-[background-color,transform] active:scale-[0.98] ${
                        tone === "danger"
                            ? "border-urgent bg-urgent text-urgent-foreground active:brightness-90"
                            : "border-primary bg-primary text-primary-foreground active:bg-primary-dark"
                    }`}
                >
                    <Phone className="h-[1.3em] w-[1.3em] shrink-0" strokeWidth={2.25} aria-hidden />
                    {t("elder.confirm.yes")}
                </a>
            ) : null}

            <Button label={t("elder.confirm.cancel")} variant="secondary" onClick={onCancel} />
        </div>
    );
}

/* ------------------------------------------------------------------ */
/*  Settings                                                           */
/* ------------------------------------------------------------------ */

const SCALE_LABELS: Record<FontScale, string> = {
    normal: "A  Bình thường",
    large: "A  Lớn",
    largest: "A  Rất lớn",
};

/**
 * Accessibility settings. Every control previews its own effect: the font
 * options resize the page as you pick them, and changing the speech speed
 * speaks a sample. An elder should not have to imagine what a setting will do.
 */
function Settings() {
    const { t, fontScale, speechSpeed, readAloud, locale, title, consent, update } = usePreferences();
    const [consentSyncPending, setConsentSyncPending] = useState(false);

    const sampleSpeech = useCallback(
        (speed: SpeechSpeed) => {
            update({ speechSpeed: speed });
        },
        [update],
    );

    const setConsent = useCallback(
        async (key: keyof ConsentChoices, granted: boolean) => {
            const next = { ...consent, [key]: granted };
            update({ consent: next, consentReviewed: true });
            // Local immediately; the authenticated conversation gate mirrors
            // the full set before the next protected interaction.
            setConsentSyncPending(true);
        },
        [consent, update],
    );

    return (
        <>
            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("elder.voice.font_size")}
                </T>
                <div className="flex flex-col gap-3">
                    {(["normal", "large", "largest"] as FontScale[]).map((scale) => (
                        <Button
                            key={scale}
                            label={SCALE_LABELS[scale]}
                            variant={fontScale === scale ? "primary" : "secondary"}
                            onClick={() => update({ fontScale: scale })}
                        />
                    ))}
                </div>
            </Card>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("elder.voice.speech_speed")}
                </T>
                <div className="flex flex-col gap-3">
                    {(["slow", "normal", "fast"] as SpeechSpeed[]).map((speed) => (
                        <Button
                            key={speed}
                            label={t(`elder.voice.speech_speed_${speed}`)}
                            variant={speechSpeed === speed ? "primary" : "secondary"}
                            onClick={() => sampleSpeech(speed)}
                        />
                    ))}
                </div>
            </Card>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("elder.voice.read_aloud")}
                </T>
                <T size="caption" tone="muted">
                    {readAloud ? t("elder.voice.read_aloud_on") : t("elder.voice.read_aloud_off")}
                </T>
                <Button
                    label={readAloud ? t("common.yes") : t("common.no")}
                    variant={readAloud ? "primary" : "secondary"}
                    onClick={() => update({ readAloud: !readAloud })}
                />
            </Card>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    {t("common.language")}
                </T>
                <div className="flex flex-col gap-3">
                    {(
                        [
                            ["vi", "Tiếng Việt"],
                            ["en", "English"],
                        ] as const
                    ).map(([code, label]) => (
                        <Button
                            key={code}
                            label={label}
                            variant={locale === code ? "primary" : "secondary"}
                            onClick={() => update({ locale: code })}
                        />
                    ))}
                </div>
            </Card>

            <Card>
                <T size="bodyLarge" weight="semibold">
                    Quyền riêng tư giọng nói
                </T>
                <T size="caption" tone="muted">
                    {consentSyncPending
                        ? `Đã lưu trên thiết bị này; máy chủ chưa đồng bộ được. Kề sẽ thử lại khi ${title} dùng micro.`
                        : `${capitalizeVi(title)} có thể đổi các lựa chọn này bất cứ lúc nào. Kề không chẩn đoán bệnh.`}
                </T>
                <div className="flex flex-col gap-3">
                    {(
                        [
                            ["voiceProcessing", "Cho phép Kề xử lý giọng nói để trả lời"],
                            ["transcriptStorage", "Cho phép lưu nội dung cuộc nói chuyện"],
                            ["familySharing", "Cho phép chia sẻ thông tin với người thân"],
                            ["communicationTrends", "Cho phép xem xu hướng giao tiếp theo thời gian"],
                        ] as const
                    ).map(([key, label]) => (
                        <Button
                            key={key}
                            label={`${consent[key] ? "Đã cho phép" : "Chưa cho phép"}: ${label}`}
                            variant={consent[key] ? "primary" : "secondary"}
                            onClick={() => void setConsent(key, !consent[key])}
                        />
                    ))}
                </div>
            </Card>
        </>
    );
}
