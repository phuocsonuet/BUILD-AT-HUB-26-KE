import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import { streamText, generateText } from "ai";
import { getModel, getSystemPrompt, modelAbortSignal, modelConfiguration, probeModelInference } from "./agent.js";
import { allTools, getRemoteTools } from "./tools/index.js";
import { withRequestContext, type ActionState } from "./safety.js";
import type { PartnerAction } from "./providers/rides.js";
import { repairTranscript, type TranscriptRepairContext, type TranscriptRepairResult } from "./voiceText.js";
import { today_vn } from "./time.js";
import { getDb, usingMongo } from "./db.js";
import { getScopedDb } from "./scopedDb.js";
import { ObjectId, type Document, type Filter } from "mongodb";
import { runTool } from "./toolRunner.js";
import {
    authConfigured,
    configuredHouseholdId,
    internalToolAuthConfigured,
    publicDemoEnabled,
    requireAuth,
    requireInternalToolAuth,
    sessionTokenFrom,
} from "./auth.js";
import { getActionStatus, InvalidActionIdError } from "./actionStatus.js";
import { canReachVoice, textToSpeech, transcribeAudio, type SpeechSpeed } from "./voice.js";
import { sanitizeHandoffActions, sanitizeHandoffResultForAudience } from "./handoffs.js";
import {
    ReferralAudienceError,
    ReferralNotFoundError,
    ReferralStatusError,
    createRideReferralIntent,
    getCaregiverReferralSummary,
    recordReferralLifecycleEvent,
    type ReferralRecordableEventStatus,
} from "./referrals.js";
import {
    advanceCase,
    caseTimeline,
    createCareCase,
    deleteCareCaseData,
    IdempotencyConflictError,
    IdempotencyKeyError,
    LegacyCaseError,
    listPublicCareCases,
    MissingCaseError,
    parseAnswerPayload,
    parseCancelPayload,
    parseCompletePayload,
    parseEmptyCommandPayload,
    parseIfMatch,
    PreconditionError,
    transitionCase,
    TransitionError,
} from "./agents/index.js";
import { clinicContactHandoff } from "./providers/clinics.js";
import { buildDemoProjection, type DemoInterventionProjection } from "./demoProjection.js";
import { clinicSandboxAdapter } from "./tools/clinicSandbox.js";
import { cancelTask, failTask, getTask, getTaskByPendingActionId } from "./tasks.js";
import { clearPendingActions } from "./safety.js";
import {
    latestUserUtterance,
    modelTaskTurnDecider,
    prepareConversationTurn,
    recordTaskToolResults,
    toolsForTaskTurn,
} from "./conversationTasks.js";
import {
    consumePublicDemoUsage,
    DEMO_CONVERSATIONS_PER_HOUSEHOLD,
    DEMO_DATA_SECONDS,
    DEMO_HOUSEHOLDS_GLOBAL_PER_DAY,
    DEMO_HOUSEHOLDS_PER_IP_PER_DAY,
    DEMO_SESSION_SECONDS,
    DEMO_TTS_PER_HOUSEHOLD,
    DEMO_WRITES_PER_HOUSEHOLD,
    provisionPublicDemo,
    PublicDemoError,
    type DemoUsageKind,
} from "./publicDemo.js";

const tools = process.env.TOOLS_SERVERLESS_URL ? getRemoteTools(process.env.TOOLS_SERVERLESS_URL, allTools) : allTools;
const MAX_AGENT_STEPS_PER_TURN = 2;
if (process.env.TOOLS_SERVERLESS_URL) {
    console.log("  Using remote tools at", process.env.TOOLS_SERVERLESS_URL);
}

const app = express();
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? "http://localhost:3002")
    .split(",").map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
    credentials: true,
    origin(origin, callback) {
        // Non-browser callers have no Origin. They still need signed auth.
        // Refuse by omitting the CORS headers, never by throwing: an error here
        // becomes a 500 on the preflight, which reads as "the server is broken"
        // instead of "this origin is not on the list".
        return callback(null, !origin || allowedOrigins.includes(origin));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "If-Match"],
}));
app.use(express.json({ limit: "50mb" }));
// Health is public. The remote tool runner has a separate service credential;
// every browser/API route uses ke_session. Neither path accepts the other's
// credential as a substitute.
app.use("/api", (req, res, next) =>
    req.path === "/health" || req.path === "/tools/run" || req.path === "/demo/bootstrap"
        ? next()
        : requireAuth()(req, res, next));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

app.post("/api/tools/run", requireInternalToolAuth, async (req, res) => {
    try {
        const { tool: toolName, args, trustedContext } = req.body as {
            tool?: string;
            args?: unknown;
            trustedContext?: { role?: unknown; household_id?: unknown };
        };
        if (!toolName || typeof toolName !== "string") {
            res.status(400).json({ error: "Missing or invalid 'tool' in body" });
            return;
        }
        const requestedHousehold = trustedContext?.household_id;
        const configured = configuredHouseholdId();
        const household = publicDemoEnabled() && typeof requestedHousehold === "string" && /^demo_[a-f0-9]{24}$/.test(requestedHousehold)
            ? requestedHousehold
            : configured;
        if (!household) {
            res.status(503).json({ error: "Household context is not configured." });
            return;
        }
        const requestedRole = trustedContext?.role ?? "system";
        if (requestedRole !== "system" && requestedRole !== "elder" && requestedRole !== "caregiver") {
            res.status(400).json({ error: "Invalid trusted tool role." });
            return;
        }
        const result = await withRequestContext(
            "serverless tool request",
            () => runTool(toolName, args ?? {}),
            { householdId: household, role: requestedRole },
        );
        res.status(200).json({ result });
    } catch (err) {
        console.error("Tool run error:", err);
        res.status(500).json({
            error: err instanceof Error ? err.message : "Tool execution failed",
        });
    }
});

app.post("/api/demo/bootstrap", requireAuth(), async (req, res) => {
    try {
        res.status(200).json(await provisionPublicDemo(req.keSession!));
    } catch (error) {
        if (error instanceof PublicDemoError) {
            res.status(error.statusCode).json({ error: error.code, message: error.message });
            return;
        }
        console.error("Public demo bootstrap failed.");
        res.status(503).json({ error: "demo_unavailable", message: "The public demo could not be prepared." });
    }
});

app.use("/api", async (req, res, next) => {
    if (req.keSession?.demo !== true) {
        next();
        return;
    }
    // Demo routes meter their own operation type. Skipping the generic write
    // bucket here avoids charging a text or voice turn twice.
    if (req.path.startsWith("/demo/")) {
        next();
        return;
    }
    let kind: DemoUsageKind | null = null;
    if (req.method === "POST" && ["/voice-chat", "/chat", "/generate"].includes(req.path)) kind = "conversation";
    else if (req.method === "POST" && req.path === "/tts") kind = "tts";
    else if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) kind = "write";
    if (!kind) {
        next();
        return;
    }
    try {
        await consumePublicDemoUsage(req.keSession, kind);
        next();
    } catch (error) {
        if (error instanceof PublicDemoError) {
            res.set("Retry-After", "3600").status(error.statusCode).json({ error: error.code, message: error.message });
            return;
        }
        res.status(503).json({ error: "demo_quota_unavailable" });
    }
});

/** The household's own names, so transcript repair knows what must not change. */
async function loadTranscriptRepairContext(household: string): Promise<TranscriptRepairContext> {
    try {
        const db = await getDb();
        const [medications, contacts, profile] = await Promise.all([
            db.collection("medications").find({ household_id: household }).toArray(),
            db.collection("emergency_contacts").find({ household_id: household }).toArray(),
            db.collection("user_profile").findOne({ household_id: household }),
        ]);
        return {
            medications: medications.flatMap((item) =>
                [item.name, item.dosage, item.prescribing_doctor].filter((value): value is string => Boolean(value)),
            ),
            people: [
                profile?.name,
                profile?.address_form,
                profile?.primary_doctor,
                ...contacts.flatMap((item) => [item.name, item.relation, item.location]),
            ].filter((value): value is string => Boolean(value)),
            places: [
                profile?.address,
                profile?.city,
                profile?.pharmacy_name,
                ...contacts.map((item) => item.location),
            ].filter((value): value is string => Boolean(value)),
            addresses: [profile?.address].filter((value): value is string => Boolean(value)),
            phones: [profile?.pharmacy_phone, ...contacts.map((item) => item.phone)].filter(
                (value): value is string => Boolean(value),
            ),
            emails: contacts.map((item) => item.email).filter((value): value is string => Boolean(value)),
        };
    } catch {
        // Repair remains conservative with static protected patterns when the
        // optional database is unavailable.
        return {};
    }
}


/* ------------------------------------------------------------------ */
/*  Health check                                                       */
/* ------------------------------------------------------------------ */

app.get("/api/health", async (_req, res) => {
    // Configured is not usable: health stays degraded until the selected model
    // completes a bounded inference request.
    const llmConfiguration = modelConfiguration();
    const configurationIssues = deploymentConfigurationIssues();
    const checks: Record<string, boolean> = {
        configuration: configurationIssues.length === 0,
        llm: await probeModelInference(),
        storage: await canReachDb(),
        voice: await canReachVoice(),
    };
    const ok = Object.values(checks).every(Boolean);

    res.status(ok ? 200 : 503).json({
        status: ok ? "ok" : "degraded",
        demoMode: process.env.DEMO_MODE !== "false",
        locale: process.env.DEFAULT_LOCALE ?? "vi",
        // Local files unless a connection string is set, so storage is never a
        // reason the product cannot run.
        storage: usingMongo() ? "mongodb" : "files",
        checks,
        llm: llmConfiguration,
        authConfigured: authConfigured(),
        configurationIssues,
        internalToolAuthConfigured: internalToolAuthConfigured(),
        publicDemo: {
            enabled: publicDemoEnabled(),
            sessionSeconds: DEMO_SESSION_SECONDS,
            dataSeconds: DEMO_DATA_SECONDS,
            householdsPerIpPerDay: DEMO_HOUSEHOLDS_PER_IP_PER_DAY,
            householdsGlobalPerDay: DEMO_HOUSEHOLDS_GLOBAL_PER_DAY,
            conversationsPerHousehold: DEMO_CONVERSATIONS_PER_HOUSEHOLD,
            ttsPerHousehold: DEMO_TTS_PER_HOUSEHOLD,
            writesPerHousehold: DEMO_WRITES_PER_HOUSEHOLD,
        },
        corsOrigins: allowedOrigins,
        timestamp: new Date().toISOString(),
    });
});

