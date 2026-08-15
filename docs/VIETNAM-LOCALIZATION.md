# Vietnamese localization

Vietnamese is the default. English exists as a fallback, not as the source of
truth.

```env
DEFAULT_LOCALE=vi
DEFAULT_TIMEZONE=Asia/Ho_Chi_Minh
```

Date format `DD/MM/YYYY`, 24-hour time, throughout.

---

## The tokenizer had to be rewritten, not adapted

This is the single most important thing in this document.

The inherited analyser tokenized with `re.findall(r"[a-z]+...", text.lower())`.
On Vietnamese:

```python
"Tôi không nhớ"  →  ['t', 'i', 'kh', 'ng', 'nh']
```

Every diacritic is a token boundary. Word counts, type-token ratio, filler rates
and the composite risk score were all computed over that — producing
plausible-looking numbers from almost no words. Nothing about the failure was
visible: no exception, no empty output, just confidently wrong scores.

```python
# backend/analysis/vi_text.py
"Tôi không nhớ"  →  ['tôi', 'không', 'nhớ']
```

## Language properties that shape the code

**Vietnamese writes spaces between syllables, not words.** "sinh viên" is one
word, two syllables; "bệnh viện" likewise. So syllable count and word count are
genuinely different measures and both are reported:

- **speech rate** uses syllables — a speaker produces syllables
- **vocabulary breadth** uses words — otherwise every compound inflates the token
  count and deflates type-token ratio

`words()` does longest-match-first segmentation over a compound list covering
elder-care vocabulary. A full segmenter needs a ~30k-entry dictionary; swap in
`underthesea` or `pyvi` if word-level metrics ever need open-domain precision —
the interface does not change.

**Tone marks are meaning-bearing.** All text is normalised to NFC, because "ố"
composed as one codepoint and as "ô" + combining acute look identical and compare
unequal — which would silently split vocabulary counts in two. There is a test
that builds both forms with `unicodedata.normalize` rather than as literals, since
the source file itself is saved as NFC.

`strip_tones()` exists for fuzzy comparison **only**. "má", "mà", "mả", "mã", "mạ"
are five different words that all reduce to "ma".

**Fillers are often syllables of ordinary words.** `à` appears inside `bà`. All
phrase counting is word-boundary anchored — the likeliest way a Vietnamese filler
counter goes wrong.

**Our ASR emits no punctuation.** gipformer returns uppercase, unpunctuated text.
Splitting on `[.!?]` yields exactly one "sentence" for any transcript, so
utterance boundaries are derived from clause markers ("nhưng", "mà", "rồi", "và",
"vì", "nên") instead. Output is folded to sentence case for display, because
uppercase Vietnamese is hard to read for older eyes and the caregiver reads these
verbatim.

---

## Configurable fillers

Regional, and overridable — a speaker from Huế does not hesitate the way one from
Hà Nội does, and treating a regional habit as a clinical signal is exactly the
error to avoid.

Defaults include the required set: `ờ` `ừm` `à` `thì` `kiểu như` `cái đó`
`cái gì nhỉ` `tôi không nhớ` `hình như`, plus `ơ` `ừ` `ấy` `thế nào ấy`
`nói chung` `đại khái`.

```env
VI_FILLERS=ờ,ừm,à,thì,kiểu như
VI_WORD_FINDING=cái gì nhỉ,quên mất,không nhớ tên
VI_VAGUE_REFERENCES=cái đó,chỗ đó,người đó
```

Word-finding indicators and vague references are separate lists, since
circumlocution and hesitation are different signals.

Vietnamese pronouns include kinship terms used pronominally — `tôi` `mình` `bà`
`ông` `cô` `chú` `bác` `nó` `họ` `người ta` — which an English pronoun list would
miss entirely.

---

## Address forms

Vietnamese second-person address is not a name substitution. Two placeholders:

| Placeholder | Meaning | Use |
|---|---|---|
| `{{name}}` | Full respectful form — "bà Lan" | First mention |
| `{{title}}` | Bare honorific — "bà", "ông", "cô", "chú" | Every mention after |
| `{{name_family}}` | The caregiver | — |

Repeating the full form in one sentence sounds stilted:

```
✗  Chào bà Lan. Sáng nay bà Lan đã ăn sáng và uống thuốc chưa ạ?
✓  Chào bà Lan. Sáng nay bà đã ăn sáng và uống thuốc chưa ạ?
```

Set per elder in the profile (`address_form`, `title`), so the assistant never
guesses from a name.

`ạ` at the end of a sentence carries the politeness an older listener expects. The
system prompt requires it.

---

## Simple language for older adults

Locale strings avoid loanwords, abbreviations and technical terms.

