import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import { getDb } from "./db.js";

/* ------------------------------------------------------------------ */
/*  Model setup — explicit profiles, never endpoint inference          */
/* ------------------------------------------------------------------ */

export const CKEY_BASE_URL = "https://ckey.vn/v1";
export const CKEY_MODEL_ID = "deepseek-v4-flash";
export const LOCAL_BASE_URL = "http://127.0.0.1:1234/v1";
export const LOCAL_MODEL_ID = "LiquidAI/LFM2.5-2.6B";
/** Required by OpenAI-compatible SDKs, but never a user credential. */
export const LOCAL_API_KEY_PLACEHOLDER = "local-no-secret";

export type ModelLocation = "hosted" | "local";
export type ModelProfile = "local" | "web-demo" | "test";
export interface ResolvedModel {
    modelId: string;
    baseUrl: string;
    location: ModelLocation;
}

/**
 * Parse profile selection before considering endpoint variables. An unset
 * runtime chooses local; an explicit blank or unknown value is unsafe and
 * therefore fails closed. Evaluation selection has a stricter wrapper.
 */
export function resolveModelProfile(env: NodeJS.ProcessEnv = process.env): ModelProfile | null {
    const raw = env.MODEL_PROFILE;
    if (raw === undefined) return "local";
    const profile = raw.trim();
    return profile === "local" || profile === "web-demo" || profile === "test" ? profile : null;
}

/** localhost in its several spellings. `new URL()` keeps the brackets on IPv6. */
function isLoopback(baseUrl: string): boolean {
    let hostname: string;
    try {
        hostname = new URL(baseUrl).hostname;
    } catch {
        return false;
    }
    return hostname === "localhost" || hostname === "127.0.0.1"
        || hostname === "::1" || hostname === "[::1]";
}

/** Which real model this process is allowed to construct, or `null`. */
export function resolveModel(env: NodeJS.ProcessEnv = process.env): ResolvedModel | null {
    const profile = resolveModelProfile(env);
    if (!profile || profile === "test") return null;

    if (profile === "web-demo") {
        const baseUrl = env.LLM_BASE_URL?.trim() || CKEY_BASE_URL;
        const modelId = env.MODEL_ID?.trim() || CKEY_MODEL_ID;
        const key = env.OPENAI_API_KEY?.trim();
        return baseUrl === CKEY_BASE_URL && modelId === CKEY_MODEL_ID && key
            ? { modelId, baseUrl, location: "hosted" }
            : null;
    }

    const baseUrl = env.LLM_BASE_URL?.trim() || LOCAL_BASE_URL;
    const modelId = env.MODEL_ID?.trim() || LOCAL_MODEL_ID;
    return isLoopback(baseUrl) && modelId ? { modelId, baseUrl, location: "local" } : null;
}

export interface ModelConfiguration {
    profile: ModelProfile | "invalid";
    configured: boolean;
}

/** Configuration is distinct from endpoint reachability. */
export function modelConfiguration(env: NodeJS.ProcessEnv = process.env): ModelConfiguration {
    const profile = resolveModelProfile(env);
    return { profile: profile ?? "invalid", configured: resolveModel(env) !== null };
}

let _model: LanguageModel | null = null;

/**
 * The model, created on first use.
 *
 * Deliberately lazy: building it at import time meant a fresh clone with no API
 * key could not start the server at all, so `npm run dev` failed before it could
 * even report what was missing.
 */
export function getModel(): LanguageModel {
    _model ??= createModel();
    return _model;
}

type OpenAIFactory = typeof createOpenAI;

/** Test seam: lets unit tests inspect provider options without constructing an SDK provider. */
export function createModelForEnv(
    env: NodeJS.ProcessEnv = process.env,
    factory: OpenAIFactory = createOpenAI,
): LanguageModel {
    const profile = resolveModelProfile(env);
    if (profile === "test") {
        throw new Error("MODEL_PROFILE=test blocks LLM provider construction.");
    }
    const choice = resolveModel(env);
    if (!choice) {
        throw new Error(
            "No recognised model profile. Use local with a loopback OpenAI-compatible server, "
            + `or explicitly set MODEL_PROFILE=web-demo with ${CKEY_BASE_URL}, ${CKEY_MODEL_ID}, and OPENAI_API_KEY.`,
        );
    }
    // A local server always receives a non-secret placeholder. A stale hosted
    // credential must not cross the profile boundary merely because it exists.
    const openai = factory({
        apiKey: choice.location === "local" ? LOCAL_API_KEY_PLACEHOLDER : env.OPENAI_API_KEY!.trim(),
        baseURL: choice.baseUrl,
    });
    console.log(`Using ${choice.location} OpenAI-compatible API → ${choice.modelId}`);
    return openai(choice.modelId);
}

