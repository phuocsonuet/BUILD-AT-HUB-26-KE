"""Compare the inherited English analyzer with Kề's Vietnamese analyzer.

The upstream module is loaded from ``upstream/main`` so this experiment does
not copy or modify the baseline implementation. The benchmark is intentionally
small and synthetic: it is a reproducible smoke measurement, not a clinical
validation set.
"""

from __future__ import annotations

import json
import subprocess
import sys
import types
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from analysis import vi_analysis  # noqa: E402
from analysis.baseline import Baseline  # noqa: E402


BENCHMARK = [
    {
        "id": "clean",
        "english": (
            "I had breakfast and took my medicine this morning. My daughter will visit me tomorrow. "
            "I watered the plants and listened to music after lunch."
        ),
        "vietnamese": (
            "Sáng nay tôi đã ăn sáng và uống thuốc. Ngày mai con gái sẽ đến thăm tôi. "
            "Sau bữa trưa tôi tưới cây và nghe nhạc."
        ),
    },
    {
        "id": "low_diversity",
        "english": (
            "I do not know the thing. The thing is there. That thing, that thing, I cannot remember "
            "the thing. I do not know the thing. The thing is there and I need the thing."
        ),
        "vietnamese": (
            "Tôi không nhớ cái đó. Cái đó ở kia. Cái đó, cái đó, tôi không nhớ cái đó. "
            "Tôi không biết cái đó. Cái đó ở kia và tôi cần cái đó."
        ),
    },
    {
        "id": "disfluent",
        "english": (
            "Well, um, I, I think... maybe, uh, I was going to call my daughter, but I forgot. "
            "I mean, I started to say her name and then I could not remember it."
        ),
        "vietnamese": (
            "Ừm, tôi, tôi nghĩ là... à, có lẽ tôi định gọi cho con gái, nhưng tôi quên mất. "
            "Ý tôi là, tôi định nói tên con rồi lại không nhớ tên."
        ),
    },
    {
        "id": "repetitive",
        "english": (
            "The garden is beautiful today. The garden is beautiful today. The garden is beautiful today. "
            "The garden is beautiful today. I went to the garden and the garden was beautiful today."
        ),
        "vietnamese": (
            "Khu vườn hôm nay rất đẹp. Khu vườn hôm nay rất đẹp. Khu vườn hôm nay rất đẹp. "
            "Khu vườn hôm nay rất đẹp. Tôi ra vườn và khu vườn hôm nay rất đẹp."
        ),
    },
    {
        "id": "pronoun_heavy",
        "english": (
            "I told her that she should give it to him because he said it was hers and they would "
            "take it from us when we went there. I asked them if they could bring it to me."
        ),
        "vietnamese": (
            "Tôi nói với cô ấy rằng cô ấy nên đưa nó cho anh ấy vì anh ấy nói nó là của cô ấy và họ sẽ "
            "lấy nó từ chúng tôi khi chúng tôi đến đó. Tôi hỏi họ có thể mang nó cho tôi không."
        ),
    },
    {
        "id": "pauses",
        "english": (
            "I went to the market... then I stopped... and I could not remember... where I had left the bag... "
            "so I stood there... and tried to think... before I came home."
        ),
        "vietnamese": (
            "Tôi đi chợ... rồi tôi dừng lại... và tôi không nhớ... đã để túi ở đâu... "
            "nên tôi đứng đó... cố nghĩ... trước khi về nhà."
        ),
    },
]


def load_upstream_analyzer():
    source = subprocess.check_output(
        ["git", "show", "upstream/main:backend/analysis/transcript_analyzer.py"],
        cwd=ROOT,
    )
    module = types.ModuleType("upstream_transcript_analyzer")
    sys.modules[module.__name__] = module
    exec(compile(source, "upstream/main:backend/analysis/transcript_analyzer.py", "exec"), module.__dict__)
    return module.TranscriptAnalyzer()


def seeded_baseline(text: str) -> Baseline:
    baseline = Baseline(elder_id="comparison")
    for _ in range(7):
        vi_analysis.analyze(text, duration_sec=20.0, rms=0.1, baseline=baseline)
    return baseline


