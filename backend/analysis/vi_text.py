"""Vietnamese text processing for communication-pattern analysis.

Written from scratch rather than adapted from the English analyser, because the
English one is not merely imprecise on Vietnamese — it is inert. Its tokenizer,
``re.findall(r"[a-z]+...", text.lower())``, treats every diacritic as a token
boundary, so "Tôi không nhớ" becomes ['t','i','kh','ng','nh']. Word counts,
type-token ratio and filler rates all came out as plausible-looking nonsense.

Two properties of our ASR shape everything here:

  * gipformer emits NO punctuation. Splitting on '.!?' yields exactly one
    "sentence" for any transcript, so utterance boundaries are derived from
    filler/pause markers and conjunctions instead.
  * Output is case-folded upstream, so nothing may depend on capitalisation.

Vietnamese specifics that matter:

  * It is an isolating, monosyllabic-morpheme language written with spaces
    between SYLLABLES, not words. "sinh viên" is one word, two syllables. So
    syllable count and word count are genuinely different measures and both are
    reported.
  * Tone marks are meaning-bearing. Text is normalised to NFC so that "ố"
    composed two different ways compares equal — otherwise repetition and
    vocabulary metrics silently undercount.
"""

from __future__ import annotations

import os
import re
import unicodedata
from collections import Counter

# ---------------------------------------------------------------------------
# Configurable filler inventory
#
# Regional, and deliberately overridable: a speaker from Huế does not hesitate
# the same way as one from Hà Nội, and treating a regional habit as a clinical
# signal is exactly the error this module must not make.
# ---------------------------------------------------------------------------

DEFAULT_FILLERS: tuple[str, ...] = (
    "ờ",
    "ừm",
    "à",
    "thì",
    "kiểu như",
    "cái đó",
    "cái gì nhỉ",
    "tôi không nhớ",
    "hình như",
    # Common additions beyond the required list
    "ơ",
    "ừ",
    "ấy",
    "thế nào ấy",
    "nói chung",
    "đại khái",
)

#: Word-finding difficulty (anomia) indicators — circumlocution and blanks.
DEFAULT_WORD_FINDING: tuple[str, ...] = (
    "cái gì nhỉ",
    "cái gì ấy",
    "cái đó",
    "cái kia",
    "gọi là gì",
    "tên là gì",
    "không nhớ tên",
    "tôi không nhớ",
    "quên mất",
    "quên rồi",
    "cái thứ đó",
    "cái người đó",
    "nói không ra",
    "nghĩ không ra",
)

#: Vague references that stand in for a specific noun.
DEFAULT_VAGUE_REFERENCES: tuple[str, ...] = (
    "cái đó",
    "cái này",
    "cái kia",
    "cái ấy",
    "thứ đó",
    "chỗ đó",
    "người đó",
    "hôm đó",
    "đồ đó",
)

#: Vietnamese personal pronouns and kinship terms used pronominally.
PRONOUNS: frozenset[str] = frozenset(
    {
        "tôi", "tớ", "mình", "tao", "ta", "chúng tôi", "chúng ta", "chúng mình",
        "bạn", "cậu", "mày", "các bạn",
        "anh", "chị", "em", "ông", "bà", "cô", "chú", "bác", "dì", "cụ",
        "nó", "hắn", "họ", "chúng nó", "người ta",
    }
)

#: Conjunctions and discourse markers that begin a new clause. Used for
#: utterance segmentation, since there is no punctuation to rely on.
CLAUSE_MARKERS: tuple[str, ...] = (
    "nhưng", "mà", "rồi", "và", "với lại", "sau đó", "tuy nhiên",
    "vì", "bởi vì", "nên", "cho nên", "nếu", "khi", "lúc", "còn",
)


def _env_list(name: str) -> tuple[str, ...] | None:
    """Read a comma-separated override from the environment."""
    raw = os.environ.get(name, "").strip()
    if not raw:
        return None
    return tuple(item.strip().lower() for item in raw.split(",") if item.strip())