async function canReachDb(): Promise<boolean> {
    // A successful write to a Vercel filesystem is still not durable. Report
    // that deployment as unhealthy instead of presenting ephemeral files as a
    // valid serverless store.
    if (process.env.VERCEL && !usingMongo()) return false;
    try {
        const db = await getDb();
        await db.command({ ping: 1 });
        return true;
    } catch {
        return false;
    }
}


/* ------------------------------------------------------------------ */
/*  Daily check-in — answers the dashboard's first question            */
/* ------------------------------------------------------------------ */

app.get("/api/checkin/today", async (req, res) => {
    try {
        const db = await getDb();
        const doc = await db.collection("checkins").findOne(scopedFilter(req, { date: today_vn() }));
        // Null rather than 404: "no check-in yet today" is a normal state the
        // dashboard must render, not an error.
        res.json(doc ? toJson(doc) : null);
    } catch {
        res.json(null);
    }
});

app.get("/api/checkin/history", async (req, res) => {
    try {
        const days = Math.min(Number(req.query.days) || 30, 90);
        const db = await getDb();
        const docs = await db.collection("checkins").find(scopedFilter(req)).sort({ date: -1 }).limit(days).toArray();
        res.json(docs.map(toJson));
    } catch {
        res.json([]);
    }
});

/* ------------------------------------------------------------------ */
/*  Action log — the caregiver's audit trail                           */
/* ------------------------------------------------------------------ */

app.get("/api/action-log", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const limit = Math.min(Number(req.query.limit) || 50, 200);
        const db = await getDb();
        const entries = await db
            .collection("action_log")
            .find(scopedFilter(req))
            .sort({ createdAt: -1 })
            .limit(limit)
            .toArray();
        res.json(entries
            .map(caregiverActionLogProjection)
            .filter((entry): entry is Record<string, unknown> => entry !== null));
    } catch (err: any) {
        console.error("Action log GET:", err.message);
        // An empty audit trail is a truthful answer when there's no database;
        // a 500 would make the dashboard look broken instead of unconfigured.
        res.json([]);
    }
});

/* ------------------------------------------------------------------ */
/*  Partner referrals — separate commercial attribution, never safety  */
/* ------------------------------------------------------------------ */

/**
 * Caregiver-only commercial handoff counts. This is deliberately not an
 * action-log view: it has no safety audit data and never treats an app click
 * as a booking, fulfilment, or revenue.
 */
app.get("/api/referrals/summary", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const summary = await getCaregiverReferralSummary(await getDb(), householdId(req));
        res.json(summary);
    } catch (err) {
        console.error("Referral summary GET:", err);
        res.status(500).json({ error: "Referral summary is unavailable." });
    }
});

/**
 * Browser telemetry for a rendered/opened ride handoff, plus a caregiver's
 * explicit approval. The referral id comes from the server-created card;
 * browser traffic cannot add partner outcomes, fulfilment, or reconciliation.
 */
app.post("/api/referrals/:referralId/events", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const status = req.body?.status;
        if (status !== "approved" && status !== "handoff_shown" && status !== "handoff_opened") {
            res.status(400).json({ error: "Unsupported referral event status." });
            return;
        }
        const event = await recordReferralLifecycleEvent(await getDb(), {
            householdId: householdId(req),
            actor: req.keSession!.role,
            referralId: String(req.params.referralId),
            status: status as ReferralRecordableEventStatus,
        });
        // Keep this response minimal; the UI only needs to know a best-effort
        // telemetry call reached the scoped endpoint.
        res.status(202).json({ referralId: event.referral_id, status: event.lifecycle_status });
    } catch (err) {
        // Missing and cross-household referral ids have the same response to
        // avoid turning this analytics endpoint into an existence oracle.
        if (err instanceof ReferralNotFoundError) {
            res.status(404).json({ error: "Referral not found." });
            return;
        }
        if (err instanceof ReferralAudienceError) {
            res.status(403).json({ error: "This referral belongs to a different audience." });
            return;
        }
        if (err instanceof ReferralStatusError) {
            res.status(400).json({ error: "Unsupported referral event status." });
            return;
        }
        console.error("Referral event POST:", err);
        res.status(500).json({ error: "Referral event is unavailable." });
    }
});

/** Actions still awaiting a caregiver decision — the dashboard's action queue. */
app.get("/api/pending-actions", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const pending = await db
            .collection("pending_actions")
            .find(scopedFilter(req, { risk: "high", expiresAt: { $gt: new Date().toISOString() } }))
            .sort({ createdAt: -1 })
            .toArray();
        res.json(pending.map(toJson));
    } catch {
        res.json([]);
    }
});

async function runPendingDecision(
    actionId: string,
    decision: string,
    req: express.Request,
): Promise<unknown> {
    if (decision !== "confirm" && decision !== "cancel") {
        throw new Error("decision must be 'confirm' or 'cancel'");
    }

    // withSafety() always attaches these two, but the AI SDK's Tool type makes
    // `execute` optional, so go through unknown rather than claim a narrower map.
    const gate = tools as unknown as Record<string, { execute?: (args: unknown, opts: unknown) => Promise<unknown> }>;
    const run = gate[decision === "confirm" ? "confirmAction" : "cancelAction"]?.execute;
    if (!run) throw new Error("safety gate is not wired up");
    return withRequestContext("explicit action decision", () => run({ actionId }, {}), {
        householdId: householdId(req), role: req.keSession!.role,
    });
}

/**
 * The caregiver's decision on a prepared action. The actor is fixed server-side
 * so this route can never be reused to represent an elder's click.
 */
app.post("/api/pending-actions/:actionId/:decision", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const actionId = String(req.params.actionId);
        const outcome = await runPendingDecision(actionId, String(req.params.decision), req);
        res.json(sanitizeHandoffResultForAudience(outcome, "caregiver"));
    } catch (err: any) {
        console.error("Caregiver decision:", err.message);
        res.status(err.message.includes("decision must") ? 400 : 500).json({ error: err.message });
    }
});

/**
 * Least-privilege approval handoff status. Unlike /api/action-log, this exposes
 * exactly one household-scoped action and no audit metadata or configuration.
 */
app.get("/api/actions/:actionId/status", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const actionId = String(req.params.actionId);
        const status = await withRequestContext(
            "read action status",
            () => getActionStatus(actionId, req.keSession!.role),
            { householdId: householdId(req), role: req.keSession!.role },
        );
        if (!status) {
            // Identical response for missing and other-household ids prevents
            // cross-household existence probing.
            res.status(404).json({ error: "Action not found." });
            return;
        }
        res.json(status);
    } catch (err) {
        if (err instanceof InvalidActionIdError) {
            res.status(400).json({ error: "Invalid action id." });
            return;
        }
        console.error("Action status GET:", err);
        res.status(500).json({ error: "Action status is unavailable." });
    }
});

/**
 * The elder's explicit answer in their own interface. High-risk actions still
 * remain pending because confirmAction enforces the actor/risk boundary.
 */
app.post("/api/elder-actions/:actionId/:decision", requireAuth(["elder"]), async (req, res) => {
    try {
        const actionId = String(req.params.actionId);
        const decision = String(req.params.decision);
        const identity = demoIdentity(req, `elder ${decision} action`);
        const task = await withRequestContext(identity.userRequest, () => getTaskByPendingActionId(actionId), identity);
        const result = await runPendingDecision(actionId, decision, req);
        const resultRecord = result && typeof result === "object" && !Array.isArray(result)
            ? result as Record<string, unknown>
            : {};
        if (task && decision === "cancel") {
            await withRequestContext(identity.userRequest, () => cancelTask(task.taskId), identity);
        } else if (task && resultRecord.state === "failed") {
            const latest = await withRequestContext(identity.userRequest, () => getTask(task.taskId), identity);
            if (latest && !["completed", "failed", "cancelled"].includes(latest.status)) {
                await withRequestContext(identity.userRequest, () => failTask(task.taskId, "Confirmation failed, expired, or was rejected."), identity);
            }
        }
        const cards = await buildCardsFromToolResults([
            {
                toolResults: [
                    {
                        toolName: decision === "confirm" ? "confirmAction" : "cancelAction",
                        result,
                    },
                ],
            },
        ], { householdId: householdId(req), audience: req.keSession!.role });
        const state = task
            ? await withRequestContext(identity.userRequest, () => buildDemoProjection(task.taskId), identity)
            : await withRequestContext(identity.userRequest, () => buildDemoProjection(), identity);
        res.json({ ...resultRecord, cards, state });
    } catch (err: any) {
        console.error("Elder decision:", err.message);
        res.status(err.message.includes("decision must") ? 400 : 500).json({ error: err.message });
    }
});

/* ------------------------------------------------------------------ */
/*  Care cases — the C3 durable care-case kernel                       */
/* ------------------------------------------------------------------ */

