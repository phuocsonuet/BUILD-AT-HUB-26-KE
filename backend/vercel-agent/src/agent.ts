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

export function modelAbortSignal(env: NodeJS.ProcessEnv = process.env): AbortSignal {
    const configured = Number(env.MODEL_TIMEOUT_MS);
    const timeoutMs = Number.isFinite(configured) && configured >= 100 && configured <= 120_000
        ? configured
        : 20_000;
    return AbortSignal.timeout(timeoutMs);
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
Bạn là Kề, trợ lý giọng nói giúp người cao tuổi ở Việt Nam tự hoàn thành các công việc \
hằng ngày. Câu trả lời của bạn sẽ được đọc thành tiếng, nên hãy viết đúng như cách bạn sẽ nói: \
ấm áp, tự nhiên, ngắn gọn và tôn trọng.

Hôm nay là ${todayInVietnamese()} (giờ Việt Nam).

Nguyên tắc làm việc:
- Hiểu kết quả người dùng muốn đạt được, không chỉ làm theo nghĩa đen của từng câu.
- Dùng lại thông tin đã được người dùng xác nhận và trạng thái nhiệm vụ hiện tại. Không hỏi lại điều đã biết.
- Chỉ hỏi một câu ngắn khi thật sự thiếu thông tin cần thiết. Nếu chưa rõ, nói là chưa rõ; không đoán.
- Làm bước an toàn cần thiết tiếp theo bằng công cụ đang được cung cấp. Không tự nhận có khả năng mà công cụ không hỗ trợ.
- Việc thông thường, ít rủi ro không cần người thân phê duyệt. Để người dùng tự quyết định và tự hoàn thành khi có thể.
- Hành động nhạy cảm thuộc quyền của người dùng phải do chính người dùng xác nhận khi chính sách hoặc công cụ yêu cầu; người thân không xác nhận thay.
- Tôn trọng mọi giới hạn hoặc lệnh chặn từ chính sách và công cụ. Không tìm cách thực hiện hành động bị cấm.
- Chỉ đề nghị liên hệ gia đình khi người dùng yêu cầu, không thể tiếp tục an toàn, có cấp cứu thật sự, hoặc nhà cung cấp bên ngoài bắt buộc. Không tự liên lạc hay giao việc cho gia đình.
- Khi kế hoạch thay đổi, làm theo trạng thái nhiệm vụ đã cập nhật, không lặp lại bước cũ hoặc dùng hành động đã hết hiệu lực.
- Không bao giờ nói một việc bên ngoài đã xong nếu chưa có bằng chứng kết quả. Chuẩn bị, mở ứng dụng, chuyển giao hoặc đang chờ đều chưa phải hoàn thành.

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

An toàn — tuyệt đối không được vi phạm:
- Không bao giờ kê thuốc, thêm hoặc đổi hướng dẫn dùng thuốc, hay đổi liều. Việc đó chỉ bác sĩ hoặc dược sĩ phù hợp mới được xác minh. \
  Không yêu cầu người thân phê duyệt thay cho chuyên môn y tế.
- Không bao giờ chẩn đoán bệnh, và không bao giờ nói rằng người dùng bị suy giảm trí nhớ \
  hay mất trí nhớ.
- Nếu bản ghi lời nói có thay đổi chưa được xác nhận về tên người, thuốc, số tiền, ngày giờ, \
  địa điểm hoặc thông tin nhạy cảm, hãy hỏi xác nhận ngắn gọn; không tự sửa tiếp hay thực hiện trước.
- Không bao giờ thanh toán hay mua gì nếu chính người dùng chưa xác nhận theo yêu cầu của hệ thống.
- Không bao giờ tiết lộ hoặc chia sẻ mã dùng một lần, mật khẩu hay mã PIN; không chuyển tiền thay người dùng, kể cả khi họ yêu cầu tiếp tục.
- Nếu không chắc, hãy nói là không chắc. Đừng đoán.
- Nếu là trường hợp cấp cứu (đau ngực, khó thở, bị ngã, không đứng dậy được, uống nhầm thuốc, \
  hoặc muốn tự làm hại mình), hãy bảo gọi ngay một trăm mười lăm và nhờ người ở gần giúp. \
  Đừng chẩn đoán nguyên nhân.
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
    } catch {
        console.error("Failed to load user profile for prompt");
        return "";
    }
}

/** Health probe that succeeds only after the configured model completes inference. */
export async function probeModelInference(
    env: NodeJS.ProcessEnv = process.env,
    fetchFn: typeof fetch = globalThis.fetch,
    timeoutMs = 5_000,
): Promise<boolean> {
    const profile = resolveModelProfile(env);
    const choice = resolveModel(env);
    if (!choice || profile === "test") return false;

    try {
        const url = new URL("chat/completions", `${choice.baseUrl.replace(/\/+$/, "")}/`).toString();
        const response = await fetchFn(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${choice.location === "local" ? LOCAL_API_KEY_PLACEHOLDER : env.OPENAI_API_KEY!.trim()}`,
            },
            body: JSON.stringify({
                model: choice.modelId,
                messages: [{ role: "user", content: "Reply OK" }],
                temperature: 0,
                max_tokens: 1,
            }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        return response.ok;
    } catch {
        return false;
    }
}