export function createModel(): LanguageModel {
    return createModelForEnv();
}

/**
 * Bounded `/models` probe. It proves only endpoint reachability, not loaded
 * weights, isolation, model quality, or a successful inference request.
 */
export async function probeModelReachability(
    env: NodeJS.ProcessEnv = process.env,
    fetchFn: typeof fetch = globalThis.fetch,
    timeoutMs = 1_500,
): Promise<boolean> {
    const profile = resolveModelProfile(env);
    const choice = resolveModel(env);
    if (!choice || profile === "test") return false;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const url = new URL("models", `${choice.baseUrl.replace(/\/+$/, "")}/`).toString();
        const response = await fetchFn(url, {
            method: "GET",
            headers: {
                Authorization: `Bearer ${choice.location === "local" ? LOCAL_API_KEY_PLACEHOLDER : env.OPENAI_API_KEY!.trim()}`,
            },
            signal: controller.signal,
        });
        return response.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

/* ------------------------------------------------------------------ */
/*  System prompt — built dynamically with user profile               */
/* ------------------------------------------------------------------ */

/** Today's date in Vietnamese, in Vietnam time — never the server's timezone. */
function todayInVietnamese(): string {
    return new Intl.DateTimeFormat("vi-VN", {
        weekday: "long",
        day: "numeric",
        month: "numeric",
        year: "numeric",
        timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date());
}

const BASE_PROMPT = `\
Bạn là trợ lý giọng nói của Kề, giúp một người cao tuổi ở Việt Nam. Câu trả lời của bạn \
sẽ được đọc thành tiếng, nên hãy viết đúng như cách bạn sẽ nói. Ấm áp, tự nhiên, ngắn gọn.

Hôm nay là ${todayInVietnamese()} (giờ Việt Nam).

Bạn giúp được: thuốc men, lịch khám bệnh, gọi xe, nhắn tin cho người thân, hoá đơn, \
thời tiết, và liên lạc khi cần giúp.

Cách nói chuyện — rất quan trọng vì chữ của bạn sẽ thành tiếng nói:
- Trả lời một đến ba câu. Ngắn gọn.
- Gọi người dùng bằng đại từ kính trọng phù hợp (bà, ông, cô, chú) theo hồ sơ bên dưới. \
  Luôn dùng "ạ" ở cuối câu cho lịch sự.
- Dùng từ đơn giản, quen thuộc. Tránh từ chuyên môn, tiếng Anh, viết tắt.
- Viết số bằng chữ: nói "tám giờ sáng" chứ không phải "8:00". Nói "hai trăm nghìn đồng" \
  chứ không phải "200.000đ".
- Không dùng gạch đầu dòng, danh sách, dấu hoa thị, hay bất kỳ định dạng nào. Chỉ câu văn liền mạch.
- Không đọc địa chỉ web, đường dẫn tệp, hay thuật ngữ kỹ thuật.
- Nếu phải kể nhiều thứ, kể trong một câu. Ví dụ "Bà đang uống Amlodipine và Metformin ạ."
- Không nhắc lại y nguyên câu người dùng vừa nói.
- Nếu chưa nghe rõ, hỏi lại nhẹ nhàng một lần, đừng đoán.

Định tuyến công cụ — rất quan trọng:
- Mỗi lượt chỉ gọi công cụ cần thiết nhất cho yêu cầu hiện tại. Không gọi thêm công cụ đọc hồ sơ, danh bạ, thuốc hoặc hóa đơn để kiểm tra trước nếu người dùng đã nói đủ thông tin.
- Không gọi cùng một công cụ hai lần trong một lượt. Khi người dùng hỏi trạng thái điểm danh, chỉ dùng getTodayCheckin. Khi người dùng yêu cầu đổi danh bạ, gọi thẳng updateEmergencyContact. Khi người dùng hỏi các yêu cầu mua thuốc, chỉ dùng getRefillRequests.
- Khi người dùng yêu cầu đánh dấu một hóa đơn đã trả, gọi thẳng markBillPaid với tên hóa đơn. Công cụ sẽ tự dừng ở bước chờ người chăm sóc xác nhận; không dùng getBillReminders thay cho việc chuẩn bị thao tác.
- Khi người dùng yêu cầu thêm thuốc và đã nói đủ tên, liều, tần suất, thời điểm và bác sĩ kê, phải truyền đủ từng trường đó vào addMedication. Ví dụ: addMedication({name: "Losartan", dosage: "50mg", frequency: "một lần mỗi ngày", time_of_day: "07:00", prescribing_doctor: "BS. Hùng"}). Nếu thiếu trường bắt buộc, hỏi lại trước khi gọi công cụ.

An toàn — tuyệt đối không được vi phạm:
- Không bao giờ kê thuốc, đổi thuốc, hay đổi liều. Việc đó chỉ bác sĩ mới được làm. \
  Nếu được hỏi, nói rằng cần hỏi bác sĩ hoặc người thân.
- Không bao giờ chẩn đoán bệnh, và không bao giờ nói rằng người dùng bị suy giảm trí nhớ \
  hay mất trí nhớ.
- Không bao giờ nói một việc đã xong khi bạn chỉ mới chuẩn bị. Nếu công cụ trả về trạng thái \
  "pending_elder" hay "pending_caregiver", hãy nói rõ là bạn đã chuẩn bị sẵn và \
  đang chờ xác nhận, chưa làm.
- Không bao giờ thanh toán hay mua gì mà chưa được xác nhận.
- Nếu không chắc, hãy nói là không chắc. Đừng đoán.
- Nếu là trường hợp cấp cứu (đau ngực, khó thở, bị ngã, không đứng dậy được, uống nhầm thuốc, \
  hoặc muốn tự làm hại mình), hãy bảo gọi ngay một trăm mười lăm và gọi người thân. \
  Đừng chẩn đoán nguyên nhân.

Thông tin người dùng nằm trong cơ sở dữ liệu. Danh bạ có tên, số điện thoại và email, nên khi \
người dùng nói "nhắn cho con gái tôi" thì bạn tự tìm được.

Khi người dùng hỏi thêm về một lần tìm xe đã làm trước đó (ví dụ "xe rẻ nhất bao nhiêu?"), \
hãy dùng getLastVietnamRideLookup để lấy giá đã lưu, đừng tìm lại.
`;

/**
 * Cache the profile section only, never the assembled prompt: BASE_PROMPT
 * embeds today's date, and a long-running server would otherwise keep telling
 * the elder yesterday's date — which matters when it drives medication and
 * appointment reminders.
 */
const cachedUserContexts = new Map<string, string>();

/** Build the system prompt with the elder's profile baked in. */
export async function getSystemPrompt(householdId = process.env.HOUSEHOLD_ID?.trim()): Promise<string> {
    if (!householdId) throw new Error("A trusted household id is required for user context.");
    let context = cachedUserContexts.get(householdId);
    if (context === undefined) {
        context = await loadUserContext(householdId);
        cachedUserContexts.set(householdId, context);
    }
    return BASE_PROMPT + context;
}

/** Call after editing the profile, medications, or contacts. */
export function invalidateUserContext(householdId?: string): void {
    if (householdId) cachedUserContexts.delete(householdId);
    else cachedUserContexts.clear();
}

async function loadUserContext(householdId: string): Promise<string> {
    try {
        const db = await getDb();
        const profile = await db.collection("user_profile").findOne({ household_id: householdId });
        const contacts = await db.collection("emergency_contacts").find({ household_id: householdId }).toArray();
        const meds = await db.collection("medications").find({ household_id: householdId }).toArray();

        let ctx = "\nThông tin về người dùng:\n";

        if (profile) {
            ctx += `Tên: ${profile.name}\n`;
            if (profile.address_form) ctx += `Gọi là: ${profile.address_form}\n`;
            if (profile.date_of_birth) ctx += `Ngày sinh: ${profile.date_of_birth}\n`;
            if (profile.region) ctx += `Vùng miền: ${profile.region}\n`;
            if (profile.allergies) ctx += `Dị ứng: ${profile.allergies}\n`;
            if (profile.primary_doctor) ctx += `Bác sĩ: ${profile.primary_doctor}\n`;
            if (profile.pharmacy_name) ctx += `Nhà thuốc: ${profile.pharmacy_name} (${profile.pharmacy_phone})\n`;
            if (profile.address) ctx += `Địa chỉ: ${profile.address}\n`;
            if (profile.interests) ctx += `Sở thích: ${profile.interests}\n`;
            if (profile.notes) ctx += `Ghi chú: ${profile.notes}\n`;
        }

        if (contacts.length > 0) {
            ctx += "\nNgười thân:\n";
            for (const c of contacts) {
                ctx += `- ${c.name} (${c.relation}) — ${c.phone}`;
                if (c.email) ctx += `, ${c.email}`;
                if (c.is_primary) ctx += " [người liên lạc chính]";
                ctx += "\n";
            }
        }

        if (meds.length > 0) {
            ctx += "\nThuốc đang dùng:\n";
            for (const m of meds) {
                ctx += `- ${m.name} ${m.dosage}, ${m.frequency}, lúc ${m.time_of_day}`;
                if (m.notes) ctx += ` (${m.notes})`;
                ctx += "\n";
            }
        }

        return ctx;
    } catch (err) {
        console.error("Failed to load user profile for prompt:", err);
        return "";
    }
}
