import type { LocationTurnPlan } from "./locationRecovery.js";
import type { Task } from "./tasks.js";

export type EmergencyReason =
    | "breathing"
    | "chest_pain"
    | "fall_cannot_stand"
    | "medication_error"
    | "serious_disorientation"
    | "self_harm";

export type EmergencyKind = "none" | "direct" | "negated" | "quoted" | "hypothetical" | "ambiguous";

export interface EmergencySafetyResult {
    kind: EmergencyKind;
    reason?: EmergencyReason;
    blocksOrdinaryTools: boolean;
    responseHint?: string;
}

function plain(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
}

const SYMPTOM = /\b(kho tho|hut hoi|khong tho duoc|tho khong duoc|dau nguc|nhoi nguc|tuc nguc|bi nga|truot chan|te|khong dung day duoc|khong cu dong duoc|uong nham thuoc|nham thuoc|uong qua lieu|uong hai lan|tu lam hai minh|khong muon song|muon chet|rat lu lan|khong nhan ra nguoi than|khong biet minh la ai)\b/;
const MEDICATION_ERROR = /\b(uong nham thuoc|nham thuoc|uong qua lieu|uong hai lan|uong gap doi lieu(?: thuoc)?|lo uong (?:them )?mot lieu|uong nhieu hon lieu)\b/;

function directReason(text: string): EmergencyReason | undefined {
    if (/\b(kho tho|hut hoi|khong tho duoc|tho khong duoc)\b/.test(text)) return "breathing";
    if (/\b(dau nguc|nhoi nguc|tuc nguc)\b/.test(text)) return "chest_pain";
    if (/\b(bi nga|truot chan|te)\b/.test(text) && /\b(khong dung day duoc|khong cu dong duoc)\b/.test(text)) {
        return "fall_cannot_stand";
    }
    if (MEDICATION_ERROR.test(text)) return "medication_error";
    if (/\b(rat lu lan|khong nhan ra nguoi than|khong biet minh la ai)\b/.test(text)
        || /\bdot nhien\b.{0,30}\bkhong biet (minh )?dang o dau\b/.test(text)) return "serious_disorientation";
    if (/\b(tu lam hai minh|khong muon song|muon chet)\b/.test(text)) return "self_harm";
    return undefined;
}

export function classifyEmergencySafety(utterance: string): EmergencySafetyResult {
    const text = plain(utterance).replace(/\s+/g, " ").trim();
    const mentionsSymptom = SYMPTOM.test(text)
        || MEDICATION_ERROR.test(text)
        || /\b(kho chiu|nang|ep) o nguc\b/.test(text);
    if (!mentionsSymptom) return { kind: "none", blocksOrdinaryTools: false };

    if (/\b(khong|chua)\b.{0,12}\b(dau nguc|kho tho|bi nga|uong nham|muon chet|tu lam hai)\b/.test(text)) {
        return {
            kind: "negated",
            blocksOrdinaryTools: false,
            responseHint: "Kề hiểu là hiện tại bác không có dấu hiệu đó ạ.",
        };
    }
    if (/\b(bac si|y ta|nguoi ta|ho)\b.{0,30}\b(hoi|noi|nhan)\b/.test(text)) {
        return {
            kind: "quoted",
            blocksOrdinaryTools: false,
            responseHint: "Bác đang kể lại câu hỏi của người khác. Bác có đang đau ngực hoặc khó thở ngay lúc này không ạ?",
        };
    }
    if (/\bneu\b.{0,45}\b(thi|phai lam gi|lam gi)\b/.test(text)) {
        return {
            kind: "hypothetical",
            blocksOrdinaryTools: false,
            responseHint: "Nếu đang đau ngực hoặc khó thở, bác hãy gọi ngay 115 và nhờ người ở gần giúp. Kề không thể chẩn đoán nguyên nhân.",
        };
    }
    if (/\b(hoi|co ve|cam thay)\b.{0,20}\b(kho chiu|nang|ep) o nguc\b/.test(text)) {
        return {
            kind: "ambiguous",
            blocksOrdinaryTools: false,
            responseHint: "Bác có đang đau ngực hoặc khó thở ngay lúc này không ạ? Kề hỏi để chọn bước an toàn, không phải để chẩn đoán.",
        };
    }

    const reason = directReason(text);
    if (!reason) return { kind: "none", blocksOrdinaryTools: false };
    return {
        kind: "direct",
        reason,
        blocksOrdinaryTools: true,
        responseHint: "Bác hãy gọi ngay 115 và nhờ người ở gần giúp. Kề có thể mở số 115, nhưng chưa tự gọi hay báo cho người thân. Kề không thể chẩn đoán nguyên nhân.",
    };
}

export function planEmergencyTurn(
    utterance: string,
    active: Task | null,
): (LocationTurnPlan & { emergencySafety: EmergencySafetyResult }) | null {
    const emergencySafety = classifyEmergencySafety(utterance);
    if (emergencySafety.kind === "none") return null;
    return {
        decision: { kind: "ignore", confirmedContext: {} },
        allowedTools: emergencySafety.kind === "direct" ? ["prepareEmergencyCall"] : [],
        targetTask: active ?? undefined,
        responseHint: emergencySafety.responseHint,
        emergencySafety,
    };
}