FILLERS: tuple[str, ...] = _env_list("VI_FILLERS") or DEFAULT_FILLERS
WORD_FINDING: tuple[str, ...] = _env_list("VI_WORD_FINDING") or DEFAULT_WORD_FINDING
VAGUE_REFERENCES: tuple[str, ...] = _env_list("VI_VAGUE_REFERENCES") or DEFAULT_VAGUE_REFERENCES


# ---------------------------------------------------------------------------
# Urgent phrases
#
# These bypass all scoring. When one appears we do not analyse, we escalate:
# a person saying they have fallen needs a human, not a metric.
# ---------------------------------------------------------------------------

URGENT_PATTERNS: tuple[tuple[str, str], ...] = (
    # (regex, reason code) — reason codes are translated for display.
    (r"\btôi\s+bị\s+ngã\b|\bbị\s+ngã\b|\btrượt\s+chân\b|\bté\b", "fall"),
    (r"\bkhó\s+thở\b|\bhụt\s+hơi\b|\bkhông\s+thở\s+được\b|\bthở\s+không\s+được\b", "breathing"),
    (r"\bđau\s+ngực\b|\bnhói\s+ngực\b|\btức\s+ngực\b", "chest_pain"),
    (r"\bkhông\s+biết\s+(mình\s+)?đang\s+ở\s+đâu\b|\bkhông\s+biết\s+đây\s+là\s+đâu\b|\blạc\s+đường\b", "disorientation"),
    (r"\buống\s+nhầm\s+thuốc\b|\bnhầm\s+thuốc\b|\buống\s+quá\s+liều\b|\buống\s+hai\s+lần\b", "medication_error"),
    (r"\bkhông\s+(đứng|ngồi)\s+(dậy|lên)\s+được\b|\bkhông\s+cử\s+động\s+được\b", "cannot_get_up"),
    (r"\btự\s+(làm\s+hại|hại)\s+mình\b|\bkhông\s+muốn\s+sống\b|\bmuốn\s+chết\b", "self_harm"),
    # Additional high-acuity signals
    (r"\bchảy\s+máu\s+nhiều\b|\bmáu\s+ra\s+nhiều\b", "bleeding"),
    (r"\bméo\s+miệng\b|\byếu\s+(nửa\s+người|một\s+bên)\b|\bnói\s+không\s+rõ\b", "stroke_signs"),
)

_URGENT_COMPILED = tuple((re.compile(pattern), reason) for pattern, reason in URGENT_PATTERNS)


#: Symptoms and confusions that warrant a family check-in but are not emergencies.
#:
#: These must bypass the quality gate for the same reason urgent phrases do: an
#: elder saying "I'm dizzy and I can't remember if I took my pills" says it in
#: about a dozen syllables, and rejecting that as "insufficient sample" would
#: discard the single most useful thing they said all day.
CONCERN_PATTERNS: tuple[tuple[str, str], ...] = (
    (r"\bchóng\s+mặt\b|\bhoa\s+mắt\b|\bxây\s+xẩm\b", "dizziness"),
    # Allow a few words between the doubt and the verb: real speech is
    # "không nhớ sáng nay đã uống thuốc chưa", not "không nhớ uống".
    (
        r"\b(không\s+nhớ|chẳng\s+nhớ|quên)\b(?:\s+\S+){0,5}?\s+(uống|ăn|thuốc)\b"
        r"|\bquên\s+(uống|ăn)\b"
        r"|\buống\s+thuốc\s+chưa\s+(thì\s+)?không\s+nhớ\b",
        "medication_uncertainty",
    ),
    (r"\bmệt\s+(lắm|quá|nhiều)\b|\byếu\s+(người|sức)\b|\bkiệt\s+sức\b", "fatigue"),
    (r"\bđau\s+(đầu|bụng|lưng|chân|tay)\b", "pain"),
    (r"\bngủ\s+không\s+được\b|\bmất\s+ngủ\b|\bkhó\s+ngủ\b", "sleep_problem"),
    (r"\bbuồn\b.*\blắm\b|\bcô\s+đơn\b|\bchẳng\s+muốn\s+làm\s+gì\b|\bkhông\s+muốn\s+ăn\b", "low_mood"),
    (r"\bsốt\b|\bnóng\s+người\b|\brét\b", "fever"),
    (r"\btê\s+(chân|tay|người)\b|\brun\s+(tay|chân)\b", "numbness"),
)

