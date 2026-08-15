"""Vietnamese communication-pattern analysis.

The English ``transcript_analyzer`` this replaces is gone rather than kept
alongside: its tokenizer could not see Vietnamese words at all, and its
thresholds were English-literature constants that the product spec explicitly
forbids applying to Vietnamese speakers. Keeping it would have left a code path
that silently produces confident nonsense.
"""

from . import store, vi_text
from .baseline import Baseline
from .vi_analysis import FOLLOW_UP, NORMAL, OBSERVE, URGENT, Analysis, analyze, analyze_trend

__all__ = [
    "Analysis",
    "Baseline",
    "analyze",
    "analyze_trend",
    "store",
    "vi_text",
    "NORMAL",
    "OBSERVE",
    "FOLLOW_UP",
    "URGENT",
]
