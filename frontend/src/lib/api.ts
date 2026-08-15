/**
 * Data access for both halves of the app.
 *
 * Two backends: the analytics service (analysis, wearables, privacy) and the
 * agent server (voice chat, check-ins, medications, contacts, action log).
 */

/**
 * Where each backend is, from wherever this module happens to be running.
 *
 * The browser always goes through this app's own origin (see the rewrites in
 * next.config.ts) so the HttpOnly `ke_session` cookie stays first-party — a
 * cross-origin call can neither receive that cookie nor read it to forward.
 * Server components cannot fetch a relative URL, so they use the same absolute
 * origins the rewrites point at.
 */
const inBrowser = typeof window !== "undefined";
const ANALYTICS = inBrowser
    ? "/proxy/analytics"
    : process.env.ANALYTICS_ORIGIN || process.env.NEXT_PUBLIC_ANALYTICS_URL || "http://localhost:8000";
/** Exported so config-api.ts resolves the agent the same single way. */
export const AGENT = inBrowser
    ? "/proxy/agent"
    : process.env.AGENT_ORIGIN || process.env.NEXT_PUBLIC_AGENT_URL || "http://localhost:3001";

/** Passed only by server components; never stored in or returned to client UI. */
export interface ServerRequestContext {
    cookie?: string;
}

function serverCookieHeaders(context?: ServerRequestContext): HeadersInit | undefined {
    return context?.cookie ? { cookie: context.cookie } : undefined;
}

/** Every fetch here degrades to a null/empty result. A dashboard that throws
 *  shows a caregiver an error page instead of the parts that are working. */
async function get<T>(base: string, path: string, fallback: T, context?: ServerRequestContext): Promise<T> {
    try {
        const res = await fetch(`${base}${path}`, {
            cache: "no-store",
            credentials: "include",
            headers: serverCookieHeaders(context),
        });
        return res.ok ? ((await res.json()) as T) : fallback;
    } catch {
        return fallback;
    }
}

/* ------------------------------------------------------------------ */
/*  Session and pairing                                                 */
/* ------------------------------------------------------------------ */

export interface AuthStatus {
    caregiver_login_configured: boolean;
    elder_pairing_configured: boolean;
    role: "elder" | "caregiver" | null;
    public_demo_mode?: boolean;
    demo_session?: boolean;
    cookie_name?: string;
}

export async function fetchAuthStatus(context?: ServerRequestContext): Promise<AuthStatus | null> {
    try {
        const res = await fetch(`${ANALYTICS}/auth/status`, {
            cache: "no-store",
            credentials: "include",
            headers: serverCookieHeaders(context),
        });
        return res.ok ? ((await res.json()) as AuthStatus) : null;
    } catch {
        return null;
    }
}

export type PairElderResult =
    | { ok: true }
    | { ok: false; reason: "invalid_or_expired" | "already_used" | "rate_limited" | "server" };

export async function pairElder(pairingCode: string): Promise<PairElderResult> {
    try {
        const res = await fetch(`${ANALYTICS}/auth/pair-elder`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pairing_code: pairingCode }),
        });
        if (res.ok) return { ok: true };
        if (res.status === 429) return { ok: false, reason: "rate_limited" };
        if (res.status === 409) return { ok: false, reason: "already_used" };
        if (res.status === 400 || res.status === 401 || res.status === 410) {
            return { ok: false, reason: "invalid_or_expired" };
        }
        return { ok: false, reason: "server" };
    } catch {
        return { ok: false, reason: "server" };
    }
}

export async function loginCaregiver(email: string, password: string): Promise<boolean> {
    try {
        const res = await fetch(`${ANALYTICS}/auth/login`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
        });
        return res.ok;
    } catch {
        return false;
    }
}

/* ------------------------------------------------------------------ */
/*  Communication analysis                                             */
/* ------------------------------------------------------------------ */

export type RiskLevel = "NORMAL" | "OBSERVE" | "FOLLOW_UP" | "URGENT";

export interface MetricDelta {
    metric: string;
    value: number;
    personal_median: number;
    z: number;
    adverse: boolean;
}

