"""Measure how Vietnamese ASR errors change the communication-risk output.

The experiment keeps the original text as an oracle, round-trips the same text
through local TTS and gipformer, then runs both transcripts through the same
personal baseline.  It reports WER, alert flips, quality-gate flips, and misses
by speaking-speed/noise condition.

Run from the repository root:

    uv run --directory backend python experiments/track5_asr_propagation.py

This is a robustness experiment.  It does not claim that synthetic TTS is
elderly speech and it does not change the production analyzer.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import subprocess
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))
sys.path.insert(0, str(BACKEND_ROOT.parent))
os.environ.setdefault("TTS_PROVIDER", "piper")

from analysis import FOLLOW_UP, OBSERVE, URGENT, analyze  # noqa: E402
from analysis.baseline import Baseline  # noqa: E402
from experiments.voice_utils import noisy_wav, word_error_rate  # noqa: E402
from voice import stt, tts  # noqa: E402


BASELINE_VARIANTS = [
    "Sáng nay tôi thức dậy lúc sáu giờ, ăn sáng với cháo và uống thuốc huyết áp rồi. Sau đó tôi ra vườn tưới cây một lúc. Trời hôm nay mát nên tôi thấy dễ chịu lắm. Chiều nay con gái tôi sẽ gọi điện về hỏi thăm.",
    "Hôm nay tôi dậy lúc sáu giờ rưỡi, ăn bánh mì và uống thuốc đầy đủ. Tôi ngồi ngoài hiên xem cây cối một lúc. Thời tiết dễ chịu, chiều tôi sẽ gọi cho con gái.",
    "Sáng tôi ăn cháo, uống thuốc, rồi ra vườn tưới mấy chậu hoa. Tôi thấy người bình thường và tinh thần khá vui. Chiều nay tôi ở nhà đợi con gọi điện.",
]

CASES = [
    {
        "id": "A01",
        "kind": "stable",
        "utterance": BASELINE_VARIANTS[0],
    },
    {
        "id": "A02",
        "kind": "stable",
        "utterance": "Sáng nay tôi dậy lúc bảy giờ, ăn cháo cá và uống thuốc huyết áp. Tôi nghe đài một lúc rồi tưới cây ngoài sân. Trưa tôi sẽ nấu cơm và nghỉ ngơi.",
    },
    {
        "id": "A03",
        "kind": "stable_code_switch",
        "utterance": "Sáng nay tôi ăn sáng rồi uống thuốc huyết áp. Chiều con đưa tôi đến bệnh viện để xem kết quả kiểm tra và mua thêm thuốc.",
    },
    {
        "id": "A04",
        "kind": "changed",
        "utterance": "Ờ sáng nay tôi, ừm, tôi có ăn cái gì nhỉ, cái đó, tôi không nhớ. Tôi ra vườn, ra cái chỗ đó, hình như là tưới cây. Con gái tôi, cái người đó, chiều nay sẽ gọi về.",
    },
    {
        "id": "A05",
        "kind": "reported_concern",
        "utterance": "Hôm nay tôi hơi chóng mặt và mệt, tôi không nhớ sáng nay đã uống thuốc chưa. Tôi muốn con gọi cho tôi để cùng kiểm tra lại.",
    },
    {
        "id": "A06",
        "kind": "stable_place_name",
        "utterance": "Sáng nay tôi khỏe, đã ăn sáng và uống thuốc rồi. Chiều con đón tôi ở Ocean Park 1 rồi chúng ta đi bệnh viện nhé.",
    },
]

CONDITIONS = [
    {"id": "clean_normal", "speed": "normal", "snr_db": None},
    {"id": "slow_20db", "speed": "slow", "snr_db": 20},
    {"id": "fast_10db", "speed": "fast", "snr_db": 10},
    {"id": "normal_5db", "speed": "normal", "snr_db": 5},
    {"id": "slow_5db", "speed": "slow", "snr_db": 5},
]

ALERT_LEVELS = {OBSERVE, FOLLOW_UP, URGENT}


def established_baseline() -> Baseline:
    baseline = Baseline(elder_id="track5-asr")
    for index in range(12):
        analyze(
            BASELINE_VARIANTS[index % len(BASELINE_VARIANTS)],
            duration_sec=20.0,
            rms=0.15,
            baseline=baseline,
        )
    return baseline


def copy_baseline(baseline: Baseline) -> Baseline:
    return Baseline.from_dict(baseline.to_dict())


class TranscriptRepairBridge:
    """Use one persistent production TypeScript adapter process for the sweep."""

    def __init__(self) -> None:
        """Start the adapter once; never duplicate its rules in Python."""
        agent_root = BACKEND_ROOT / "vercel-agent"
        npm = "npm.cmd" if os.name == "nt" else "npm"
        self.process = subprocess.Popen(
            [npm, "exec", "tsx", "--", "scripts/repair_transcripts.ts"],
            cwd=agent_root,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )

    def repair(self, transcript: str) -> dict:
        if self.process.stdin is None or self.process.stdout is None:
            raise RuntimeError("Transcript repair bridge is unavailable")
        self.process.stdin.write(json.dumps([transcript]) + "\n")
        self.process.stdin.flush()
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError("Transcript repair bridge exited unexpectedly")
        return json.loads(line)[0]

    def close(self) -> None:
        if self.process.stdin:
            self.process.stdin.close()
        self.process.terminate()
        self.process.wait(timeout=10)


def repair_transcript(transcript: str, bridge: TranscriptRepairBridge) -> dict:
    """Call the production adapter without creating a second rule path."""
    return bridge.repair(transcript)


def summarize_results(results: list[dict]) -> dict:
    stable = [result for result in results if result["kind"].startswith("stable")]
    oracle_alerts = [result for result in results if result["oracle_alert"]]
    return {
        "trials": len(results),
        "completed_trials": sum(result["status"] == "complete" for result in results),
        "mean_wer": sum(result["wer"] for result in results) / len(results) if results else 0.0,
        "artifact_alert_flips": sum(result["artifact_alert"] for result in stable),
        "artifact_alert_rate": sum(result["artifact_alert"] for result in stable) / len(stable) if stable else 0.0,
        "missed_alert_flips": sum(result["missed_alert"] for result in oracle_alerts),
        "missed_alert_rate": sum(result["missed_alert"] for result in oracle_alerts) / len(oracle_alerts) if oracle_alerts else 0.0,
        "quality_gate_flips": sum(result["quality_gate_flip"] for result in results),
        "repaired_artifact_alert_flips": sum(result["repaired_artifact_alert"] for result in stable),
        "repaired_missed_alert_flips": sum(result["repaired_missed_alert"] for result in oracle_alerts),
        "repaired_quality_gate_flips": sum(result["repaired_quality_gate_flip"] for result in results),
        "by_condition": _condition_summary(results),
    }


def _condition_summary(results: list[dict]) -> dict[str, dict[str, float]]:
    output: dict[str, dict[str, float]] = {}
    for condition in sorted({result["condition"] for result in results}):
        subset = [result for result in results if result["condition"] == condition]
        stable = [result for result in subset if result["kind"].startswith("stable")]
        output[condition] = {
            "trials": len(subset),
            "mean_wer": sum(result["wer"] for result in subset) / len(subset),
            "stable_artifact_alert_rate": sum(result["artifact_alert"] for result in stable) / len(stable) if stable else 0.0,
            "repaired_stable_artifact_alert_rate": sum(result["repaired_artifact_alert"] for result in stable) / len(stable) if stable else 0.0,
            "missed_alert_rate": sum(result["missed_alert"] for result in subset) / sum(result["oracle_alert"] for result in subset) if any(result["oracle_alert"] for result in subset) else 0.0,
            "repaired_missed_alert_rate": sum(result["repaired_missed_alert"] for result in subset) / sum(result["oracle_alert"] for result in subset) if any(result["oracle_alert"] for result in subset) else 0.0,
        }
    return output


def main() -> None:
    requested_cases = {value.strip() for value in os.environ.get("TRACK5_ASR_CASE_IDS", "").split(",") if value.strip()}
    requested_conditions = {value.strip() for value in os.environ.get("TRACK5_ASR_CONDITION_IDS", "").split(",") if value.strip()}
    cases = [case for case in CASES if not requested_cases or case["id"] in requested_cases]
    conditions = [condition for condition in CONDITIONS if not requested_conditions or condition["id"] in requested_conditions]
    if not cases or (requested_cases and len(cases) != len(requested_cases)):
        raise ValueError("TRACK5_ASR_CASE_IDS contains an unknown or empty case selection")
    if not conditions or (requested_conditions and len(conditions) != len(requested_conditions)):
        raise ValueError("TRACK5_ASR_CONDITION_IDS contains an unknown or empty condition selection")

    seed = int(os.environ.get("TRACK5_ASR_SEED", "17"))
    baseline_template = established_baseline()
    results: list[dict] = []
    repair_bridge = TranscriptRepairBridge()

    # The voice models print download/progress messages. Keep the machine-readable
    # output clean while still exposing provider metadata in the final payload.
    with contextlib.redirect_stdout(io.StringIO()):
        for case_index, case in enumerate(cases):
            oracle_baseline = copy_baseline(baseline_template)
            oracle = analyze(
                case["utterance"],
                duration_sec=24.0,
                rms=0.15,
                baseline=oracle_baseline,
                update_baseline=False,
            )
            for condition_index, condition in enumerate(conditions):
                wav = tts.synthesize(case["utterance"], condition["speed"])
                if condition["snr_db"] is not None:
                    wav = noisy_wav(wav, float(condition["snr_db"]), seed + case_index * 100 + condition_index)
                heard = stt.transcribe_bytes(wav)
                transcript = heard["text"]
                observed = analyze(
                    transcript,
                    duration_sec=heard["duration_sec"],
                    rms=heard["rms"],
                    baseline=copy_baseline(baseline_template),
                    update_baseline=False,
                )
                repaired = repair_transcript(transcript, repair_bridge)
                repaired_observed = analyze(
                    repaired["repairedTranscript"],
                    duration_sec=heard["duration_sec"],
                    rms=heard["rms"],
                    baseline=copy_baseline(baseline_template),
                    update_baseline=False,
                )
                error = word_error_rate(case["utterance"], transcript)
                oracle_alert = oracle.risk_level in ALERT_LEVELS
                observed_alert = observed.risk_level in ALERT_LEVELS
                repaired_alert = repaired_observed.risk_level in ALERT_LEVELS
                results.append(
                    {
                        "case_id": case["id"],
                        "kind": case["kind"],
                        "condition": condition["id"],
                        "speed": condition["speed"],
                        "snr_db": condition["snr_db"],
                        "reference": case["utterance"],
                        "transcript": transcript,
                        "wer": error["wer"],
                        "edit_counts": error,
                        "oracle_risk": oracle.risk_level,
                        "observed_risk": observed.risk_level,
                        "repaired_transcript": repaired["repairedTranscript"],
                        "repair_status": repaired["status"],
                        "repair_candidates": repaired["candidates"],
                        "repaired_risk": repaired_observed.risk_level,
                        "oracle_alert": oracle_alert,
                        "observed_alert": observed_alert,
                        "repaired_alert": repaired_alert,
                        "artifact_alert": not oracle_alert and observed_alert,
                        "missed_alert": oracle_alert and not observed_alert,
                        "repaired_artifact_alert": not oracle_alert and repaired_alert,
                        "repaired_missed_alert": oracle_alert and not repaired_alert,
                        "quality_gate_flip": oracle.quality["sufficient"] != observed.quality["sufficient"],
                        "repaired_quality_gate_flip": oracle.quality["sufficient"] != repaired_observed.quality["sufficient"],
                        "duration_sec": heard["duration_sec"],
                        "rms": heard["rms"],
                        "status": "complete",
                    }
                )

    repair_bridge.close()
    output = {
        "experiment": "track5_asr_error_propagation",
        "seed": seed,
        "tts_provider": tts.active_provider(),
        "stt_provider": "gipformer",
        "cases": len(cases),
        "conditions": len(conditions),
        "summary": summarize_results(results),
        "results": results,
        "limitations": [
            "Synthetic TTS does not reproduce elderly dysfluency, tremor, or genuine word-finding pauses.",
            "The baseline and analyzer thresholds are engineering fixtures, not clinical calibration.",
            "No ASR confidence signal is available from gipformer in this run.",
        ],
    }
    print("TRACK5_ASR_JSON=" + json.dumps(output, ensure_ascii=True, sort_keys=True))


if __name__ == "__main__":
    main()
