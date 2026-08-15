"""Personal baseline for one speaker.

The whole point of this file is that there is no valid population threshold to
compare a Vietnamese elder against. The English analyser this replaces carried
constants like ``ttr_low = 0.40`` sourced from English-language literature;
applying them to a Vietnamese speaker would produce confident, meaningless
numbers. Worse, natural variation between individuals dwarfs the effect being
looked for: a talkative 72-year-old from Huế and a reserved one from Hà Nội
differ far more from each other than either differs from their own baseline.

So every judgement here is "different from how THIS person usually speaks",
expressed in robust z-scores against their own history.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

#: Sessions needed before deltas mean anything. Below this the analyser reports
#: that it is still learning rather than guessing.
MIN_SESSIONS_FOR_BASELINE = 7

#: Sessions kept. Long enough to see a 30-day trend, short enough that a
#: baseline tracks gradual normal change (a slower speaker at 80 than at 72)
#: instead of anchoring forever on the first week.
BASELINE_WINDOW = 60

#: Metrics where a HIGHER value is the direction of concern.
HIGHER_IS_CONCERNING = frozenset(
    {"filler_rate", "word_finding_rate", "vague_reference_rate", "repetition_ratio", "pronoun_ratio", "pause_rate"}
)

#: Metrics where a LOWER value is the direction of concern.
LOWER_IS_CONCERNING = frozenset({"type_token_ratio", "syllables_per_minute", "mean_utterance_length", "response_length"})

#: Smallest spread we will divide by, per metric.
#:
#: Two failures made this necessary, both found end-to-end rather than in
#: isolation:
#:
#:   * A metric whose history is all zeros (filler_rate for a fluent speaker) has
#:     MAD 0. Returning z=0 for "no variability" silently muted the single most
#:     diagnostic signal in the system — twelve fillers against a baseline of
#:     none produced no flag at all.
#:   * A metric with tiny but non-zero MAD produced z=-43, which is not a
#:     statement about the speaker but about a degenerate denominator. Any
#:     deviation then trips FOLLOW_UP, and a caregiver who gets daily false
#:     alarms stops reading them.
#:
#: The floors below are the smallest change in each metric worth treating as real.
SPREAD_FLOORS: dict[str, float] = {
    # Rates per syllable: 1 filler in ~100 syllables.
    "filler_rate": 0.01,
    "word_finding_rate": 0.01,
    "vague_reference_rate": 0.01,
    "repetition_ratio": 0.02,
    "pronoun_ratio": 0.02,
    "pause_rate": 0.01,
    "type_token_ratio": 0.03,
    # Counts and rates in natural units.
    "syllables_per_minute": 8.0,
    "mean_utterance_length": 1.0,
    "response_length": 8.0,
    "syllables": 8.0,
    "words": 6.0,
    "utterances": 1.0,
    "pause_markers": 1.0,
    "pause_seconds_estimate": 2.0,
}

#: Fallback when a metric has no explicit floor: 10% of its own median.
RELATIVE_FLOOR = 0.10

#: Robust z-scores are still ratios of small numbers. Clamp the reported value so
#: no single metric can dominate, and so the dashboard never shows "z=-43".
Z_LIMIT = 10.0


@dataclass
class MetricDelta:
    metric: str
    value: float
    median: float
    #: Robust z-score: (value - median) / (1.4826 * MAD). Median and MAD are used
    #: instead of mean and stdev because one bad-audio session would otherwise
    #: drag the baseline and mask a real change.
    z: float
    #: True when the deviation is in the direction that would be concerning.
    adverse: bool

    def as_dict(self) -> dict:
        return {
            "metric": self.metric,
            "value": round(self.value, 4),
            "personal_median": round(self.median, 4),
            "z": round(self.z, 2),
            "adverse": self.adverse,
        }


@dataclass
class Baseline:
    """A speaker's metric history."""

    elder_id: str = "default"
    #: metric name -> chronological values, oldest first.
    history: dict[str, list[float]] = field(default_factory=dict)

    @property
    def session_count(self) -> int:
        return max((len(v) for v in self.history.values()), default=0)

    @property
    def is_established(self) -> bool:
        return self.session_count >= MIN_SESSIONS_FOR_BASELINE

    @property
    def sessions_needed(self) -> int:
        return max(0, MIN_SESSIONS_FOR_BASELINE - self.session_count)

    def observe(self, metrics: dict[str, float]) -> None:
        """Record a session's metrics into the history."""
        for name, value in metrics.items():
            if not isinstance(value, (int, float)) or isinstance(value, bool):
                continue
            if math.isnan(value) or math.isinf(value):
                continue
            series = self.history.setdefault(name, [])
            series.append(float(value))
            del series[:-BASELINE_WINDOW]

    def compare(self, metrics: dict[str, float]) -> list[MetricDelta]:
        """Compare one session against the stored history.

        Returns an empty list until the baseline is established — reporting
        deviation from two prior sessions would be noise dressed as signal.
        """
        if not self.is_established:
            return []

        deltas: list[MetricDelta] = []
        for name, value in metrics.items():
            series = self.history.get(name)
            if not series or len(series) < MIN_SESSIONS_FOR_BASELINE:
                continue
            if not isinstance(value, (int, float)) or isinstance(value, bool):
                continue

            median = _median(series)
            mad = _median([abs(x - median) for x in series])
            # Scale MAD to be comparable to a standard deviation for normal data.
            spread = max(1.4826 * mad, _spread_floor(name, median))

            z = _clamp((value - median) / spread, Z_LIMIT)

            adverse = (z > 0 and name in HIGHER_IS_CONCERNING) or (z < 0 and name in LOWER_IS_CONCERNING)
            deltas.append(MetricDelta(metric=name, value=float(value), median=median, z=z, adverse=adverse))

        return deltas

    def to_dict(self) -> dict:
        return {"elder_id": self.elder_id, "history": self.history}

    @classmethod
    def from_dict(cls, data: dict) -> "Baseline":
        return cls(
            elder_id=data.get("elder_id", "default"),
            history={k: list(v) for k, v in (data.get("history") or {}).items()},
        )


def _spread_floor(metric: str, median: float) -> float:
    """The smallest denominator we will accept for this metric.

    Never zero: dividing by a degenerate spread is how a stable metric turns into
    either a permanent false alarm or a permanently muted signal.
    """
    explicit = SPREAD_FLOORS.get(metric)
    if explicit is not None:
        return explicit
    return max(abs(median) * RELATIVE_FLOOR, 1e-6)


def _clamp(value: float, limit: float) -> float:
    return max(-limit, min(limit, value))


def _median(values: list[float]) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / 2