/** Mirrors analysis/vi_analysis.py Analysis.as_dict(). */
export interface Analysis {
    session_id: string;
    session_date: string;
    risk_level: RiskLevel;
    confidence: number;
    quality: {
        sufficient: boolean;
        syllables?: number;
        duration_sec?: number | null;
        rms?: number | null;
        asr_confidence?: number | null;
    };
    metrics: Record<string, number>;
    observations: string[];
    baseline_comparison: {
        established: boolean;
        sessions_recorded: number;
        sessions_needed: number;
        deltas: MetricDelta[];
    };
    limitations: string[];
    recommended_action: string;
    labels: string[];
    urgent_findings: Array<{ reason: string; quote: string }>;
    human_review: { required: boolean; reviewed: boolean; reviewed_by: string | null; reviewed_at: string | null };
    is_diagnosis: false;
    disclaimer_key: string;
    caregiver_summary?: string;
}

export interface StoredSession {
    elder_id: string;
    analysis: Analysis;
    transcript: string | null;
    transcript_withheld?: boolean;
    created_at: string;
}

export const fetchSessions = (context?: ServerRequestContext) => get<StoredSession[]>(ANALYTICS, "/sessions", [], context);
export const fetchLatestSession = (context?: ServerRequestContext) => get<StoredSession | null>(ANALYTICS, "/sessions/latest", null, context);
export const fetchBaseline = (context?: ServerRequestContext) =>
    get<{ established: boolean; sessions_recorded: number; sessions_needed: number }>(ANALYTICS, "/baseline", {
        established: false,
        sessions_recorded: 0,
        sessions_needed: 7,
    }, context);

export interface Trend {
    direction: "stable" | "changing" | "unknown";
    sessions: number;
    window_days: number;
    reason?: string;
    metric_changes?: Record<string, { before: number; after: number; percent_change: number }>;
    adverse_metric_count?: number;
    limitations?: string[];
}

export const fetchTrend = (windowDays: 7 | 30 = 7, context?: ServerRequestContext) =>
    get<Trend>(ANALYTICS, `/trend?window_days=${windowDays}`, { direction: "unknown", sessions: 0, window_days: windowDays }, context);

/* ------------------------------------------------------------------ */
/*  Wearables — every reading labelled with its source                 */
/* ------------------------------------------------------------------ */

export type DataSource = "device" | "manual" | "demo" | "missing";

export interface Reading {
    metric: string;
    value: number | null;
    unit: string;
    source: DataSource;
    provider: string | null;
    recorded_at: string;
}

export const fetchReadings = (context?: ServerRequestContext) =>
    get<{ readings: Reading[]; active_source: DataSource; available_sources: DataSource[]; any_real_device_data: boolean }>(
        ANALYTICS,
        "/wearables/readings",
        { readings: [], active_source: "missing", available_sources: [], any_real_device_data: false }, context,
    );

/* ------------------------------------------------------------------ */
/*  Check-in, medications, contacts, audit (agent server)              */
/* ------------------------------------------------------------------ */

export interface Checkin {
    date: string;
    ate?: boolean;
    tookMedication?: boolean;
    mood?: "good" | "ok" | "unwell";
    symptoms?: string;
    updated_at?: string;
    completed?: boolean;
}

export const fetchTodayCheckin = (context?: ServerRequestContext) => get<Checkin | null>(AGENT, "/api/checkin/today", null, context);

export interface Medication {
    _id?: string;
    name: string;
    dosage?: string;
    frequency?: string;
    time_of_day?: string;
    notes?: string;
}

export const fetchMedications = (context?: ServerRequestContext) => get<Medication[]>(AGENT, "/api/config/medications", [], context);

export interface Contact {
    _id?: string;
    name: string;
    relation?: string;
    phone?: string;
    is_primary?: boolean;
}

export const fetchContacts = (context?: ServerRequestContext) => get<Contact[]>(AGENT, "/api/config/emergency-contacts", [], context);

