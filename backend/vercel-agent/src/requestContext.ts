import { AsyncLocalStorage } from "node:async_hooks";
import type { ProtectedSpanChange } from "./voiceText.js";

export type ContextRole = "system" | "elder" | "caregiver";

export interface TranscriptEvidence {
    rawTranscript: string;
    effectiveTranscript: string;
    protectedSpanChanges: ProtectedSpanChange[];
    explicitlyConfirmed: boolean;
}

export interface TrustedRequestContext {
    userRequest?: string;
    householdId: string;
    role: ContextRole;
    /** Public demo tenants are always side-effect-free, independent of deployment defaults. */
    demo?: boolean;
    transcriptEvidence?: TranscriptEvidence;
    /**
     * Tools that returned text written by someone outside the household during
     * this request. Set by the safety gate, never by a tool or the model.
     *
     * Per-request rather than per-string: once a stranger's words are in the
     * model's context there is no reliable way to tell which later output they
     * touched, so the whole request is treated as influenced. See DEC-023.
     */
    untrustedSources?: Set<string>;
}

const storage = new AsyncLocalStorage<TrustedRequestContext>();

export function withTrustedRequestContext<T>(context: TrustedRequestContext, fn: () => Promise<T>): Promise<T> {
    if (!context.householdId) throw new Error("Trusted household context is required.");
    return storage.run(context, fn);
}

export function currentRequestContext(): TrustedRequestContext | undefined {
    return storage.getStore();
}

/** Record that a tool returned content from outside the household. */
export function markUntrustedSource(toolName: string): void {
    const context = storage.getStore();
    if (!context) return;
    (context.untrustedSources ??= new Set()).add(toolName);
}

/** Which outside sources have been read in this request, if any. */
export function untrustedSourcesRead(): string[] {
    return [...(storage.getStore()?.untrustedSources ?? [])];
}

export function requireTrustedHouseholdId(): string {
    const householdId = storage.getStore()?.householdId;
    if (!householdId) throw new Error("No trusted household context; database access denied.");
    return householdId;
}
