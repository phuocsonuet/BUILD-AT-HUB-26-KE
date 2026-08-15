"""Vietnamese communication analysis.

The first test here is the one that matters most: the module this replaces
produced plausible-looking numbers from Vietnamese input while actually seeing
almost no words at all. Nothing about that failure was visible — no exception, no
empty output, just wrong scores. So the tokenizer gets pinned down first.
"""

import unicodedata

import pytest

from analysis import vi_text
from analysis.baseline import MIN_SESSIONS_FOR_BASELINE, Baseline, MetricDelta
from analysis.vi_analysis import FOLLOW_UP, NORMAL, OBSERVE, URGENT, _deviation_statistic, analyze, analyze_trend

# A normal check-in answer, ~40 syllables, no distress.
CALM = (
    "Sáng nay tôi thức dậy lúc sáu giờ, ăn sáng với cháo và uống thuốc huyết áp rồi. "
    "Sau đó tôi ra vườn tưới cây một lúc. Trời hôm nay mát nên tôi thấy dễ chịu lắm. "
    "Chiều nay con gái tôi sẽ gọi điện về hỏi thăm."
)


# ---------------------------------------------------------------------------
# Tokenizer — the regression that motivated this whole module
# ---------------------------------------------------------------------------


def test_diacritics_are_not_token_boundaries():
    """The old tokenizer turned this into ['t','i','kh','ng','nh']."""
    assert vi_text.syllables("Tôi không nhớ") == ["tôi", "không", "nhớ"]


def test_syllable_count_is_accurate_on_real_sentences():
    text = "Bà Lan uống thuốc huyết áp lúc tám giờ sáng"
    assert vi_text.syllables(text) == [
        "bà", "lan", "uống", "thuốc", "huyết", "áp", "lúc", "tám", "giờ", "sáng",
    ]


def test_nfc_normalisation_makes_equal_text_compare_equal():
    """Precomposed vs combining forms look identical and must count as one word.

    The decomposed form is built with NFD rather than written as a literal:
    this source file is itself saved as NFC, so a pasted "decomposed" literal
    would be normalised on the way in and the test would prove nothing.
    """
    precomposed = unicodedata.normalize("NFC", "uống thuốc")
    decomposed = unicodedata.normalize("NFD", "uống thuốc")

    assert precomposed != decomposed, "the two forms must really differ byte-wise"
    assert vi_text.syllables(precomposed) == vi_text.syllables(decomposed)
    # The consequence that matters: vocabulary counts do not split in two.
    assert len(set(vi_text.words(precomposed + " " + decomposed))) == 2


def test_compounds_count_as_one_word():
    """'bệnh viện' is one word written as two syllables."""
    assert vi_text.words("đi bệnh viện") == ["đi", "bệnh_viện"]
    assert len(vi_text.syllables("đi bệnh viện")) == 3
    assert len(vi_text.words("đi bệnh viện")) == 2


def test_strip_tones_is_only_for_fuzzy_matching():
    # Five distinct words collapse to one — which is exactly why this must never
    # be used for meaning, only for tolerant comparison.
    assert {vi_text.strip_tones(w) for w in ("má", "mà", "mả", "mã", "mạ")} == {"ma"}
    assert vi_text.strip_tones("đường") == "duong"


def test_filler_does_not_match_inside_a_longer_word():
    """'à' must not match inside 'bà' — the classic Vietnamese counting bug."""
    count, _ = vi_text.count_phrases("bà Lan đã ăn cơm", ("à",))
    assert count == 0

    count, _ = vi_text.count_phrases("à, tôi nhớ rồi", ("à",))
    assert count == 1


def test_utterances_split_without_punctuation():
    """gipformer emits no punctuation, so clause markers must carry the split."""
    unpunctuated = "tôi đi chợ mua cá rồi tôi về nhà nấu cơm nhưng tôi quên mua rau"
    units = vi_text.utterances(unpunctuated)
    assert len(units) >= 3, f"expected multiple clauses, got {units}"


# ---------------------------------------------------------------------------
# Urgent phrases
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "utterance,reason",
    [
        ("Tôi bị ngã.", "fall"),
        ("Tôi khó thở.", "breathing"),
        ("Tôi đau ngực.", "chest_pain"),
        ("Tôi không biết mình đang ở đâu.", "disorientation"),
        ("Tôi uống nhầm thuốc.", "medication_error"),
        ("Tôi không đứng dậy được.", "cannot_get_up"),
        ("Tôi muốn tự làm hại mình.", "self_harm"),
    ],
)
def test_every_required_urgent_phrase_is_detected(utterance, reason):
    hits = vi_text.find_urgent(utterance)
    assert reason in {h["reason"] for h in hits}, f"missed {reason} in {utterance!r}"


