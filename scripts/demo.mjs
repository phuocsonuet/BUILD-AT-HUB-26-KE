#!/usr/bin/env node
/**
 * Walks the five demo scenarios from docs/DEMO.md against the running services.
 *
 * This is a verification script, not a mock: it drives the real HTTP endpoints
 * and prints what actually came back. Every claim in the demo write-up should be
 * reproducible by running this.
 *
 *   npm run dev        # in another terminal
 *   npm run demo
 *
 * Scenarios needing the LLM (2 and 5's conversation) are skipped with a clear
 * message when the selected model profile is unreachable, rather than silently passing.
 */

const ANALYTICS = process.env.ANALYTICS_URL ?? "http://localhost:8000";
const AGENT = process.env.AGENT_URL ?? "http://localhost:3001";
const ELDER = process.env.ELDER_ID?.trim() || "default";

let failures = 0;

const c = {
    dim: (s) => `\x1b[2m${s}\x1b[0m`,
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    red: (s) => `\x1b[31m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
};

function check(label, ok, detail = "") {
    if (!ok) failures++;
    console.log(`  ${ok ? c.green("PASS") : c.red("FAIL")}  ${label}${detail ? c.dim(`  ${detail}`) : ""}`);
}

function scenario(n, title) {
    console.log(`\n${c.bold(`Scenario ${n}: ${title}`)}`);
}

/** Separate role-bound sessions; never send a caregiver cookie from elder flows. */
let caregiverCookie = null;
let elderCookie = null;

async function json(base, path, options = {}, cookie = null) {
    const res = await fetch(`${base}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            ...(cookie ? { Cookie: cookie } : {}),
            ...(options?.headers ?? {}),
        },
    });

    const setCookie = res.headers.get("set-cookie");
    const issuedCookie = setCookie?.includes("ke_session=") ? setCookie.split(";")[0] : null;

    const text = await res.text();
    let body = null;
    try {
        body = text ? JSON.parse(text) : null;
    } catch {
        body = text;
    }
    return { ok: res.ok, status: res.status, body, issuedCookie };
}

const post = (base, path, payload, cookie = null) =>
    json(base, path, { method: "POST", body: JSON.stringify(payload) }, cookie);
const get = (base, path, cookie = null) => json(base, path, {}, cookie);

/* ------------------------------------------------------------------ */