def compare(analyzer, language: str, text: str, baseline: Baseline) -> dict:
    legacy = analyzer.analyze(text, session_id=f"legacy-{language}")
    vietnamese = vi_analysis.analyze(
        text,
        session_id=f"vietnamese-{language}",
        duration_sec=20.0,
        rms=0.1,
        baseline=baseline,
        update_baseline=False,
    )
    legacy_metrics = legacy.raw_metrics
    vi_metrics = vietnamese.metrics
    common = {
        "ttr": {"legacy": legacy_metrics.get("ttr"), "vietnamese": vi_metrics.get("type_token_ratio")},
        # These rates have different denominators: words upstream, syllables here.
        "filler_rate": {"legacy_per_word": legacy_metrics.get("filler_rate"), "vietnamese_per_syllable": vi_metrics.get("filler_rate")},
        "pronoun_ratio": {"legacy": legacy_metrics.get("pronoun_ratio"), "vietnamese": vi_metrics.get("pronoun_ratio")},
        "repetition": {"legacy_count": legacy_metrics.get("within_session_repetitions"), "vietnamese_ratio": vi_metrics.get("repetition_ratio")},
    }
    return {
        "id": text[:24],
        "language": language,
        "legacy_score": legacy.risk_score,
        "legacy_flagged_markers": sum(1 for marker in legacy.markers if marker.flagged),
        "vietnamese_risk": vietnamese.risk_level,
        "vietnamese_concern": vietnamese.risk_level != vi_analysis.NORMAL,
        "common_metrics": common,
    }


def main() -> None:
    analyzer = load_upstream_analyzer()
    records: list[dict] = []
    clean_by_language = {language: BENCHMARK[0][language] for language in ("english", "vietnamese")}
    for item in BENCHMARK:
        for language in ("english", "vietnamese"):
            text = item[language]
            records.append(compare(analyzer, language, text, seeded_baseline(clean_by_language[language])))
            records[-1]["case"] = item["id"]

    print("# Track 0: analyzer port comparison")
    print("Synthetic benchmark: 6 cases × 2 languages; duration=20s, RMS=0.1 for the Vietnamese analyzer.")
    print("The upstream analyzer has no formal risk tier, so concern disagreement means any legacy marker flagged vs Vietnamese risk != NORMAL.")
    print()
    print("case\tlanguage\tlegacy_score\tlegacy_flagged\tvietnamese_risk\tconcern_disagreement")
    for record in records:
        legacy_concern = record["legacy_flagged_markers"] > 0
        disagreement = legacy_concern != record["vietnamese_concern"]
        print(
            f"{record['case']}\t{record['language']}\t{record['legacy_score']:.1f}\t"
            f"{record['legacy_flagged_markers']}\t{record['vietnamese_risk']}\t{disagreement}"
        )

    print()
    for language in ("english", "vietnamese"):
        group = [record for record in records if record["language"] == language]
        disagreements = sum(
            (record["legacy_flagged_markers"] > 0) != record["vietnamese_concern"] for record in group
        )
        ttr_pairs = [
            record["common_metrics"]["ttr"]
            for record in group
            if record["common_metrics"]["ttr"]["legacy"] is not None
            and record["common_metrics"]["ttr"]["vietnamese"] is not None
        ]
        ttr_abs_error = sum(abs(pair["legacy"] - pair["vietnamese"]) for pair in ttr_pairs) / len(ttr_pairs)
        pronoun_pairs = [
            record["common_metrics"]["pronoun_ratio"]
            for record in group
            if record["common_metrics"]["pronoun_ratio"]["legacy"] is not None
            and record["common_metrics"]["pronoun_ratio"]["vietnamese"] is not None
        ]
        pronoun_abs_error = sum(abs(pair["legacy"] - pair["vietnamese"]) for pair in pronoun_pairs) / len(pronoun_pairs)
        print(
            f"{language}: {disagreements}/{len(group)} binary concern disagreements; "
            f"mean absolute TTR difference={ttr_abs_error:.3f}; "
            f"mean absolute pronoun-ratio difference={pronoun_abs_error:.3f}"
        )

    print()
    print("DETAILS_JSON")
    print(json.dumps(records, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