def test_urgent_bypasses_quality_gate_and_escalates():
    """A five-word cry for help must not be dismissed as 'insufficient audio'."""
    result = analyze("Tôi bị ngã.", duration_sec=2.0, rms=0.2)

    assert result.risk_level == URGENT
    assert result.recommended_action == "contact_immediately"
    assert result.human_review["required"] is True
    assert result.urgent_findings


def test_urgent_result_never_diagnoses():
    result = analyze("Tôi đau ngực và khó thở.", duration_sec=4.0, rms=0.2)
    payload = result.as_dict()

    assert payload["is_diagnosis"] is False
    assert "limitation.not_a_diagnosis" in payload["limitations"]
    # It reports the words, not a cause.
    assert "limitation.urgent_no_cause" in payload["limitations"]


def test_calm_speech_is_not_flagged_urgent():
    assert vi_text.find_urgent(CALM) == []
    assert analyze(CALM, duration_sec=20.0, rms=0.15).risk_level != URGENT


# ---------------------------------------------------------------------------
# Quality gating
# ---------------------------------------------------------------------------


def test_reported_symptoms_survive_the_quality_gate():
    """The spec's Scenario 5 utterance is ~16 syllables — under MIN_SYLLABLES.

    Found by running the demo script: the quality gate silently swallowed it and
    returned NORMAL with no alert, so the single most useful thing the elder said
    that day produced nothing for the family. Symptom mentions are now exempt.
    """
    result = analyze(
        "Tôi hơi chóng mặt và không nhớ sáng nay đã uống thuốc chưa.",
        duration_sec=9.0,
        rms=0.15,
    )

    assert result.quality["sufficient"] is False, "sample really is too short to score"
    assert result.risk_level == FOLLOW_UP, "but the symptom must still reach the family"
    assert result.recommended_action == "family_check_in"
    assert result.human_review["required"] is True

    reasons = {c["reason"] for c in result.concern_findings}
    assert "dizziness" in reasons
    assert "medication_uncertainty" in reasons


def test_every_path_states_it_is_not_a_diagnosis():
    """Including the insufficient-quality path, which used to omit it."""
    for transcript, duration in [
        (CALM, 20.0),                                          # scored
        ("Vâng.", 1.5),                                        # too short
        ("Tôi hơi chóng mặt.", 4.0),                           # short + concern
        ("Tôi bị ngã.", 2.0),                                  # urgent
    ]:
        result = analyze(transcript, duration_sec=duration, rms=0.15)
        assert "limitation.not_a_diagnosis" in result.limitations, f"missing on: {transcript!r}"
        assert result.as_dict()["is_diagnosis"] is False


def test_concern_in_a_scoreable_session_still_escalates():
    """A statistically quiet session with a reported symptom is not 'normal'."""
    baseline = _established_baseline()
    with_symptom = CALM + " Nhưng hôm nay tôi hơi chóng mặt và đau đầu."

    result = analyze(with_symptom, duration_sec=24.0, rms=0.15, baseline=baseline, update_baseline=False)

    assert result.risk_level in (FOLLOW_UP, URGENT)
    assert result.recommended_action == "family_check_in"
    assert {c["reason"] for c in result.concern_findings} >= {"dizziness", "pain"}


def test_concerns_are_not_invented_from_calm_speech():
    assert vi_text.find_concerns(CALM) == []
    assert analyze(CALM, duration_sec=20.0, rms=0.15).concern_findings == []


def test_concern_never_names_a_disease():
    result = analyze("Tôi hơi chóng mặt và mệt lắm.", duration_sec=6.0, rms=0.15)
    blob = " ".join(result.limitations + result.labels + [c["reason"] for c in result.concern_findings])
    for forbidden in ("dementia", "alzheimer", "sa sút trí tuệ", "mất trí", "suy giảm trí nhớ", "chẩn đoán"):
        assert forbidden.lower() not in blob.lower()


def test_short_transcript_reports_insufficient_quality_not_a_score():
    result = analyze("Vâng, tôi ổn.", duration_sec=2.0, rms=0.1)

    assert result.confidence == 0.0
    assert result.metrics == {}
    assert "communication.label.insufficient_quality" in result.labels


def test_missing_audio_metadata_reports_insufficient_data_not_invented_quality():
    result = analyze(CALM)
    assert result.quality["sufficient"] is False
    assert result.quality["state"] == "insufficient_data"
    assert result.metrics == {}
    assert "limitation.missing_duration_metadata" in result.limitations
    assert "limitation.missing_rms_metadata" in result.limitations
    assert result.risk_level == NORMAL, "must not imply concern from a bad sample"


def test_silent_audio_is_rejected():
    result = analyze(CALM, duration_sec=30.0, rms=0.0001)
    assert result.quality["sufficient"] is False
    assert "limitation.audio_too_quiet" in result.limitations