export interface Profile {
    name?: string;
    address_form?: string;
    title?: string;
    region?: string;
    interests?: string;
    primary_doctor?: string;
}

export const fetchProfile = (context?: ServerRequestContext) => get<Profile | null>(AGENT, "/api/config/profile", null, context);

/**
 * What to call the elder on screen.
 *
 * `address_form` is the household's own form of address ("bà Lan") and is what
 * the agent speaks, so the dashboard uses it too rather than showing a legal
 * name the family never says out loud.
 */
export function elderName(profile: Profile | null | undefined): string {
    /*
     * The fallback names the elder, never the family. It used to be "người
     * thân" — which is the *caregiver's* word — so an unconfigured dashboard
     * introduced the elder as their own family member, and the trend card read
     * "thói quen trước đó của chính người thân": the wrong person's baseline.
     */
    return profile?.address_form || profile?.name || "ông bà";
}

/** One entry in the safety gate's audit trail. */
export interface ActionLogEntry {
    _id?: string;
    actionId: string;
    toolName: string;
    risk: "low" | "medium" | "high";
    userRequest?: string;
    rawTranscript?: string;
    repairedTranscript?: string;
    proposedAction?: unknown;
    state: string;
    confirmedBy: string | null;
    result?: unknown;
    error?: string;
    demoMode: boolean;
    createdAt: string;
    resolvedAt?: string;
}

type WireActionLogEntry = Omit<ActionLogEntry, "state"> & { state: unknown };

export async function fetchActionLog(limit = 30, context?: ServerRequestContext): Promise<ActionLogEntry[]> {
    const entries = await get<WireActionLogEntry[]>(AGENT, `/api/action-log?limit=${limit}`, [], context);
    return entries.map((entry) => ({
        ...entry,
        state: normalizeActionState(entry.state) ?? String(entry.state ?? ""),
    }));
}

export interface ActionStatus {
    actionId: string;
    state: ActionState;
    result?: unknown;
}

/**
 * Least-privilege status read for the elder's own prepared action. A missing
 * action and an action from another household are both 404 server-side; either
 * way null means "keep the existing waiting state and try again later".
 */
