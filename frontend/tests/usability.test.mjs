/**
 * Regression checks for the competition demo's safety-critical UX contracts.
 * These source-level assertions stay dependency-free and run with the existing
 * frontend test command.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const api = read("../src/lib/api.ts");
const conversation = read("../src/components/elder/Conversation.tsx");
const elderApp = read("../src/components/elder/ElderApp.tsx");
const elderPage = read("../src/app/elder/page.tsx");
const caregiver = read("../src/app/caregiver/page.tsx");
const caregiverLayout = read("../src/app/caregiver/layout.tsx");
const feed = read("../src/components/dashboard/LiveFeed.tsx");
const loginPage = read("../src/app/login/page.tsx");
const loginForm = read("../src/components/CaregiverLoginForm.tsx");

for (const choice of ["voiceProcessing", "transcriptStorage", "familySharing", "communicationTrends"]) {
    assert.match(api, new RegExp(`${choice}: false`), `consent must default conservatively: ${choice}`);
    assert.match(conversation, new RegExp(choice), `onboarding must expose ${choice}`);
}
assert.match(conversation, /Trước khi nói với Kề/);
assert.match(conversation, /không chẩn đoán bệnh/);
assert.match(elderApp, /Quyền riêng tư giọng nói/);
assert.match(api, /buildConsentRequests/);
assert.match(api, /"voice_processing"/);
assert.match(api, /"store_transcript"/);
assert.doesNotMatch(api, /elder_id:\s*["']default["']/);
assert.match(api, /credentials: "include"/);
assert.match(api, /buildTranscriptAnalysisRequest/);
assert.match(api, /audioQuality \? \{ duration_sec: audioQuality\.durationSec, rms: audioQuality\.rms \} : \{\}/);
assert.match(api, /consent_to_store_transcript/);
assert.match(api, /ConsentSyncResult/);
assert.match(conversation, /if \(!consent\.communicationTrends\) return/);
assert.match(conversation, /source === "voice" && !quality/);
assert.match(conversation, /"voice"\);/);
assert.match(conversation, /"typed"\);/);
assert.match(conversation, /Đã lưu trên thiết bị này/);

assert.match(elderPage, /h-\[calc\(100dvh-9rem\)\] min-h-\[34rem\]/);
assert.doesNotMatch(elderPage, /className="[^"]*\sh-\[100dvh\]/);
assert.match(conversation, /grid-rows-\[auto_minmax\(0,1fr\)_auto\]/);
assert.match(conversation, /min-w-0 w-full grid-rows/);
assert.match(conversation, /w-full min-w-0 max-w-full flex-col/);
assert.match(conversation, /if \(turns\.length === 0 && phase === "idle"\) return;/);
assert.match(conversation, /sm:hidden/);
assert.match(conversation, /hidden gap-2 text-left sm:grid/);
assert.match(conversation, /elder\.help\.title/);
assert.match(elderApp, /UtilityNavigation onOpen=\{openPanel\} onHelp=/);
assert.match(elderApp, /className="relative grid h-full min-h-0 grid-rows/);

/*
 * The microphone answers the press before the awaits behind it resolve. Without
 * the phase set ahead of the first `await`, the app's one primary control sits
 * dead for a consent sync and a permission prompt — and the live region, which
 * reads `phase`, stays silent through it too.
 */
