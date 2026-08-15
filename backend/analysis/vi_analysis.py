"""Vietnamese communication-pattern analysis.

This is NOT a dementia screen and it does not produce a diagnosis. It reports
whether someone is speaking differently from how they usually speak, with the
confidence and the limitations attached, so a family member can decide whether
to check in. Every result carries the seven fields the product requires:
confidence, quality, observations, baseline comparison, limitations, recommended
next action, and human-review status.

Design decisions worth knowing:

  * No population thresholds. See baseline.py — the English constants this
    replaces had no validity for Vietnamese speakers, and between-person
    variation is larger than the effect anyway.
  * Quality gates before scoring. A short or noisy recording produces
    INSUFFICIENT_QUALITY, not a low-confidence guess. The most harmful failure
    here is a confident number derived from three seconds of bad audio.
  * Urgent phrases bypass everything. Someone saying they have fallen gets an
    alert, not a metric.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime

from shared.product import now_vn

from . import vi_text
from .baseline import Baseline, MetricDelta

# --- Risk levels ------------------------------------------------------------

NORMAL = "NORMAL"
OBSERVE = "OBSERVE"
FOLLOW_UP = "FOLLOW_UP"
URGENT = "URGENT"

# --- Quality gates ----------------------------------------------------------
#
# Chosen to be conservative: below these the analyser declines to score rather
# than reporting something weak. A missed signal is recoverable at the next
# check-in; a false alarm that frightens a family, or a false reassurance, is not.

MIN_SYLLABLES = 25
MIN_DURATION_SEC = 8.0
#: Below this RMS the recording is effectively silence or room noise.
MIN_RMS = 0.005
#: gipformer has no confidence output, so audio level and length are the only
#: quality signals available. ponytail: if the ASR ever exposes per-token
#: confidence, feed it in here — the envelope already has a field for it.
LOW_RMS = 0.02

#: The calibrated operating target for a stable speaker: at most one alert in
#: ninety daily sessions. This is an engineering budget, not a clinical claim.
STABLE_ALERT_BUDGET = 1 / 90

#: Thresholds for the single decorrelated evidence statistic below. They are
#: calibrated by experiments/false_alarm.py against the synthetic null speaker.
STATISTIC_OBSERVE_THRESHOLD = 4.5
STATISTIC_FOLLOW_UP_THRESHOLD = 5.5
#: Lower threshold used only to explain contributing evidence to a reviewer.
OBSERVATION_Z_THRESHOLD = 1.5

#: Metrics that measure the same evidence must not count as independent votes.
#: The classifier takes the largest adverse z-score in each group, then combines
#: those group scores into one quadratic statistic.
INDEPENDENT_METRIC_GROUPS = {
    "length": frozenset({"syllables", "response_length", "words", "utterances", "mean_utterance_length"}),
    "fluency": frozenset({"filler_rate", "word_finding_rate", "vague_reference_rate"}),
    "discourse": frozenset({"repetition_ratio", "pronoun_ratio"}),
    "vocabulary": frozenset({"type_token_ratio"}),
    "timing": frozenset({"syllables_per_minute", "pause_markers", "pause_seconds_estimate"}),
}


@dataclass
class Analysis:
    """One session's result. Serialised straight to the dashboard."""

    session_id: str
    session_date: str
    risk_level: str
    #: 0..1. Reflects evidence quality and baseline maturity, never severity.
    confidence: float
    quality: dict
    metrics: dict
    observations: list[str] = field(default_factory=list)
    baseline_comparison: dict = field(default_factory=dict)
    limitations: list[str] = field(default_factory=list)
    recommended_action: str = ""
    #: Label keys, resolved to Vietnamese by the client. Never raw prose here.
    labels: list[str] = field(default_factory=list)
    urgent_findings: list[dict] = field(default_factory=list)
    #: Non-emergency symptoms the elder mentioned. Reported, never interpreted.
    concern_findings: list[dict] = field(default_factory=list)
    human_review: dict = field(default_factory=dict)

    def as_dict(self) -> dict:
        return {
            "session_id": self.session_id,
            "session_date": self.session_date,
            "risk_level": self.risk_level,
            "confidence": round(self.confidence, 2),
            "quality": self.quality,
            "metrics": self.metrics,
            "observations": self.observations,
            "baseline_comparison": self.baseline_comparison,
            "limitations": self.limitations,
            "recommended_action": self.recommended_action,
            "labels": self.labels,
            "urgent_findings": self.urgent_findings,
            "concern_findings": self.concern_findings,
            "human_review": self.human_review,
            "is_diagnosis": False,
            "disclaimer_key": "communication.not_a_diagnosis",
        }


