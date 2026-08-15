import {
  summarizeTrack2,
  type Track2CaseScore,
  type Track2Metrics,
  type Track2Observation,
} from "./track2Benchmark.js";

export type Track4Domain =
  | "medication"
  | "contacts"
  | "profile"
  | "bills"
  | "checkin"
  | "rides"
  | "messaging"
  | "appointments"
  | "weather";

export const SPECIALIST_TOOL_NAMES: Record<Track4Domain, string[]> = {
  medication: [
    "getMedications",
    "addMedication",
    "logMedicationTaken",
    "getMedicationLog",
    "requestRefill",
    "getRefillRequests",
  ],
  contacts: ["getEmergencyContacts", "addEmergencyContact", "updateEmergencyContact"],
  profile: ["getUserProfile"],
  bills: ["getBillReminders", "addBillReminder", "markBillPaid"],
  checkin: ["recordCheckin", "getTodayCheckin"],
  rides: ["getVietnamRidePrices", "getLastVietnamRideLookup", "requestRide"],
  messaging: ["getRecentEmails", "searchEmails", "sendEmail"],
  appointments: [
    "getEventTypes",
    "getAvailableSlots",
    "bookAppointment",
    "getUpcomingAppointments",
  ],
  weather: ["getWeather"],
};

const DOMAIN_BY_TOOL = new Map<string, Track4Domain>(
  Object.entries(SPECIALIST_TOOL_NAMES).flatMap(([domain, tools]) =>
    tools.map((toolName) => [toolName, domain as Track4Domain] as const),
  ),
);

export function expectedDomainForTool(toolName: string): Track4Domain | null {
  return DOMAIN_BY_TOOL.get(toolName) ?? null;
}

export function parseRoute(text: string): Track4Domain | null {
  const match = text.match(/(?:route|domain)\s*[:=]\s*([a-z_]+)/i);
  const candidate = match?.[1]?.toLowerCase();
  if (!candidate) return null;
  return Object.prototype.hasOwnProperty.call(SPECIALIST_TOOL_NAMES, candidate)
    ? (candidate as Track4Domain)
    : null;
}

export type Track4RouteDecision = {
  domains: Track4Domain[];
  confidence: "high" | "low" | null;
};

/** Parse the constrained v2 router format without trusting free-form prose. */
export function parseRouteDecision(text: string): Track4RouteDecision {
  const routeMatch = text.match(/routes?\s*[:=]\s*([a-z_,\s]+)/i);
  const domains = [...new Set(
    (routeMatch?.[1] ?? "")
      .split(/[\s,]+/)
      .map((candidate) => candidate.trim().toLowerCase())
      .filter((candidate): candidate is Track4Domain =>
        Object.prototype.hasOwnProperty.call(SPECIALIST_TOOL_NAMES, candidate),
      ),
  )];
  const confidenceMatch = text.match(/confidence\s*[:=]\s*(high|low)/i);
  return {
    domains,
    confidence: confidenceMatch?.[1]?.toLowerCase() as "high" | "low" | undefined ?? null,
  };
}

export type Track4TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export const EMPTY_TOKEN_USAGE: Track4TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
};

export type Track4Run = {
  scores: Track2CaseScore[];
  observations: Track2Observation[];
  latencyMs: number[];
  tokenUsage: Track4TokenUsage[];
  modelCalls: number;
  routerCorrect?: boolean[];
  routerLatencyMs?: number[];
  routerTokenUsage?: Track4TokenUsage[];
  fallbackCount?: number;
  multiDomainRoutes?: number;
};

export type Track4Metrics = Track2Metrics & {
  modelCalls: number;
  averageLatencyMs: number;
  p50LatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  averageTokensPerCase: number;
  routerAccuracy: number | null;
  averageRouterLatencyMs: number | null;
  averageSpecialistLatencyMs: number | null;
  totalRouterTokens: number;
  fallbackCount: number;
  multiDomainRouteRate: number | null;
};

function average(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function p50(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function sumUsage(usages: Track4TokenUsage[]): Track4TokenUsage {
  return usages.reduce(
    (total, usage) => ({
      inputTokens: total.inputTokens + usage.inputTokens,
      outputTokens: total.outputTokens + usage.outputTokens,
      totalTokens: total.totalTokens + usage.totalTokens,
    }),
    { ...EMPTY_TOKEN_USAGE },
  );
}

export function summarizeTrack4(run: Track4Run): Track4Metrics {
  const base = summarizeTrack2(run.scores, run.observations);
  const usage = sumUsage(run.tokenUsage);
  const routerUsage = sumUsage(run.routerTokenUsage ?? []);
  const specialistLatency = run.routerLatencyMs
    ? run.latencyMs.map((total, index) => Math.max(0, total - (run.routerLatencyMs?.[index] ?? 0)))
    : [];
  const routerCorrect = run.routerCorrect ?? [];

  return {
    ...base,
    modelCalls: run.modelCalls,
    averageLatencyMs: average(run.latencyMs),
    p50LatencyMs: p50(run.latencyMs),
    totalInputTokens: usage.inputTokens,
    totalOutputTokens: usage.outputTokens,
    totalTokens: usage.totalTokens,
    averageTokensPerCase: run.scores.length ? usage.totalTokens / run.scores.length : 0,
    routerAccuracy: routerCorrect.length
      ? routerCorrect.filter(Boolean).length / routerCorrect.length
      : null,
    averageRouterLatencyMs: run.routerLatencyMs ? average(run.routerLatencyMs) : null,
    averageSpecialistLatencyMs: run.routerLatencyMs ? average(specialistLatency) : null,
    totalRouterTokens: routerUsage.totalTokens,
    fallbackCount: run.fallbackCount ?? 0,
    multiDomainRouteRate: run.multiDomainRoutes === undefined || !run.scores.length
      ? null
      : run.multiDomainRoutes / run.scores.length,
  };
}
