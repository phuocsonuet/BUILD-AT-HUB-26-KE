/*
 * Every word the landing page says, in both languages it says it in.
 *
 * This file used to hold the seven sources and three stats while the page's
 * prose lived inline in LandingPage.tsx. That was fine for one language and
 * impossible for two: the component carried 113 lines of Vietnamese and exactly
 * two `t()` calls, so there was no seam to translate at.
 *
 * WHY A LOCAL FILE RATHER THAN shared/locales. Those bundles are loaded by the
 * FastAPI service and the agent as well as the web app, and they hold the words
 * the product says to a household — a reminder, a confirmation, an error. Page
 * marketing prose is not that, and putting seventy strings of it in a runtime
 * bundle two backends parse would be paying for it in the wrong place.
 *
 * WHY ReactNode RATHER THAN STRINGS. Several sentences carry a `[n]` source
 * marker or a quoted figure mid-clause, and the marker has to land inside the
 * sentence it belongs to rather than after it. Storing those as strings needs a
 * marker syntax and a parser to read it; storing them as nodes needs neither,
 * and a translator can see exactly what sits where.
 *
 * WHAT MAY NOT DRIFT. Every figure carries its `[n]`, every narrow sample
 * carries its caveat, and nothing here may say Kề detects, diagnoses, or warns.
 * `tests/content-safety.test.mjs` reads this file and asserts it in both
 * languages: a translation that quietly loses a limit is the same overclaim as
 * writing one.
 *
 * Note that ông bà and người thân are kept untranslated in English and glossed
 * once. PRODUCT.md commits to the product's own word for things, and neither
 * has an English equivalent that carries the respect the Vietnamese does —
 * "the elderly user" is a category, not a grandparent.
 */

import type { ReactNode } from "react";

export type Locale = "vi" | "en";

export const LOCALES: Locale[] = ["vi", "en"];

/** Where each locale's landing page lives. Vietnamese keeps `/`. */
export const LOCALE_PATH: Record<Locale, string> = { vi: "/", en: "/en" };

export interface SourceRecord {
    id: number;
    title: string;
    citation: string;
    detail: string;
    href: string;
}

export interface EvidenceStat {
    value: string;
    description: string;
    sourceId: number;
}

/* ------------------------------------------------------------------ */
/*  Inline marks                                                       */
/* ------------------------------------------------------------------ */

/** A figure quoted inside its own sentence rather than hoisted out of it. */
export function Fig({ children }: { children: ReactNode }) {
    return <span className="font-semibold text-foreground">{children}</span>;
}

export function SourceMarker({ sourceId, label }: { sourceId: number; label: string }) {
    return (
        <sup className="ml-0.5 text-[0.7em] font-semibold leading-none">
            <a
                href={`#source-${sourceId}`}
                aria-label={`${label} ${sourceId}`}
                className="rounded-sm underline decoration-1 underline-offset-2 hover:decoration-2"
            >
                [{sourceId}]
            </a>
        </sup>
    );
}

/* ------------------------------------------------------------------ */
/*  The shape of the page's copy                                       */
/* ------------------------------------------------------------------ */

export interface LandingCopy {
    /** `<html lang>` for this locale's page, and the switcher's own label. */
    htmlLang: string;
    localeName: string;
    otherLocaleName: string;
    switchLabel: string;

    meta: { title: string; description: string };

    skipToContent: string;
    navLabel: string;
    inPageNavLabel: string;
    sectionLinks: { href: string; label: string }[];
    sourceMarkerLabel: string;

    cta: { elder: string; caregiver: string };

    hero: { heading: string; lead: string; assurance: string };

    /** The lead-in above the six questions. */
    leadIn: { stat: EvidenceStat; body: string };

    /** Six questions, each answered twice. Keyed so the page can pick one out. */
    q1: { ask: string; answer: string; evidence: ReactNode };
    q2: { ask: string; answer: string; tryIt: string; steps: { title: string; body: string }[] };
    q3: { ask: string; answer: string; figure: string; evidence: ReactNode; caveat: string };
    q4: { ask: string; answer: string; evidence: ReactNode };
    q5: { ask: string; answer: string; evidence: ReactNode };
    q6: { ask: string; answer: string; evidence: ReactNode };

