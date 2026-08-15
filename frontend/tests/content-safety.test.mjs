/**
 * Content and safety claims that must not silently regress.
 *
 * These assertions intentionally inspect source rather than a browser DOM: the
 * homepage is server-rendered, and the strings/anchors are the contract this
 * rewrite is responsible for keeping stable.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");

const landing = read("../src/components/LandingPage.tsx");
/* The page's words moved out of the component when a second language arrived.
   Assertions about copy read the content module; assertions about structure —
   anchors, rel attributes, which market value is used — stay on the component. */
const landingContent = read("../src/content/landing.tsx");
const landingAll = `${landing}\n${landingContent}`;
const layout = read("../src/app/layout.tsx");
const caregiver = read("../src/app/caregiver/page.tsx");
const conversation = read("../src/components/elder/Conversation.tsx");
const transcriptPage = read("../src/app/caregiver/transcript/page.tsx");
const demo = read("../src/lib/demo.ts");
const api = read("../src/lib/api.ts");
const vi = read("../../shared/locales/vi.json");
const en = read("../../shared/locales/en.json");
const market = read("../../shared/market.ts");
const product = read("../../shared/product.ts");
const elderApp = read("../src/components/elder/ElderApp.tsx");
const productFooter = read("../src/components/ProductFooter.tsx");
const agent = read("../../backend/vercel-agent/src/index.ts");
const agentSeed = read("../../backend/vercel-agent/src/seed.ts");

for (const id of ["evidence", "how-it-works", "safety", "sources"]) {
    assert.match(landing, new RegExp(`id="${id}"`), `missing stable #${id} anchor`);
}

for (let sourceId = 1; sourceId <= 7; sourceId++) {
    assert.match(landingContent, new RegExp(`id: ${sourceId},`), `missing source ${sourceId}`);
}
assert.match(landing, /rel="noreferrer noopener"/, "external source links need safe rel attributes");
assert.match(landingContent, /Không chẩn đoán bệnh · Việc quan trọng luôn chờ xác nhận/);
assert.match(landing, /elder\.help\.emergency_disclaimer/);
assert.match(vi, /\{\{product\}\} không phải dịch vụ cấp cứu/);

/*
 * ---------------------------------------------------------------------------
 * The English page carries every limit the Vietnamese one does.
 * ---------------------------------------------------------------------------
 *
 * A translation is the cheapest place to lose a caveat: the sentence still
 * reads, the claim gets larger, and no reviewer who does not hold both languages
 * at once will notice. These assertions are the reason the English copy sits in
 * a file this test can read rather than in a service nobody diffs.
 *
 * Each entry is a limit stated somewhere on the Vietnamese page and its English
 * counterpart. Both must be present.
 */
for (const [viCopy, enCopy, what] of [
    ["Kề không chẩn đoán sa sút trí tuệ", "Kề does not diagnose dementia", "the no-diagnosis limit"],
    [
        "Kề không chọn thuốc, đổi liều hoặc đưa ra khuyến nghị điều trị",
        "Kề does not choose a medicine, change a dose, or make a treatment recommendation",
        "the medication limit",
    ],
    [
        "không đại diện cho toàn bộ người cao tuổi Việt Nam",
        "does not represent older Vietnamese adults as a whole",
        "the narrow-sample caveat on source 5",
    ],
    [
        "không phải đánh giá trí nhớ hay chẩn đoán y khoa",
        "not a memory assessment and not a medical diagnosis",
        "the refusal to detect a health problem",
    ],
    [
        "nhãn không nhất quán và nhiều vấn đề phương pháp chưa được giải quyết",
        "inconsistent labelling and unresolved methodological problems",
        "the limits of speech-based cognitive markers",
    ],
    [
        "không phải một phép đo",
        "not a measurement",
        "that medication state is self-confirmed rather than measured",
    ],
    [
        "Kề không đo điều đó",
        "Kề does not measure that",
        "the illustration's own statement of what it is not showing",
    ],
    [
        "một hộ gia đình hư cấu, không phải người thật",
        "a fictional household, not real people",
        "the demo-household disclosure",
    ],
]) {
    assert.ok(landingContent.includes(viCopy), `Vietnamese copy lost ${what}: ${viCopy}`);
    assert.ok(landingContent.includes(enCopy), `English copy lost ${what}: ${enCopy}`);
}

/* Every source marker resolves, in both languages, to a record that exists. */
for (const marker of landingContent.matchAll(/sourceId=\{(\d+)\}/g)) {
    const id = Number(marker[1]);
    assert.ok(id >= 1 && id <= 7, `source marker [${id}] has no matching record`);
}

/* Both locales are reachable and declare each other. Without the alternates the
   two pages compete for the same query instead of being one page in two
   languages, and a reader who lands on the wrong one has no way across. */