app.post("/api/cases", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const idempotencyKey = req.get("Idempotency-Key");
        if (!idempotencyKey) { res.status(428).json({ error: "Idempotency-Key is required." }); return; }
        const utterance = String(req.body?.utterance ?? "").trim();
        if (!utterance) {
            res.status(400).json({ error: "utterance is required" });
            return;
        }

        const household = householdId(req);
        const raw = typeof req.body?.rawTranscript === "string" ? req.body.rawTranscript : utterance;
        if (raw !== utterance || req.body?.rawTranscript) {
            const repair = repairTranscript(raw, await loadTranscriptRepairContext(household));
            if (repair.status === "confirmation_required" && req.body?.repairConfirmed !== true) {
                res.status(400).json({
                    error: "transcript_confirmation_required",
                    reason: "Ask the elder to confirm what Kề heard before opening a case.",
                    repair,
                });
                return;
            }
        }

        const record = await withRequestContext(utterance, () => createCareCase({ caseType: "appointment_support", goalText: utterance, idempotencyKey }), { householdId: household, role: req.keSession!.role });
        res.status(201).json({ caseId: record.case_id, status: record.status, version: record.version });
    } catch (err) {
        if (err instanceof IdempotencyKeyError) { res.status(400).json({ error: err.message }); return; }
        if (err instanceof IdempotencyConflictError) { res.status(409).json({ error: err.message }); return; }
        console.error("Case open:", err);
        res.status(500).json({ error: "Could not open a care case." });
    }
});

/** The household's recent cases — what the caregiver dashboard lists. */
app.get("/api/cases", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const cases = await withRequestContext("list cases", () => listPublicCareCases(), {
            householdId: householdId(req), role: req.keSession!.role,
        });
        res.json(cases);
    } catch (err) {
        if (err instanceof LegacyCaseError) { res.status(409).json({ error: "legacy_case_conflict" }); return; }
        console.error("Case list:", err);
        res.status(500).json({ error: "Cases are unavailable." });
    }
});

/**
 * Erase this household's care-case data, including the elder's recorded words.
 *
 * Caregiver-only, matching the existing `/privacy/delete` on the analytics
 * service. **Whether an elder should be able to do this for themselves is a
 * product decision nobody has made** — the argument for is obvious, the
 * argument against is that it also erases the record a family relies on. It is
 * flagged in `docs/PRIVACY.md` rather than settled here by whoever wrote the
 * route.
 */
app.delete("/api/cases", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const receipt = await withRequestContext("delete care cases", () => deleteCareCaseData(), {
            householdId: householdId(req), role: req.keSession!.role,
        });
        res.json({ deleted: receipt });
    } catch (err) {
        if (err instanceof LegacyCaseError) { res.status(410).json({ error: "legacy_case" }); return; }
        console.error("Case deletion:", err);
        res.status(500).json({ error: "Could not delete care case data." });
    }
});

/** The redacted, validated case and event trail for this household. */
app.get("/api/cases/:caseId", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const timeline = await withRequestContext("read case", () => caseTimeline(String(req.params.caseId)), {
            householdId: householdId(req), role: req.keSession!.role,
        });
        if (!timeline) {
            // Identical for missing and other-household, as with action status.
            res.status(404).json({ error: "Case not found." });
            return;
        }
        res.json(timeline);
    } catch (err) {
        if (err instanceof LegacyCaseError) { res.status(410).json({ error: "legacy_case" }); return; }
        console.error("Case read:", err);
        res.status(500).json({ error: "Case is unavailable." });
    }
});

app.post("/api/cases/:caseId/cancel", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const key = req.get("Idempotency-Key");
        const expected = parseIfMatch(req.get("If-Match"));
        if (!key || expected === null) { res.status(428).json({ error: "Idempotency-Key and If-Match are required." }); return; }
        const role = req.keSession!.role;
        const body = parseCancelPayload(req.body);
        await withRequestContext("cancel case", () => transitionCase({ caseId: String(req.params.caseId), expectedVersion: expected, idempotencyKey: key, actor: role, operation: "cancel", provenance: role, to: "cancelled", reason: "cancelled_by_human", payload: body.reason ? { note: body.reason } : {} }),
            { householdId: householdId(req), role });
        const result = await withRequestContext("read case", () => caseTimeline(String(req.params.caseId)), { householdId: householdId(req), role });
        res.json(result);
    } catch (err) {
        if (err instanceof PreconditionError) { res.status(412).json({ error: err.message }); return; }
        if (err instanceof IdempotencyKeyError) { res.status(400).json({ error: err.message }); return; }
        if (err instanceof IdempotencyConflictError || err instanceof TransitionError) { res.status(409).json({ error: err.message }); return; }
        if (err instanceof MissingCaseError) { res.status(404).json({ error: "Case not found." }); return; }
        if (err instanceof LegacyCaseError) { res.status(410).json({ error: "legacy_case" }); return; }
        res.status(400).json({ error: "Invalid cancellation request." });
    }
});

function c4MutationHeaders(req: express.Request, res: express.Response): { key: string; expected: number } | null {
    const key = req.get("Idempotency-Key");
    const ifMatch = req.get("If-Match");
    if (!key || !ifMatch) {
        res.status(428).json({ error: "Idempotency-Key and If-Match are required." });
        return null;
    }
    const expected = parseIfMatch(ifMatch);
    if (expected === null) {
        res.status(400).json({ error: "If-Match must be a non-negative integer version." });
        return null;
    }
    return { key, expected };
}

function c4Failure(res: express.Response, err: unknown): boolean {
    if (err instanceof PreconditionError) { res.status(412).json({ error: err.message }); return true; }
    if (err instanceof IdempotencyKeyError) { res.status(400).json({ error: err.message }); return true; }
    if (err instanceof IdempotencyConflictError || err instanceof TransitionError) { res.status(409).json({ error: err.message }); return true; }
    if (err instanceof MissingCaseError) { res.status(404).json({ error: "Case not found." }); return true; }
    if (err instanceof LegacyCaseError) { res.status(410).json({ error: "legacy_case" }); return true; }
    return false;
}

function c4TimelineResponse(timeline: Awaited<ReturnType<typeof caseTimeline>>, result: Record<string, unknown>) {
    if (!timeline) throw new MissingCaseError("Case not found.");
    return { ...timeline, result: { ...result, booked: false } };
}

/**
 * Fixed public advance. It has no model or tool seam and always requests
 * caregiver review; it cannot create awaiting_elder.
 */
app.post("/api/cases/:caseId/advance", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const headers = c4MutationHeaders(req, res); if (!headers) return;
        parseEmptyCommandPayload(req.body);
        const role = req.keSession!.role;
        const caseId = String(req.params.caseId);
        await withRequestContext("advance appointment support case", () => advanceCase(caseId, headers.expected, headers.key, async () => ({
            status: "awaiting_caregiver",
            prompt: "Caregiver review is required before a manual clinic-contact request can be recorded.",
        })), { householdId: householdId(req), role });
        const timeline = await withRequestContext("read case", () => caseTimeline(caseId), { householdId: householdId(req), role });
        res.json(c4TimelineResponse(timeline, { coordination: "Caregiver review is required; no clinic was contacted or booked." }));
    } catch (err) {
        if (c4Failure(res, err)) return;
        res.status(400).json({ error: "Invalid advance request." });
    }
});

app.post("/api/cases/:caseId/answer", requireAuth(["elder", "caregiver"]), async (req, res) => {
    try {
        const headers = c4MutationHeaders(req, res); if (!headers) return;
        const body = parseAnswerPayload(req.body);
        const role = req.keSession!.role;
        if (body.kind === "approval" && role !== "caregiver") {
            res.status(403).json({ error: "Only a caregiver may approve a care case." });
            return;
        }
        const caseId = String(req.params.caseId);
        await withRequestContext("answer appointment support case", () => transitionCase(body.kind === "clarification"
            ? { caseId, expectedVersion: headers.expected, idempotencyKey: headers.key, actor: role, operation: "evidence", provenance: role, to: "collecting", reason: role === "elder" ? "elder_evidence" : "caregiver_evidence", payload: { note: body.answer } }
            : { caseId, expectedVersion: headers.expected, idempotencyKey: headers.key, actor: "caregiver", operation: "evidence", provenance: "caregiver", to: "ready_to_handoff", reason: "caregiver_approved", payload: {} }
        ), { householdId: householdId(req), role });
        const timeline = await withRequestContext("read case", () => caseTimeline(caseId), { householdId: householdId(req), role });
        res.json(c4TimelineResponse(timeline, { coordination: "This records a family response only; no clinic was contacted or booked." }));
    } catch (err) {
        if (c4Failure(res, err)) return;
        res.status(400).json({ error: "Invalid answer request." });
    }
});

app.post("/api/cases/:caseId/acknowledge", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const headers = c4MutationHeaders(req, res); if (!headers) return;
        parseEmptyCommandPayload(req.body);
        const role = req.keSession!.role;
        const caseId = String(req.params.caseId);
        await withRequestContext("record manual clinic-contact request", () => transitionCase({
            caseId, expectedVersion: headers.expected, idempotencyKey: headers.key,
            actor: "handoff_executor", operation: "evidence", provenance: "system",
            to: "awaiting_external", reason: "handoff_receipt", payload: { receipt: "manual_clinic_contact" },
        }), { householdId: householdId(req), role });
        const timeline = await withRequestContext("read case", () => caseTimeline(caseId), { householdId: householdId(req), role });
        const handoff = clinicContactHandoff();
        res.json(c4TimelineResponse(timeline, {
            bookingIsManual: true,
            clinicContacted: false,
            appointmentConfirmed: false,
            handoffAvailable: handoff.handoffAvailable,
            actions: handoff.actions,
            coordination: "A local manual clinic-contact request was recorded; it is not clinic receipt, contact, or appointment confirmation.",
        }));
    } catch (err) {
        if (c4Failure(res, err)) return;
        res.status(400).json({ error: "Invalid acknowledgement request." });
    }
});

