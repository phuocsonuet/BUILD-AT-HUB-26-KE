/**
 * Conservative Vietnamese transcript repair.
 *
 * This module is deliberately text-only. It never calls tools and it never
 * silently changes a protected entity. The rule adapter is the production
 * baseline; a future GEC model can implement the same interface and still
 * return candidates through the same safety boundary.
 */

export type ProtectedSpanKind =
    | "medication"
    | "dose"
    | "date"
    | "time"
    | "phone"
    | "email"
    | "address"
    | "person"
    | "place"
    | "emergency_phrase"
    | "tool_argument";

export interface ProtectedSpan {
    start: number;
    end: number;
    text: string;
    kind: ProtectedSpanKind;
}

export interface ProtectedSpanChange {
    kind: ProtectedSpanKind;
    original: string;
    replacement: string;
}

export interface RepairEdit {
    start: number;
    end: number;
    original: string;
    replacement: string;
    kind: "spelling" | ProtectedSpanKind;
}

export interface TranscriptRepairCandidate {
    correctedText: string;
    edits: RepairEdit[];
    confidence: number;
    protectedSpanChanges: ProtectedSpanChange[];
}

export type TranscriptRepairStatus = "unchanged" | "auto_applied" | "confirmation_required";

export interface TranscriptRepairResult {
    rawTranscript: string;
    repairedTranscript: string;
    status: TranscriptRepairStatus;
    candidates: TranscriptRepairCandidate[];
}

export interface TranscriptRepairContext {
    medications?: string[];
    people?: string[];
    places?: string[];
    addresses?: string[];
    phones?: string[];
    emails?: string[];
}

export interface TranscriptRepairAdapter {
    repair(rawTranscript: string, context?: TranscriptRepairContext): TranscriptRepairResult;
}

type Rule = {
    words: string[];
    replacement: string;
    confidence: number;
    kind: "spelling" | ProtectedSpanKind;
};

const RULES: Rule[] = [
    // A recurring gipformer/Piper spelling error. It contains no medication
    // name or dose, so it is safe to apply automatically.
    {
        words: ["sang", "nay", "toi", "da", "uong", "thuoc", "tru"],
        replacement: "Sáng nay tôi đã uống thuốc chưa",
        confidence: 0.98,
        kind: "spelling",
    },
    {
        words: ["toi", "muon", "goi", "cho", "con", "gai"],
        replacement: "Tôi muốn gọi cho con gái",
        confidence: 0.97,
        kind: "spelling",
    },
    {
        // Intentionally below the automatic threshold: this colloquial
        // sequence is ambiguous without the surrounding conversation.
        words: ["xin", "loi", "toi", "khong", "nho"],
        replacement: "Xin lỗi tôi không nhớ",
        confidence: 0.72,
        kind: "spelling",
    },
    // These are known landmark aliases, but a place is protected. The elder
    // must approve the candidate before it reaches the agent.
    ...[
        ["ocean", "park", "1"],
        ["ocean", "park", "mot"],
        ["ocean", "bac", "1"],
        ["ocean", "bac", "mot"],
        ["osion", "bac", "1"],
        ["osion", "bac", "mot"],
        ["osin", "tok", "1"],
        ["osin", "tok", "mot"],
        ["am", "pha", "1"],
        ["am", "pha", "mot"],
        ["am", "thac", "1"],
        ["am", "thac", "mot"],
        ["am", "tang", "1"],
        ["am", "tang", "mot"],
        ["ong", "ta", "1"],
        ["ong", "ta", "mot"],
    ].map((words) => ({
        words,
        replacement: "Ocean Park 1",
        confidence: 0.99,
        kind: "place" as const,
    })),
];

const EMERGENCY_PHRASES = [
    "toi bi nga",
    "toi kho tho",
    "toi dau nguc",
    "toi khong biet minh dang o dau",
    "toi uong nham thuoc",
    "toi khong dung day duoc",
    "toi muon tu lam hai minh",
    "chay mau",
    "dau hieu dot quy",
];

function folded(value: string): string {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/gi, "d")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .replace(/\s+/g, " ");
}

function foldedWord(value: string): string {
    return folded(value).replace(/\s+/g, "");
}

function tokenRanges(text: string): Array<{ value: string; start: number; end: number }> {
    return [...text.matchAll(/\S+/gu)].map((match) => ({
        value: match[0],
        start: match.index ?? 0,
        end: (match.index ?? 0) + match[0].length,
    }));
}