    twoScreens: {
        heading: string;
        note: string;
        disclaimer: string;
        elderColumn: string;
        familyColumn: string;
        ready: string;
        speakHint: string;
        tapToTalk: string;
        tapHint: string;
        youSaid: string;
        /* A plain string, not `(spoken) => string`. This object crosses from a
           server component into a client one, and a function cannot be
           serialised across that boundary — the build fails outright. */
        heardAsPrefix: string;
        yes: string;
        repeat: string;
        reminderSet: string;
        reminderCaveat: string;
        restart: string;
        today: string;
        illustrative: string;
        reminderRow: string;
        noReminder: string;
        medicationRow: string;
        medicationAnswer: string;
        beforeNote: string;
        afterNote: string;
    };

    /** `emergencyTitle` heads a fifth item whose body the page reads from the
        shared locale bundle, so it cannot drift from the elder app's wording. */
    safety: {
        heading: string;
        lead: string;
        emergencyTitle: string;
        items: { title: string; body: ReactNode }[];
    };

    doors: {
        heading: string;
        note: string;
        elder: { title: string; body: string; points: string[]; cta: string };
        family: { title: string; body: string; points: string[]; cta: string };
    };

    close: { heading: string; body: string; primary: string; secondary: string };

    sources: { heading: string; body: string; open: string; records: SourceRecord[] };

    footerNote: string;
}

/* ------------------------------------------------------------------ */
/*  Vietnamese — canonical                                             */
/* ------------------------------------------------------------------ */

const SOURCES_VI: SourceRecord[] = [
    {
        id: 1,
        title: "Population ageing in Vietnam",
        citation:
            "UNFPA Vietnam. Policy brief on inclusion of older people in community-based disaster risk management.",
        detail:
            "12,6 triệu người từ 60 tuổi trở lên năm 2021; dự kiến 17,9 triệu năm 2030 và 22,29 triệu, tương đương 20% dân số, vào năm 2036.",
        href: "https://vietnam.unfpa.org/en/publications/policy-brief-inclusion-older-people-community-based-disaster-risk-management-no-one",
    },
    {
        id: 2,
        title: "Phone and smartphone access",
        citation: "UNFPA Vietnam. Official launch of S-Health — Mobile app for Health Care of Older Persons.",
        detail:
            "Điều tra Quốc gia về Người cao tuổi 2019: 93% người cao tuổi ở nông thôn và 97% ở thành thị có điện thoại; khoảng 4 trong 10 người có điện thoại thông minh.",
        href: "https://vietnam.unfpa.org/en/news/official-launch-s-health-moblie-app-health-care-older-persons",
    },
    {
        id: 3,
        title: "Family-provided care",
        citation:
            "Phi, Giang & Pham. Unmet needs for care for activities of daily living among older adults with functional disabilities in Vietnam. Frontiers in Public Health, 2023.",
        detail: "Khoảng 97% hoạt động chăm sóc người cao tuổi tại Việt Nam do thành viên gia đình đảm nhận.",
        href: "https://doi.org/10.3389/fpubh.2023.1216785",
    },
    {
        id: 4,
        title: "Social isolation",
        citation: "World Health Organization. Reducing social isolation and loneliness among older people.",
        detail: "Khoảng 1 trong 4 người cao tuổi bị cô lập xã hội; khoảng 11,8% trải qua cảm giác cô đơn.",
        href: "https://www.who.int/activities/reducing-social-isolation-and-loneliness-among-older-people",
    },
    {
        id: 5,
        title: "Medication forgetfulness in a specific clinical population",
        citation:
            "Wong et al. Forgetfulness to Take Antihypertensive Medications and Poor Blood Pressure Control in Older Adults With Type 2 Diabetes and Hypertension in Vietnam. Journal of Clinical Hypertension, 2025.",
        detail:
            "Nghiên cứu trên 448 người tại hai bệnh viện; 29,5% cho biết đôi khi quên thuốc huyết áp. Kết quả không đại diện cho toàn bộ người cao tuổi Việt Nam.",
        href: "https://doi.org/10.1111/jch.70105",
    },
    {
        id: 6,
        title: "Limits of speech-based cognitive markers",
        citation:
            "Richard et al. Linguistic Markers of Subtle Cognitive Impairment in Connected Speech: A Systematic Review. Journal of Speech, Language, and Hearing Research, 2024.",
        detail:
            "Tổng quan 51 nghiên cứu ghi nhận 384 đặc trưng với nhãn không nhất quán và nhiều vấn đề phương pháp chưa được giải quyết.",
        href: "https://pubmed.ncbi.nlm.nih.gov/39546411/",
    },
    {
        id: 7,
        title: "Vietnam personal-data law",
        citation: "Quốc hội Việt Nam. Luật số 91/2025/QH15 về Bảo vệ dữ liệu cá nhân.",
        detail: "Luật có hiệu lực từ ngày 01/01/2026.",
        href: "https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160&typegroup=",
    },
];

