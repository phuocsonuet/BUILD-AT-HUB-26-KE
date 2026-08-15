"""Compare three Track 5 alert statistics on a controlled synthetic fixture.

This script is deliberately separate from the production analyzer.  It compares
the current reviewed-group statistic with a fitted Mahalanobis distance and a
Benjamini--Hochberg multiple-testing baseline.  The generated data include
within-family correlation to stress the exact duplication problem Track 5 is
trying to measure.

Run from the repository root:

    uv run --directory backend python experiments/track5_calibration.py

The synthetic covariance is a research fixture, not a clinical estimate.
"""

from __future__ import annotations

import json
import os
import sys

import numpy as np

BACKEND_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO_ROOT = os.path.abspath(os.path.join(BACKEND_ROOT, ".."))
sys.path.insert(0, BACKEND_ROOT)
sys.path.insert(0, REPO_ROOT)

from analysis import vi_analysis as V
from experiments.track5_common import (  # type: ignore[import-not-found]
    METRIC_ORDER,
    adverse_vector,
    benjamini_hochberg,
    correlated_standard_draws,
    deltas_for,
    fit_regularized_inverse,
    group_score,
    mahalanobis_score,
    pooled_quantile,
    raw_metrics_from_oriented_z,
)


WARMUP_SESSIONS = int(os.environ.get("TRACK5_CALIBRATION_WARMUP", "20"))
CALIBRATION_SPEAKERS = int(os.environ.get("TRACK5_CALIBRATION_SPEAKERS", "250"))
EVALUATION_SPEAKERS = int(os.environ.get("TRACK5_CALIBRATION_EVAL_SPEAKERS", "500"))
SESSIONS = int(os.environ.get("TRACK5_CALIBRATION_SESSIONS", "20"))
SEED = int(os.environ.get("TRACK5_CALIBRATION_SEED", "5"))
EFFECTS = (0.0, 0.5, 1.0, 1.5, 2.0)
STABLE_ALERT_BUDGET = V.STABLE_ALERT_BUDGET


def make_history(rng: np.random.Generator) -> np.ndarray:
    return raw_metrics_from_oriented_z(correlated_standard_draws(rng, WARMUP_SESSIONS))


def make_session(rng: np.random.Generator, shift_sd: float) -> np.ndarray:
    return raw_metrics_from_oriented_z(correlated_standard_draws(rng, 1)[0] + shift_sd)


def scores(history: np.ndarray, metrics: np.ndarray, inverse_covariance: np.ndarray) -> dict[str, object]:
    deltas = deltas_for(history, metrics)
    vector = adverse_vector(deltas)
    return {
        "group": group_score(deltas),
        "mahalanobis": mahalanobis_score(vector, inverse_covariance),
        "bh_vector": vector,
    }


def collect_null_scores() -> tuple[list[float], list[np.ndarray]]:
    rng = np.random.default_rng(SEED)
    mahalanobis_scores: list[float] = []
    vectors: list[np.ndarray] = []
    for _ in range(CALIBRATION_SPEAKERS):
        history = make_history(rng)
        inverse_covariance = fit_regularized_inverse(history)
        for _ in range(SESSIONS):
            result = scores(history, make_session(rng, 0.0), inverse_covariance)
            mahalanobis_scores.append(float(result["mahalanobis"]))
            vectors.append(result["bh_vector"])  # type: ignore[arg-type]
    return mahalanobis_scores, vectors


def choose_bh_q(vectors: list[np.ndarray]) -> float:
    """Choose the largest BH q whose synthetic null stays within budget."""
    candidates = np.geomspace(1e-5, 0.20, 80)
    chosen = float(candidates[0])
    for q in candidates:
        alerted = sum(benjamini_hochberg(vector, float(q))[0] > 0 for vector in vectors)
        if alerted / max(len(vectors), 1) <= STABLE_ALERT_BUDGET:
            chosen = float(q)
    return chosen