| Instead of | Use |
|---|---|
| Voice assistant | Nói chuyện với Kề |
| Contacts | Người thân |
| Medication reminder | Nhắc uống thuốc |
| Cognitive decline detected | Thay đổi trong cách giao tiếp |
| Follow-up required | Cần người thân kiểm tra |

The voice prompt requires numbers spoken as words — "tám giờ sáng" not "8:00",
"hai trăm nghìn đồng" not "200.000đ" — because the text becomes speech.

---

## Voice

Both models are Vietnamese-first and run locally.

| | Model | Notes |
|---|---|---|
| STT | gipformer 65M RNN-T | Northern/Central/Southern; MIT; CPU |
| TTS | VieNeu-TTS v3 Turbo | Apache 2.0; CPU; 48 kHz; 14 voices **labelled by region** |
| TTS | piper `vi_VN-vais1000-medium` | ~60MB lightweight fallback |

### Regional voices

`VOICE_REGION` drives both the TTS voice and the demo household, so the two
always agree — an elder in Hà Nội hearing a Southern voice notices immediately.

| Region | Default voice | VieNeu presets |
|---|---|---|
| `bac` — Hà Nội (default) | Ngọc Linh | Ngọc Linh · Trúc Ly · Đoan Trang · Mai Anh · Minh Đức · Phạm Tuyên · Thanh Bình |
| `trung` — Huế, Đà Nẵng | Ngọc Trân | Ngọc Trân · Quang Sơn |
| `nam` — Sài Gòn | Thục Đoan | Thục Đoan · Thùy Dung · Thái Sơn · Xuân Vĩnh · Minh Triết |

Northern is the default because that is where the product is demonstrated —
anyone speaking into the microphone will speak Northern Vietnamese.

Measured round trip through the real HTTP path:

```
said:  Chào bà Lan. Sáng nay bà đã ăn sáng và uống thuốc chưa ạ?
heard: Chào bà lan sáng nay bà đã ăn sáng và uống thuốc chưa ạ
```

### Speech speed needed calibrating, not just wiring

piper's `length_scale` is sublinear. Measured on `vi_VN-vais1000-medium`:

```
length_scale   0.6    0.8    1.0    1.5    2.0    2.5
duration      0.77x  0.91x  1.01x  1.18x  1.46x  1.80x
```

The obvious-looking 1.35/0.85 pair gives a **15% spread** — technically "working"
while being useless to someone hard of hearing, which is the entire population the
setting exists for. Now 2.0 / 1.0 / 0.75, giving ~1.7× between slow and fast.

---

## Localized surfaces

Mobile UI · dashboard · errors · voice prompts · system prompt · analysis labels ·
limitations · onboarding · consent screens · dates and times · demo data ·
documentation.

`shared/locales/{vi,en}.json`, ~300 keys each, read by all four services.

**Structured data crosses service boundaries, not prose.** The agent returns
`state: "pending_elder"`; the client renders "Chờ {{name}} xác nhận". The
analyser returns `limitation.not_a_diagnosis`; the dashboard renders "Đây không
phải chẩn đoán bệnh". This keeps presentation in the presentation layer and means
adding a locale never touches the backend.

---

## Cultural content

Memory prompt themes: Tết · quê hương · gia đình · món ăn · học và làm · cưới hỏi ·
con cháu · âm nhạc · lễ hội · làng xóm.

Emergency number is **115** (Vietnam), not 911. The inherited prompt said "call
9 1 1".

Wellbeing suggestions are Vietnamese-appropriate — walking and gardening rather
than swimming, and dietary advice that fits a Vietnamese diet ("nhiều rau xanh,
cá, đậu; bớt mặn").

Ride providers are Xanh SM, Grab and Be. Uber left Southeast Asia in 2018 and its
browser-automation path has been removed — there is nothing to point it at here.

Xanh SM leads the list because of its hotline, **1555**, staffed 24 hours. The
operator books the ride from a pickup, a destination and the passenger's phone
number, so an elder gets a car with no app, no account, no OTP and no password.
Every other route ends at a signup form. The number is hardcoded rather than
configured: it is a published national number, and an elder should not lose the
one unaided route to a car to a missing `.env` line. (GSM rebranded globally to
"Green SM" and `xanhsm.com` now redirects to `greensm.com`, but the display name
stays "Xanh SM" — that is what is written on the cars, and what the assistant
says aloud.)

---

## Adding or changing a string

1. Edit `shared/locales/vi.json`, and `en.json` to match.
2. Use it via `t("path.to.key", { name, title })`.
3. A missing key returns the key itself and warns in development — a broken label
   is recoverable, a crashed elder-facing screen is not.
4. Unreplaced `{{placeholders}}` stay visible rather than being blanked, so they
   are easy to spot.