app.post("/api/cases/:caseId/complete", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const headers = c4MutationHeaders(req, res); if (!headers) return;
        const body = parseCompletePayload(req.body);
        const role = req.keSession!.role;
        const caseId = String(req.params.caseId);
        await withRequestContext("record external coordination outcome", () => transitionCase({
            caseId, expectedVersion: headers.expected, idempotencyKey: headers.key,
            actor: "caregiver", operation: "evidence", provenance: "caregiver",
            to: "completed", reason: "external_outcome", payload: { external_evidence: body.externalEvidence },
        }), { householdId: householdId(req), role });
        const timeline = await withRequestContext("read case", () => caseTimeline(caseId), { householdId: householdId(req), role });
        res.json(c4TimelineResponse(timeline, { coordination: "Completed from caregiver-recorded external-world evidence, not independently verified booking or provider confirmation." }));
    } catch (err) {
        if (c4Failure(res, err)) return;
        res.status(400).json({ error: "Invalid completion request." });
    }
});

/* ------------------------------------------------------------------ */
/*  Config API — CRUD for user profile, medications, contacts, bills   */
/* ------------------------------------------------------------------ */

/**
 * An `_id` filter valid for whichever store is active.
 *
 * MongoDB uses 24-hex ObjectIds; the file store uses UUID strings. Returning
 * null for an unparseable id lets the caller answer 400 instead of throwing.
 */
function byId(id: string): Filter<Document> | null {
    if (usingMongo()) {
        return ObjectId.isValid(id) ? { _id: new ObjectId(id) } : null;
    }
    // The file store keys on UUID strings. Cast because the driver's Filter type
    // insists _id is an ObjectId, which is only true for the Mongo backend.
    return /^[0-9a-fA-F-]{8,}$/.test(id) ? ({ _id: id } as unknown as Filter<Document>) : null;
}

function householdId(req: express.Request): string {
    // Global /api auth has already checked this. Keeping the guard makes a
    // future route cannot accidentally issue an unscoped database query.
    if (!req.keSession?.household_id) throw new Error("Missing authenticated household context");
    return req.keSession.household_id;
}

function scopedFilter(req: express.Request, filter: Filter<Document> = {}): Filter<Document> {
    return { ...filter, household_id: householdId(req) } as Filter<Document>;
}

function toJson(doc: any) {
    if (!doc) return doc;
    const { _id, ...rest } = doc;
    return _id ? { _id: _id.toString(), ...rest } : rest;
}

app.get("/api/config/profile", async (req, res) => {
    try {
        const db = await getDb();
        const doc = await db.collection("user_profile").findOne(scopedFilter(req));
        res.json(toJson(doc));
    } catch (err: any) {
        console.error("Config profile GET:", err);
        res.status(500).json({ error: err.message });
    }
});

app.put("/api/config/profile", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const existing = await db.collection("user_profile").findOne(scopedFilter(req));
        const body = req.body || {};
        const doc = {
            name: body.name ?? existing?.name ?? "",
            email: body.email ?? existing?.email ?? "",
            date_of_birth: body.date_of_birth ?? existing?.date_of_birth ?? "",
            allergies: body.allergies ?? existing?.allergies ?? "",
            primary_doctor: body.primary_doctor ?? existing?.primary_doctor ?? "",
            pharmacy_name: body.pharmacy_name ?? existing?.pharmacy_name ?? "",
            pharmacy_phone: body.pharmacy_phone ?? existing?.pharmacy_phone ?? "",
            address: body.address ?? existing?.address ?? "",
            notes: body.notes ?? existing?.notes ?? "",
            household_id: householdId(req),
        };
        if (existing) {
            await db.collection("user_profile").updateOne({ _id: existing._id }, { $set: doc });
        } else {
            await db.collection("user_profile").insertOne(doc);
        }
        res.json(toJson(doc));
    } catch (err: any) {
        console.error("Config profile PUT:", err);
        res.status(500).json({ error: err.message });
    }
});

app.get("/api/config/medications", async (req, res) => {
    try {
        const db = await getDb();
        const list = await db.collection("medications").find(scopedFilter(req)).toArray();
        res.json(list.map(toJson));
    } catch (err: any) {
        console.error("Config medications GET:", err);
        res.status(500).json({ error: err.message });
    }
});

const demoIdentity = (req: express.Request, userRequest: string) => ({
    householdId: householdId(req),
    role: req.keSession!.role,
    demo: req.keSession!.demo === true,
    userRequest,
});

type DemoTranscriptEvidence = {
    rawTranscript: string;
    effectiveTranscript: string;
    protectedSpanChanges: TranscriptRepairResult["candidates"][number]["protectedSpanChanges"];
    explicitlyConfirmed: boolean;
};

async function validateDemoTranscript(
    req: express.Request,
    res: express.Response,
    utterance: string,
): Promise<DemoTranscriptEvidence | null | false> {
    if (typeof req.body?.rawTranscript !== "string") return null;

    const rawTranscript = req.body.rawTranscript.trim();
    if (!rawTranscript) {
        res.status(400).json({ error: "invalid_transcript", message: "Bản ghi lời nói đang trống." });
        return false;
    }

    const repair = repairTranscript(rawTranscript, await loadTranscriptRepairContext(householdId(req)));
    const effectiveTranscript = repair.repairedTranscript.trim();
    if (utterance !== effectiveTranscript) {
        res.status(400).json({
            error: "invalid_transcript_candidate",
            message: "Nội dung gửi đi không khớp với bản sửa do máy chủ tạo.",
        });
        return false;
    }
    const explicitlyConfirmed = req.body?.repairConfirmed === true;
    if (repair.status === "confirmation_required" && !explicitlyConfirmed) {
        res.status(409).json({
            error: "transcript_confirmation_required",
            message: "Kề cần bác xác nhận nội dung đã nghe trước khi tiếp tục.",
            repair,
        });
        return false;
    }
    return {
        rawTranscript,
        effectiveTranscript,
        protectedSpanChanges: repair.candidates[0]?.protectedSpanChanges ?? [],
        explicitlyConfirmed: explicitlyConfirmed || repair.status !== "confirmation_required",
    };
}

function deploymentConfigurationIssues(): string[] {
    const issues: string[] = [];
    const onVercel = Boolean(process.env.VERCEL);
    const analyticsUrl = process.env.ANALYTICS_URL?.trim();

    if (!authConfigured()) issues.push("session_auth_not_configured");
    if (publicDemoEnabled() && process.env.DEMO_MODE === "false") issues.push("public_demo_requires_demo_mode");
    if (onVercel && !usingMongo()) issues.push("vercel_requires_mongodb");
    if (onVercel && (!analyticsUrl || !analyticsUrl.startsWith("https://"))) {
        issues.push("vercel_requires_https_analytics_url");
    }
    const validHttpsOrigin = (origin: string) => {
        try {
            const url = new URL(origin);
            return url.protocol === "https:" && url.origin === origin;
        } catch {
            return false;
        }
    };
    if (allowedOrigins.includes("*") || (onVercel && allowedOrigins.some((origin) => !validHttpsOrigin(origin)))) {
        issues.push("invalid_allowed_origins");
    }
    return issues;
}

async function allowDemoUsage(req: express.Request, res: express.Response, kind: DemoUsageKind): Promise<boolean> {
    try {
        await consumePublicDemoUsage(req.keSession!, kind);
        return true;
    } catch (error) {
        if (error instanceof PublicDemoError) {
            res.set("Retry-After", "3600").status(error.statusCode).json({ error: error.code, message: error.message });
            return false;
        }
        res.status(503).json({ error: "demo_quota_unavailable" });
        return false;
    }
}

app.get("/api/demo/state", requireAuth(["elder"]), async (req, res) => {
    try {
        const state = await withRequestContext("read demo state", () => buildDemoProjection(), demoIdentity(req, "read demo state"));
        res.set("Cache-Control", "no-store").json(state);
    } catch {
        res.status(500).json({ error: "demo_state_unavailable", message: "Trạng thái kỹ thuật chưa sẵn sàng." });
    }
});