def test_asr_confidence_is_reported_as_unknown_not_invented():
    result = analyze(CALM, duration_sec=20.0, rms=0.15)
    assert result.quality["asr_confidence"] is None
    assert "limitation.no_asr_confidence" in result.limitations


# ---------------------------------------------------------------------------
# The required result envelope
# ---------------------------------------------------------------------------


def test_every_result_carries_the_seven_required_fields():
    payload = analyze(CALM, duration_sec=20.0, rms=0.15).as_dict()

    for field in (
        "confidence",
        "quality",
        "observations",
        "baseline_comparison",
        "limitations",
        "recommended_action",
        "human_review",
    ):
        assert field in payload, f"missing required field: {field}"

    assert payload["limitations"], "limitations must never be empty"
    assert payload["risk_level"] in (NORMAL, OBSERVE, FOLLOW_UP, URGENT)


def test_confidence_never_claims_near_certainty():
    """This is an experimental indicator; the number must say so."""
    baseline = Baseline()
    for _ in range(40):
        analyze(CALM, duration_sec=20.0, rms=0.2, baseline=baseline)

    result = analyze(CALM, duration_sec=20.0, rms=0.2, baseline=baseline)
    assert result.confidence <= 0.85


# ---------------------------------------------------------------------------
# Personal baseline
# ---------------------------------------------------------------------------


def test_no_verdict_before_a_baseline_exists():
    baseline = Baseline()
    result = analyze(CALM, duration_sec=20.0, rms=0.15, baseline=baseline)

    assert result.risk_level == NORMAL
    assert "communication.baseline_building" in result.labels
    assert result.baseline_comparison["established"] is False
    assert result.baseline_comparison["sessions_needed"] == MIN_SESSIONS_FOR_BASELINE - 1


def test_baseline_becomes_established_after_enough_sessions():
    baseline = Baseline()
    for _ in range(MIN_SESSIONS_FOR_BASELINE):
        analyze(CALM, duration_sec=20.0, rms=0.15, baseline=baseline)

    assert baseline.is_established
    result = analyze(CALM, duration_sec=20.0, rms=0.15, baseline=baseline)
    assert result.baseline_comparison["established"] is True


def test_speech_consistent_with_baseline_stays_normal():
    baseline = _established_baseline()
    result = analyze(CALM, duration_sec=20.0, rms=0.15, baseline=baseline, update_baseline=False)
    assert result.risk_level == NORMAL


def test_correlated_length_metrics_count_as_one_evidence_group():
    deltas = [
        MetricDelta("syllables", 80.0, 60.0, 3.0, True),
        MetricDelta("response_length", 80.0, 60.0, 3.0, True),
    ]

    score, groups = _deviation_statistic(deltas)

    assert score == 3.0
    assert groups == 1


def test_deviation_statistic_combines_independent_groups_once():
    deltas = [
        MetricDelta("filler_rate", 0.1, 0.02, 3.0, True),
        MetricDelta("type_token_ratio", 0.4, 0.7, 4.0, True),
        MetricDelta("pronoun_ratio", 0.3, 0.1, 2.0, True),
    ]

    score, groups = _deviation_statistic(deltas)

    assert score == pytest.approx(5.385164807)
    assert groups == 3


def test_marked_change_from_own_baseline_is_flagged():
    """Same speaker, same length, but full of hesitation and word-finding gaps."""
    baseline = _established_baseline()

    changed = (
        "Ờ... sáng nay tôi, ừm, tôi có ăn cái gì nhỉ, cái đó, tôi không nhớ. "
        "Ờ thì tôi ra vườn, ra cái chỗ đó, hình như là tưới cây. "
        "Ừm, con gái tôi, cái người đó, tôi quên mất tên, sẽ gọi về. "
        "Kiểu như là chiều nay, ờ, tôi không nhớ rõ."
    )
    result = analyze(changed, duration_sec=22.0, rms=0.15, baseline=baseline, update_baseline=False)

    assert result.risk_level in (OBSERVE, FOLLOW_UP), f"got {result.risk_level}"
    assert result.baseline_comparison["deltas"], "must show which metrics moved"
    assert any(d["adverse"] for d in result.baseline_comparison["deltas"])


def test_flagged_result_recommends_a_human_and_never_diagnoses():
    baseline = _established_baseline()
    changed = (
        "Ờ, cái đó, tôi không nhớ, ừm, cái gì nhỉ. Hình như là, ờ, cái thứ đó. "
        "Tôi quên mất, ừm, cái người đó, quên rồi. Kiểu như, ờ, cái đó."
    )
    result = analyze(changed, duration_sec=20.0, rms=0.15, baseline=baseline, update_baseline=False)
    payload = result.as_dict()

    assert payload["is_diagnosis"] is False
    joined = " ".join(payload["labels"] + payload["limitations"])
    for forbidden in ("dementia", "alzheimer", "suy giảm trí nhớ", "mất trí"):
        assert forbidden.lower() not in joined.lower()


