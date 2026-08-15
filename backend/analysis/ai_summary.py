"""Vietnamese prose summary of an analysis, for the family caregiver.

Replaces the previous English "clinical cognitive health assistant" prompt. Two
things changed beyond the language:

  * The model summarises numbers it is given; it never produces them. If the
    model is unavailable the analysis still stands, because the risk level and
    metrics come from analysis/vi_analysis.py, not from here.
  * The prompt forbids diagnosis explicitly and in Vietnamese. The old prompt
    said "never claim to provide a medical diagnosis" while calling itself a
    clinical assistant and asking for "clinical summaries" — mixed signals that
    invite exactly the output we must not produce.
"""

from __future__ import annotations

import os

import requests

CKEY_BASE_URL = "https://ckey.vn/v1"
CKEY_MODEL_ID = "deepseek-v4-flash"

SYSTEM_PROMPT = """\
Bạn viết bản tóm tắt ngắn cho người thân trong gia đình đang chăm sóc một người cao tuổi \
ở Việt Nam. Bạn nhận được kết quả phân tích cách giao tiếp đã được tính toán sẵn.

Nhiệm vụ của bạn CHỈ là diễn giải những con số đã có thành lời văn dễ hiểu. Bạn không được \
tự tính toán, không được thêm kết luận nào không có trong dữ liệu.

Tuyệt đối không được:
- Chẩn đoán bệnh, kể cả gợi ý gián tiếp.
- Nói rằng người đó bị suy giảm trí nhớ, mất trí nhớ, Alzheimer, hay sa sút trí tuệ.
- Dùng những từ như "triệu chứng", "bệnh lý", "chẩn đoán".
- Khuyên dùng thuốc, đổi thuốc, hay đổi liều.
- Nói chắc chắn hơn mức dữ liệu cho phép. Nếu độ tin cậy thấp, hãy nói rõ là chưa chắc.

Hãy viết:
- Bằng tiếng Việt, giọng bình tĩnh, tôn trọng, không gây lo lắng thái quá.
- Tối đa bốn câu.
- Nêu rõ đây là dấu hiệu để gia đình để ý, không phải kết luận y khoa.
- Nếu kết quả cho thấy cần kiểm tra, hãy gợi ý người thân gọi điện hỏi thăm, và nếu cần thì \
  hỏi ý kiến bác sĩ.
"""

#: Returned when no model is configured. Says nothing it cannot support.
_NO_MODEL = (
    "Chưa có bản tóm tắt bằng lời. Kết quả phân tích ở phần bên dưới vẫn đầy đủ. "
    "Đây là dấu hiệu để gia đình để ý, không phải kết luận y khoa."
)


def generate_caregiver_summary(analysis: dict) -> str:
    """Turn an analysis envelope into a few Vietnamese sentences.

    Never raises: a missing summary is a cosmetic gap, while a 500 here would
    take down the caregiver's whole dashboard view.
    """
    if (
        not os.environ.get("OPENAI_API_KEY")
        or os.environ.get("LLM_BASE_URL") != CKEY_BASE_URL
        or os.environ.get("MODEL_ID") != CKEY_MODEL_ID
    ):
        return _NO_MODEL

    try:
        response = requests.post(
            f"{CKEY_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
            json={
                "model": CKEY_MODEL_ID,
                "max_tokens": 500,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": _describe(analysis)},
                ],
            },
            timeout=30,
        )
        response.raise_for_status()
        content = response.json().get("choices", [{}])[0].get("message", {}).get("content", "")
        return str(content).strip() or _NO_MODEL
    except Exception as e:
        print(f"[ai_summary] unavailable: {type(e).__name__}: {e}")
        return _NO_MODEL


def _describe(analysis: dict) -> str:
    """Flatten the envelope into the facts the model may talk about.

    Only pre-computed values are passed. Notably the transcript is NOT included:
    the summary is derived from metrics, so there is no reason to send the
    elder's words to a third party.
    """
    lines = [
        f"Mức: {analysis.get('risk_level')}",
        f"Độ tin cậy: {analysis.get('confidence')}",
        f"Ngày: {analysis.get('session_date')}",
    ]

    quality = analysis.get("quality") or {}
    lines.append(
        f"Chất lượng bản ghi: đủ dùng={quality.get('sufficient')}, "
        f"số âm tiết={quality.get('syllables')}, thời lượng={quality.get('duration_sec')} giây"
    )

    baseline = analysis.get("baseline_comparison") or {}
    if baseline.get("established"):
        lines.append(f"Đã có mốc bình thường của người này ({baseline.get('sessions_recorded')} lần ghi nhận).")
        for delta in baseline.get("deltas", [])[:4]:
            if delta.get("adverse"):
                direction = "cao hơn" if delta["z"] > 0 else "thấp hơn"
                lines.append(
                    f"- {delta['metric']}: {delta['value']} ({direction} mức thường ngày "
                    f"{delta['personal_median']}, z={delta['z']})"
                )
    else:
        lines.append(
            f"Chưa đủ dữ liệu để so với mức thường ngày. Cần thêm {baseline.get('sessions_needed')} lần nữa."
        )

    observations = analysis.get("observations") or []
    if observations:
        lines.append("Ghi nhận: " + "; ".join(observations[:6]))

    if analysis.get("urgent_findings"):
        lines.append(
            "CÓ DẤU HIỆU CẦN GIÚP NGAY: "
            + "; ".join(f["reason"] for f in analysis["urgent_findings"])
            + ". Hãy nhấn mạnh rằng người thân nên liên lạc ngay, và không suy đoán nguyên nhân."
        )

    if analysis.get("concern_findings"):
        lines.append(
            "Người cao tuổi có nói về: "
            + "; ".join(f"{f['reason']} (“{f['quote']}”)" for f in analysis["concern_findings"])
            + ". Chỉ thuật lại đúng những gì họ nói. Không suy đoán nguyên nhân, không đặt tên bệnh."
        )

    lines.append(f"Giới hạn của kết quả: {', '.join(analysis.get('limitations', []))}")
    return "\n".join(lines)