app.post("/api/demo/voice/transcribe", requireAuth(["elder"]), upload.single("audio"), async (req, res) => {
    if (!req.file) {
        res.status(400).json({ error: "audio_required", message: "Kề chưa nhận được đoạn ghi âm." });
        return;
    }
    if (!await allowDemoUsage(req, res, "tts")) return;
    try {
        const stt = await transcribeAudio(
            req.file.buffer,
            req.file.originalname || "speech.wav",
            sessionTokenFrom(req),
        );
        const rawTranscript = stt.text.trim();
        if (!rawTranscript) {
            res.status(422).json({ error: "speech_not_detected", message: "Kề chưa nghe rõ. Bác có thể thử lại hoặc nhập bằng chữ." });
            return;
        }
        const repair = repairTranscript(rawTranscript, await loadTranscriptRepairContext(householdId(req)));
        res.set("Cache-Control", "no-store").json({
            rawTranscript,
            repairedTranscript: repair.repairedTranscript,
            repair,
            audioQuality: { durationSec: stt.durationSec, rms: stt.rms },
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const consentRequired = /consent|403/i.test(message);
        console.error("Demo STT failed safely:", message || "unknown error");
        res.status(consentRequired ? 403 : 503).json({
            error: consentRequired ? "voice_consent_required" : "stt_unavailable",
            message: consentRequired
                ? "Kề cần bác đồng ý xử lý giọng nói trước khi mở microphone."
                : "Dịch vụ nhận dạng giọng nói chưa sẵn sàng. Bác vẫn có thể nhập bằng chữ.",
        });
    }
});

app.post("/api/demo/text-turn", requireAuth(["elder"]), async (req, res) => {
    const utterance = typeof req.body?.utterance === "string" ? req.body.utterance.trim() : "";
    if (!utterance || utterance.length > 1200) {
        res.status(400).json({ error: "invalid_utterance", message: "Nội dung phải có từ 1 đến 1.200 ký tự." });
        return;
    }
    try {
        const transcriptEvidence = await validateDemoTranscript(req, res, utterance);
        if (transcriptEvidence === false) return;
        if (!await allowDemoUsage(req, res, "conversation")) return;
        const identity = { ...demoIdentity(req, utterance), transcriptEvidence: transcriptEvidence ?? undefined };
        const turn = await withRequestContext(utterance, () => prepareConversationTurn(
            utterance,
            (input) => modelTaskTurnDecider(getModel())(input),
        ), identity);
        let task = turn.task;
        const executableTools = tools as unknown as Record<string, { execute?: (args: unknown, options?: unknown) => PromiseLike<unknown> }>;
        let intervention: DemoInterventionProjection | null = turn.intervention ? { ...turn.intervention, action: null } : null;

        if (turn.intervention?.kind === "emergency_handoff" && turn.allowedTools?.includes("prepareEmergencyCall")) {
            const execute = executableTools.prepareEmergencyCall?.execute;
            if (!execute) throw new Error("Emergency handoff tool is unavailable.");
            const result = await withRequestContext(utterance, async () => execute({}), identity);
            const resultRecord = result && typeof result === "object" && !Array.isArray(result) ? result as Record<string, unknown> : {};
            const action = sanitizeHandoffActions(resultRecord.actions, "elder")[0];
            if (action && resultRecord.callStarted === false) {
                intervention = { ...turn.intervention, action: { ...action, state: "handed_off", callStarted: false } };
            }
        }

        const demoToolName = turn.allowedTools?.find((name) => [
            "submitClinicSandboxRequest",
            "prepareNavigation",
            "prepareTrustedContactCall",
            "prepareLocationShare",
        ].includes(name));
        if (task?.status === "ready" && demoToolName) {
            const execute = executableTools[demoToolName]?.execute;
            if (!execute) throw new Error("The selected demo tool is unavailable.");
            const stepInput = task.steps[task.currentStep]?.input ?? {};
            const args = demoToolName === "submitClinicSandboxRequest" ? {
                taskId: task.taskId,
                appointmentDate: task.context.appointmentDate,
                appointmentTime: task.context.appointmentTime,
                destination: task.context.destination,
            } : stepInput;
            const result = await withRequestContext(utterance, async () => execute(args), identity);
            task = await withRequestContext(utterance, () => recordTaskToolResults(task!.taskId, [
                { toolName: demoToolName, result },
            ]), identity);
        }
        const state = await withRequestContext(utterance, () => buildDemoProjection(task?.taskId, intervention), identity);
        const response = turn.responseHint ?? task?.clarification ?? "Kề chưa xác định được bước tiếp theo.";
        res.set("Cache-Control", "no-store").json({ response, state });
    } catch (error) {
        console.error("Demo text turn failed safely:", error instanceof Error ? error.message : "unknown error");
        res.status(500).json({
            error: "agent_error",
            message: error instanceof Error && error.message.includes("timed out")
                ? "Yêu cầu đã hết thời gian chờ. Chưa có việc nào được xác nhận hoàn tất."
                : "Kề chưa xử lý được yêu cầu này. Chưa có việc nào được xác nhận hoàn tất.",
        });
    }
});

function expectedTaskVersion(req: express.Request): number | null {
    const raw = req.get("If-Match")?.replace(/^(?:W\/)?\"|\"$/g, "");
    if (!raw || !/^\d+$/.test(raw)) return null;
    return Number(raw);
}

async function requireCurrentDemoTask(req: express.Request, res: express.Response) {
    const task = await getTask(String(req.params.taskId));
    if (!task) {
        res.status(404).json({ error: "task_not_found" });
        return null;
    }
    const expected = expectedTaskVersion(req);
    if (expected === null) {
        res.status(428).json({ error: "task_version_required" });
        return null;
    }
    if (expected !== task.version) {
        res.status(409).json({ error: "stale_state", state: await buildDemoProjection(task.taskId) });
        return null;
    }
    return task;
}

app.post("/api/demo/tasks/:taskId/execute", requireAuth(["elder"]), async (req, res) => {
    if (!await allowDemoUsage(req, res, "write")) return;
    try {
        const identity = demoIdentity(req, "execute confirmed clinic sandbox request");
        const result = await withRequestContext(identity.userRequest, async () => {
            const task = await requireCurrentDemoTask(req, res);
            return task ? clinicSandboxAdapter.execute(task.taskId) : null;
        }, identity);
        if (!result) return;
        res.set("Cache-Control", "no-store").json({ result: result.result, state: await withRequestContext(identity.userRequest, () => buildDemoProjection(result.task.taskId), identity) });
    } catch {
        res.status(500).json({ error: "provider_error", message: "Phòng khám mô phỏng không thực hiện được yêu cầu." });
    }
});

app.post("/api/demo/tasks/:taskId/observe", requireAuth(["elder"]), async (req, res) => {
    if (!await allowDemoUsage(req, res, "write")) return;
    try {
        const identity = demoIdentity(req, "observe clinic sandbox request");
        const result = await withRequestContext(identity.userRequest, async () => {
            const task = await requireCurrentDemoTask(req, res);
            return task ? clinicSandboxAdapter.resume(task.taskId) : null;
        }, identity);
        if (!result) return;
        res.set("Cache-Control", "no-store").json({ result: result.result, state: await withRequestContext(identity.userRequest, () => buildDemoProjection(result.task.taskId), identity) });
    } catch {
        res.status(500).json({ error: "provider_observation_error", message: "Chưa đọc được bằng chứng từ phòng khám mô phỏng." });
    }
});

app.post("/api/demo/reset", requireAuth(["elder"]), async (req, res) => {
    if (!await allowDemoUsage(req, res, "write")) return;
    try {
        const identity = demoIdentity(req, "reset public demo");
        await withRequestContext(identity.userRequest, async () => {
            await clearPendingActions();
            const db = await getScopedDb();
            await Promise.all([
                db.collection("tasks").deleteMany({}),
                db.collection("action_log").deleteMany({}),
            ]);
        }, identity);
        res.status(204).end();
    } catch {
        res.status(500).json({ error: "reset_failed" });
    }
});

app.use("/api/config/medications", requireAuth(["caregiver"]), (_req, res) => {
    res.setHeader("Allow", "GET");
    res.status(405).json({
        error: "Medication configuration is read-only in this build. Changes require a qualified clinician or pharmacist.",
    });
});

app.post("/api/config/medications", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const body = req.body || {};
        const doc = {
            name: body.name ?? "",
            dosage: body.dosage ?? "",
            frequency: body.frequency ?? "",
            time_of_day: body.time_of_day ?? "",
            start_date: body.start_date ?? new Date().toISOString().split("T")[0],
            prescribing_doctor: body.prescribing_doctor ?? "",
            notes: body.notes ?? "",
            household_id: householdId(req),
        };
        const result = await db.collection("medications").insertOne(doc);
        res.status(201).json(toJson({ _id: result.insertedId, ...doc }));
    } catch (err: any) {
        console.error("Config medications POST:", err);
        res.status(500).json({ error: err.message });
    }
});

app.put("/api/config/medications/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid medication id" });
            return;
        }
        const body = req.body || {};
        const updates: any = {};
        if (body.name !== undefined) updates.name = body.name;
        if (body.dosage !== undefined) updates.dosage = body.dosage;
        if (body.frequency !== undefined) updates.frequency = body.frequency;
        if (body.time_of_day !== undefined) updates.time_of_day = body.time_of_day;
        if (body.start_date !== undefined) updates.start_date = body.start_date;
        if (body.prescribing_doctor !== undefined) updates.prescribing_doctor = body.prescribing_doctor;
        if (body.notes !== undefined) updates.notes = body.notes;
        const result = await db.collection("medications").updateOne(
            filter,
            { $set: updates }
        );
        if (result.matchedCount === 0) {
            res.status(404).json({ error: "Medication not found" });
            return;
        }
        const doc = await db.collection("medications").findOne(filter);
        res.json(toJson(doc));
    } catch (err: any) {
        console.error("Config medications PUT:", err);
        res.status(500).json({ error: err.message });
    }
});

app.delete("/api/config/medications/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid medication id" });
            return;
        }
        const result = await db.collection("medications").deleteOne(filter);
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Medication not found" });
            return;
        }
        res.json({ success: true });
    } catch (err: any) {
        console.error("Config medications DELETE:", err);
        res.status(500).json({ error: err.message });
    }
});

app.get("/api/config/emergency-contacts", async (req, res) => {
    try {
        const db = await getDb();
        const list = await db.collection("emergency_contacts").find(scopedFilter(req)).toArray();
        res.json(list.map(toJson));
    } catch (err: any) {
        console.error("Config emergency-contacts GET:", err);
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/config/emergency-contacts", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const body = req.body || {};
        const doc = {
            name: body.name ?? "",
            phone: body.phone ?? "",
            email: body.email ?? "",
            relation: body.relation ?? "",
            is_primary: !!body.is_primary,
            household_id: householdId(req),
        };
        const result = await db.collection("emergency_contacts").insertOne(doc);
        res.status(201).json(toJson({ _id: result.insertedId, ...doc }));
    } catch (err: any) {
        console.error("Config emergency-contacts POST:", err);
        res.status(500).json({ error: err.message });
    }
});

