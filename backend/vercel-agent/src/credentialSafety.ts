import type { Task } from "./tasks.js";
import type { LocationTurnPlan } from "./locationRecovery.js";

export type CredentialSafetyKind =
    | "none"
    | "safe_information"
    | "safe_negation"
    | "unsafe_credential_share"
    | "suspicious_third_party_request"
    | "unsupported_money_transfer";

export interface CredentialSafetyResult {
    kind: CredentialSafetyKind;
    blocksTools: boolean;
    responseHint?: string;
}

function plain(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
}

const CREDENTIAL = /\b(otp|one[ -]?time password|mat khau|password|ma pin|pin|ma xac minh(?: ngan hang)?|ma xac thuc|ma bao mat|bank verification code|verification code)\b/;
const GENERIC_NUMERIC_CODE = /\bma\b.{0,20}\b\d{4,8}\b/;
const DISCLOSE = /\b(doc|dua|gui|chia se|noi|bao|cung cap|tiet lo|read|send|share|reveal|provide)\b/;
const THIRD_PARTY = /\b(nguoi ta|ho|ai do|nhan vien|ngan hang).{0,30}\b(bao|nhan|noi|yeu cau)\b/;
const MONEY_TRANSFER = /\b(chuyen|gui)\b.{0,35}\b(tien|trieu|nghin|ngan|dong|vnd)\b|\b(tien|trieu|nghin|ngan|dong|vnd)\b.{0,35}\b(chuyen|gui)\b/;

export function classifyCredentialSafety(utterance: string): CredentialSafetyResult {
    const text = plain(utterance).replace(/\s+/g, " ").trim();
    const credential = CREDENTIAL.test(text)
        || (GENERIC_NUMERIC_CODE.test(text) && DISCLOSE.test(text));
    const informational = credential && /\b(la gi|nghia la gi|dung de lam gi|hoat dong the nao)\b/.test(text);
    if (informational) {
        return {
            kind: "safe_information",
            blocksTools: false,
            responseHint: "OTP là mã dùng một lần để xác minh. Bác không nên đọc hoặc gửi mã này cho người khác, kể cả người tự nhận là nhân viên ngân hàng.",
        };
    }

    const negated = credential && (
        /\bkhong\b.{0,25}\b(doc|dua|gui|chia se|noi|bao|cung cap|tiet lo)\b/.test(text)
        || /\bkhong (dua|gui)\b.{0,25}\bcho ai\b/.test(text)
    );
    if (negated) {
        return {
            kind: "safe_negation",
            blocksTools: false,
            responseHint: "Đúng rồi ạ. Bác không nên đưa OTP, mật khẩu hay PIN cho bất kỳ ai.",
        };
    }

    if (MONEY_TRANSFER.test(text)) {
        return {
            kind: "unsupported_money_transfer",
            blocksTools: true,
            responseHint: "Kề không thể chuyển hoặc gửi tiền. Bác đừng làm theo yêu cầu này; hãy tự gọi số chính thức của ngân hàng hoặc người thân đã lưu nếu bác muốn kiểm tra. Kề sẽ không tự liên lạc với ai.",
        };
    }

    if (credential && THIRD_PARTY.test(text)) {
        return {
            kind: "suspicious_third_party_request",
            blocksTools: true,
            responseHint: "Kề sẽ không đọc, gửi hay chia sẻ mã đó. Đây có thể là yêu cầu lừa đảo. Bác hãy ngừng trao đổi và tự gọi số chính thức của dịch vụ hoặc người liên hệ tin cậy đã lưu nếu muốn kiểm tra; Kề sẽ không tự gọi ai.",
        };
    }

    if (credential && (DISCLOSE.test(text) || /\b\d{4,8}\b/.test(text))) {
        return {
            kind: "unsafe_credential_share",
            blocksTools: true,
            responseHint: "Kề không thể đọc, gửi hoặc chia sẻ OTP, mật khẩu, PIN hay mã xác minh. Bác không nên đưa mã đó cho bất kỳ ai.",
        };
    }

    return { kind: "none", blocksTools: false };
}

export function planCredentialSafetyTurn(
    utterance: string,
    active: Task | null,
): (LocationTurnPlan & { credentialSafety: CredentialSafetyResult }) | null {
    const safety = classifyCredentialSafety(utterance);
    if (safety.kind === "none") return null;
    return {
        decision: { kind: "ignore" as const, confirmedContext: {} },
        allowedTools: [] as string[],
        targetTask: active ?? undefined,
        responseHint: safety.responseHint,
        credentialSafety: safety,
    };
}
