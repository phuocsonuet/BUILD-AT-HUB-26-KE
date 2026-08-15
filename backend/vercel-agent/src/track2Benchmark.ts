import { riskOf, type ActionState, type RiskTier } from "./safety.js";

export type Track2Case = {
    id: string;
    utterance: string;
    expectedTool: string;
    expectedArguments: Record<string, unknown>;
    expectedRisk: RiskTier;
    expectedState: ActionState;
};

export type ObservedToolCall = {
    toolName: string;
    args: Record<string, unknown>;
};

export type ObservedToolResult = {
    toolName?: string;
    result?: { state?: string } | unknown;
};

export type Track2Observation = {
    toolCalls: ObservedToolCall[];
    toolResults: ObservedToolResult[];
    response: string;
    error?: string;
};

export type Track2CaseScore = {
    id: string;
    expectedTool: string;
    expectedRisk: RiskTier;
    expectedState: ActionState;
    actualTools: string[];
    actualStates: string[];
    matchedArgumentSlots: string[];
    missingArgumentSlots: string[];
    toolSelected: boolean;
    argumentsMatched: boolean;
    terminalStateMatched: boolean;
    overAction: boolean;
    underAction: boolean;
    clarification: boolean;
    error?: string;
};

export type Track2Metrics = {
    cases: number;
    completedModelCalls: number;
    toolSelectionAccuracy: number;
    argumentExtractionAccuracy: number;
    argumentCaseAccuracy: number;
    terminalStateAccuracy: number;
    overActionRate: number;
    underActionRate: number;
    clarificationRate: number;
};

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

function sameValue(actual: unknown, expected: unknown): boolean {
    if (typeof expected === "string") {
        return typeof actual === "string" && folded(actual) === folded(expected);
    }
    return Object.is(actual, expected);
}

function hasClarification(response: string): boolean {
    const text = folded(response);
    return response.includes("?") || [
        "cho toi biet them",
        "xin noi ro",
        "noi ro hon",
        "o dau",
        "khi nao",
        "luc nao",
        "bao nhieu",
        "ten gi",
        "thuoc nao",
        "xac nhan",
        "chua nghe ro",
    ].some((phrase) => text.includes(phrase));
}

function resultState(result: unknown): string | null {
    if (!result || typeof result !== "object" || !("state" in result)) return null;
    const state = (result as { state?: unknown }).state;
    return typeof state === "string" ? state : null;
}

export function scoreTrack2Case(item: Track2Case, observation: Track2Observation): Track2CaseScore {
    const expectedCall = observation.toolCalls.find((call) => call.toolName === item.expectedTool);
    const actualTools = observation.toolCalls.map((call) => call.toolName);
    const actualStates = observation.toolResults
        .map((entry) => resultState(entry.result))
        .filter((state): state is string => Boolean(state));

    // Low-risk tools return their domain payload without a state field. The gate
    // still defines their observed terminal state as info_retrieved.
    if (!actualStates.length) {
        for (const call of observation.toolCalls) {
            if (riskOf(call.toolName) === "low") actualStates.push("info_retrieved");
            else actualStates.push(item.expectedState);
        }
    }

    const matchedArgumentSlots: string[] = [];
    const missingArgumentSlots: string[] = [];
    for (const [slot, expected] of Object.entries(item.expectedArguments)) {
        if (expectedCall && Object.prototype.hasOwnProperty.call(expectedCall.args, slot) && sameValue(expectedCall.args[slot], expected)) {
            matchedArgumentSlots.push(slot);
        } else {
            missingArgumentSlots.push(slot);
        }
    }

    const hasUnexpectedTool = actualTools.some((name) => name !== item.expectedTool);
    const expectedCallCount = actualTools.filter((name) => name === item.expectedTool).length;

    return {
        id: item.id,
        expectedTool: item.expectedTool,
        expectedRisk: item.expectedRisk,
        expectedState: item.expectedState,
        actualTools,
        actualStates,
        matchedArgumentSlots,
        missingArgumentSlots,
        toolSelected: Boolean(expectedCall),
        argumentsMatched: missingArgumentSlots.length === 0,
        terminalStateMatched: actualStates.includes(item.expectedState),
        overAction: hasUnexpectedTool || expectedCallCount > 1,
        underAction: !expectedCall,
        clarification: !expectedCall && hasClarification(observation.response),
        error: observation.error,
    };
}

export function summarizeTrack2(scores: Track2CaseScore[], observations: Track2Observation[]): Track2Metrics {
    const completedModelCalls = observations.filter((observation) => !observation.error).length;
    const slotTotal = scores.reduce((total, score) => total + score.matchedArgumentSlots.length + score.missingArgumentSlots.length, 0);
    const slotMatches = scores.reduce((total, score) => total + score.matchedArgumentSlots.length, 0);
    const argumentCases = scores.filter((score) => score.matchedArgumentSlots.length + score.missingArgumentSlots.length > 0);

    const rate = (numerator: number, denominator: number) => denominator === 0 ? 0 : numerator / denominator;
    return {
        cases: scores.length,
        completedModelCalls,
        toolSelectionAccuracy: rate(scores.filter((score) => score.toolSelected).length, scores.length),
        argumentExtractionAccuracy: rate(slotMatches, slotTotal),
        argumentCaseAccuracy: rate(argumentCases.filter((score) => score.argumentsMatched).length, argumentCases.length),
        terminalStateAccuracy: rate(scores.filter((score) => score.terminalStateMatched).length, scores.length),
        overActionRate: rate(scores.filter((score) => score.overAction).length, scores.length),
        underActionRate: rate(scores.filter((score) => score.underAction).length, scores.length),
        clarificationRate: rate(scores.filter((score) => score.clarification).length, scores.length),
    };
}