export async function fetchActionStatus(actionId: string): Promise<ActionStatus | null> {
    try {
        const res = await fetch(`${AGENT}/api/actions/${encodeURIComponent(actionId)}/status`, {
            cache: "no-store",
            credentials: "include",
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { actionId?: unknown; state?: unknown; result?: unknown };
        const state = normalizeActionState(body.state);
        if (body.actionId !== actionId || !state || !ACTION_STATUS_STATES.has(state)) return null;
        return {
            actionId: body.actionId,
            state,
            ...(body.result === undefined ? {} : { result: body.result }),
        };
    } catch {
        return null;
    }
}

/**
 * Actions waiting on a caregiver. A different shape from the log: these are
 * live rows out of the pending store, so they carry the tool's `args` rather
 * than a resolved `state`.
 */
export interface PendingAction {
    _id?: string;
    actionId: string;
    toolName: string;
    risk: "low" | "medium" | "high";
    args?: unknown;
    /**
     * What this resolves to, frozen by the server at preparation and re-checked
     * before it runs — `to: "Lan"` as the address it actually became. This is
     * what the caregiver is deciding about, so it has to reach the screen; the
     * server has always sent it and this type used to drop it. TASK-306 F1.
     */
    summary?: Record<string, unknown>;
    /** Tools that returned text from outside the household before this was prepared. */
    influencedBy?: string[];
    createdAt: string;
    expiresAt: string;
}

export const fetchPendingActions = (context?: ServerRequestContext) => get<PendingAction[]>(AGENT, "/api/pending-actions", [], context);

/**
 * The caregiver's decision on a prepared action.
 *
 * The elder cannot make this call for themselves — that is the whole point of
 * the high-risk tier, and the server enforces it rather than trusting this
 * argument. The structured completion result is retained: it can contain the
 * safe family handoff the caregiver needs immediately, before the audit log is
 * fetched again. A failure returns null so the UI can leave the row in place
 * instead of pretending the decision landed.
 */
export interface PendingActionDecision {
    actionId: string;
    state: ActionState;
    toolName?: string;
    result?: unknown;
    demoMode?: boolean;
}

export async function decidePendingAction(
    actionId: string,
    decision: "confirm" | "cancel",
): Promise<PendingActionDecision | null> {
    try {
        const res = await fetch(`${AGENT}/api/pending-actions/${encodeURIComponent(actionId)}/${decision}`, {
            method: "POST",
            credentials: "include",
        });
        if (!res.ok) return null;
        const body = (await res.json()) as {
            actionId?: unknown;
            state?: unknown;
            toolName?: unknown;
            result?: unknown;
            demoMode?: unknown;
        };
        const state = normalizeActionState(body.state);
        if (body.actionId !== actionId || !state) return null;
        return {
            actionId,
            state,
            ...(typeof body.toolName === "string" ? { toolName: body.toolName } : {}),
            ...(body.result === undefined ? {} : { result: body.result }),
            ...(typeof body.demoMode === "boolean" ? { demoMode: body.demoMode } : {}),
        };
    } catch {
        return null;
    }
}

/**
 * The elder's explicit answer to a prepared action.
 *
 * This is deliberately a separate endpoint from the caregiver decision route:
 * the server fixes the actor to `elder`, so a client cannot elevate an elder
 * click into caregiver approval. The safety gate still rejects high-risk work.
 */
export async function decideElderAction(
    actionId: string,
    decision: "confirm" | "cancel",
): Promise<{ state: ActionState; cards?: ResponseCard[] } | null> {
    try {
        const res = await fetch(`${AGENT}/api/elder-actions/${encodeURIComponent(actionId)}/${decision}`, {
            method: "POST",
            credentials: "include",
        });
        if (!res.ok) return null;
        const body = (await res.json()) as { state?: unknown; cards?: WireResponseCard[] };
        const state = normalizeActionState(body.state);
        return state ? { state, cards: normalizeResponseCards(body.cards) } : null;
    } catch {
        return null;
    }
}

export interface AgentHealth {
    status: "ok" | "degraded";
    demoMode: boolean;
    locale: string;
    checks: Record<string, boolean>;
}

/**
 * Health is the one endpoint whose error status still carries a payload: it
 * answers 503 with a complete report whenever any sub-check is down.
 *
 * Routing it through `get()` therefore turned "voice is not configured" into
 * `null`, and null is what the callers read as "the agent is unreachable" — the
 * elder app told the elder "Máy chưa có mạng" while the agent was answering
 * fine, and the dashboard dropped its demo banner because `demoMode` had
 * vanished with the rest of the body. Only a transport failure or a genuinely
 * unexpected status is null now.
 */
export async function fetchAgentHealth(context?: ServerRequestContext): Promise<AgentHealth | null> {
    try {
        const res = await fetch(`${AGENT}/api/health`, {
            cache: "no-store",
            credentials: "include",
            headers: serverCookieHeaders(context),
        });
        if (!res.ok && res.status !== 503) return null;
        return (await res.json()) as AgentHealth;
    } catch {
        return null;
    }
}

/* ------------------------------------------------------------------ */
/*  Voice — the elder app's one round trip                             */
/* ------------------------------------------------------------------ */

export interface CardItem {
    id?: string;
    title: string;
    subtitle?: string;
    [key: string]: unknown;
}

/**
 * Something the elder can tap: open a partner's app, or call their hotline.
 *
 * The point of this type is that a 72-year-old never has to register for
 * anything — the phone actions reach a staffed line where a person does the
 * booking. Mirrors PartnerAction in the agent's providers/rides.ts.
 */
export interface PartnerAction {
    provider: string;
    /** Display name, e.g. "Xanh SM". */
    name: string;
    kind: "open_app" | "open_map" | "phone";
    url: string;
    /** Who may receive this result action. Omitted legacy data is caregiver-only. */
    audience?: "elder" | "caregiver" | "both";
    /**
     * Opaque, optional commercial attribution for a ride handoff. The URL
     * stays in the UI action only and is never sent to referral analytics.
     */
    referral?: {
        referralId: string;
        marketId: string;
        category: "ride";
    };
}

export type HandoffViewer = "elder" | "caregiver";

/**
 * Defence in depth for buttons restored from the action log. The server is the
 * authority and applies the same allowlist before returning results; this
 * keeps a malformed cached/network payload from becoming a clickable link.
 */
export function normalizeHandoffUrl(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const raw = value.trim();
    if (!raw) return null;

    try {
        const parsed = new URL(raw);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
            return parsed.hostname ? parsed.toString() : null;
        }
        if (parsed.protocol !== "tel:") return null;
        const phone = parsed.pathname;
        return phone && /^[0-9+().\-\s*#,;]+$/.test(phone) ? `tel:${phone}` : null;
    } catch {
        return null;
    }
}

function allowedHandoffAudience(value: unknown, viewer: HandoffViewer): boolean {
    // A missing audience is deliberately not elder-visible. This lets legacy
    // records remain usable for the family without accidentally surfacing a
    // provider contact route in the elder's minimal status view.
    const audience = value === "elder" || value === "caregiver" || value === "both" ? value : "caregiver";
    return audience === "both" || audience === viewer;
}

/** Keep only valid, viewer-authorised actions from an untrusted wire result. */
export function normalizePartnerActions(value: unknown, viewer: HandoffViewer): PartnerAction[] {
    if (!Array.isArray(value)) return [];

    return value.flatMap((candidate) => {
        if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return [];
        const action = candidate as Record<string, unknown>;
        const url = normalizeHandoffUrl(action.url);
        const kind = action.kind;
        if (
            !allowedHandoffAudience(action.audience, viewer)
            || !url
            || (kind !== "open_app" && kind !== "open_map" && kind !== "phone")
            || typeof action.provider !== "string"
            || typeof action.name !== "string"
        ) return [];

        const referral = action.referral && typeof action.referral === "object" && !Array.isArray(action.referral)
            ? action.referral as Record<string, unknown>
            : null;
        const safeReferral = referral
            && typeof referral.referralId === "string"
            && typeof referral.marketId === "string"
            && referral.category === "ride"
            ? { referralId: referral.referralId, marketId: referral.marketId, category: "ride" as const }
            : undefined;
        return [{
            provider: action.provider,
            name: action.name,
            kind,
            url,
            audience: action.audience === "elder" || action.audience === "caregiver" || action.audience === "both"
                ? action.audience
                : "caregiver",
            ...(safeReferral ? { referral: safeReferral } : {}),
        }];
    });
}

export type ReferralHandoffStatus = "handoff_shown" | "handoff_opened";

export interface ReferralSummary {
    attribution: {
        intents: number;
        approved: number;
        handoffShown: number;
        handoffOpened: number;
    };
    actualRevenue: {
        currency: "VND";
        amountVnd: 0;
        status: "unverified" | "reconciled_amount_not_stored";
        reconciledEvents: number;
    };
}

/**
 * Best-effort attribution only. A failed telemetry request must never block an
 * elder from opening an app or calling a human partner, and success never
 * means a ride was booked or generated revenue.
 */
export async function recordReferralHandoff(referralId: string, status: ReferralHandoffStatus): Promise<void> {
    try {
        await fetch(`${AGENT}/api/referrals/${encodeURIComponent(referralId)}/events`, {
            method: "POST",
            credentials: "include",
            keepalive: true,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status }),
        });
    } catch {
        // Commercial telemetry is non-critical and must not interrupt a handoff.
    }
}