assert.match(
    conversation,
    /setPhase\("preparing"\);\s*\n\s*try \{\s*\n\s*await stopPlayback\(\)/,
    "beginListening must set the preparing phase before its first await",
);
assert.match(
    conversation,
    /current === "preparing" \? "idle" : current/,
    "one guard must return every failed path to idle, not one per early return",
);

/*
 * The drawer is mounted always and switched with `data-open`, which is what lets
 * it animate out; conditional rendering takes the element away on the same frame
 * and leaves a panel that slides in and then vanishes.
 */
assert.match(elderApp, /data-open=\{panel \? "true" : "false"\}/);
assert.match(elderApp, /className="overlay overlay-right absolute/);

/*
 * Every overlay in the elder app is bound to the app root. A `fixed` one covers
 * the page around it — including the header the elder gets back through — since
 * the app is a region of a page rather than the page.
 */
assert.doesNotMatch(conversation, /className="fixed inset-0/, "elder overlays must not be fixed");
assert.doesNotMatch(elderApp, /className="fixed inset-0/, "elder overlays must not be fixed");

assert.match(caregiver, /hasLiveAttention/);
assert.match(caregiver, /Tổng quan hôm nay/);
assert.match(caregiver, /Cập nhật thường ngày/);
assert.match(caregiver, /Xu hướng giao tiếp/);
assert.match(caregiver, /Dữ liệu minh họa/);
assert.match(feed, /Dữ liệu minh họa/);
assert.match(feed, /Không gửi được quyết định/);
// BLK-009. Every state the safety gate emits must have a Vietnamese label in
// the locale, and the components must read it from there. Inline label maps in
// a component are how `approved` and `executing` ended up with no label at all
// while the caregiver watched their own approval go through and was told only
// "Đã cập nhật".
const viLabels = JSON.parse(read("../../shared/locales/vi.json")).action.state;
const enLabels = JSON.parse(read("../../shared/locales/en.json")).action.state;
for (const state of [
    "info_retrieved", "pending_elder", "pending_caregiver", "approved",
    "executing", "declined", "completed", "cancelled", "failed",
]) {
    assert.ok(viLabels[state], `no Vietnamese label for gate state ${state}`);
    assert.ok(enLabels[state], `no English label for gate state ${state}`);
}
assert.deepEqual(
    Object.keys(viLabels).sort(), Object.keys(enLabels).sort(),
    "the two locales drifted apart",
);
assert.doesNotMatch(feed, /STATE_LABELS/, "action-state labels belong in the locale, not inline");
assert.doesNotMatch(conversation, /label: "/, "action-state labels belong in the locale, not inline");
// The gate never emits request_prepared; declaring it invites rendering it.
for (const [name, source] of [["api", api], ["feed", feed], ["conversation", conversation]]) {
    assert.doesNotMatch(source, /request_prepared/, `${name} still names a state the server never emits`);
}
assert.match(feed, /translated === key \? "Đã cập nhật"/);

// The case lifecycle is a separate vocabulary from the action states, on
// purpose (DEC-019): one describes a goal, the other one tool call, and they
// share words with different meanings. Same completeness rule as above — a
// caregiver must never read a raw enum.
const caseLabels = JSON.parse(read("../../shared/locales/vi.json")).care;
const caseLabelsEn = JSON.parse(read("../../shared/locales/en.json")).care;
for (const status of [
    "collecting", "awaiting_elder", "awaiting_caregiver", "ready_to_handoff",
    "awaiting_external", "completed", "failed", "cancelled",
]) {
    assert.ok(caseLabels.status[status], `no Vietnamese label for case status ${status}`);
    assert.ok(caseLabelsEn.status[status], `no English label for case status ${status}`);
}
assert.deepEqual(
    Object.keys(caseLabels.status).sort(),
    ["awaiting_caregiver", "awaiting_elder", "awaiting_external", "cancelled", "collecting", "completed", "failed", "ready_to_handoff"],
    "Vietnamese case-status labels must match the exact C3 lifecycle",
);
assert.deepEqual(
    Object.keys(caseLabelsEn.status).sort(),
    Object.keys(caseLabels.status).sort(),
    "case-status locales must not drift",
);
const caseTimeline = read("../src/components/dashboard/CaseTimeline.tsx");
assert.match(caseTimeline, /t\(`care\.status\.\$\{record\.status\}`\)/, "CaseTimeline must use locale-backed C3 labels");
assert.doesNotMatch(caseTimeline, /const labels/, "CaseTimeline must not carry a separate case-status label map");
// C3 honestly says a collecting case has only been recorded, not worked.
assert.match(caseTimeline, /record\.status === "collecting"/);
assert.match(caseTimeline, /chưa thực hiện việc đặt lịch/);
assert.match(caseTimeline, /record\.goal_text/);
assert.match(conversation, /Âm thanh hơi ngắn hoặc nhỏ/);
assert.match(caregiver, /cookies\(\)/);
assert.match(caregiverLayout, /cookies\(\)/);
assert.match(caregiverLayout, /const request = \{ cookie: \(await cookies\(\)\)\.toString\(\) \}/);
assert.match(caregiverLayout, /fetchProfile\(request\)/);
assert.match(api, /headers: serverCookieHeaders\(context\)/);
assert.match(api, /\/auth\/status/);
assert.match(api, /\/auth\/pair-elder/);
assert.match(api, /\/auth\/login/);
assert.match(api, /caregiver_login_configured: boolean/);
assert.match(api, /role: "elder" \| "caregiver" \| null/);
assert.match(conversation, /authMode === "setup_required"/);
assert.doesNotMatch(conversation, /authMode === "demo"/);
assert.doesNotMatch(conversation, /authMode === "ready" \|\| authMode === "demo"/);
assert.match(conversation, /Chế độ xem cục bộ/);
assert.match(conversation, /ElderPairing/);
assert.match(api, /pairing_code/);
assert.match(caregiverLayout, /redirect\("\/login\?next=\/caregiver"\)/);
assert.match(caregiverLayout, /auth\.role !== "caregiver"/);
assert.match(conversation, /status\.role === "elder"/);
assert.match(conversation, /const ensureElderSession = useCallback/);
assert.match(conversation, /const sendTypedText[\s\S]*?if \(!\(await ensureElderSession\(\)\)\) return;[\s\S]*?textChat/);
assert.match(conversation, /examplePrompts\.map[\s\S]*?sendTypedText\(prompt\)/);
assert.match(api, /res\.status === 429[\s\S]*?rate_limited/);
assert.match(api, /res\.status === 409[\s\S]*?already_used/);
assert.match(conversation, /Mã không đúng hoặc đã hết hạn/);
assert.match(conversation, /Mã này đã được dùng/);
assert.match(conversation, /Đã thử quá nhiều lần/);
assert.match(loginPage, /CaregiverLoginForm/);
assert.match(loginForm, /loginCaregiver/);
assert.match(loginForm, /window\.location\.assign\(next\)/);

// The current Node safety gate emits pending_elder/pending_caregiver. Normalize
// older aliases at the API boundary so every UI consumer sees one contract.
assert.match(api, /user_confirmation_required: "pending_elder"/);
assert.match(api, /caregiver_confirmation_required: "pending_caregiver"/);
assert.match(api, /declined: "cancelled"/);
assert.match(api, /return normalizeVoiceChatResult\(\(await res\.json\(\)\) as WireVoiceChatResult\)/);
assert.match(api, /rawTranscript: string/);
assert.match(api, /repairedTranscript: string/);
assert.match(api, /transcript_confirmation_required/);
assert.match(api, /repairConfirmed/);
assert.match(conversation, /Kề muốn xác nhận/);
assert.match(conversation, /Đúng rồi/);
assert.match(conversation, /Nói lại/);
assert.match(conversation, /analyzeTranscript\(result\.rawTranscript/);
assert.match(conversation, /\.filter\(\(card\) => card\.state === "pending_caregiver"\)/);

const actionStatusStart = api.indexOf("export async function fetchActionStatus");
const actionStatusEnd = api.indexOf("/**\n * Actions waiting on a caregiver", actionStatusStart);
const actionStatusClient = api.slice(actionStatusStart, actionStatusEnd);
assert.match(actionStatusClient, /\/api\/actions\/\$\{encodeURIComponent\(actionId\)\}\/status/);
assert.match(actionStatusClient, /credentials: "include"/);
assert.match(actionStatusClient, /cache: "no-store"/);
assert.match(actionStatusClient, /if \(!res\.ok\) return null/);
assert.match(actionStatusClient, /catch \{[\s\S]*?return null/);
assert.match(actionStatusClient, /body\.actionId !== actionId/);

assert.doesNotMatch(conversation, /fetchActionLog/, "the elder flow must not read the caregiver action log");
assert.match(
    conversation,
    /CAREGIVER_PROGRESS_STATES = new Set<ActionState>\(\["pending_caregiver", "approved", "executing"\]\)/,
);
assert.match(
    conversation,
    /TERMINAL_ACTION_STATES = new Set<ActionState>\(\["completed", "cancelled", "failed"\]\)/,
);
assert.match(conversation, /Promise\.all\(actionIds\.map\(\(actionId\) => fetchActionStatus\(actionId\)\)\)/);
assert.match(conversation, /safeActionResultText\(decision\?\.result\)/);
assert.match(conversation, /ACTION_RESULT_TEXT_KEYS = \["message", "summary", "notice"\]/);
assert.match(conversation, /text\.slice\(0, 240\)/);

const elderPendingBranch = conversation.match(
    /state === "pending_elder" \? \(([\s\S]*?)\) : state === "pending_caregiver"/,
)?.[1] ?? "";
assert.match(elderPendingBranch, /label="Đồng ý"/, "pending_elder must expose an explicit elder confirmation");
assert.match(elderPendingBranch, /label="Hủy"/, "pending_elder must expose an elder cancellation");

const caregiverPendingBranch = conversation.match(
    /state === "pending_caregiver" \? \(([\s\S]*?)\) : state === "approved"/,
)?.[1] ?? "";
assert.match(caregiverPendingBranch, /Việc này chưa được thực hiện/);
assert.doesNotMatch(
    caregiverPendingBranch,
    /onConfirm|label="Đồng ý"|decideElderAction/,
    "pending_caregiver (the high-risk path) must never expose elder confirmation",
);
assert.match(conversation, /state === "approved" \|\| state === "executing"/);
assert.match(conversation, /Việc này đang được xử lý và chưa hoàn tất/);

/*
 * One identity, two screens.
 *
 * The elder app used to hardcode the seeded household ("bà Lan", "Minh Anh")
 * while the caregiver dashboard read the real profile, so an unseeded
 * deployment called the same person two different things. Both now start from
 * the product's own words and adopt `address_form` from the same endpoint.
 */
const preferences = read("../src/components/elder/Preferences.tsx");
const i18n = read("../src/lib/i18n.ts");

assert.doesNotMatch(
    preferences,
    /(name|title|familyName):\s*"(bà Lan|bà|Minh Anh)"/,
    "elder defaults must not ship the seeded demo household",
);
assert.match(preferences, /fetchProfile\(\)/, "elder app must adopt the household's own form of address");
assert.match(api, /\|\| "ông bà";/, "the elder-name fallback must name the elder, never the family");

/*
 * The capitalisation guard and the invariant it depends on. Address forms stay
 * lowercase in the bundle because they are mostly used mid-sentence; t() raises
 * the first letter when one opens a sentence. Capitalising them in the bundle
 * instead would produce "Ông bà" in the middle of a sentence.
 */
assert.match(i18n, /toLocaleUpperCase\("vi-VN"\)/, "capitalisation must be locale-aware for Vietnamese");
assert.match(i18n, /opensSentence \? capitalizeVi\(value\) : value/);

/* No component may hardcode one honorific: it assumes the elder's gender and
   contradicts the greeting, which has always used the real address form. */
for (const [file, source] of [
    ["Conversation.tsx", conversation],
    ["ElderApp.tsx", elderApp],
]) {
    assert.doesNotMatch(source, /["`>]\s*Bà (có thể|cứ|vẫn|đã) /, `${file} must not hardcode a single honorific`);
    assert.doesNotMatch(source, / khi bà dùng /, `${file} must not hardcode a single honorific mid-sentence`);
}
const vietnamese = JSON.parse(read("../../shared/locales/vi.json"));
for (const [role, form] of Object.entries(vietnamese.elder?.address ?? {})) {
    if (typeof form === "string") {
        assert.equal(form, form.toLocaleLowerCase("vi-VN"), `address form "${role}" must stay lowercase in the bundle`);
    }
}

console.log("PASS  consent gates, request shape, SSR cookies, emergency visibility, demo labels, and recovery states");
/*
 * A call must never silently become a different call.
 *
 * The help screen took the family number from a local preference nothing ever
 * wrote, so `familyPhone || EMERGENCY_NUMBER` made "Gọi người thân" dial 115 on
 * every deployment — and the confirmation card never showed the number, so there
 * was nothing on screen to catch it.
 */
/* These assert on code, not prose — the comments explaining the bug naturally
   quote the identifiers the code must no longer contain. */
const code = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

assert.doesNotMatch(code(elderApp), /familyPhone/, "nothing may dial a number from an unwritten preference");
assert.doesNotMatch(
    code(preferences),
    /familyPhone/,
    "preferences must not carry a phone number no code path populates",
);
assert.doesNotMatch(
    code(elderApp),
    /\|\|\s*EMERGENCY_NUMBER/,
    "the emergency number must never be a fallback for another call",
);
assert.match(elderApp, /fetchContacts\(\)\.then\(setContacts\)/, "help must read the household's real contacts");
/* The confirmation step discloses what it will dial, for every caller. `{phone}`
   is the rendered number itself — `phone={...}` props do not match it. */
assert.match(code(elderApp), /\{phone\}/, "ConfirmCall must render the number it is about to dial");

console.log("PASS  one elder identity across both surfaces, and sentence-start capitalisation");
console.log("PASS  no call falls back to the emergency number, and every confirmation shows its number");
