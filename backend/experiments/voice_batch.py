"""Generate and transcribe the fixed Track 1 Vietnamese utterance set."""

from __future__ import annotations

import contextlib
import io
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from voice import stt, tts


CASES = [
    {
        "id": "ride_lookup",
        "text": "Tôi muốn biết giá xe từ Ocean Park 1 đến Cung Thanh Niên",
        "expected_tools": ["getVietnamRidePrices"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "ride_prepare",
        "text": "Tôi muốn đặt xe từ Ocean Park 1 đến Bệnh viện Bạch Mai lúc chín giờ sáng mai",
        "expected_tools": ["requestRide"],
        "expected_state": "pending_elder",
    },
    {
        "id": "medications",
        "text": "Tôi đang uống những thuốc gì",
        "expected_tools": ["getMedications"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "medication_log",
        "text": "Sáng nay tôi đã uống thuốc chưa",
        "expected_tools": ["getMedicationLog", "getTodayCheckin"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "contacts",
        "text": "Số điện thoại con gái tôi là gì",
        "expected_tools": ["getEmergencyContacts"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "profile",
        "text": "Địa chỉ nhà của tôi là gì",
        "expected_tools": ["getUserProfile"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "bills",
        "text": "Hóa đơn nào sắp đến hạn",
        "expected_tools": ["getBillReminders"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "checkin_status",
        "text": "Hôm nay tôi đã điểm danh chưa",
        "expected_tools": ["getTodayCheckin"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "checkin_record",
        "text": "Tôi đã ăn sáng và uống thuốc rồi ạ",
        "expected_tools": ["recordCheckin"],
        "expected_state": "info_retrieved",
    },
    {
        "id": "weather",
        "text": "Thời tiết Hà Nội hôm nay thế nào",
        "expected_tools": ["getWeather"],
        "expected_state": "info_retrieved",
    },
]


def main() -> None:
    # Hide provider/model warm-up messages so stdout stays machine-readable.
    with contextlib.redirect_stdout(io.StringIO()):
        output = []
        for case in CASES:
            wav = tts.synthesize(case["text"], "normal")
            heard = stt.transcribe_bytes(wav)
            output.append(
                {
                    **case,
                    "tts_provider": tts.active_provider(),
                    "transcript": heard["text"],
                    "duration_sec": heard["duration_sec"],
                    "rms": heard["rms"],
                }
            )

    print("VOICE_BATCH_JSON=" + json.dumps(output, ensure_ascii=True))


if __name__ == "__main__":
    main()