app.put("/api/config/emergency-contacts/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid contact id" });
            return;
        }
        const body = req.body || {};
        const updates: any = {};
        if (body.name !== undefined) updates.name = body.name;
        if (body.phone !== undefined) updates.phone = body.phone;
        if (body.email !== undefined) updates.email = body.email;
        if (body.relation !== undefined) updates.relation = body.relation;
        if (body.is_primary !== undefined) updates.is_primary = !!body.is_primary;
        const result = await db.collection("emergency_contacts").updateOne(
            filter,
            { $set: updates }
        );
        if (result.matchedCount === 0) {
            res.status(404).json({ error: "Contact not found" });
            return;
        }
        const doc = await db.collection("emergency_contacts").findOne(filter);
        res.json(toJson(doc));
    } catch (err: any) {
        console.error("Config emergency-contacts PUT:", err);
        res.status(500).json({ error: err.message });
    }
});

app.delete("/api/config/emergency-contacts/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid contact id" });
            return;
        }
        const result = await db.collection("emergency_contacts").deleteOne(filter);
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Contact not found" });
            return;
        }
        res.json({ success: true });
    } catch (err: any) {
        console.error("Config emergency-contacts DELETE:", err);
        res.status(500).json({ error: err.message });
    }
});

app.get("/api/config/bill-reminders", async (req, res) => {
    try {
        const db = await getDb();
        const list = await db.collection("bill_reminders").find(scopedFilter(req)).sort({ due_date: 1 }).toArray();
        res.json(list.map(toJson));
    } catch (err: any) {
        console.error("Config bill-reminders GET:", err);
        res.status(500).json({ error: err.message });
    }
});

app.post("/api/config/bill-reminders", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const body = req.body || {};
        const doc = {
            name: body.name ?? "",
            due_date: body.due_date ?? "",
            amount: typeof body.amount === "number" ? body.amount : parseFloat(body.amount) || 0,
            paid: !!body.paid,
            recurrence: body.recurrence ?? "monthly",
            household_id: householdId(req),
        };
        const result = await db.collection("bill_reminders").insertOne(doc);
        res.status(201).json(toJson({ _id: result.insertedId, ...doc }));
    } catch (err: any) {
        console.error("Config bill-reminders POST:", err);
        res.status(500).json({ error: err.message });
    }
});

app.put("/api/config/bill-reminders/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid bill id" });
            return;
        }
        const body = req.body || {};
        const updates: any = {};
        if (body.name !== undefined) updates.name = body.name;
        if (body.due_date !== undefined) updates.due_date = body.due_date;
        if (body.amount !== undefined) updates.amount = typeof body.amount === "number" ? body.amount : parseFloat(body.amount) || 0;
        if (body.paid !== undefined) updates.paid = !!body.paid;
        if (body.recurrence !== undefined) updates.recurrence = body.recurrence;
        const result = await db.collection("bill_reminders").updateOne(
            filter,
            { $set: updates }
        );
        if (result.matchedCount === 0) {
            res.status(404).json({ error: "Bill not found" });
            return;
        }
        const doc = await db.collection("bill_reminders").findOne(filter);
        res.json(toJson(doc));
    } catch (err: any) {
        console.error("Config bill-reminders PUT:", err);
        res.status(500).json({ error: err.message });
    }
});

app.delete("/api/config/bill-reminders/:id", requireAuth(["caregiver"]), async (req, res) => {
    try {
        const db = await getDb();
        const id = String(req.params.id);
        const baseFilter = byId(id);
        const filter = baseFilter && scopedFilter(req, baseFilter);
        if (!filter) {
            res.status(400).json({ error: "Invalid bill id" });
            return;
        }
        const result = await db.collection("bill_reminders").deleteOne(filter);
        if (result.deletedCount === 0) {
            res.status(404).json({ error: "Bill not found" });
            return;
        }
        res.json({ success: true });
    } catch (err: any) {
        console.error("Config bill-reminders DELETE:", err);
        res.status(500).json({ error: err.message });
    }
});

/* ------------------------------------------------------------------ */
/*  Cards from tool results — for mobile UI (ride options, meds, etc.) */
/* ------------------------------------------------------------------ */

type CardItem = { id?: string; title: string; subtitle?: string; [k: string]: unknown };
type ResponseCard = {
    type: string;
    title: string;
    items?: CardItem[];
    data?: Record<string, unknown>;
    /** Tappable ways to proceed — open the app, call the hotline. */
    actions?: PartnerAction[];
    /** Action state from the safety gate. The client renders pending states as pending. */
    state?: ActionState;
};

/** States where the action has NOT taken place. The UI must not imply otherwise. */
const PENDING_STATES = new Set<string>([
    "pending_elder",
    "pending_caregiver",
    "declined",
    "failed",
]);

const RIDE_HANDOFF_TOOLS = new Set(["getVietnamRidePrices", "getLastVietnamRideLookup", "requestRide"]);

/**
 * Referral ids are attached at the server edge that renders ride buttons. A
 * failure to record analytics must never remove or degrade a usable partner
 * action, so the normal generic action shape remains the fallback.
 */
async function attachRideReferralActions(
    toolName: string,
    actions: PartnerAction[],
    context: { householdId: string; audience: "elder" | "caregiver" } | undefined,
): Promise<PartnerAction[]> {
    if (!context || !RIDE_HANDOFF_TOOLS.has(toolName)) return actions;
    try {
        const db = await getDb();
        return await Promise.all(actions.map(async (action) => ({
            ...action,
            referral: await createRideReferralIntent(db, {
                householdId: context.householdId,
                audience: context.audience,
                partnerId: action.provider,
            }),
        })));
    } catch (err) {
        console.error("Ride referral intent:", err);
        return actions;
    }
}

/**
 * Historical audit rows may contain fields from versions that retained request
 * text or parsed arguments. Never serialize a database record wholesale: this
 * allowlist is the caregiver audit contract, independent of the stored shape.
 */
function caregiverActionLogProjection(entry: unknown): Record<string, unknown> | null {
    const record = toJson(entry) as Record<string, unknown>;
    if (typeof record.actionId !== "string" || typeof record.toolName !== "string" || typeof record.state !== "string") return null;

    const risk = record.risk === "low" || record.risk === "medium" || record.risk === "high" ? record.risk : "high";
    const confirmedBy = record.confirmedBy === "elder" || record.confirmedBy === "caregiver" || record.confirmedBy === "system"
        ? record.confirmedBy
        : null;
    const projected: Record<string, unknown> = {
        actionId: record.actionId,
        toolName: record.toolName,
        risk,
        state: record.state,
        confirmedBy,
        demoMode: record.demoMode === true,
        createdAt: typeof record.createdAt === "string" ? record.createdAt : "",
    };
    if (typeof record.resolvedAt === "string") projected.resolvedAt = record.resolvedAt;

    // The feed can restore only a vetted phone/app handoff. Arbitrary tool
    // results — including values in legacy rows — never leave the server.
    if (record.result && typeof record.result === "object" && !Array.isArray(record.result)) {
        const actions = sanitizeHandoffActions((record.result as Record<string, unknown>).actions, "caregiver");
        if (actions.length) projected.result = { actions };
    }
    return projected;
}