const VI: LandingCopy = {
    htmlLang: "vi",
    localeName: "Tiếng Việt",
    otherLocaleName: "English",
    switchLabel: "Read this page in English",

    meta: {
        title: "Kề — Trợ lý giọng nói giúp gia đình chăm sóc người cao tuổi",
        description:
            "Ông bà chỉ cần nói; việc quan trọng luôn chờ xác nhận; người thân biết khi nào cần hỏi thăm.",
    },

    skipToContent: "Tới nội dung chính",
    navLabel: "Chính",
    inPageNavLabel: "Phần trong trang",
    sectionLinks: [
        { href: "#evidence", label: "Câu hỏi" },
        { href: "#how-it-works", label: "Cách hoạt động" },
        { href: "#safety", label: "Giới hạn" },
        { href: "#thu-truoc", label: "Thử trước" },
        { href: "#sources", label: "Nguồn" },
    ],
    sourceMarkerLabel: "Xem nguồn",

    cta: { elder: "Trải nghiệm Kề cho ông bà", caregiver: "Xem bảng của người thân" },

    hero: {
        heading: "Ở gần đúng lúc, dù không thể luôn ở bên.",
        lead: "Kề giúp ông bà dùng lời nói để nhắc việc, liên hệ người thân và hoàn thành những việc hằng ngày. Gia đình biết khi nào cần hỏi thăm — mà không phải theo dõi bằng camera hay gọi điện liên tục.",
        assurance: "Không chẩn đoán bệnh · Việc quan trọng luôn chờ xác nhận",
    },

    leadIn: {
        stat: { value: "12,6 triệu", description: "người Việt Nam từ 60 tuổi trở lên vào năm 2021.", sourceId: 1 },
        body: "Dưới đây là những câu người thân thường tự hỏi. Mỗi câu có hai câu trả lời: Kề làm được gì, và số liệu nói được đến đâu.",
    },

    q1: {
        ask: "Ông bà tôi có bấm được không?",
        answer: "Kề không bắt ai tìm nút. “Nhắc tôi lúc 8 giờ”, “Gọi cho con gái tôi”, hoặc “Ngày mai tôi có lịch gì?” — Kề chuyển lời nói thành một yêu cầu rõ ràng.",
        evidence: (
            <>
                93% người cao tuổi ở nông thôn và 97% ở thành thị có điện thoại, nhưng{" "}
                <Fig>chỉ khoảng 4 trong 10 người</Fig> có điện thoại thông minh.
                <SourceMarker sourceId={2} label="Xem nguồn" /> Một sản phẩm cho ông bà phải giảm số bước, số nút và
                những điều cần ghi nhớ.
            </>
        ),
    },

    q2: {
        ask: "Nếu Kề nghe nhầm thì sao?",
        answer: "Kề nhắc lại điều mình đã hiểu. Những việc quan trọng chỉ tiếp tục sau khi ông bà hoặc người thân xác nhận rõ ràng.",
        tryIt: "Bấm thử bước xác nhận",
        steps: [
            {
                title: "Ông bà nói điều mình cần",
                body: "Kề nhận một yêu cầu ngắn bằng tiếng Việt và chuyển thành ý định có cấu trúc.",
            },
            {
                title: "Kề nhắc lại và xin xác nhận",
                body: "Thời gian, người liên hệ và hành động dự kiến được nói lại rõ ràng trước khi tiếp tục.",
            },
            {
                title: "Kề ghi nhận trạng thái cần thiết",
                body: "Sau khi được xác nhận, Kề tạo lời nhắc hoặc gửi yêu cầu đến người thân. Bảng gia đình chỉ hiển thị trạng thái cần để phối hợp.",
            },
        ],
    },

    q3: {
        ask: "Hôm nay ông bà đã uống thuốc chưa?",
        answer: "Kề chỉ nhắc lịch đã được người dùng, gia đình hoặc nhân viên y tế nhập. Kề không chọn thuốc, đổi liều hoặc đưa ra khuyến nghị điều trị — và trạng thái trên bảng gia đình là do ông bà tự xác nhận, không phải một phép đo.",
        figure: "29,5%",
        evidence: (
            <>
                Trong một nghiên cứu trên 448 người cao tuổi Việt Nam đồng thời mắc tăng huyết áp và tiểu đường, 29,5%
                cho biết đôi khi quên dùng thuốc huyết áp; quên thuốc liên quan đến khả năng kiểm soát huyết áp kém
                hơn.
                <SourceMarker sourceId={5} label="Xem nguồn" />
            </>
        ),
        caveat: "Con số này chỉ áp dụng cho nhóm bệnh nhân trong nghiên cứu, không đại diện cho toàn bộ người cao tuổi Việt Nam.",
    },

    q4: {
        ask: "Ai đang thực sự gánh việc chăm sóc?",
        answer: "Gia đình — và Kề không định thay thế con cháu. Kề giúp gia đình nhận ra lúc nào một cuộc gọi thực sự cần thiết, thay vì để thông tin phân mảnh giữa cuộc gọi, tin nhắn và trí nhớ.",
        evidence: (
            <>
                <Fig>Khoảng 97%</Fig> hoạt động chăm sóc người cao tuổi tại Việt Nam do vợ chồng, con hoặc cháu đảm
                nhận.
                <SourceMarker sourceId={3} label="Xem nguồn" /> Trên thế giới, <Fig>khoảng 1 trong 4</Fig> người cao
                tuổi bị cô lập xã hội.
                <SourceMarker sourceId={4} label="Xem nguồn" />
            </>
        ),
    },

    q5: {
        ask: "Tôi có phải đọc hết những gì ông bà nói không?",
        answer: "Không. Người thân thấy trạng thái hỏi thăm, lời nhắc đã được tự xác nhận và những yêu cầu đang chờ xử lý — không mặc định nhận toàn bộ nội dung trò chuyện riêng tư.",
        evidence: (
            <>
                Người dùng cần biết dữ liệu nào được xử lý, dữ liệu nào được lưu, ai có thể xem và cách yêu cầu xóa.
                Luật Bảo vệ dữ liệu cá nhân của Việt Nam có hiệu lực từ <Fig>ngày 01/01/2026</Fig>.
                <SourceMarker sourceId={7} label="Xem nguồn" />
            </>
        ),
    },

    q6: {
        ask: "Kề có phát hiện được vấn đề sức khỏe không?",
        answer: "Không. Kề có thể so sánh tần suất hoặc cách tương tác với thói quen trước đó của chính người dùng. Đây chỉ là tín hiệu để gia đình hỏi thăm thêm, không phải đánh giá trí nhớ hay chẩn đoán y khoa.",
        evidence: (
            <>
                Một tổng quan hệ thống về dấu hiệu ngôn ngữ của suy giảm nhận thức ghi nhận{" "}
                <Fig>384 đặc trưng trên 51 nghiên cứu</Fig>, với nhãn không nhất quán và nhiều vấn đề phương pháp chưa
                được giải quyết.
                <SourceMarker sourceId={6} label="Xem nguồn" /> Đó là lý do Kề dừng lại ở việc mô tả thay đổi.
            </>
        ),
    },

    twoScreens: {
        heading: "Ông bà nói một câu. Người thân thấy đúng phần cần thấy.",
        note: "Bấm thử ngay tại đây. Kề nhắc lại điều mình đã hiểu và chờ một câu xác nhận rõ ràng trước khi ghi lại bất cứ điều gì.",
        disclaimer:
            "Đây là bản minh họa dựng sẵn ngay trong trang, không phải một phiên làm việc thật. Không có micro, không có dữ liệu nào được gửi đi.",
        elderColumn: "Màn hình của ông bà",
        familyColumn: "Bảng của người thân",
        ready: "Kề sẵn sàng",
        speakHint: "Ông bà cứ nói bình thường, tôi nghe được ạ.",
        tapToTalk: "Bấm vào đây để nói",
        tapHint: "Bản minh họa. Bấm để nghe Kề nhắc lại câu",
        youSaid: "Ông bà vừa nói",
        heardAsPrefix: "Kề nghe là:",
        yes: "Đúng rồi",
        repeat: "Nói lại",
        reminderSet: "Đã đặt lời nhắc",
        reminderCaveat: "Kề chỉ ghi lại lời nhắc. Việc dùng thuốc vẫn do ông bà tự xác nhận.",
        restart: "Xem lại từ đầu",
        today: "Hôm nay",
        illustrative: "Dữ liệu minh họa",
        reminderRow: "Lời nhắc ông bà tự đặt",
        noReminder: "Chưa có lời nhắc nào",
        medicationRow: "Đã tự xác nhận dùng thuốc chưa?",
        medicationAnswer: "Chưa có xác nhận",
        beforeNote: "Người thân thấy trạng thái cần để phối hợp, không phải nội dung cuộc trò chuyện.",
        afterNote:
            "Đặt được lời nhắc không có nghĩa là đã uống thuốc. Dòng thứ hai chỉ đổi khi ông bà tự xác nhận — Kề không đo điều đó.",
    },

    safety: {
        heading: "Hỗ trợ gia đình, không thay thế con người.",
        lead: "Kề phối hợp thông tin và chờ con người quyết định ở những thời điểm quan trọng. Đây là những việc Kề không làm, kể cả khi được yêu cầu.",
        emergencyTitle: "Không phải dịch vụ cấp cứu",
        items: [
            {
                title: "Không chẩn đoán",
                body: "Kề không chẩn đoán sa sút trí tuệ, trầm cảm hoặc bất kỳ bệnh lý nào.",
            },
            {
                title: "Không tự thay đổi thuốc",
                body: "Kề chỉ nhắc lịch đã được người dùng, gia đình hoặc nhân viên y tế nhập. Kề không chọn thuốc, đổi liều hoặc đưa ra khuyến nghị điều trị.",
            },
            {
                title: "Không tự làm việc quan trọng",
                body: "Gọi xe, liên hệ cơ sở y tế, chia sẻ thông tin hoặc thay đổi lịch đều cần một bước xác nhận rõ ràng.",
            },
            {
                title: "Quyền riêng tư phải được nhìn thấy",
                body: (
                    <>
                        Người dùng cần biết dữ liệu nào được xử lý, dữ liệu nào được lưu, ai có thể xem và cách yêu cầu
                        xóa. Luật Bảo vệ dữ liệu cá nhân của Việt Nam có hiệu lực từ ngày 01/01/2026.
                        <SourceMarker sourceId={7} label="Xem nguồn" />
                    </>
                ),
            },
            // The fifth item is the emergency disclaimer, injected by the page
            // from the shared locale bundle so it cannot drift from the elder app.
        ],
    },

    doors: {
        heading: "Một gia đình, hai trải nghiệm được thiết kế khác nhau.",
        note: "Cả hai đều mở ra bản chạy thật với một hộ gia đình hư cấu, không phải người thật. Màn hình cho ông bà cần quyền dùng micro của trình duyệt. Lần mở đầu tiên có thể mất khoảng một phút vì máy chủ đang khởi động.",
        elder: {
            title: "Kề cho ông bà",
            body: "Một màn hình dễ đọc, lời hướng dẫn ngắn và một việc trong mỗi bước.",
            points: [
                "Nói chuyện thay vì tìm menu.",
                "Chữ lớn, tương phản rõ và vùng bấm rộng.",
                "Luôn nghe lại trước khi xác nhận.",
                "Gọi người thân khi cần.",
            ],
            cta: "Mở trải nghiệm cho ông bà",
        },
        family: {
            title: "Kề cho người thân",
            body: "Một nơi để biết hôm nay đã có thông tin gì, còn việc gì cần làm và khi nào nên gọi hỏi thăm.",
            points: [
                "Lần hỏi thăm gần nhất.",
                "Lời nhắc đã được tự xác nhận hay chưa.",
                "Yêu cầu nào đang chờ gia đình.",
                "Thay đổi nào cần thêm dữ liệu để hiểu.",
            ],
            cta: "Mở bảng của người thân",
        },
    },

    close: {
        heading: "Bắt đầu bằng một việc nhỏ mà ông bà có thể tự làm.",
        body: "Hãy thử tạo một lời nhắc bằng giọng nói, nghe Kề nhắc lại, rồi xem trạng thái xuất hiện trên bảng gia đình.",
        primary: "Thử luồng demo",
        secondary: "Xem giới hạn của Kề",
    },

    sources: {
        heading: "Số liệu và giới hạn bằng chứng",
        body: "Các số liệu ở trên cung cấp bối cảnh cho vấn đề; chúng không phải bằng chứng chẩn đoán hoặc tuyên bố về hiệu quả của Kề.",
        open: "Mở nguồn",
        records: SOURCES_VI,
    },

    footerNote: "",
};