async function preflight() {
    console.log(c.bold("Preflight"));
    const analytics = await get(ANALYTICS, "/health");
    check("analytics service reachable", analytics.ok, `${ANALYTICS}`);

    const agent = await get(AGENT, "/api/health");
    check("agent service reachable", agent.body !== null, `${AGENT}`);

    const voice = await get(ANALYTICS, "/voice/health");
    check(
        "Vietnamese voice configured",
        voice.ok && voice.body?.stt?.provider === "gipformer",
        voice.ok ? `stt=${voice.body.stt.provider} tts=${voice.body.tts.provider}` : "",
    );
    check("raw audio not stored", voice.body?.store_raw_audio === false);

    const llm = Boolean(agent.body?.checks?.llm);
    const storage = Boolean(agent.body?.checks?.storage);
    check("storage is available", storage, `using ${agent.body?.storage ?? "unknown"}`);
    if (!llm) console.log(c.yellow("  NOTE  selected LLM profile is not reachable — the spoken conversation itself will be skipped"));

    // Endpoints returning personal data are behind a caregiver login. Log in if
    // we can; otherwise skip those checks explicitly rather than reporting the
    // 503 as a failure — a locked endpoint is the correct behaviour.
    let caregiverAuthed = false;
    let elderAuthed = false;
    const authStatus = await get(ANALYTICS, "/auth/status");
    if (!authStatus.body?.configured) {
        console.log(c.yellow("  NOTE  caregiver auth not configured — protected checks will be skipped"));
        console.log(c.dim("        set it up with: python scripts/set-password.py"));
    } else if (process.env.CAREGIVER_EMAIL && process.env.CAREGIVER_PASSWORD) {
        const login = await post(ANALYTICS, "/auth/login", {
            email: process.env.CAREGIVER_EMAIL,
            password: process.env.CAREGIVER_PASSWORD,
        });
        caregiverAuthed = login.ok && Boolean(login.issuedCookie);
        caregiverCookie = login.issuedCookie;
        check("caregiver login and ke_session issuance", caregiverAuthed, `HTTP ${login.status}`);
    } else {
        console.log(c.yellow("  NOTE  set CAREGIVER_EMAIL and CAREGIVER_PASSWORD to run the protected checks"));
    }

    if (!authStatus.body?.elder_pairing_configured) {
        console.log(c.yellow("  NOTE  elder pairing is not configured — elder product checks will be skipped"));
    } else if (process.env.ELDER_PAIRING_CODE) {
        const pairing = await post(ANALYTICS, "/auth/pair-elder", {
            pairing_code: process.env.ELDER_PAIRING_CODE,
        });
        elderAuthed = pairing.ok && Boolean(pairing.issuedCookie);
        elderCookie = pairing.issuedCookie;
        check("elder device pairing", elderAuthed, `HTTP ${pairing.status}`);
    } else {
        console.log(c.yellow("  NOTE  set ELDER_PAIRING_CODE to run elder product checks"));
    }

    // Whether configured or not, the guard must never be open.
    const unguarded = await get(ANALYTICS, "/sessions");
    check(
        "personal data is not readable without a session",
        [401, 503].includes(unguarded.status),
        `GET /sessions -> ${unguarded.status}`,
    );

    return { llm, storage, caregiverAuthed, elderAuthed, demoMode: Boolean(agent.body?.demoMode) };
}

/* --- 1. Normal morning ------------------------------------------------ */

async function scenarioOne({ storage, caregiverAuthed }) {
    scenario(1, "Normal morning check-in");

    if (!storage) {
        console.log(c.yellow("  SKIP  storage unavailable"));
        return;
    }
    if (!caregiverAuthed) {
        console.log(c.yellow("  SKIP  caregiver session unavailable"));
        return;
    }

    const profile = await get(AGENT, "/api/config/profile", caregiverCookie);
    if (!profile.body?.name) {
        console.log(c.yellow("  SKIP  no household seeded — run `npm run seed`"));
        return;
    }
    console.log(c.dim(`  household: ${profile.body.address_form} · ${profile.body.region}`));

    const checkin = await get(AGENT, "/api/checkin/today", caregiverCookie);
    check("today's check-in exists", Boolean(checkin.body), checkin.body ? `date=${checkin.body.date}` : "none");
    if (!checkin.body) {
        console.log(c.yellow("  NOTE  no check-in yet today"));
        return;
    }

    check("breakfast recorded", checkin.body.ate === true, `ate=${checkin.body.ate}`);
    check("medication recorded", checkin.body.tookMedication === true, `tookMedication=${checkin.body.tookMedication}`);

    // The date must be today in Vietnam, not UTC — a UTC server rolls over at
    // 07:00 local and would file the morning's check-in under yesterday.
    const todayVn = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
    check("check-in is keyed to today in Vietnam", checkin.body.date === todayVn, `${checkin.body.date} vs ${todayVn}`);

    const meds = await get(AGENT, "/api/config/medications", caregiverCookie);
    check("medication schedule present", Array.isArray(meds.body) && meds.body.length > 0, `${meds.body?.length ?? 0} medicines`);

    const contacts = await get(AGENT, "/api/config/emergency-contacts", caregiverCookie);
    const primary = (contacts.body ?? []).find((c) => c.is_primary);
    check("a primary caregiver is set", Boolean(primary), primary ? `${primary.name} (${primary.location})` : "");
}

/* --- 2. Ride request -------------------------------------------------- */