_CONCERN_COMPILED = tuple((re.compile(pattern), reason) for pattern, reason in CONCERN_PATTERNS)


def find_concerns(text: str) -> list[dict]:
    """Non-emergency symptoms worth a family check-in.

    Like find_urgent, this reports what was said and nothing more. "pain" means
    the elder used the word, not that anything has been concluded.
    """
    normalized = normalize(text)
    hits: list[dict] = []
    for pattern, reason in _CONCERN_COMPILED:
        match = pattern.search(normalized)
        if match:
            hits.append({"reason": reason, "quote": match.group(0)})
    return hits


def find_urgent(text: str) -> list[dict]:
    """Urgent phrases present in the text, with the matched span as evidence.

    Never infers a cause. "chest_pain" means the words were said, not that
    anything has been concluded about the heart.
    """
    normalized = normalize(text)
    hits: list[dict] = []
    for pattern, reason in _URGENT_COMPILED:
        match = pattern.search(normalized)
        if match:
            hits.append({"reason": reason, "quote": match.group(0)})
    return hits


# ---------------------------------------------------------------------------
# Normalisation and tokenisation
# ---------------------------------------------------------------------------

#: Vietnamese letters: ASCII plus Latin-1/Latin Extended forms used by the
#: alphabet. \w with re.UNICODE would also admit digits and other scripts.
_VI_WORD = re.compile(r"[0-9a-zàáâãèéêìíòóôõùúýăđĩũơưạ-ỹ]+", re.IGNORECASE | re.UNICODE)

#: Explicit pause annotations, if a transcript carries them.
_PAUSE_MARKERS = re.compile(r"\.{3,}|\[(?:pause|silence|im lặng|ngừng)\]|\((?:pause|ngừng)\)", re.IGNORECASE)


def normalize(text: str) -> str:
    """NFC-normalise, case-fold and collapse whitespace.

    NFC matters: "ố" as one codepoint and as "ô"+combining-acute look identical
    but compare unequal, which would silently split vocabulary counts.
    """
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text).lower()).strip()


def syllables(text: str) -> list[str]:
    """Whitespace-delimited syllables — the unit Vietnamese orthography writes.

    This is the count to use for speech rate, since a speaker produces
    syllables, not dictionary words.
    """
    return _VI_WORD.findall(normalize(text))


def strip_tones(text: str) -> str:
    """Remove tone marks and diacritics. For fuzzy comparison ONLY.

    Never use for meaning: "má", "mà", "mả", "mã", "mạ" are five different
    words that all reduce to "ma".
    """
    decomposed = unicodedata.normalize("NFD", text)
    without = "".join(c for c in decomposed if not unicodedata.combining(c))
    # đ/Đ carry no combining mark and must be handled explicitly.
    return unicodedata.normalize("NFC", without).replace("đ", "d").replace("Đ", "D")


#: Multi-syllable compounds treated as single words. A real segmenter needs a
#: ~30k-entry dictionary; this covers the vocabulary that actually shows up in
#: elder-care conversation, which is what the metrics are computed over.
#: ponytail: swap in underthesea/pyvi if word-level metrics ever need to be
#: precise across open-domain text — the interface here would not change.
COMPOUNDS: tuple[str, ...] = (
    "bệnh viện", "bác sĩ", "thuốc men", "huyết áp", "tiểu đường", "sức khoẻ", "sức khỏe",
    "khám bệnh", "đơn thuốc", "nhà thuốc", "cấp cứu", "y tế", "tái khám",
    "con gái", "con trai", "cháu gái", "cháu trai", "gia đình", "người thân", "vợ chồng",
    "buổi sáng", "buổi chiều", "buổi tối", "hôm nay", "hôm qua", "ngày mai", "bây giờ",
    "sinh viên", "học sinh", "giáo viên", "công việc", "nghỉ ngơi",
    "quê hương", "làng xóm", "thành phố", "chợ búa",
    "ăn sáng", "ăn trưa", "ăn cơm", "nấu ăn", "món ăn",
    "âm nhạc", "cải lương", "vườn tược", "trồng cây",
)