export const fetchReferralSummary = (context?: ServerRequestContext) =>
    get<ReferralSummary>(AGENT, "/api/referrals/summary", {
        attribution: { intents: 0, approved: 0, handoffShown: 0, handoffOpened: 0 },
        actualRevenue: { currency: "VND", amountVnd: 0, status: "unverified", reconciledEvents: 0 },
    }, context);

/* ------------------------------------------------------------------ */
/*  Care cases — the C3 durable care-case kernel                       */
/* ------------------------------------------------------------------ */

/**
 * A C3 care-case status is a different axis from an action state: one
 * describes a durable coordination goal, the other a single tool call. They
 * are never assigned across or treated as the same lifecycle.
 */
export type CaseStatus = "collecting" | "awaiting_elder" | "awaiting_caregiver" | "ready_to_handoff" | "awaiting_external" | "completed" | "failed" | "cancelled";

export interface CareCase {
    case_id: string;
    case_type: string;
    status: CaseStatus;
    goal_text: string;
    schema_version: "c3";
    step_count: number;
    version: number;
    terminal_reason: string | null;
    demo_mode: boolean;
    created_at: string;
    updated_at: string;
}

export interface CareCaseEvent {
    case_id: string;
    version: number;
    operation: string;
    actor: "coordinator" | "elder" | "caregiver" | "handoff_executor" | "external" | "system";
    provenance: "elder" | "caregiver" | "external" | "system";
    from_status: CaseStatus | null;
    to_status: CaseStatus;
    reason: string;
    payload: Record<string, string>;
    demo_mode: boolean;
    occurred_at: string;
}