def tier(score: float, observe: float, follow_up: float) -> str:
    if score >= follow_up:
        return V.FOLLOW_UP
    if score >= observe:
        return V.OBSERVE
    return V.NORMAL


def rates_for_method(
    method: str,
    observe_threshold: float | None,
    follow_up_threshold: float | None,
    bh_q: float | None,
) -> dict[str, dict[str, float]]:
    rng = np.random.default_rng(SEED + 100)
    results: dict[str, dict[str, float]] = {}
    for effect in EFFECTS:
        counts = {V.NORMAL: 0, V.OBSERVE: 0, V.FOLLOW_UP: 0}
        total = 0
        for _ in range(EVALUATION_SPEAKERS):
            history = make_history(rng)
            inverse_covariance = fit_regularized_inverse(history)
            for _ in range(SESSIONS):
                result = scores(history, make_session(rng, effect), inverse_covariance)
                if method == "group":
                    risk = tier(
                        float(result["group"]),
                        V.STATISTIC_OBSERVE_THRESHOLD,
                        V.STATISTIC_FOLLOW_UP_THRESHOLD,
                    )
                elif method == "mahalanobis":
                    risk = tier(float(result["mahalanobis"]), observe_threshold or 0.0, follow_up_threshold or 0.0)
                else:
                    rejected, _ = benjamini_hochberg(result["bh_vector"], bh_q or 0.0)  # type: ignore[arg-type]
                    risk = V.FOLLOW_UP if rejected >= 2 else V.OBSERVE if rejected else V.NORMAL
                counts[risk] += 1
                total += 1
        results[str(effect)] = {
            "observe": counts[V.OBSERVE] / total,
            "follow_up": counts[V.FOLLOW_UP] / total,
            "any": (counts[V.OBSERVE] + counts[V.FOLLOW_UP]) / total,
            "sessions": total,
        }
    return results


def main() -> None:
    null_mahalanobis, null_vectors = collect_null_scores()
    mahal_observe = pooled_quantile(null_mahalanobis, 1.0 - STABLE_ALERT_BUDGET)
    mahal_follow = pooled_quantile(null_mahalanobis, 1.0 - STABLE_ALERT_BUDGET / 2.0)
    bh_q = choose_bh_q(null_vectors)
    bh_null = sum(benjamini_hochberg(vector, bh_q)[0] > 0 for vector in null_vectors) / len(null_vectors)

    methods: dict[str, dict] = {
        "group_statistic": {
            "thresholds": {
                "observe": V.STATISTIC_OBSERVE_THRESHOLD,
                "follow_up": V.STATISTIC_FOLLOW_UP_THRESHOLD,
            },
            "rates": rates_for_method("group", None, None, None),
        },
        "mahalanobis": {
            "thresholds": {"observe": mahal_observe, "follow_up": mahal_follow},
            "rates": rates_for_method("mahalanobis", mahal_observe, mahal_follow, None),
        },
        "benjamini_hochberg": {
            "q": bh_q,
            "null_any_alert_rate": bh_null,
            "rates": rates_for_method("bh", None, None, bh_q),
        },
    }

    output = {
        "experiment": "track5_calibration_comparison",
        "seed": SEED,
        "warmup_sessions": WARMUP_SESSIONS,
        "calibration_speakers": CALIBRATION_SPEAKERS,
        "evaluation_speakers": EVALUATION_SPEAKERS,
        "sessions_per_speaker": SESSIONS,
        "metric_count": len(METRIC_ORDER),
        "stable_alert_budget": STABLE_ALERT_BUDGET,
        "correlation_fixture": "0.70 within reviewed evidence families, 0.05 otherwise",
        "methods": methods,
    }
    print("TRACK5_CALIBRATION_JSON=" + json.dumps(output, ensure_ascii=True, sort_keys=True))


if __name__ == "__main__":
    main()