def analyze(
    transcript: str,
    *,
    session_id: str = "",
    session_date: str = "",
    duration_sec: float | None = None,
    rms: float | None = None,
    baseline: Baseline | None = None,
    update_baseline: bool = True,
) -> Analysis:
    """Analyse one Vietnamese transcript.

    ``duration_sec`` and ``rms`` come from the STT step (see backend/voice/stt.py).
    Without them speech rate cannot be computed and confidence is capped, because
    we cannot tell a slow speaker from a short recording.
    """
    session_date = session_date or now_vn().strftime("%Y-%m-%d")
    session_id = session_id or f"session-{session_date}"
    baseline = baseline or Baseline()

    # ---- 1. Urgent phrases first. Nothing else matters if one is present. ----
    urgent = vi_text.find_urgent(transcript)
    if urgent:
        return _urgent_result(session_id, session_date, transcript, urgent, duration_sec, rms)

    # ---- 2. Quality gate before any scoring. ----
    syls = vi_text.syllables(transcript)
    quality, quality_problems = _assess_quality(syls, duration_sec, rms)

    # Symptom mentions are exempt from the quality gate. "Tôi hơi chóng mặt và
    # không nhớ sáng nay đã uống thuốc chưa" is about a dozen syllables; failing
    # it as "insufficient sample" would throw away the most useful thing the
    # elder said. What we cannot do on a short sample is SCORE their speech
    # patterns — but we can still tell the family what they reported.
    concerns = vi_text.find_concerns(transcript)

    if quality["sufficient"] is False:
        return Analysis(
            session_id=session_id,
            session_date=session_date,
            risk_level=FOLLOW_UP if concerns else NORMAL,
            confidence=0.0,
            quality=quality,
            metrics={},
            observations=[f"concern:{c['reason']}: “{c['quote']}”" for c in concerns],
            # Every result carries the standard disclaimers, including this path.
            # Omitting them here was a real gap: a caregiver reading "insufficient
            # audio quality" saw no statement that this is not a medical finding.
            limitations=list(
                dict.fromkeys(
                    ["limitation.not_a_diagnosis", "limitation.experimental_indicator", *quality_problems]
                )
            ),
            recommended_action="family_check_in" if concerns else "retry_next_checkin",
            labels=(
                ["communication.label.family_follow_up", "communication.label.insufficient_quality"]
                if concerns
                else ["communication.label.insufficient_quality"]
            ),
            concern_findings=concerns,
            human_review=_review_state(required=bool(concerns)),
        )

    # ---- 3. Metrics. ----
    metrics, observations = _compute_metrics(transcript, syls, duration_sec)

    # ---- 4. Compare against this person's own history. ----
    deltas = baseline.compare(metrics)
    if update_baseline:
        baseline.observe(metrics)

    # ---- 5. Risk level: baseline deviation, then symptom mentions. ----
    risk_level, labels, action = _classify(deltas, baseline)
    deviation_score, adverse_group_count = _deviation_statistic(deltas)

    if concerns:
        # A reported symptom outranks a statistically quiet session. Someone who
        # says they are dizzy needs a family call whatever their filler rate did.
        risk_level = _max_risk(risk_level, FOLLOW_UP)
        action = "family_check_in"
        labels = list(dict.fromkeys([*labels, "communication.label.family_follow_up"]))
        observations.extend(f"concern:{c['reason']}: “{c['quote']}”" for c in concerns)

    limitations = _limitations(quality, quality_problems, baseline, duration_sec, rms)

    adverse = [d for d in deltas if d.adverse and abs(d.z) >= OBSERVATION_Z_THRESHOLD]
    observations.extend(_delta_observations(adverse))

    return Analysis(
        session_id=session_id,
        session_date=session_date,
        risk_level=risk_level,
        confidence=_confidence(quality, baseline, deltas),
        quality=quality,
        metrics=metrics,
        observations=observations,
        baseline_comparison={
            "established": baseline.is_established,
            "sessions_recorded": baseline.session_count,
            "sessions_needed": baseline.sessions_needed,
            "deviation_score": round(deviation_score, 2),
            "adverse_group_count": adverse_group_count,
            "deltas": [d.as_dict() for d in sorted(deltas, key=lambda d: -abs(d.z))[:8]],
        },
        limitations=limitations,
        recommended_action=action,
        labels=labels,
        concern_findings=concerns,
        human_review=_review_state(required=risk_level in (FOLLOW_UP, URGENT)),
    )


