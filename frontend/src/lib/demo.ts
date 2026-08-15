/**
 * Stand-in data for the demo.
 *
 * The analytics service is behind an auth wall the demo deployment does not
 * configure, so on a demo machine half the dashboard has nothing to render and
 * the page reads as broken rather than as calm. These fill it.
 *
 * Used only when the agent reports `demoMode` — never as a fallback for a
 * service that is merely down, because a caregiver must never be shown invented
 * numbers about a real person. Everything here is additionally labelled "Số
 * liệu minh hoạ" wherever it surfaces.
 *
 * Delete this file and its three call sites in app/caregiver/page.tsx to remove
 * the demo entirely.
 */

import type { Analysis, Reading, Trend } from "./api";

const NOW = new Date().toISOString();

export const DEMO_READINGS: Reading[] = [
    { metric: "steps", value: 3400, unit: "bước", source: "demo", provider: null, recorded_at: NOW },
    { metric: "sleep_hours", value: 6.4, unit: "giờ", source: "demo", provider: null, recorded_at: NOW },
    { metric: "sleep_efficiency", value: 88, unit: "%", source: "demo", provider: null, recorded_at: NOW },
    { metric: "resting_heart_rate", value: 68, unit: "bpm", source: "demo", provider: null, recorded_at: NOW },
    { metric: "hrv_ms", value: 32, unit: "ms", source: "demo", provider: null, recorded_at: NOW },
    { metric: "spo2_percent", value: 97, unit: "%", source: "demo", provider: null, recorded_at: NOW },
];

/** Seven days of shape behind a reading. Decoration, and only ever demo data. */
export const DEMO_SPARK: Record<string, number[]> = {
    steps: [0.55, 0.8, 0.45, 0.7, 0.95, 0.4, 0.65],
    sleep_hours: [0.7, 0.65, 0.85, 0.5, 0.75, 0.6, 0.8],
    sleep_efficiency: [0.8, 0.85, 0.75, 0.9, 0.7, 0.85, 0.88],
    resting_heart_rate: [0.6, 0.65, 0.55, 0.7, 0.6, 0.62, 0.58],
    hrv_ms: [0.5, 0.45, 0.6, 0.4, 0.55, 0.5, 0.45],
    spo2_percent: [0.9, 0.92, 0.88, 0.95, 0.9, 0.93, 0.97],
    recovery_score: [0.45, 0.6, 0.55, 0.75, 0.5, 0.65, 0.64],
    heart_rate: [0.65, 0.7, 0.6, 0.75, 0.68, 0.72, 0.74],
    strain: [0.4, 0.55, 0.35, 0.6, 0.8, 0.45, 0.74],
};

/**
 * One analysed conversation. Deliberately not NORMAL and not URGENT: the
 * interesting state to demo is the one where the family is asked to notice
 * something without being told what it means.
 */
export const DEMO_ANALYSIS: Analysis = {
    session_id: "demo-session",
    session_date: NOW.slice(0, 10),
    risk_level: "OBSERVE",
    confidence: 0.72,
    // The demo transcript is not produced by an STT provider, so it must not
    // claim a recognition-confidence score.
    quality: { sufficient: true, syllables: 412, duration_sec: 186, rms: 0.08 },
    metrics: { filler_rate: 0.09, word_finding_rate: 0.04, syllables_per_minute: 132 },
    observations: [],
    baseline_comparison: {
        established: false,
        sessions_recorded: 2,
        sessions_needed: 5,
        deltas: [],
    },
    limitations: [
        "limitation.not_a_diagnosis",
        "limitation.experimental_indicator",
        "limitation.single_session",
        "limitation.no_asr_confidence",
    ],
    recommended_action: "observe_next_sessions",
    labels: ["communication.label.pattern_change"],
    urgent_findings: [],
    human_review: { required: false, reviewed: false, reviewed_by: null, reviewed_at: null },
    is_diagnosis: false,
    disclaimer_key: "communication.not_a_diagnosis",
    caregiver_summary:
        "Chưa đủ dữ liệu để so sánh với thói quen tương tác trước đó của chính bà Lan.",
};

export const DEMO_TREND_7: Trend = {
    direction: "changing",
    sessions: 6,
    window_days: 7,
    metric_changes: {
        syllables_per_minute: { before: 158, after: 132, percent_change: -16 },
        filler_rate: { before: 0.05, after: 0.09, percent_change: 18 },
    },
};

export const DEMO_TREND_30: Trend = {
    direction: "stable",
    sessions: 21,
    window_days: 30,
    metric_changes: {
        syllables_per_minute: { before: 154, after: 149, percent_change: -3 },
        type_token_ratio: { before: 0.59, after: 0.61, percent_change: 2 },
    },
};
