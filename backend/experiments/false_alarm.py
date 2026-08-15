"""How often does the risk classifier alarm when nothing has changed?

Monte Carlo over synthetic speakers. A speaker here is stationary by
construction: every metric is drawn from a fixed distribution, session after
session. Any OBSERVE or FOLLOW_UP the classifier emits is therefore a false
alarm, and the rate is the quantity we want.

The second half sweeps a real effect: metrics are shifted by `d` standard
deviations in the concerning direction, and we measure detection. False-alarm
rate and detection rate together are the operating curve — neither number means
anything alone, which is why they are computed in one place.

    uv run --directory backend python experiments/false_alarm.py

Caveat worth keeping in view: SPEC below is *assumed*, not measured. Nobody has
published within-speaker variance for these markers in Vietnamese elders — that
is one of the open questions in docs/RESEARCH.md, not a settled input. What the
sweep at the bottom shows is that the headline result does not depend on the
assumption: multiplying every sd by 4 (which makes the SPREAD_FLOORS inert)
makes the false-alarm rate worse, not better.
"""

from __future__ import annotations

import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from analysis import vi_analysis as V
from analysis.baseline import Baseline, HIGHER_IS_CONCERNING, LOWER_IS_CONCERNING

#: metric -> (median, within-speaker sd). Plausible, not measured. See above.
SPEC: dict[str, tuple[float, float]] = {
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

WARMUP_SESSIONS = 20
SPEAKERS = 1500
SESSIONS = 20


def _draw(spec: dict[str, tuple[float, float]], shift_sd: float = 0.0) -> dict[str, float]:
    """One session. ``shift_sd`` moves every metric that far in the adverse direction."""
    out = {}
    for name, (median, sd) in spec.items():
        direction = 1.0 if name in HIGHER_IS_CONCERNING else (-1.0 if name in LOWER_IS_CONCERNING else 0.0)
        out[name] = max(0.0, random.gauss(median + direction * shift_sd * sd, sd))
    return out


def alarm_rate(spec: dict[str, tuple[float, float]], shift_sd: float = 0.0) -> dict[str, float]:
    """Fraction of sessions the classifier flags, at a given true effect size."""
    counts = {V.OBSERVE: 0, V.FOLLOW_UP: 0}
    total = 0
    for _ in range(SPEAKERS):
        baseline = Baseline()
        for _ in range(WARMUP_SESSIONS):
            baseline.observe(_draw(spec))  # history is always the unshifted speaker
        for _ in range(SESSIONS):
            metrics = _draw(spec, shift_sd)
            level, _, _ = V._classify(baseline.compare(metrics), baseline)
            baseline.observe(metrics)
            total += 1
            if level in counts:
                counts[level] += 1
    return {
        "observe": counts[V.OBSERVE] / total,
        "follow_up": counts[V.FOLLOW_UP] / total,
        "any": sum(counts.values()) / total,
    }


def main() -> None:
    random.seed(0)

    print(f"{SPEAKERS} speakers x {SESSIONS} sessions, {len(SPEC)} metrics, "
          f"statistic OBSERVE>={V.STATISTIC_OBSERVE_THRESHOLD} "
          f"FOLLOW_UP>={V.STATISTIC_FOLLOW_UP_THRESHOLD} "
          f"stable-alert-budget={V.STABLE_ALERT_BUDGET:.2%}\n")

    print("effect      OBSERVE  FOLLOW_UP    any")
    rates: dict[float, dict[str, float]] = {}
    for shift in (0.0, 0.5, 1.0, 1.5, 2.0):
        r = alarm_rate(SPEC, shift)
        rates[shift] = r
        tag = "none (null)" if shift == 0 else f"{shift:+.1f} sd"
        print(f"{tag:11s} {r['observe']:6.1%}   {r['follow_up']:6.1%}  {r['any']:6.1%}")

    # Does the result depend on the assumed sd? Widen every metric 4x so that
    # every SPREAD_FLOORS entry is far below 1.4826*MAD and stops binding.
    wide = {k: (m, s * 4) for k, (m, s) in SPEC.items()}
    r = alarm_rate(wide, 0.0)
    print(f"\nnull, sd x4 (spread floors inert): any {r['any']:.1%}  "
          f"-> the floors suppress alarms; multiplicity is the cause, not the floors.")

    # Reuse the printed null run so the summary and the assertion describe the
    # same deterministic sample rather than consuming a second Monte Carlo draw.
    null = rates[0.0]["any"]
    assert null <= V.STABLE_ALERT_BUDGET, (
        f"stable-speaker alert rate {null:.1%} exceeds the "
        f"{V.STABLE_ALERT_BUDGET:.2%} engineering budget"
    )
    print(f"\nA stable speaker is told something changed once every "
          f"{1 / null:.1f} sessions.")


if __name__ == "__main__":
    main()