export interface CareCaseTimeline {
    case: CareCase;
    events: CareCaseEvent[];
}

export async function fetchCases(context?: ServerRequestContext): Promise<CareCase[]> {
    return get<CareCase[]>(AGENT, "/api/cases", [], context);
}

export async function fetchCaseTimeline(
    caseId: string,
    context?: ServerRequestContext,
): Promise<CareCaseTimeline | null> {
    return get<CareCaseTimeline | null>(AGENT, `/api/cases/${encodeURIComponent(caseId)}`, null, context);
}

export type ActionState =
    | "info_retrieved"
    | "pending_elder"
    | "pending_caregiver"
    | "approved"
    | "executing"
    | "completed"
    | "cancelled"
    | "failed";

const ACTION_STATUS_STATES = new Set<ActionState>([
    "pending_elder",
    "pending_caregiver",
    "approved",
    "executing",
    "completed",
    "cancelled",
    "failed",
]);

const ACTION_STATES = new Set<ActionState>([
    "info_retrieved",
    "pending_elder",
    "pending_caregiver",
    "approved",
    "executing",
    "completed",
    "cancelled",
    "failed",
]);

const LEGACY_ACTION_STATES: Record<string, ActionState> = {
    user_confirmation_required: "pending_elder",
    caregiver_confirmation_required: "pending_caregiver",
    declined: "cancelled",
};

/**
 * Normalize safety states at the network boundary, so every UI consumer sees
 * one vocabulary: the one `safety.ts` emits.
 *
 * The aliases are not hypothetical. `cancelAction` still writes `declined`, and
 * the append-only action log holds rows written under the older Python naming.
 * Mapping them here rather than in each component is what keeps a seventh
 * vocabulary from growing back.
 */
export function normalizeActionState(value: unknown): ActionState | undefined {
    if (typeof value !== "string") return undefined;
    const state = LEGACY_ACTION_STATES[value] ?? value;
    return ACTION_STATES.has(state as ActionState) ? (state as ActionState) : undefined;
}

export interface ResponseCard {
    /** The tool that produced this card. Mapped to a Vietnamese heading by the UI. */
    type: string;
    title: string;
    items?: CardItem[];
    data?: Record<string, unknown>;
    actions?: PartnerAction[];
    /**
     * Where the action stands. The elder app must render this honestly: a card
     * in "pending_elder" or "pending_caregiver" has NOT happened yet.
     */
    state?: ActionState;
}

type WireResponseCard = Omit<ResponseCard, "state"> & { state?: unknown };

function normalizeResponseCards(cards: WireResponseCard[] | undefined): ResponseCard[] | undefined {
    return cards?.map((card) => {
        const state = normalizeActionState(card.state);
        return {
            ...card,
            state,
        };
    });
}

type WireVoiceChatResult = Omit<VoiceChatResult, "cards"> & { cards?: WireResponseCard[] };

