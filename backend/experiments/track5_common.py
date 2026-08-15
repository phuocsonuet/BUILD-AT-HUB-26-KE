"""Shared, research-only helpers for Track 5 experiments.

The production analyzer intentionally stays dependency-light and keeps its
decorrelated evidence statistic.  These helpers let experiments compare that
statistic with fitted alternatives without changing the production path.
"""

from __future__ import annotations

import math
from typing import Iterable

import numpy as np

from analysis.baseline import Baseline, HIGHER_IS_CONCERNING, LOWER_IS_CONCERNING, MetricDelta
from analysis.vi_analysis import INDEPENDENT_METRIC_GROUPS, _deviation_statistic


METRIC_SPEC: dict[str, tuple[float, float]] = {
    "syllables": (60, 12),
    "words": (45, 9),
    "response_length": (60, 12),
    "type_token_ratio": (0.62, 0.06),
    "filler_rate": (0.04, 0.015),
    "word_finding_rate": (0.02, 0.01),
    "vague_reference_rate": (0.02, 0.01),
    "pronoun_ratio": (0.10, 0.03),
    "repetition_ratio": (0.08, 0.03),
    "mean_utterance_length": (9.0, 2.0),
    "utterances": (7, 2),
    "pause_markers": (3, 1.5),
    "syllables_per_minute": (150, 20),
}

METRIC_ORDER = tuple(METRIC_SPEC)
METRIC_INDEX = {name: index for index, name in enumerate(METRIC_ORDER)}


def oriented_value(metric: str, value: float, median: float, spread: float) -> float:
    """Return a signed robust z-score where positive means adverse."""
    z = (value - median) / max(spread, 1e-9)
    if metric in LOWER_IS_CONCERNING:
        return -z
    if metric in HIGHER_IS_CONCERNING:
        return z
    return 0.0


def robust_scale(history: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Return per-metric medians and MAD-based spreads with production floors."""
    medians = np.median(history, axis=0)
    mads = np.median(np.abs(history - medians), axis=0)
    floors = np.array(
        [
            {
                "filler_rate": 0.01,
                "word_finding_rate": 0.01,
                "vague_reference_rate": 0.01,
                "repetition_ratio": 0.02,
                "pronoun_ratio": 0.02,
                "type_token_ratio": 0.03,
                "syllables_per_minute": 8.0,
                "mean_utterance_length": 1.0,
                "response_length": 8.0,
                "syllables": 8.0,
                "words": 6.0,
                "utterances": 1.0,
                "pause_markers": 1.0,
            }.get(name, 0.10 * abs(medians[index]) or 1e-6)
            for index, name in enumerate(METRIC_ORDER)
        ],
        dtype=float,
    )
    return medians, np.maximum(1.4826 * mads, floors)


def robust_z_matrix(history: np.ndarray) -> np.ndarray:
    """Transform raw history into signed, adverse-positive robust z-scores."""
    medians, spreads = robust_scale(history)
    values = (history - medians) / spreads
    for index, name in enumerate(METRIC_ORDER):
        if name in LOWER_IS_CONCERNING:
            values[:, index] *= -1
        elif name not in HIGHER_IS_CONCERNING:
            values[:, index] = 0.0
    return values


def deltas_for(history: np.ndarray, metrics: np.ndarray) -> list[MetricDelta]:
    """Use the same robust baseline comparison as production."""
    baseline = Baseline()
    for row in history:
        baseline.observe(dict(zip(METRIC_ORDER, row)))
    return baseline.compare(dict(zip(METRIC_ORDER, metrics)))


def group_score(deltas: Iterable[MetricDelta]) -> float:
    score, _ = _deviation_statistic(list(deltas))
    return score


def adverse_vector(deltas: Iterable[MetricDelta]) -> np.ndarray:
    """Map production deltas to an aligned adverse-positive vector."""
    vector = np.zeros(len(METRIC_ORDER), dtype=float)
    for delta in deltas:
        if delta.adverse:
            vector[METRIC_INDEX[delta.metric]] = max(0.0, abs(delta.z))
    return vector


def fit_regularized_inverse(history: np.ndarray, ridge: float = 0.10) -> np.ndarray:
    """Fit an inverse covariance matrix with small-sample regularisation."""
    z = robust_z_matrix(history)
    covariance = np.cov(z, rowvar=False, ddof=1)
    covariance = np.atleast_2d(covariance)
    diagonal = np.maximum(np.diag(covariance), 1e-6)
    covariance = covariance + np.diag(diagonal * ridge + 1e-6)
    return np.linalg.pinv(covariance)


def mahalanobis_score(vector: np.ndarray, inverse_covariance: np.ndarray) -> float:
    """Return a distance over adverse evidence only."""
    return float(math.sqrt(max(0.0, vector @ inverse_covariance @ vector)))


def normal_upper_tail(z: float) -> float:
    """One-sided N(0,1) upper-tail probability without scipy."""
    return 0.5 * math.erfc(float(z) / math.sqrt(2.0))


def benjamini_hochberg(vector: np.ndarray, q: float) -> tuple[int, float | None]:
    """Return rejected metric count and the largest rejected p-value."""
    p_values = sorted(normal_upper_tail(value) for value in vector if value > 0.0)
    if not p_values:
        return 0, None

    m = len(METRIC_ORDER)
    cutoff_index = 0
    cutoff = None
    for index, p_value in enumerate(p_values, start=1):
        if p_value <= q * index / m:
            cutoff_index = index
            cutoff = p_value
    return cutoff_index, cutoff


def pooled_quantile(values: Iterable[float], quantile: float) -> float:
    values = np.asarray(list(values), dtype=float)
    if values.size == 0:
        raise ValueError("cannot calibrate a threshold from no scores")
    return float(np.quantile(values, min(1.0, max(0.0, quantile))))


def correlated_standard_draws(rng: np.random.Generator, rows: int) -> np.ndarray:
    """Draw synthetic adverse-oriented errors with within-family correlation.

    This is deliberately a stress fixture, not a claim about Vietnamese elder
    speech. Correlated errors are included because duplicate/phonetic confusions
    are the failure mode the calibration comparison is meant to expose.
    """
    size = len(METRIC_ORDER)
    covariance = np.full((size, size), 0.05, dtype=float)
    np.fill_diagonal(covariance, 1.0)
    for group in INDEPENDENT_METRIC_GROUPS.values():
        indexes = [METRIC_INDEX[name] for name in group if name in METRIC_INDEX]
        for left in indexes:
            for right in indexes:
                if left != right:
                    covariance[left, right] = 0.70
    return rng.multivariate_normal(np.zeros(size), covariance, size=rows)


def raw_metrics_from_oriented_z(oriented_z: np.ndarray) -> np.ndarray:
    """Convert adverse-oriented standardized values into metric units."""
    medians = np.array([METRIC_SPEC[name][0] for name in METRIC_ORDER], dtype=float)
    spreads = np.array([METRIC_SPEC[name][1] for name in METRIC_ORDER], dtype=float)
    signs = np.array(
        [-1.0 if name in LOWER_IS_CONCERNING else 1.0 for name in METRIC_ORDER],
        dtype=float,
    )
    raw = medians + oriented_z * spreads * signs
    return np.maximum(raw, 0.0)