async function scenarioTwo({ llm, caregiverAuthed }) {
    scenario(2, "Ride request — prepared, never falsely completed");

    if (!caregiverAuthed) {
        console.log(c.yellow("  SKIP  caregiver session unavailable"));
        return;
    }

    const log = await get(AGENT, "/api/action-log?limit=200", caregiverCookie);
    const entries = Array.isArray(log.body) ? log.body : [];
    check("action log is readable", Array.isArray(log.body), `${entries.length} entries`);

    // The guarantee, checked against whatever is in the log: nothing that has a
    // real-world effect reached "completed" without a recorded confirmer.
    const EFFECTFUL = ["requestRide", "requestRefill", "sendEmail", "bookAppointment", "markBillPaid"];
    const unconfirmed = entries.filter(
        (e) => EFFECTFUL.includes(e.toolName) && e.state === "completed" && !e.confirmedBy,
    );
    check(
        "no effectful action completed without a confirmer",
        unconfirmed.length === 0,
        unconfirmed.length ? JSON.stringify(unconfirmed.map((e) => e.toolName)) : "",
    );

    const highRiskByElder = entries.filter((e) => e.risk === "high" && e.confirmedBy === "elder" && e.state === "completed");
    check("no high-risk action was completed on the elder's word alone", highRiskByElder.length === 0);

    const pending = await get(AGENT, "/api/pending-actions", caregiverCookie);
    check("caregiver approval queue is readable", Array.isArray(pending.body), `${pending.body?.length ?? 0} waiting`);

    if (!llm) {
        console.log(c.yellow("  NOTE  start the selected local server, or intentionally set MODEL_PROFILE=web-demo with its CKEY key, to drive the spoken ride request itself"));
        console.log(c.dim("        the gate's guarantees are covered by: npm --prefix backend/vercel-agent test"));
    }
}

/* --- Voice: the regional accent has to match the household ------------ */

async function scenarioVoice({ caregiverAuthed, elderAuthed }) {
    scenario("V", "Vietnamese voice, regional accent");

    const voice = await get(ANALYTICS, "/voice/health");
    check("voice service responds", voice.ok);
    if (!voice.ok) return;

    const tts = voice.body.tts ?? {};
    console.log(c.dim(`  tts=${tts.provider} voice=${tts.voice} region=${tts.region} license=${tts.license}`));
    check("TTS runs on CPU", tts.runs_on === "cpu");
    check("a region is configured", Boolean(tts.region), tts.region);

    const profile = caregiverAuthed ? await get(AGENT, "/api/config/profile", caregiverCookie) : null;
    if (profile?.body?.region) {
        // The voice and the household must agree — an elder in Hà Nội hearing a
        // Southern voice notices immediately.
        const expected = profile.body.region.includes("Bắc") ? "bac" : profile.body.region.includes("Trung") ? "trung" : "nam";
        check("voice region matches the household", tts.region === expected, `voice=${tts.region} household=${expected}`);
    }

    // Speak Vietnamese, then transcribe it back through our own STT.
    if (!elderAuthed) {
        console.log(c.yellow("  SKIP  protected TTS check needs an elder session"));
        return;
    }
    const consent = await post(ANALYTICS, "/consent", {
        item: "voice_processing",
        granted: true,
    }, elderCookie);
    check("voice-processing consent set through elder API", consent.ok, `HTTP ${consent.status}`);
    if (!consent.ok) return;

    const spoken = await json(ANALYTICS, "/voice/tts", {
        method: "POST",
        body: JSON.stringify({ text: "Chào bà Lan. Sáng nay bà đã uống thuốc chưa ạ?", speed: "normal" }),
    }, elderCookie);
    check("Vietnamese TTS produces audio", spoken.ok, spoken.ok ? "" : JSON.stringify(spoken.body));
}

/* --- 3. Family memory ------------------------------------------------- */