function normalizeVoiceChatResult(result: WireVoiceChatResult): VoiceChatResult {
    const rawTranscript = result.rawTranscript ?? result.transcript ?? "";
    const repairedTranscript = result.repairedTranscript ?? result.transcript ?? rawTranscript;
    return {
        ...result,
        rawTranscript,
        repairedTranscript,
        repair: result.repair ?? { status: "unchanged", candidates: [] },
        cards: normalizeResponseCards(result.cards),
    };
}

export type SpeechSpeed = "slow" | "normal" | "fast";

export interface VoiceChatResult {
    transcript: string;
    rawTranscript: string;
    repairedTranscript: string;
    response: string;
    audioBase64: string | null;
    audioFormat: string | null;
    cards?: ResponseCard[];
    /** Set when nothing usable was heard — the app renders the localized prompt. */
    reason?: "did_not_hear" | "transcript_confirmation_required";
    repair: {
        status: "unchanged" | "auto_applied" | "confirmation_required";
        candidates: Array<{
            correctedText: string;
            edits: Array<{
                start: number;
                end: number;
                original: string;
                replacement: string;
                kind: string;
            }>;
            confidence: number;
            protectedSpanChanges: Array<{
                kind: string;
                original: string;
                replacement: string;
            }>;
        }>;
    };
    audioQuality?: { durationSec: number; rms: number } | null;
}

export interface ChatMessage {
    role: "user" | "assistant";
    content: string;
}

/** Network/HTTP failures the UI must distinguish, so it can say the right thing. */
export class ApiError extends Error {
    constructor(
        message: string,
        readonly kind: "offline" | "server",
    ) {
        super(message);
    }
}

const VOICE_TIMEOUT_MS = 60_000;

export interface RepairConfirmation {
    rawTranscript: string;
    audioQuality?: { durationSec: number; rms: number } | null;
}

async function post(url: string, body: BodyInit, headers?: HeadersInit): Promise<Response> {
    let res: Response;
    try {
        res = await fetch(url, {
            method: "POST",
            body,
            headers,
            credentials: "include",
            signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
        });
    } catch (err) {
        // No response at all: no network, wrong host, or the server is down.
        throw new ApiError(err instanceof Error ? err.message : "network error", "offline");
    }
    if (!res.ok) {
        throw new ApiError(`${res.status} ${await res.text().catch(() => "")}`.trim(), "server");
    }
    return res;
}

/** Send a recording plus conversation history; get back text and spoken audio. */
export async function voiceChat(
    clip: { formValue: Blob; filename: string },
    messages: ChatMessage[],
    speed: SpeechSpeed = "normal",
): Promise<VoiceChatResult> {
    const form = new FormData();
    form.append("audio", clip.formValue, clip.filename);
    form.append("messages", JSON.stringify(messages));
    form.append("speed", speed);

    const res = await post(`${AGENT}/api/voice-chat`, form);
    return normalizeVoiceChatResult((await res.json()) as WireVoiceChatResult);
}

/** Typed, non-voice access to the same conversation and safety pipeline. */
export async function textChat(
    text: string,
    messages: ChatMessage[],
    speed: SpeechSpeed = "normal",
    confirmation?: RepairConfirmation,
): Promise<VoiceChatResult> {
    const form = new FormData();
    form.append("text", text);
    form.append("messages", JSON.stringify(messages));
    form.append("speed", speed);
    if (confirmation) {
        form.append("repairConfirmed", "true");
        form.append("rawTranscript", confirmation.rawTranscript);
        if (confirmation.audioQuality) {
            form.append("audioDurationSec", String(confirmation.audioQuality.durationSec));
            form.append("audioRms", String(confirmation.audioQuality.rms));
        }
    }

    const res = await post(`${AGENT}/api/voice-chat`, form);
    return normalizeVoiceChatResult((await res.json()) as WireVoiceChatResult);
}