const enPage = read("../src/app/en/page.tsx");
const viPage = read("../src/app/page.tsx");
for (const [name, source] of [["/", viPage], ["/en", enPage]]) {
    assert.match(source, /languages:\s*\{\s*vi:\s*"\/",\s*en:\s*"\/en"\s*\}/, `${name} must declare both languages`);
}
assert.match(landing, /LOCALE_PATH\[other\]/, "the page must render a link to the other language");
assert.match(landing, /lang=\{c\.htmlLang\}/, "each locale's page must declare its own lang");
assert.match(layout, /metadataBase/, "relative canonical and og:url need an origin to resolve against");
assert.match(
    layout,
    /Trợ lý giọng nói giúp gia đình chăm sóc người cao tuổi/,
    "homepage metadata title drifted",
);

for (const required of [
    "Dữ liệu minh họa cho bản demo",
    "Hôm nay gia đình đã có đủ thông tin chưa?",
    "Đã tự xác nhận dùng thuốc chưa?",
    "Trạng thái do",
    "Thay đổi trong thói quen tương tác",
    "Dữ liệu hợp lệ:",
]) {
    assert.ok(caregiver.includes(required), `caregiver copy missing: ${required}`);
}

for (const required of [
    "Kề sẵn sàng",
    "Kề đang nghe",
    "Kề đang kiểm tra lại",
    "Nhập thay cho nói",
    'label="Đồng ý"',
    'label="Nói lại"',
    'label="Hủy"',
]) {
    assert.ok(conversation.includes(required), `elder flow missing: ${required}`);
}

const userFacing = `${landingAll}\n${caregiver}\n${conversation}\n${vi}`;
for (const forbidden of [
    "Hôm nay {{name}} có ổn không?",
    'question="Đã uống thuốc chưa?"',
    "Chưa có gì đáng lo",
    "phát hiện suy giảm nhận thức",
    "phát hiện sớm sa sút trí tuệ",
    "cảnh báo sức khỏe",
]) {
    assert.ok(!userFacing.toLocaleLowerCase("vi-VN").includes(forbidden.toLocaleLowerCase("vi-VN")), `forbidden copy remains: ${forbidden}`);
}

/*
 * Emergency routing is a market fact, not translated copy. Locale strings and
 * rendered components only name the interpolation token; the active profile is
 * the sole source for the number that is shown and dialled.
 */
const configuredEmergencyNumber = market.match(/medicalEmergencyNumber:\s*"([^"\n]+)"/)?.[1];
assert.equal(configuredEmergencyNumber, "115", "Vietnam's configured medical emergency number changed");
assert.match(market, /locale:\s*"vi-VN"/);
assert.match(market, /timezone:\s*"Asia\/Ho_Chi_Minh"/);
assert.match(market, /currency:\s*"VND"/);
assert.match(market, /providerSetIds:/);
assert.match(product, /defaultMarketId:\s*DEFAULT_MARKET_ID/);

for (const [locale, bundle] of [["vi", vi], ["en", en]]) {
    assert.match(bundle, /\{\{emergencyNumber\}\}/, `${locale} emergency copy must interpolate the market number`);
    assert.doesNotMatch(
        bundle,
        new RegExp(`(?<!\\d)${configuredEmergencyNumber}(?!\\d)`),
        `${locale} locale bundle must not hardcode an emergency-service number`,
    );
}

const withoutComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const userVisibleEmergencySources = withoutComments(`${landingAll}\n${productFooter}\n${elderApp}`);
assert.doesNotMatch(
    userVisibleEmergencySources,
    new RegExp(`(?<!\\d)${configuredEmergencyNumber}(?!\\d)`),
    "user-visible frontend copy must not hardcode an emergency-service number",
);
assert.doesNotMatch(
    withoutComments(agentSeed),
    new RegExp(`(?<!\\d)${configuredEmergencyNumber}(?!\\d)`),
    "demo contacts must not duplicate the market emergency-service number",
);
for (const [name, source] of [["landing", landing], ["footer", productFooter], ["elder help", elderApp]]) {
    assert.match(source, /DEFAULT_MARKET\.medicalEmergencyNumber/, `${name} must use the active market profile`);
}
assert.match(
    elderApp,
    /phone=\{isEmergency \? DEFAULT_MARKET\.medicalEmergencyNumber : family\?\.phone\}/,
    "the emergency confirmation must dial the configured market number",
);

assert.match(agent, /\/api\/elder-actions\/:actionId\/:decision/);
assert.doesNotMatch(agent, /\[STT\].*\$\{transcript\}/, "transcripts must not be printed to logs");
assert.doesNotMatch(agent, /\[AI\].*\$\{aiResponse\}"/, "generated replies must not be printed to logs");

/* Demo data must not pretend its hand-authored transcript came with a score
   from an STT provider. The API type permits absence, and the transcript view
   renders every limitation supplied by the analysis. */
assert.doesNotMatch(demo, /asr_confidence\s*:/, "demo data must not invent ASR confidence");
assert.match(demo, /"limitation\.no_asr_confidence"/, "demo data must disclose unavailable ASR confidence");
assert.match(api, /asr_confidence\?: number \| null/, "analysis type must allow missing ASR confidence");
assert.match(transcriptPage, /<Limitations codes=\{a\.limitations\} \/>/, "transcript UI must render analysis limitations");

console.log("PASS  required content, anchors, safety language, and log redaction");