/* ------------------------------------------------------------------ */
/*  English                                                            */
/* ------------------------------------------------------------------ */

const SOURCES_EN: SourceRecord[] = [
    {
        ...SOURCES_VI[0],
        detail:
            "12.6 million people aged 60 and over in 2021; a projected 17.9 million by 2030 and 22.29 million — 20% of the population — by 2036.",
    },
    {
        ...SOURCES_VI[1],
        detail:
            "National Survey on Older Persons 2019: 93% of older people in rural areas and 97% in urban areas have a phone; roughly 4 in 10 have a smartphone.",
    },
    {
        ...SOURCES_VI[2],
        detail: "Around 97% of elder care in Vietnam is provided by family members.",
    },
    {
        ...SOURCES_VI[3],
        detail:
            "Around 1 in 4 older people are socially isolated; around 11.8% experience loneliness.",
    },
    {
        ...SOURCES_VI[4],
        detail:
            "A study of 448 patients at two hospitals; 29.5% reported sometimes forgetting their blood-pressure medication. The result does not generalise to older Vietnamese adults as a whole.",
    },
    {
        ...SOURCES_VI[5],
        detail:
            "A review of 51 studies recording 384 features, with inconsistent labelling and unresolved methodological problems.",
    },
    {
        ...SOURCES_VI[6],
        citation: "National Assembly of Vietnam. Law 91/2025/QH15 on Personal Data Protection.",
        detail: "The law takes effect on 01/01/2026.",
    },
];