# ---------------------------------------------------------------------------
# Urgent path
# ---------------------------------------------------------------------------


def _urgent_result(
    session_id: str,
    session_date: str,
    transcript: str,
    urgent: list[dict],
    duration_sec: float | None,
    rms: float | None,
) -> Analysis:
    """An urgent phrase was said. Escalate; do not interpret.

    Confidence is 1.0 about the DETECTION (these words were spoken), which is
    not a claim about what is medically happening.
    """
    return Analysis(
        session_id=session_id,
        session_date=session_date,
        risk_level=URGENT,
        confidence=1.0,
        quality={
            "sufficient": True,
            "duration_sec": duration_sec,
            "rms": rms,
            "note": "urgent_phrase_detected",
        },
        metrics={"syllables": len(vi_text.syllables(transcript))},
        observations=[f"urgent:{hit['reason']}: “{hit['quote']}”" for hit in urgent],
        limitations=[
            "limitation.urgent_no_cause",
            "limitation.not_a_diagnosis",
        ],
        recommended_action="contact_immediately",
        labels=["communication.label.family_follow_up"],
        urgent_findings=urgent,
        human_review=_review_state(required=True),
    )


# ---------------------------------------------------------------------------
# Quality
# ---------------------------------------------------------------------------


def _assess_quality(syls: list[str], duration_sec: float | None, rms: float | None) -> tuple[dict, list[str]]:
    problems: list[str] = []

    if len(syls) < MIN_SYLLABLES:
        problems.append("limitation.too_short")
    if duration_sec is None:
        problems.append("limitation.missing_duration_metadata")
    elif duration_sec < MIN_DURATION_SEC:
        problems.append("limitation.recording_too_brief")
    if rms is None:
        problems.append("limitation.missing_rms_metadata")
    elif rms < MIN_RMS:
        problems.append("limitation.audio_too_quiet")

    quality = {
        "sufficient": not problems,
        "state": "sufficient" if not problems else ("insufficient_data" if duration_sec is None or rms is None else "insufficient_quality"),
        "syllables": len(syls),
        "duration_sec": duration_sec,
        "rms": rms,
        # No ASR confidence available from gipformer; recorded explicitly so the
        # dashboard shows an honest "unknown" rather than implying a value.
        "asr_confidence": None,
    }
    return quality, problems


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------