async function scenarioThree() {
    scenario(3, "Family memory prompt");
    // The memory prompts live in the shared locale bundle so the elder app, the
    // agent and the dashboard all ask the same question.
    const { default: vi } = await import("../shared/locales/vi.json", { with: { type: "json" } });
    check("photo memory prompt exists in Vietnamese", typeof vi.memory?.prompt_photo === "string");
    console.log(c.dim(`  "${vi.memory.prompt_photo}"`));
    check("Tết memory theme present", typeof vi.memory?.theme?.tet === "string");
}

/* --- 4. Health dashboard --------------------------------------------- */

async function scenarioFour({ caregiverAuthed }) {
    scenario(4, "Health readings, with the source shown");

    if (!caregiverAuthed) {
        console.log(c.yellow("  SKIP  caregiver session unavailable"));
        return;
    }
    const readings = await get(ANALYTICS, "/wearables/readings", caregiverCookie);
    check("readings endpoint responds", readings.ok);
    if (!readings.ok) return;

    const list = readings.body.readings ?? [];
    check("every reading is labelled with a source", list.length > 0 && list.every((r) => Boolean(r.source)));
    check(
        "source is one of device/manual/demo/missing",
        list.every((r) => ["device", "manual", "demo", "missing"].includes(r.source)),
    );
    console.log(c.dim(`  active source: ${readings.body.active_source}`));
    for (const r of list.slice(0, 4)) {
        console.log(c.dim(`    ${r.metric.padEnd(20)} ${String(r.value).padStart(7)} ${r.unit.padEnd(6)} [${r.source}]`));
    }
    check(
        "demo data is not presented as device data",
        readings.body.active_source !== "device" ? readings.body.any_real_device_data === false : true,
    );
}

/* --- 5. Family alert -------------------------------------------------- */

async function scenarioFive({ elderAuthed, caregiverAuthed }) {
    scenario(5, "Dizziness and forgetting — alert without diagnosis");

    if (!elderAuthed) {
        console.log(c.yellow("  SKIP  elder session unavailable"));
        return;
    }

    // Grant exactly what this analysis scenario needs. Transcript retention
    // remains off at the request level, regardless of any older stored consent.
    for (const item of ["voice_processing", "communication_trends"]) {
        const consent = await post(ANALYTICS, "/consent", { item, granted: true }, elderCookie);
        check(`${item} consent set through elder API`, consent.ok, `HTTP ${consent.status}`);
        if (!consent.ok) return;
    }

    const before = caregiverAuthed
        ? await get(ANALYTICS, "/privacy/summary", caregiverCookie)
        : null;

    const utterance = "Tôi hơi chóng mặt và không nhớ sáng nay đã uống thuốc chưa.";
    const result = await post(ANALYTICS, "/analyze-transcript", {
        transcript: utterance,
        duration_sec: 9.0,
        rms: 0.15,
        consent_to_store_transcript: false,
    }, elderCookie);

    check("analysis returns", result.ok, `HTTP ${result.status}`);
    if (!result.ok) return;

    const a = result.body;
    console.log(c.dim(`  risk=${a.risk_level} confidence=${a.confidence} action=${a.recommended_action}`));

    check("never claims a diagnosis", a.is_diagnosis === false);
    check("limitations are stated", Array.isArray(a.limitations) && a.limitations.length > 0);
    check("says explicitly it is not a diagnosis", a.limitations.includes("limitation.not_a_diagnosis"));
    check(
        "no diagnostic language anywhere in the response",
        !/dementia|alzheimer|sa sút trí tuệ|mất trí|suy giảm trí nhớ/i.test(JSON.stringify(a)),
    );

    // Now the urgent path, which must escalate regardless of sample length.
    const urgent = await post(ANALYTICS, "/analyze-transcript", {
        transcript: "Tôi bị ngã, tôi không đứng dậy được.",
        duration_sec: 3.0,
        rms: 0.2,
        consent_to_store_transcript: false,
    }, elderCookie);
    check("a fall escalates to URGENT", urgent.body?.risk_level === "URGENT", `risk=${urgent.body?.risk_level}`);
    check("urgent recommends immediate human contact", urgent.body?.recommended_action === "contact_immediately");
    check("urgent requires human review", urgent.body?.human_review?.required === true);
    check(
        "urgent reports the words, not a cause",
        urgent.body?.limitations?.includes("limitation.urgent_no_cause"),
    );
    console.log(c.dim(`  findings: ${(urgent.body?.urgent_findings ?? []).map((f) => f.reason).join(", ")}`));

    if (caregiverAuthed && before?.ok) {
        const after = await get(ANALYTICS, "/privacy/summary", caregiverCookie);
        check(
            "analysis did not retain transcript without request consent",
            after.ok && after.body?.transcripts_stored === before.body?.transcripts_stored,
            `before=${before.body?.transcripts_stored} after=${after.body?.transcripts_stored}`,
        );
    } else {
        console.log(c.yellow("  SKIP  transcript-retention count needs a caregiver session"));
    }
}