const EN: LandingCopy = {
    htmlLang: "en",
    localeName: "English",
    otherLocaleName: "Tiếng Việt",
    switchLabel: "Đọc trang này bằng tiếng Việt",

    meta: {
        title: "Kề — a Vietnamese voice layer between an older parent and their family",
        description:
            "Ông bà speaks; anything that matters waits for a person to confirm; family sees when a check-in is needed.",
    },

    skipToContent: "Skip to main content",
    navLabel: "Main",
    inPageNavLabel: "Sections on this page",
    sectionLinks: [
        { href: "#evidence", label: "Questions" },
        { href: "#how-it-works", label: "How it works" },
        { href: "#safety", label: "Limits" },
        { href: "#thu-truoc", label: "Try it" },
        { href: "#sources", label: "Sources" },
    ],
    sourceMarkerLabel: "See source",

    cta: { elder: "Open Kề for ông bà", caregiver: "See the family dashboard" },

    hero: {
        heading: "Close by at the right moment, even when you can't always be there.",
        lead: "Kề lets ông bà — an older parent or grandparent — use their voice to set reminders, reach family, and finish everyday things. The family knows when a check-in is needed, without cameras and without calling constantly.",
        assurance: "Does not diagnose · Anything that matters waits to be confirmed",
    },

    leadIn: {
        stat: { value: "12.6 million", description: "Vietnamese people were 60 or older in 2021.", sourceId: 1 },
        body: "Below are the questions a family member usually arrives with. Each one is answered twice: what Kề can do, and how far the evidence actually goes.",
    },

    q1: {
        ask: "Will my parents be able to use it?",
        answer: "Kề does not make anyone hunt for a button. “Remind me at 8”, “Call my daughter”, or “What do I have tomorrow?” — Kề turns speech into one clear request.",
        evidence: (
            <>
                93% of older people in rural areas and 97% in urban areas have a phone, but{" "}
                <Fig>only around 4 in 10</Fig> have a smartphone.
                <SourceMarker sourceId={2} label="See source" /> A product for ông bà has to cut the number of steps,
                the number of buttons, and the number of things to remember.
            </>
        ),
    },

    q2: {
        ask: "What if Kề mishears?",
        answer: "Kề repeats back what it understood. Anything that matters only continues after ông bà or a family member confirms it explicitly.",
        tryIt: "Try the confirmation step",
        steps: [
            {
                title: "Ông bà says what they need",
                body: "Kề takes one short request in Vietnamese and turns it into a structured intent.",
            },
            {
                title: "Kề repeats it back and asks",
                body: "The time, the contact, and the intended action are said back clearly before anything continues.",
            },
            {
                title: "Kề records the state that is needed",
                body: "Once confirmed, Kề creates a reminder or sends the request to the family. The family dashboard shows only the state needed to coordinate.",
            },
        ],
    },

    q3: {
        ask: "Has my parent taken their medicine today?",
        answer: "Kề only surfaces a schedule that a person, a family member, or a health worker entered. Kề does not choose a medicine, change a dose, or make a treatment recommendation — and the state on the family dashboard is what ông bà confirmed themselves, not a measurement.",
        figure: "29.5%",
        evidence: (
            <>
                In a study of 448 older Vietnamese adults with both hypertension and diabetes, 29.5% reported sometimes
                forgetting their blood-pressure medication; forgetting was associated with poorer blood-pressure
                control.
                <SourceMarker sourceId={5} label="See source" />
            </>
        ),
        caveat: "This figure applies only to the patient group in that study. It does not represent older Vietnamese adults as a whole.",
    },

    q4: {
        ask: "Who is actually carrying the care?",
        answer: "The family — and Kề is not trying to replace them. Kề helps a family notice when a call is genuinely needed, instead of leaving what is known scattered across calls, messages, and memory.",
        evidence: (
            <>
                <Fig>Around 97%</Fig> of elder care in Vietnam is carried by a spouse, a child, or a grandchild.
                <SourceMarker sourceId={3} label="See source" /> Worldwide, <Fig>around 1 in 4</Fig> older people are
                socially isolated.
                <SourceMarker sourceId={4} label="See source" />
            </>
        ),
    },

    q5: {
        ask: "Do I have to read everything my parent says?",
        answer: "No. Người thân — the family — see check-in state, which reminders were self-confirmed, and which requests are waiting. They do not receive the contents of a private conversation by default.",
        evidence: (
            <>
                People need to know what data is processed, what is stored, who can see it, and how to ask for deletion.
                Vietnam's Personal Data Protection Law takes effect on <Fig>01/01/2026</Fig>.
                <SourceMarker sourceId={7} label="See source" />
            </>
        ),
    },

    q6: {
        ask: "Can Kề detect a health problem?",
        answer: "No. Kề can compare how often or how someone interacts against that same person's earlier habit. That is a signal for the family to ask after them — not a memory assessment and not a medical diagnosis.",
        evidence: (
            <>
                A systematic review of linguistic markers of cognitive decline recorded{" "}
                <Fig>384 features across 51 studies</Fig>, with inconsistent labelling and unresolved methodological
                problems.
                <SourceMarker sourceId={6} label="See source" /> That is why Kề stops at describing a change.
            </>
        ),
    },

    twoScreens: {
        heading: "Ông bà says one sentence. The family sees exactly the part they need.",
        note: "Press through it here. Kề repeats back what it understood and waits for one explicit confirmation before it records anything at all.",
        disclaimer:
            "This is a canned illustration built into the page, not a real session. No microphone, and nothing is sent anywhere.",
        elderColumn: "What ông bà sees",
        familyColumn: "What the family sees",
        ready: "Kề sẵn sàng",
        speakHint: "Ông bà cứ nói bình thường, tôi nghe được ạ.",
        tapToTalk: "Bấm vào đây để nói",
        tapHint: "Illustration. Press to hear Kề repeat back the sentence",
        youSaid: "Ông bà just said",
        heardAsPrefix: "Kề nghe là:",
        yes: "Đúng rồi",
        repeat: "Nói lại",
        reminderSet: "Reminder set",
        reminderCaveat: "Kề only recorded a reminder. Taking the medicine is still something ông bà confirms.",
        restart: "Start over",
        today: "Today",
        illustrative: "Illustrative data",
        reminderRow: "Reminders ông bà set themselves",
        noReminder: "None yet",
        medicationRow: "Has medication been self-confirmed?",
        medicationAnswer: "Not confirmed",
        beforeNote: "The family sees the state needed to coordinate, not the contents of the conversation.",
        afterNote:
            "Setting a reminder does not mean the medicine was taken. The second row only changes when ông bà confirms it — Kề does not measure that.",
    },

    safety: {
        heading: "Support for a family, not a replacement for people.",
        lead: "Kề coordinates information and waits for a person to decide at the moments that matter. These are the things Kề does not do, even when asked.",
        emergencyTitle: "Not an emergency service",
        items: [
            {
                title: "Does not diagnose",
                body: "Kề does not diagnose dementia, depression, or any other condition.",
            },
            {
                title: "Never changes medication",
                body: "Kề only surfaces a schedule that a person, a family member, or a health worker entered. Kề does not choose a medicine, change a dose, or make a treatment recommendation.",
            },
            {
                title: "Never does anything important on its own",
                body: "Booking a ride, contacting a clinic, sharing information, or changing a schedule all require one explicit confirmation step.",
            },
            {
                title: "Privacy has to be visible",
                body: (
                    <>
                        People need to know what data is processed, what is stored, who can see it, and how to ask for
                        deletion. Vietnam's Personal Data Protection Law takes effect on 01/01/2026.
                        <SourceMarker sourceId={7} label="See source" />
                    </>
                ),
            },
        ],
    },

    doors: {
        heading: "One family, two experiences designed differently.",
        note: "Both open the real running app with a fictional household, not real people. The screen for ông bà needs the browser's microphone permission. The first visit can take about a minute while the server wakes up.",
        elder: {
            title: "Kề for ông bà",
            body: "One readable screen, short instructions, and one thing per step.",
            points: [
                "Speak instead of hunting through a menu.",
                "Large type, clear contrast, and wide press areas.",
                "Always hear it back before confirming.",
                "Reach a family member when needed.",
            ],
            cta: "Open the experience for ông bà",
        },
        family: {
            title: "Kề for người thân",
            body: "One place to see what is known today, what is still waiting, and when to call and ask after them.",
            points: [
                "The most recent check-in.",
                "Whether a reminder was self-confirmed.",
                "Which requests are waiting on the family.",
                "Which changes need more data to understand.",
            ],
            cta: "Open the family dashboard",
        },
    },

    close: {
        heading: "Start with one small thing ông bà can do themselves.",
        body: "Try creating a reminder by voice, hear Kề repeat it back, then watch the state appear on the family dashboard.",
        primary: "Try the demo flow",
        secondary: "See what Kề will not do",
    },

    sources: {
        heading: "The figures, and the limits of the evidence",
        body: "The figures above give context for the problem. They are not diagnostic evidence, and they are not a claim about how well Kề works.",
        open: "Open source",
        records: SOURCES_EN,
    },

    footerNote: "",
};

export const LANDING: Record<Locale, LandingCopy> = { vi: VI, en: EN };

/* Kept as named exports because other modules and the test suite read them. */
export const LANDING_CTA = VI.cta;
export const EVIDENCE_STATS: EvidenceStat[] = [
    VI.leadIn.stat,
    {
        value: "Khoảng 4/10",
        description: "người cao tuổi có điện thoại thông minh theo Điều tra Quốc gia về Người cao tuổi 2019.",
        sourceId: 2,
    },
    {
        value: "Khoảng 97%",
        description: "hoạt động chăm sóc người cao tuổi tại Việt Nam do gia đình đảm nhận.",
        sourceId: 3,
    },
];
export const LANDING_SOURCES = SOURCES_VI;