def _compute_metrics(transcript: str, syls: list[str], duration_sec: float | None) -> tuple[dict, list[str]]:
    observations: list[str] = []

    word_tokens = vi_text.words(transcript)
    units = vi_text.utterances(transcript)

    total_syllables = len(syls)
    total_words = len(word_tokens)

    # Vocabulary breadth. Computed over words, not syllables, so that "bệnh viện"
    # counts once rather than inflating diversity with two common syllables.
    ttr = len(set(word_tokens)) / total_words if total_words else 0.0

    filler_count, filler_evidence = vi_text.count_phrases(transcript, vi_text.FILLERS)
    wf_count, wf_evidence = vi_text.count_phrases(transcript, vi_text.WORD_FINDING)
    vague_count, vague_evidence = vi_text.count_phrases(transcript, vi_text.VAGUE_REFERENCES)

    pronoun_count = sum(1 for tok in word_tokens if tok.replace("_", " ") in vi_text.PRONOUNS)
    pause_markers = vi_text.count_pause_markers(transcript)
    rep_ratio, rep_evidence = vi_text.repetition_ratio(units)

    mean_utterance = (sum(len(u) for u in units) / len(units)) if units else 0.0

    metrics: dict[str, float] = {
        "syllables": float(total_syllables),
        "words": float(total_words),
        "response_length": float(total_syllables),
        "type_token_ratio": round(ttr, 4),
        "filler_rate": round(filler_count / total_syllables, 4) if total_syllables else 0.0,
        "word_finding_rate": round(wf_count / total_syllables, 4) if total_syllables else 0.0,
        "vague_reference_rate": round(vague_count / total_syllables, 4) if total_syllables else 0.0,
        "pronoun_ratio": round(pronoun_count / total_words, 4) if total_words else 0.0,
        "repetition_ratio": round(rep_ratio, 4),
        "mean_utterance_length": round(mean_utterance, 2),
        "utterances": float(len(units)),
        "pause_markers": float(pause_markers),
    }

    if duration_sec and duration_sec > 0:
        metrics["syllables_per_minute"] = round(total_syllables / (duration_sec / 60.0), 1)
        # Pause time we can account for: speech duration minus expected speaking
        # time. Crude, but it is the only pause signal available without
        # forced alignment.
        metrics["pause_seconds_estimate"] = round(max(0.0, duration_sec - total_syllables / 4.0), 1)

    if filler_evidence:
        observations.append("filler: " + ", ".join(filler_evidence))
    if wf_evidence:
        observations.append("word_finding: " + ", ".join(wf_evidence))
    if vague_evidence:
        observations.append("vague_reference: " + ", ".join(vague_evidence))
    if rep_evidence:
        observations.append("repeated: " + "; ".join(f"“{r}”" for r in rep_evidence))

    return metrics, observations


# ---------------------------------------------------------------------------
# Classification
# ---------------------------------------------------------------------------


def _classify(deltas: list[MetricDelta], baseline: Baseline) -> tuple[str, list[str], str]:
    """Risk level purely from deviation against this speaker's own history."""
    if not baseline.is_established:
        # Honest about not knowing yet. Silence here would look like reassurance.
        return NORMAL, ["communication.baseline_building"], "continue_checkins"

    deviation_score, _ = _deviation_statistic(deltas)

    if deviation_score >= STATISTIC_FOLLOW_UP_THRESHOLD:
        return (
            FOLLOW_UP,
            [
                "communication.label.pattern_change",
                "communication.label.baseline_change",
                "communication.label.family_follow_up",
                "communication.label.professional_assessment",
            ],
            "family_check_in",
        )

    if deviation_score >= STATISTIC_OBSERVE_THRESHOLD:
        return (
            OBSERVE,
            ["communication.label.pattern_change", "communication.label.experimental"],
            "observe_next_sessions",
        )

    return NORMAL, [], "continue_checkins"


def _metric_group(metric: str) -> str:
    for group, members in INDEPENDENT_METRIC_GROUPS.items():
        if metric in members:
            return group
    # A newly added metric gets its own evidence family until it is reviewed.
    return metric


def _deviation_statistic(deltas: list[MetricDelta]) -> tuple[float, int]:
    """Combine one adverse z-score per evidence family into one scalar.

    This is a deliberately small, dependency-free alternative to a fitted
    Mahalanobis distance: robust personal z-scores are already available, and
    selecting the strongest signal in each reviewed group removes obvious
    duplicate votes without pretending the synthetic data estimates a clinical
    covariance matrix. The square root of the sum of squared group scores is
    the only statistic used for OBSERVE/FOLLOW_UP classification.
    """
    group_scores: dict[str, float] = {}
    for delta in deltas:
        if not delta.adverse:
            continue
        group = _metric_group(delta.metric)
        group_scores[group] = max(group_scores.get(group, 0.0), abs(delta.z))

    return math.sqrt(sum(score * score for score in group_scores.values())), len(group_scores)


#: Ordered least to most serious, so _max_risk can compare.
_RISK_ORDER = (NORMAL, OBSERVE, FOLLOW_UP, URGENT)


def _max_risk(a: str, b: str) -> str:
    """The more serious of two risk levels. Escalation is one-way by design."""
    return a if _RISK_ORDER.index(a) >= _RISK_ORDER.index(b) else b


def _delta_observations(adverse: list[MetricDelta]) -> list[str]:
    """Machine-readable observation strings. The client renders the wording."""
    return [
        f"baseline_delta:{d.metric}:{'higher' if d.z > 0 else 'lower'}:z={d.z:.1f}"
        for d in sorted(adverse, key=lambda d: -abs(d.z))
    ]