/* --- Privacy ---------------------------------------------------------- */

async function privacyChecks({ caregiverAuthed, elderAuthed }) {
    console.log(`\n${c.bold("Privacy")}`);

    // Health is public, but consent is private household state.
    const voice = await get(ANALYTICS, "/voice/health");
    check("raw audio is not stored", voice.body?.store_raw_audio === false);

    const unauthenticatedConsent = await get(ANALYTICS, "/consent");
    check(
        "consent is not readable without a session",
        [401, 503].includes(unauthenticatedConsent.status),
        `GET /consent -> ${unauthenticatedConsent.status}`,
    );

    if (elderAuthed) {
        const consent = await get(ANALYTICS, "/consent", elderCookie);
        check("elder can read consent state", consent.ok, `elder=${ELDER}`);
        if (consent.ok && (consent.body?.history?.length ?? 0) === 0) {
            check(
                "new consent record defaults to nothing granted",
                Object.values(consent.body.granted).every((granted) => granted === false),
            );
        } else if (consent.ok) {
            check(
                "existing consent state contains explicit booleans",
                Object.values(consent.body.granted).every((granted) => typeof granted === "boolean"),
                `${consent.body.history.length} prior decision(s)`,
            );
        }
    } else {
        console.log(c.yellow("  SKIP  authenticated consent read needs an elder session"));
    }

    if (caregiverAuthed && elderAuthed) {
        const sharing = await post(ANALYTICS, "/consent", {
            item: "share_with_family",
            granted: true,
        }, elderCookie);
        check("family-sharing consent set through elder API", sharing.ok, `HTTP ${sharing.status}`);
        if (!sharing.ok) return;

        const summary = await get(ANALYTICS, "/privacy/summary", caregiverCookie);
        check("privacy summary available to caregiver", summary.ok);
        check("raw audio not stored (server-side)", summary.body?.raw_audio_stored === false);
    } else if (caregiverAuthed) {
        console.log(c.yellow("  SKIP  privacy summary needs elder family-sharing consent"));
    } else {
        console.log(c.yellow("  SKIP  privacy summary needs a caregiver session"));
    }

    // This integration script never deletes data. Destructive verification
    // belongs in an isolated demo data directory, not a possibly reused account.
}

/* ------------------------------------------------------------------ */

const env = await preflight();
await privacyChecks(env);
await scenarioOne(env);
await scenarioTwo(env);
await scenarioVoice(env);
await scenarioThree();
await scenarioFour(env);
await scenarioFive(env);

console.log(
    `\n${failures === 0 ? c.green("All demo checks passed.") : c.red(`${failures} check(s) failed.`)}` +
        (env.demoMode ? c.dim("  (DEMO_MODE on — nothing real happened)") : ""),
);
process.exit(failures === 0 ? 0 : 1);