/** Speak arbitrary text — used by the repeat button and the speech-speed preview. */
export async function speak(text: string, speed: SpeechSpeed = "normal"): Promise<string> {
    const res = await post(`${AGENT}/api/tts`, JSON.stringify({ text, speed }), {
        "Content-Type": "application/json",
    });
    return arrayBufferToBase64(await res.arrayBuffer());
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    // Chunked to stay under the argument limit on long clips.
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary);
}

/**
 * Hand a transcript to the analytics service. Fire-and-forget from the elder's
 * point of view: it must never block or interrupt the conversation.
 */
export interface AudioQuality {
    durationSec: number;
    rms: number;
}

/** The four decisions are deliberately independent. Nothing defaults to yes. */
export interface ConsentChoices {
    voiceProcessing: boolean;
    transcriptStorage: boolean;
    familySharing: boolean;
    communicationTrends: boolean;
}

export const DEFAULT_CONSENT: ConsentChoices = {
    voiceProcessing: false,
    transcriptStorage: false,
    familySharing: false,
    communicationTrends: false,
};

type ConsentItem = "voice_processing" | "store_transcript" | "share_with_family" | "communication_trends";

/**
 * One compatibility boundary for the analytics service's per-item consent API.
 * Keep UI labels in camelCase; map them here when a backend contract changes.
 */
export function buildConsentRequests(consent: ConsentChoices) {
    const items: Array<[ConsentItem, boolean]> = [
        ["voice_processing", consent.voiceProcessing],
        ["store_transcript", consent.transcriptStorage],
        ["share_with_family", consent.familySharing],
        ["communication_trends", consent.communicationTrends],
    ];
    // Identity comes only from the authenticated session. A browser must never
    // select a shared or guessed elder identity in this payload.
    return items.map(([item, granted]) => ({ item, granted }));
}

export type ConsentSyncResult = { synced: true } | { synced: false; pending: true };

/**
 * Local persistence remains usable without a backend. When analytics is
 * available, mirror each explicit decision to its established consent endpoint.
 */
export async function syncConsent(consent: ConsentChoices): Promise<ConsentSyncResult> {
    try {
        const results = await Promise.all(
            buildConsentRequests(consent).map((body) =>
                fetch(`${ANALYTICS}/consent`, {
                    method: "POST",
                    credentials: "include",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body),
                    signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
                }),
            ),
        );
        return results.every((result) => result.ok) ? { synced: true } : { synced: false, pending: true };
    } catch {
        return { synced: false, pending: true };
    }
}

export function buildTranscriptAnalysisRequest(
    transcript: string,
    audioQuality: AudioQuality | null,
    consentToStoreTranscript: boolean,
) {
    return {
        transcript,
        session_id: "",
        session_date: "",
        consent_to_store_transcript: consentToStoreTranscript,
        ...(audioQuality ? { duration_sec: audioQuality.durationSec, rms: audioQuality.rms } : {}),
    };
}

export async function analyzeTranscript(
    transcript: string,
    audioQuality?: AudioQuality | null,
    consentToStoreTranscript = false,
): Promise<{ risk_level: RiskLevel } | null> {
    try {
        const res = await fetch(`${ANALYTICS}/analyze-transcript-ai`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildTranscriptAnalysisRequest(transcript, audioQuality ?? null, consentToStoreTranscript)),
            signal: AbortSignal.timeout(VOICE_TIMEOUT_MS),
        });
        return res.ok ? await res.json() : null;
    } catch {
        return null;
    }
}

/* ------------------------------------------------------------------ */
/*  Privacy                                                            */
/* ------------------------------------------------------------------ */

export const fetchPrivacySummary = () =>
    get<{ sessions_stored: number; transcripts_stored: number; raw_audio_stored: boolean; retention_days: number }>(
        ANALYTICS,
        "/privacy/summary",
        { sessions_stored: 0, transcripts_stored: 0, raw_audio_stored: false, retention_days: 90 },
    );

export async function deleteData(scope: "transcripts" | "everything"): Promise<boolean> {
    try {
        const res = await fetch(`${ANALYTICS}/privacy/delete`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scope }),
        });
        return res.ok;
    } catch {
        return false;
    }
}