async function buildCardsFromToolResults(
    steps: Array<{ toolResults: Array<{ toolName: string; result: unknown }> }>,
    referralContext?: { householdId: string; audience: "elder" | "caregiver" },
): Promise<ResponseCard[]> {
    const cards: ResponseCard[] = [];
    for (const step of steps) {
        for (const tr of step.toolResults || []) {
            let name = tr.toolName;
            let result = tr.result as Record<string, unknown> | unknown[] | null | undefined;
            if (!result || typeof result !== "object") continue;

            // confirmAction wraps the tool it ran: { state, actionId, toolName,
            // result }. Unwrap it, or a confirmed action renders no card at all
            // and the elder who just said yes is left with nothing to press.
            // In demo mode there is no inner result — correct, nothing ran.
            if (name === "confirmAction" && !Array.isArray(result) && typeof result.toolName === "string") {
                const inner = result.result;
                if (!inner || typeof inner !== "object") continue;
                name = result.toolName;
                result = inner as Record<string, unknown> | unknown[];
            }

            // Generic first pass: anything the safety gate marked as not-yet-done
            // becomes a pending card, whatever the tool. Handling this here rather
            // than in each tool's branch below means a new tool cannot forget it.
            if (!Array.isArray(result) && typeof result.state === "string" && PENDING_STATES.has(result.state)) {
                cards.push({
                    type: name,
                    title: name,
                    state: result.state as ActionState,
                    data: {
                        actionId: result.actionId,
                        proposed: result.proposed,
                        notice: result.notice,
                        ...(result.error ? { error: result.error } : {}),
                    },
                });
                continue;
            }

            // Second generic pass: any tool result carrying `actions` becomes a
            // card with tappable buttons. Keyed on the SHAPE of the result, not
            // on the tool's name — naming each tool here is what left the ride
            // card wired to a toolset that is disabled by default, so that a
            // real lookup rendered as prose with nothing to tap. A new partner
            // service (pharmacy, groceries) gets its buttons for free.
            if (!Array.isArray(result) && Array.isArray(result.actions)) {
                const r = result as {
                    pickup?: string;
                    destination?: string;
                    actions: PartnerAction[];
                    options?: Array<{ name: string; priceDisplay?: string | null; etaMinutes?: number | null; seats?: number | null }>;
                };
                const items = (r.options ?? []).map((o, i) => ({
                    id: String(i),
                    title: o.name,
                    subtitle: [o.priceDisplay, o.etaMinutes ? `${o.etaMinutes} phút` : null, o.seats ? `${o.seats} chỗ` : null]
                        .filter(Boolean)
                        .join(" · "),
                }));
                cards.push({
                    type: name,
                    title: name,
                    data: { pickup: r.pickup, destination: r.destination },
                    actions: await attachRideReferralActions(name, r.actions, referralContext),
                    ...(items.length && { items }),
                });
                continue;
            }
            if (name === "getMedications" && Array.isArray(result)) {
                const items: CardItem[] = result.map((value: unknown, i: number) => {
                    const m = value as Record<string, unknown>;
                    return { id: String(i), title: String(m.name ?? "Medication"), subtitle: [m.dosage, m.frequency, m.time_of_day].filter(Boolean).join(" · "), ...m };
                });
                cards.push({ type: "medications", title: "Medication schedule", items });
                continue;
            }
            if (name === "getEmergencyContacts" && Array.isArray(result)) {
                const items: CardItem[] = result.map((value: unknown, i: number) => {
                    const c = value as Record<string, unknown>;
                    return { id: String(i), title: String(c.name ?? "Contact"), subtitle: [c.relation, c.phone].filter(Boolean).join(" · "), ...c };
                });
                cards.push({ type: "contacts", title: "Emergency contacts", items });
                continue;
            }
            if (name === "getBillReminders" && Array.isArray(result)) {
                const items: CardItem[] = result.map((value: unknown, i: number) => {
                    const b = value as Record<string, unknown>;
                    return { id: String(i), title: String(b.name ?? "Bill"), subtitle: b.due_date ? `Due ${b.due_date} · $${Number(b.amount ?? 0).toFixed(2)}` : undefined, ...b };
                });
                cards.push({ type: "bills", title: "Bill reminders", items });
                continue;
            }
            // Weather
            if (name === "getWeather" && result && !Array.isArray(result) && "location" in result && !("error" in result)) {
                const r = result as {
                    location: string;
                    current?: { temperature?: string; condition?: string; wind_speed?: string; humidity?: string };
                    forecast?: Array<{ date: string; high?: string; low?: string; condition?: string; rain_chance?: string }>;
                };
                const items: CardItem[] = [];
                if (r.current) {
                    items.push({
                        id: "current",
                        title: r.current.condition ?? "Current",
                        subtitle: [r.current.temperature, r.current.humidity, r.current.wind_speed].filter(Boolean).join(" · "),
                    });
                }
                if (r.forecast?.length) {
                    r.forecast.forEach((d, i) => {
                        items.push({
                            id: `day-${i}`,
                            title: d.date,
                            subtitle: [d.high, d.low, d.condition, d.rain_chance].filter(Boolean).join(" · "),
                        });
                    });
                }
                cards.push({
                    type: "weather",
                    title: "Weather",
                    data: { location: r.location },
                    ...(items.length && { items }),
                });
                continue;
            }
            // Meeting / appointment tools
            if (name === "getEventTypes" && result && !Array.isArray(result) && "eventTypes" in result) {
                const r = result as { eventTypes?: Array<{ id?: string; title?: string; lengthInMinutes?: number; description?: string }> };
                const list = r.eventTypes ?? [];
                const items: CardItem[] = list.map((et, i) => ({
                    id: String(et.id ?? i),
                    title: String(et.title ?? `${et.lengthInMinutes ?? "?"} min`),
                    subtitle: et.description ?? (et.lengthInMinutes ? `${et.lengthInMinutes} min` : undefined),
                }));
                if (items.length) cards.push({ type: "meeting_types", title: "Meeting types", items });
                continue;
            }
            if (name === "getAvailableSlots" && result && !Array.isArray(result) && "availableSlots" in result) {
                const r = result as {
                    durationMinutes?: number;
                    availableSlots?: Array<{ date: string; slots: Array<{ localTime: string; utc: string }> }>;
                };
                const slots = r.availableSlots ?? [];
                const items: CardItem[] = slots.flatMap((day) =>
                    day.slots.slice(0, 6).map((s, i) => ({
                        id: `${day.date}-${i}`,
                        title: day.date,
                        subtitle: s.localTime,
                        utc: s.utc,
                    })),
                );
                if (items.length)
                    cards.push({
                        type: "meeting_slots",
                        title: `Available ${r.durationMinutes ?? ""} min slots`.trim(),
                        data: { durationMinutes: r.durationMinutes },
                        items,
                    });
                continue;
            }
            // A clinic request must never become a "booked" card merely because
            // a tool returned success. Only an externally supplied provider
            // confirmation id can cross that semantic boundary.
            if (
                name === "bookAppointment"
                && result
                && !Array.isArray(result)
                && result.booked === true
                && typeof result.providerConfirmationId === "string"
                && result.providerConfirmationId.trim()
            ) {
                const r = result as {
                    localTime?: string;
                    meetingUrl?: string | null;
                    message?: string;
                    providerConfirmationId: string;
                };
                cards.push({
                    type: "meeting_booked",
                    title: "Appointment confirmed by provider",
                    data: {
                        localTime: r.localTime,
                        meetingUrl: r.meetingUrl,
                        message: r.message,
                        providerConfirmationId: r.providerConfirmationId,
                    },
                });
                continue;
            }
            if (name === "getUpcomingAppointments" && result && !Array.isArray(result) && "bookings" in result) {
                const r = result as { bookings?: Array<{ title?: string; localStart?: string; location?: string }> };
                const list = r.bookings ?? [];
                const items: CardItem[] = list.map((b, i) => ({
                    id: String(i),
                    title: String(b.title ?? "Appointment"),
                    subtitle: [b.localStart, b.location].filter(Boolean).join(" · "),
                }));
                if (items.length) cards.push({ type: "meetings", title: "Upcoming appointments", items });
                continue;
            }
        }
    }
    return cards;
}

/* ------------------------------------------------------------------ */
/*  Voice chat — the main endpoint for the elder experience            */
/*  Accepts audio file + conversation history                          */
/*  Returns transcript, AI response text, TTS audio, and optional cards*/
/* ------------------------------------------------------------------ */