_COMPOUND_MAX_LEN = max(len(c.split()) for c in COMPOUNDS)
_COMPOUND_SET = frozenset(COMPOUNDS)


def words(text: str) -> list[str]:
    """Segment into words, joining known compounds with '_'.

    Longest-match-first over a compound list. Vietnamese writes spaces between
    syllables, so without this every compound inflates the token count and
    deflates type-token ratio.
    """
    tokens = syllables(text)
    out: list[str] = []
    i = 0
    while i < len(tokens):
        for span in range(min(_COMPOUND_MAX_LEN, len(tokens) - i), 1, -1):
            candidate = " ".join(tokens[i : i + span])
            if candidate in _COMPOUND_SET:
                out.append(candidate.replace(" ", "_"))
                i += span
                break
        else:
            out.append(tokens[i])
            i += 1
    return out


def count_phrases(text: str, phrases: tuple[str, ...]) -> tuple[int, list[str]]:
    """Count phrase occurrences on normalised text, returning matches as evidence.

    Word-boundary anchored so "à" does not match inside "bà" — the single most
    likely way a Vietnamese filler counter goes wrong, since many fillers are
    also syllables of ordinary words.
    """
    normalized = normalize(text)
    total = 0
    found: list[str] = []
    for phrase in phrases:
        pattern = re.compile(rf"(?<![0-9a-zàáâãèéêìíòóôõùúýăđĩũơưạ-ỹ]){re.escape(phrase)}(?![0-9a-zàáâãèéêìíòóôõùúýăđĩũơưạ-ỹ])")
        hits = pattern.findall(normalized)
        if hits:
            total += len(hits)
            found.append(f"{phrase} ×{len(hits)}")
    return total, found


def count_pause_markers(text: str) -> int:
    """Explicit pause annotations in the transcript, if any."""
    return len(_PAUSE_MARKERS.findall(text))


def utterances(text: str) -> list[list[str]]:
    """Split into clause-like units without relying on punctuation.

    Boundaries come from punctuation when present, and otherwise from clause
    markers ("nhưng", "rồi", "và"...). Approximate by construction, which is why
    sentence complexity is reported as an observation rather than scored
    aggressively.
    """
    normalized = normalize(text)

    # Use punctuation when the transcript has it (typed input, or a future ASR).
    parts = [p for p in re.split(r"[.!?;\n]+", normalized) if p.strip()]

    result: list[list[str]] = []
    for part in parts:
        tokens = syllables(part)
        if not tokens:
            continue
        current: list[str] = []
        for token in tokens:
            # Start a new clause on a marker, but never emit a 1-2 token fragment.
            if token in CLAUSE_MARKERS and len(current) >= 3:
                result.append(current)
                current = []
            current.append(token)
        if current:
            result.append(current)

    return result


def repetition_ratio(units: list[list[str]]) -> tuple[float, list[str]]:
    """How much of the speech repeats itself, over tone-stripped 3-grams.

    Tone-stripped so an ASR tone slip ("sáng nay" vs "sáng này") does not hide a
    genuine repetition. Trigrams rather than whole clauses because Vietnamese
    conversation reuses short fixed phrases constantly, and whole-clause matching
    would almost never fire.
    """
    grams: list[tuple[str, ...]] = []
    for unit in units:
        flat = [strip_tones(tok) for tok in unit]
        grams.extend(tuple(flat[i : i + 3]) for i in range(len(flat) - 2))

    if not grams:
        return 0.0, []

    counts = Counter(grams)
    repeated = {gram: n for gram, n in counts.items() if n > 1}
    repeated_total = sum(repeated.values()) - len(repeated)

    evidence = [" ".join(gram) for gram, _ in sorted(repeated.items(), key=lambda kv: -kv[1])[:5]]
    return repeated_total / len(grams), evidence