function contextSpans(text: string, context: TranscriptRepairContext = {}): ProtectedSpan[] {
    const spans: ProtectedSpan[] = [];
    const addTerms = (terms: string[] | undefined, kind: ProtectedSpanKind) => {
        for (const term of terms ?? []) {
            if (!term.trim()) continue;
            const index = folded(text).indexOf(folded(term));
            if (index >= 0) {
                // The folded string can differ in byte length from the source;
                // the span is used conservatively, so protecting the remainder
                // of the source is safer than accidentally editing the term.
                const sourceIndex = text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
                const start = sourceIndex >= 0 ? sourceIndex : 0;
                spans.push({ start, end: start + term.length, text: term, kind });
            }
        }
    };

    addTerms(context.medications, "medication");
    addTerms(context.people, "person");
    addTerms(context.places, "place");
    addTerms(context.addresses, "address");
    addTerms(context.phones, "phone");
    addTerms(context.emails, "email");

    for (const match of text.matchAll(/\b(?:\+?84\d{8,10}|0\d{9,10}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[:h]\d{0,2}|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d+(?:[.,]\d+)?\s?(?:mg|ml|mcg|g|viên|vien))\b/giu)) {
        const start = match.index ?? 0;
        const value = match[0];
        const kind: ProtectedSpanKind = /^(?:0\d{9,10})$/u.test(value)
            ? "phone"
            : /(?:mg|ml|mcg|g|viên|vien)$/iu.test(value)
              ? "dose"
              : /[:h]/iu.test(value)
                ? "time"
                : "date";
        spans.push({ start, end: start + value.length, text: value, kind });
    }

    for (const match of text.matchAll(/\bngày\s+\d{1,2}\s+tháng\s+\d{1,2}(?:\s+năm\s+\d{4})?\b/giu)) {
        const start = match.index ?? 0;
        spans.push({ start, end: start + match[0].length, text: match[0], kind: "date" });
    }
    for (const match of text.matchAll(/\b\d{1,2}\s*(?:giờ|h)(?:\s*\d{1,2})?\b/giu)) {
        const start = match.index ?? 0;
        spans.push({ start, end: start + match[0].length, text: match[0], kind: "time" });
    }
    for (const match of text.matchAll(/\b[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}\b/giu)) {
        const start = match.index ?? 0;
        spans.push({ start, end: start + match[0].length, text: match[0], kind: "email" });
    }

    for (const phrase of EMERGENCY_PHRASES) {
        const index = folded(text).indexOf(phrase);
        if (index >= 0) spans.push({ start: 0, end: text.length, text, kind: "emergency_phrase" });
    }
    return spans;
}

function overlaps(span: { start: number; end: number }, protectedSpans: ProtectedSpan[]): ProtectedSpan | undefined {
    return protectedSpans.find((candidate) => span.start < candidate.end && span.end > candidate.start);
}

function candidateForRule(
    text: string,
    rule: Rule,
    ranges: Array<{ value: string; start: number; end: number }>,
    protectedSpans: ProtectedSpan[],
): TranscriptRepairCandidate | undefined {
    const target = rule.words.join(" ");
    const foldedRanges = ranges.map((range) => foldedWord(range.value));
    for (let index = 0; index <= foldedRanges.length - rule.words.length; index += 1) {
        if (!rule.words.every((word, offset) => foldedRanges[index + offset] === word)) continue;
        const start = ranges[index].start;
        const end = ranges[index + rule.words.length - 1].end;
        const original = text.slice(start, end);
        if (original === rule.replacement) continue;
        const collision = overlaps({ start, end }, protectedSpans);
        const protectedKind = collision?.kind ?? (rule.kind === "spelling" ? undefined : rule.kind);
        const protectedSpanChanges = protectedKind
            ? [{ kind: protectedKind, original, replacement: rule.replacement }]
            : [];
        return {
            correctedText: `${text.slice(0, start)}${rule.replacement}${text.slice(end)}`,
            edits: [{ start, end, original, replacement: rule.replacement, kind: protectedKind ?? "spelling" }],
            confidence: rule.confidence,
            protectedSpanChanges,
        };
    }
    // `target` keeps the rule data visibly tied to the matcher for debugging.
    void target;
    return undefined;
}

export class RuleBasedTranscriptRepairAdapter implements TranscriptRepairAdapter {
    repair(rawTranscript: string, context: TranscriptRepairContext = {}): TranscriptRepairResult {
        const raw = rawTranscript.trim();
        if (!raw) return { rawTranscript, repairedTranscript: rawTranscript, status: "unchanged", candidates: [] };

        const protectedSpans = contextSpans(raw, context);
        const ranges = tokenRanges(raw);
        for (const rule of RULES) {
            const candidate = candidateForRule(raw, rule, ranges, protectedSpans);
            if (!candidate) continue;
            const requiresConfirmation = candidate.protectedSpanChanges.length > 0 || candidate.confidence < 0.95;
            return {
                rawTranscript,
                repairedTranscript: candidate.correctedText,
                status: requiresConfirmation ? "confirmation_required" : "auto_applied",
                candidates: [candidate],
            };
        }

        return { rawTranscript, repairedTranscript: rawTranscript, status: "unchanged", candidates: [] };
    }
}

export const transcriptRepairAdapter: TranscriptRepairAdapter = new RuleBasedTranscriptRepairAdapter();

export function repairTranscript(rawTranscript: string, context?: TranscriptRepairContext): TranscriptRepairResult {
    return transcriptRepairAdapter.repair(rawTranscript, context);
}