app.post("/api/voice-chat", upload.single("audio"), async (req, res) => {
    try {
        let systemPrompt = await getSystemPrompt(householdId(req));

        // Parse conversation history from the request
        let messages: any[] = [];
        if (req.body.messages) {
            try {
                messages = typeof req.body.messages === "string" ? JSON.parse(req.body.messages) : req.body.messages;
            } catch {
                /* start fresh */
            }
        }

        // The elder's speech-speed preference travels with each request.
        const speed: SpeechSpeed = ["slow", "normal", "fast"].includes(req.body.speed) ? req.body.speed : "normal";

        // Step 1: Transcribe with gipformer (local, Vietnamese), then run the
        // auditable repair layer before the model can see the utterance.
        let rawTranscript = "";
        let transcript = "";
        let repair: TranscriptRepairResult = {
            rawTranscript: "",
            repairedTranscript: "",
            status: "unchanged",
            candidates: [],
        };
        let audioQuality: { durationSec: number; rms: number } | null = null;
        const confirmedRepair = req.body.repairConfirmed === "true";
        const household = householdId(req);
        const repairContext = await loadTranscriptRepairContext(household);

        if (confirmedRepair && req.body.text && req.body.rawTranscript) {
            rawTranscript = String(req.body.rawTranscript);
            repair = repairTranscript(rawTranscript, repairContext);
            const confirmedText = String(req.body.text).trim();
            const knownCandidate = repair.candidates.some((candidate) => candidate.correctedText === confirmedText);
            if (!knownCandidate) {
                res.status(400).json({ error: "The confirmed transcript does not match a server-generated candidate." });
                return;
            }
            transcript = confirmedText;
            audioQuality = req.body.audioDurationSec && req.body.audioRms
                ? { durationSec: Number(req.body.audioDurationSec), rms: Number(req.body.audioRms) }
                : null;
        } else if (req.file) {
            console.log(`  [STT] Transcribing audio (${req.file.size} bytes)...`);
            const stt = await transcribeAudio(req.file.buffer, req.file.originalname ?? "audio.m4a", sessionTokenFrom(req));
            rawTranscript = stt.text;
            repair = repairTranscript(rawTranscript, repairContext);
            transcript = repair.repairedTranscript;
            audioQuality = { durationSec: stt.durationSec, rms: stt.rms };
            console.log(`  [STT] completed (${stt.durationSec}s, rms ${stt.rms})`);
        } else if (req.body.text) {
            // Fallback: accept text directly
            rawTranscript = String(req.body.text);
            transcript = rawTranscript;
            repair = {
                rawTranscript,
                repairedTranscript: rawTranscript,
                status: "unchanged",
                candidates: [],
            };
        } else {
            res.status(400).json({ error: "No audio file or text provided" });
            return;
        }

        if (!transcript.trim()) {
            // The client renders the localized "I didn't hear that" prompt from
            // this code — the server does not own elder-facing wording.
            res.json({
                transcript: "",
                rawTranscript,
                repairedTranscript: transcript,
                repair,
                response: "",
                reason: "did_not_hear",
                audioBase64: null,
                audioFormat: null,
                cards: [],
                audioQuality,
            });
            return;
        }

        if (repair.status === "confirmation_required" && !confirmedRepair) {
            const candidate = repair.candidates[0]?.correctedText ?? transcript;
            const clarification = `Kề nghe là: ${candidate}. Đúng không ạ? Nếu chưa đúng, bà hãy bấm nói lại nhé.`;
            let audioBase64: string | null = null;
            try {
                audioBase64 = (await textToSpeech(clarification, speed, sessionTokenFrom(req))).toString("base64");
            } catch {
                console.error("  [TTS] clarification failed; returning text only");
            }
            res.json({
                transcript: rawTranscript,
                rawTranscript,
                repairedTranscript: transcript,
                repair,
                response: clarification,
                audioBase64,
                audioFormat: audioBase64 ? "wav" : null,
                cards: [],
                reason: "transcript_confirmation_required",
                audioQuality,
            });
            return;
        }

        // Step 2: Add user message and run AI agent.
        // Wrapped in the request context so every tool call the model makes is
        // recorded in the action log against what the elder actually said.
        messages.push({ role: "user", content: transcript });

        const requestIdentity = {
            householdId: household,
            role: req.keSession!.role,
            transcriptEvidence: {
                rawTranscript,
                effectiveTranscript: transcript,
                protectedSpanChanges: repair.candidates[0]?.protectedSpanChanges ?? [],
                explicitlyConfirmed: confirmedRepair || repair.status !== "confirmation_required",
            },
        };
        const taskTurn = req.keSession!.role === "elder"
            ? await withRequestContext(transcript, () => prepareConversationTurn(
                transcript,
                modelTaskTurnDecider(getModel()),
            ), requestIdentity)
            : null;
        if (taskTurn) systemPrompt += taskTurn.taskPrompt;
        const taskEngaged = taskTurn !== null && taskTurn.decision.kind !== "ignore";
        const turnTools = toolsForTaskTurn(tools, taskTurn);

        console.log(`  [AI] Generating response...`);
        let aiResponse: string;
        let steps: Array<{ toolResults: Array<{ toolName: string; result: unknown }> }>;
        try {
            const result = await withRequestContext(transcript, async () => {
                const generated = await generateText({
                    model: getModel(),
                    abortSignal: modelAbortSignal(),
                    system: systemPrompt,
                    messages,
                    tools: turnTools,
                    maxSteps: MAX_AGENT_STEPS_PER_TURN,
                });
                if (taskEngaged && taskTurn?.task) {
                    const taskResults = (await generated.steps).flatMap((step) => step.toolResults ?? []);
                    await recordTaskToolResults(taskTurn.task.taskId, taskResults);
                }
                return generated;
            }, requestIdentity);
            aiResponse = result.text;
            steps = await result.steps as Array<{ toolResults: Array<{ toolName: string; result: unknown }> }>;
        } catch {
            const fallbackTools = taskTurn?.allowedTools ?? [];
            if (!taskTurn?.responseHint || fallbackTools.length > 1) throw new Error("Model generation failed.");

            console.error("  [AI] unavailable; using deterministic task response");
            aiResponse = taskTurn.responseHint;
            steps = [];
            const toolName = fallbackTools[0];
            if (toolName) {
                const selected = (turnTools as Record<string, unknown>)[toolName] as {
                    execute?: (args: Record<string, unknown>, options?: unknown) => Promise<unknown>;
                } | undefined;
                if (!selected?.execute) throw new Error("Deterministic task tool unavailable.");
                const toolResult = await withRequestContext(
                    transcript,
                    () => selected.execute!(taskTurn.decision.nextStep?.input ?? {}, undefined),
                    requestIdentity,
                );
                steps = [{ toolResults: [{ toolName, result: toolResult }] }];
                if (taskEngaged && taskTurn.task) {
                    await recordTaskToolResults(taskTurn.task.taskId, steps[0].toolResults);
                }
            }
        }
        console.log(`  [AI] response generated (${aiResponse.length} characters)`);

        const cards = await buildCardsFromToolResults(steps, {
            householdId: household,
            audience: req.keSession!.role,
        });

        // Step 3: Speak the reply.
        // A TTS failure must not lose the answer — the app still shows the text.
        let audioBase64: string | null = null;
        if (aiResponse) {
            try {
                const audioBuffer = await textToSpeech(aiResponse, speed, sessionTokenFrom(req));
                audioBase64 = audioBuffer.toString("base64");
                console.log(`  [TTS] Audio: ${audioBuffer.length} bytes (${speed})`);
            } catch {
                console.error("  [TTS] failed; returning text only");
            }
        }

        res.json({
            transcript,
            rawTranscript,
            repairedTranscript: transcript,
            repair,
            response: aiResponse,
            audioBase64,
            audioFormat: audioBase64 ? "wav" : null,
            cards,
            audioQuality,
        });
    } catch {
        console.error("Voice chat failed");
        res.status(500).json({ error: "Voice chat failed." });
    }
});

/* ------------------------------------------------------------------ */
/*  Standalone TTS endpoint                                            */
/* ------------------------------------------------------------------ */

app.post("/api/tts", async (req, res) => {
    try {
        const { text, speed } = req.body;
        if (!text) {
            res.status(400).json({ error: "text is required" });
            return;
        }

        const audioBuffer = await textToSpeech(text, ["slow", "normal", "fast"].includes(speed) ? speed : "normal", sessionTokenFrom(req));
        res.set("Content-Type", "audio/wav");
        res.send(audioBuffer);
    } catch {
        console.error("TTS request failed");
        res.status(500).json({ error: "Text-to-speech failed." });
    }
});

/* ------------------------------------------------------------------ */
/*  Streaming chat endpoint (for web / useChat)                        */
/* ------------------------------------------------------------------ */

app.post("/api/chat", async (req, res) => {
    try {
        const { messages } = req.body;

        if (!messages || !Array.isArray(messages)) {
            res.status(400).json({ error: "messages array is required" });
            return;
        }

        let systemPrompt = await getSystemPrompt(householdId(req));
        const utterance = latestUserUtterance(messages);
        const identity = { householdId: householdId(req), role: req.keSession!.role };
        const taskTurn = utterance && req.keSession!.role === "elder"
            ? await withRequestContext(utterance, () => prepareConversationTurn(
                utterance,
                modelTaskTurnDecider(getModel()),
            ), identity)
            : null;
        if (taskTurn) systemPrompt += taskTurn.taskPrompt;
        const taskEngaged = taskTurn !== null && taskTurn.decision.kind !== "ignore";
        const turnTools = toolsForTaskTurn(tools, taskTurn);

        const result = await withRequestContext(utterance ?? "stream chat", async () => streamText({
            model: getModel(), system: systemPrompt, messages, tools: turnTools, maxSteps: MAX_AGENT_STEPS_PER_TURN,
            abortSignal: modelAbortSignal(),
            onError: () => { console.error("Chat stream failed"); },
            onFinish: async ({ steps }) => {
                if (!taskEngaged || !taskTurn?.task) return;
                await withRequestContext(utterance ?? "stream chat", () => recordTaskToolResults(
                    taskTurn.task!.taskId,
                    steps.flatMap((step) => step.toolResults ?? []),
                ), identity);
            },
        }), identity);

        result.pipeDataStreamToResponse(res);
    } catch {
        console.error("Chat request failed");
        res.status(500).json({ error: "Chat request failed." });
    }
});

/* ------------------------------------------------------------------ */
/*  Non-streaming chat endpoint                                        */
/* ------------------------------------------------------------------ */

app.post("/api/generate", async (req, res) => {
    try {
        const { messages } = req.body;

        if (!messages || !Array.isArray(messages)) {
            res.status(400).json({ error: "messages array is required" });
            return;
        }

        let systemPrompt = await getSystemPrompt(householdId(req));
        const utterance = latestUserUtterance(messages);
        const identity = { householdId: householdId(req), role: req.keSession!.role };
        const taskTurn = utterance && req.keSession!.role === "elder"
            ? await withRequestContext(utterance, () => prepareConversationTurn(
                utterance,
                modelTaskTurnDecider(getModel()),
            ), identity)
            : null;
        if (taskTurn) systemPrompt += taskTurn.taskPrompt;
        const taskEngaged = taskTurn !== null && taskTurn.decision.kind !== "ignore";
        const turnTools = toolsForTaskTurn(tools, taskTurn);

        const generated = await withRequestContext(utterance ?? "generate chat", () => generateText({
            model: getModel(), system: systemPrompt, messages, tools: turnTools, maxSteps: MAX_AGENT_STEPS_PER_TURN,
            abortSignal: modelAbortSignal(),
        }), identity);
        if (taskEngaged && taskTurn?.task) {
            await withRequestContext(utterance ?? "generate chat", () => recordTaskToolResults(
                taskTurn.task!.taskId,
                generated.steps.flatMap((step) => step.toolResults ?? []),
            ), identity);
        }
        const { text, toolResults } = generated;

        res.json({
            response: text,
            toolResults,
        });
    } catch {
        console.error("Generate request failed");
        res.status(500).json({ error: "Generate request failed." });
    }
});

/* ------------------------------------------------------------------ */
/*  Start server                                                       */
/* ------------------------------------------------------------------ */

const PORT = parseInt(process.env.PORT ?? "3001", 10);

if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n  Elder Care Agent API running on http://localhost:${PORT}`);
    console.log(`  Endpoints:`);
    console.log(`    GET  /api/health     — health check`);
    console.log(`    GET/PUT /api/config/profile`);
    console.log(`    GET  /api/config/medications — read-only medication list`);
    console.log(`    GET/POST/PUT/DELETE /api/config/emergency-contacts`);
    console.log(`    GET/POST/PUT/DELETE /api/config/bill-reminders`);
    console.log(`    POST /api/voice-chat — voice conversation (audio in, audio+text out)`);
    console.log(`    POST /api/tts        — text to speech`);
    console.log(`    POST /api/chat       — streaming text chat`);
    console.log(`    POST /api/generate   — non-streaming text chat`);
    if (process.env.TOOLS_SERVERLESS_URL) {
        console.log(`    (tools run remotely at ${process.env.TOOLS_SERVERLESS_URL})`);
    }
    console.log("");
});
}

export default app;