def test_one_bad_session_does_not_poison_the_baseline():
    """Robust statistics: the median/MAD must shrug off a single outlier."""
    baseline = _established_baseline()
    before = baseline.compare({"filler_rate": 0.02})

    # A single wildly atypical session.
    baseline.observe({"filler_rate": 0.9})

    after = baseline.compare({"filler_rate": 0.02})
    median_before = next(d.median for d in before if d.metric == "filler_rate")
    median_after = next(d.median for d in after if d.metric == "filler_rate")

    assert abs(median_after - median_before) < 0.05, "one outlier moved the baseline too much"


def test_a_signal_absent_from_baseline_is_still_detected():
    """A fluent speaker's filler_rate history is all zeros, so MAD is zero.

    Found end-to-end: returning z=0 for "no variability" muted the single most
    diagnostic metric in the system — twelve fillers against a baseline of none
    produced no flag whatsoever. The spread floor exists for this case.
    """
    baseline = Baseline()
    for _ in range(12):
        baseline.observe({"filler_rate": 0.0})

    deltas = baseline.compare({"filler_rate": 0.12})
    delta = next(d for d in deltas if d.metric == "filler_rate")

    assert delta.z > 2.0, f"a clear rise from a zero baseline must register, got z={delta.z}"
    assert delta.adverse is True


def test_z_scores_are_bounded():
    """A tiny MAD says the denominator is degenerate, not that the speaker changed.

    Also found end-to-end: near-identical history produced z=-43, which would trip
    FOLLOW_UP on any deviation at all and train caregivers to ignore alerts.
    """
    baseline = Baseline()
    # Almost no variation — the pathological case.
    for i in range(12):
        baseline.observe({"type_token_ratio": 0.88 + (i % 2) * 0.0001})

    delta = next(d for d in baseline.compare({"type_token_ratio": 0.62}) if d.metric == "type_token_ratio")

    assert abs(delta.z) <= 10.0, f"z must be clamped, got {delta.z}"
    assert delta.adverse is True, "a real drop in vocabulary breadth should still flag"


def test_a_stable_metric_does_not_flag_on_trivial_noise():
    """The other half of the floor's job: don't cry wolf over rounding."""
    baseline = Baseline()
    for i in range(12):
        baseline.observe({"filler_rate": 0.02 + (i % 3) * 0.001})

    delta = next(d for d in baseline.compare({"filler_rate": 0.023}) if d.metric == "filler_rate")
    assert abs(delta.z) < 1.5, f"a 0.003 wobble must not look significant, got z={delta.z}"


# ---------------------------------------------------------------------------
# Trends
# ---------------------------------------------------------------------------


def test_trend_is_unknown_with_too_few_sessions():
    results = [analyze(CALM, session_date=f"2026-07-0{i+1}", duration_sec=20.0, rms=0.15) for i in range(3)]
    trend = analyze_trend(results)

    assert trend["direction"] == "unknown"
    assert trend["reason"] == "limitation.not_enough_sessions"


def test_trend_is_stable_for_consistent_speech():
    baseline = Baseline()
    results = [
        analyze(CALM, session_date=f"2026-07-{i+1:02d}", duration_sec=20.0, rms=0.15, baseline=baseline)
        for i in range(12)
    ]
    trend = analyze_trend(results)

    assert trend["direction"] == "stable"
    assert "limitation.not_a_diagnosis" in trend["limitations"]


# ---------------------------------------------------------------------------


def _established_baseline() -> Baseline:
    """A baseline built from consistent, calm speech by one speaker."""
    baseline = Baseline()
    variants = [
        CALM,
        "Sáng nay tôi dậy lúc sáu giờ, ăn sáng với bánh mì và uống thuốc đầy đủ. "
        "Tôi có ra vườn xem mấy cây hoa. Trời nắng nhẹ nên tôi thấy thoải mái. "
        "Tối nay tôi sẽ gọi cho con gái tôi.",
        "Hôm nay tôi thức dậy hơi muộn, khoảng bảy giờ, rồi ăn sáng và uống thuốc. "
        "Tôi ngồi nghe cải lương một lúc cho vui. Người tôi hôm nay bình thường. "
        "Chiều tôi định đi chợ mua rau.",
    ]
    for i in range(MIN_SESSIONS_FOR_BASELINE + 4):
        analyze(variants[i % len(variants)], duration_sec=20.0, rms=0.15, baseline=baseline)
    return baseline