def _confidence(quality: dict, baseline: Baseline, deltas: list[MetricDelta]) -> float:
    """How much weight this result deserves — evidence quality, not severity.

    Deliberately capped well below 1.0: this is an experimental indicator, and a
    number near certainty would misrepresent what it can support.
    """
    confidence = 0.35

    syllables = quality.get("syllables") or 0
    if syllables >= 60:
        confidence += 0.15
    elif syllables >= 40:
        confidence += 0.08

    if quality.get("duration_sec"):
        confidence += 0.1
    rms = quality.get("rms")
    if rms is not None and rms >= LOW_RMS:
        confidence += 0.05

    if baseline.is_established:
        confidence += 0.15
        # A longer history makes the median and MAD more trustworthy.
        if baseline.session_count >= 21:
            confidence += 0.1

    if not deltas:
        confidence -= 0.1

    return max(0.0, min(0.85, confidence))


def _limitations(
    quality: dict,
    quality_problems: list[str],
    baseline: Baseline,
    duration_sec: float | None,
    rms: float | None,
) -> list[str]:
    """Always non-empty. A result with no stated limitations would overclaim."""
    limitations = ["limitation.not_a_diagnosis", "limitation.experimental_indicator"]
    limitations.extend(quality_problems)

    if not baseline.is_established:
        limitations.append("limitation.baseline_incomplete")
    if duration_sec is None:
        limitations.append("limitation.no_audio_timing")
    if rms is not None and rms < LOW_RMS:
        limitations.append("limitation.low_audio_level")
    if quality.get("asr_confidence") is None:
        limitations.append("limitation.no_asr_confidence")
    if (quality.get("syllables") or 0) < 60:
        limitations.append("limitation.short_sample")

    # Single-session results say nothing about a trend, and a caregiver reading
    # one number should be told so explicitly.
    limitations.append("limitation.single_session")

    return list(dict.fromkeys(limitations))


def _review_state(*, required: bool) -> dict:
    return {
        "required": required,
        "reviewed": False,
        "reviewed_by": None,
        "reviewed_at": None,
    }


# ---------------------------------------------------------------------------
# Trends
# ---------------------------------------------------------------------------


def analyze_trend(analyses: list[Analysis], *, window_days: int = 7) -> dict:
    """Direction of travel over recent sessions.

    Compares the most recent third against the earliest third rather than
    fitting a line: with a handful of noisy points a regression slope invites
    far more confidence than the data supports.
    """
    scored = [a for a in analyses if a.metrics and a.confidence > 0]
    scored.sort(key=lambda a: a.session_date)

    if len(scored) < 6:
        return {
            "direction": "unknown",
            "reason": "limitation.not_enough_sessions",
            "window_days": window_days,
            "sessions": len(scored),
        }

    third = max(2, len(scored) // 3)
    earliest, latest = scored[:third], scored[-third:]

    changes: dict[str, dict] = {}
    for metric in ("filler_rate", "word_finding_rate", "repetition_ratio", "type_token_ratio", "syllables_per_minute"):
        before = [a.metrics[metric] for a in earliest if metric in a.metrics]
        after = [a.metrics[metric] for a in latest if metric in a.metrics]
        if len(before) < 2 or len(after) < 2:
            continue
        before_mean = sum(before) / len(before)
        after_mean = sum(after) / len(after)
        if abs(before_mean) < 1e-9:
            continue
        changes[metric] = {
            "before": round(before_mean, 4),
            "after": round(after_mean, 4),
            "percent_change": round((after_mean - before_mean) / abs(before_mean) * 100, 1),
        }

    adverse = sum(
        1
        for metric, change in changes.items()
        if (change["percent_change"] > 20 and metric in {"filler_rate", "word_finding_rate", "repetition_ratio"})
        or (change["percent_change"] < -20 and metric in {"type_token_ratio", "syllables_per_minute"})
    )

    direction = "changing" if adverse >= 2 else "stable"

    return {
        "direction": direction,
        "window_days": window_days,
        "sessions": len(scored),
        "metric_changes": changes,
        "adverse_metric_count": adverse,
        "limitations": ["limitation.not_a_diagnosis", "limitation.trend_is_descriptive"],
    }
