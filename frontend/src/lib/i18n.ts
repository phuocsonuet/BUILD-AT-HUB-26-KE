/**
 * Dashboard translation. Reads the same shared/locales bundles as the backend
 * and the elder app, so a wording change lands in all three at once.
 */

import vi from "../../../shared/locales/vi.json";
import en from "../../../shared/locales/en.json";
import {
  CARE_CASE_STATUS_LABELS,
  ACTION_STATE_LABELS,
  UNKNOWN_STATUS,
  type StatusDescription,
} from "@/components/StatusMapping";

export type Locale = "vi" | "en";

const BUNDLES: Record<Locale, unknown> = { vi, en };

export const PRODUCT_NAME = "Kề";
export const TIMEZONE = "Asia/Ho_Chi_Minh";

export type Vars = Record<string, string | number>;

/**
 * Raise the first letter of a Vietnamese address form.
 *
 * Address forms are stored and passed around lowercase — "ông bà", "bà", "cô" —
 * because they are used mid-sentence far more often than not. Anywhere one opens
 * a sentence it needs a capital, and Vietnamese needs a locale-aware uppercase
 * to get "ô" → "Ô" right.
 */
export function capitalizeVi(value: string): string {
    return value.charAt(0).toLocaleUpperCase("vi-VN") + value.slice(1);
}

export function t(key: string, vars: Vars = {}, locale: Locale = "vi"): string {
    const raw = lookup(locale, key) ?? lookup("vi", key);
    if (raw === undefined) {
        if (process.env.NODE_ENV !== "production") console.warn(`[i18n] missing key: ${key}`);
        return key;
    }
    return raw.replace(/\{\{(\w+)\}\}/g, (whole, name: string, offset: number) => {
        const value = name === "product" ? PRODUCT_NAME : name in vars ? String(vars[name]) : whole;
        if (value === whole) return whole;

        /*
         * Vietnamese address forms are stored lowercase — "ông bà", "bà", "cô" —
         * because they are used mid-sentence far more often than not ("Hôm nay
         * {{title}} thấy trong người thế nào ạ?"). But fourteen strings in the
         * bundle open with one, and two more follow a full stop, and those were
         * rendering "ông bà thử lại sau một chút nhé." with a lowercase letter
         * at the head of the sentence.
         *
         * Fixing it here rather than in the bundle keeps one spelling of each
         * address form: capitalising them in the strings instead would force a
         * second, capitalised copy of every honorific and leave the two to drift.
         */
        const before = raw.slice(0, offset).trimEnd();
        const opensSentence = before === "" || /[.!?:]$/.test(before);
        return opensSentence ? capitalizeVi(value) : value;
    });
}

function lookup(locale: Locale, key: string): string | undefined {
    let node: unknown = BUNDLES[locale];
    for (const part of key.split(".")) {
        if (node === null || typeof node !== "object") return undefined;
        node = (node as Record<string, unknown>)[part];
    }
    return typeof node === "string" ? node : undefined;
}

/* ------------------------------------------------------------------ */
/*  Vietnamese dates — DD/MM/YYYY, 24-hour, Asia/Ho_Chi_Minh          */
/* ------------------------------------------------------------------ */

export function formatDate(value: string | Date): string {
    return new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: TIMEZONE,
    }).format(new Date(value));
}

export function formatTime(value: string | Date): string {
    return new Intl.DateTimeFormat("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: TIMEZONE,
    }).format(new Date(value));
}

export function formatDateTime(value: string | Date): string {
    return `${formatDate(value)} ${formatTime(value)}`;
}

/** Today in Vietnam as YYYY-MM-DD — must match the agent's check-in key. */
export function todayVn(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(new Date());
}

/** Human-readable metric names, for the baseline delta table. */
export const METRIC_LABELS: Record<string, string> = {
    filler_rate: "Từ đệm (ờ, ừm…)",
    word_finding_rate: "Khó tìm từ",
    vague_reference_rate: "Nói chung chung (cái đó, chỗ đó)",
    repetition_ratio: "Lặp lại",
    type_token_ratio: "Vốn từ phong phú",
    pronoun_ratio: "Dùng đại từ",
    syllables_per_minute: "Tốc độ nói",
    mean_utterance_length: "Độ dài câu",
    response_length: "Độ dài câu trả lời",
    pause_seconds_estimate: "Thời gian ngừng",
    pause_markers: "Số lần ngừng",
    syllables: "Số âm tiết",
    words: "Số từ",
    utterances: "Số câu",
};

/** Urgent-phrase reason codes -> Vietnamese. */
export const URGENT_LABELS: Record<string, string> = {
    fall: "Bị ngã",
    breathing: "Khó thở",
    chest_pain: "Đau ngực",
    disorientation: "Không biết đang ở đâu",
    medication_error: "Uống nhầm thuốc",
    cannot_get_up: "Không đứng dậy được",
    self_harm: "Có ý muốn tự làm hại mình",
    bleeding: "Chảy máu nhiều",
    stroke_signs: "Dấu hiệu giống đột quỵ",
};

/** Limitation codes -> Vietnamese. Shown verbatim so nothing is hidden. */
export const LIMITATION_LABELS: Record<string, string> = {
    "limitation.not_a_diagnosis": "Đây không phải chẩn đoán bệnh",
    "limitation.experimental_indicator": "Chỉ số còn đang thử nghiệm",
    "limitation.baseline_incomplete": "Chưa đủ dữ liệu về cách nói thường ngày",
    "limitation.single_session": "Chỉ dựa trên một lần nói chuyện",
    "limitation.short_sample": "Đoạn ghi âm hơi ngắn",
    "limitation.too_short": "Câu trả lời quá ngắn để đánh giá",
    "limitation.recording_too_brief": "Đoạn ghi âm quá ngắn",
    "limitation.audio_too_quiet": "Âm thanh quá nhỏ",
    "limitation.low_audio_level": "Âm thanh hơi nhỏ",
    "limitation.no_audio_timing": "Không có thông tin thời lượng",
    "limitation.no_asr_confidence": "Không có độ tin cậy của nhận dạng giọng nói",
    "limitation.urgent_no_cause": "Chỉ ghi nhận lời nói, không suy đoán nguyên nhân",
    "limitation.trend_is_descriptive": "Xu hướng chỉ mang tính mô tả",
    "limitation.not_enough_sessions": "Chưa đủ số lần nói chuyện",
};

/** Recommended-action codes -> Vietnamese. */
export const ACTION_LABELS: Record<string, string> = {
    contact_immediately: "Hãy liên lạc ngay",
    family_check_in: "Người thân nên gọi hỏi thăm",
    observe_next_sessions: "Theo dõi thêm dữ liệu",
    continue_checkins: "Tiếp tục hỏi thăm như thường",
    retry_next_checkin: "Thử lại vào lần hỏi thăm sau",
};

export function describeCareCaseStatus(status: string): StatusDescription {
    if (status && status in CARE_CASE_STATUS_LABELS) {
        return CARE_CASE_STATUS_LABELS[status as keyof typeof CARE_CASE_STATUS_LABELS];
    }
    return UNKNOWN_STATUS;
}

export function describeActionState(status: string): StatusDescription {
    if (status && status in ACTION_STATE_LABELS) {
        return ACTION_STATE_LABELS[status as keyof typeof ACTION_STATE_LABELS];
    }
    return UNKNOWN_STATUS;
}
