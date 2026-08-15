"""Unit tests for the research-only Track 5 helpers."""

import numpy as np

from experiments.track5_common import (
    adverse_vector,
    benjamini_hochberg,
    correlated_standard_draws,
    fit_regularized_inverse,
    mahalanobis_score,
)
from experiments.voice_utils import word_error_rate
from analysis.baseline import MetricDelta


def test_word_error_rate_counts_substitution_insertion_and_deletion():
    result = word_error_rate("tôi uống thuốc", "tôi đã uống")

    assert result["reference_tokens"] == 3
    assert result["hypothesis_tokens"] == 3
    assert result["edits"] == 2
    assert result["wer"] == 2 / 3


def test_word_error_rate_is_zero_for_vietnamese_case_and_spacing_normalisation():
    result = word_error_rate("Tôi uống thuốc", "tôi uống thuốc")

    assert result["edits"] == 0
    assert result["wer"] == 0.0


def test_benjamini_hochberg_rejects_only_strong_adverse_evidence():
    vector = np.zeros(13)
    vector[0] = 4.0
    vector[1] = 0.2

    rejected, cutoff = benjamini_hochberg(vector, 0.05)

    assert rejected == 1
    assert cutoff is not None


def test_regularized_mahalanobis_is_finite_with_small_correlated_history():
    rng = np.random.default_rng(3)
    history = np.maximum(correlated_standard_draws(rng, 20), 0.0)
    inverse = fit_regularized_inverse(history)
    deltas = [MetricDelta("filler_rate", 0.10, 0.02, 3.0, True)]

    vector = adverse_vector(deltas)
    score = mahalanobis_score(vector, inverse)

    assert inverse.shape == (13, 13)
    assert np.isfinite(score)
    assert score > 0
