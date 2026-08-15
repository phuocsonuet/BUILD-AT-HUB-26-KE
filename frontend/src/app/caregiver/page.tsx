import { Phone } from "lucide-react";
import { cookies } from "next/headers";

import {
    fetchActionLog,
    fetchAgentHealth,
    fetchAuthStatus,
    fetchContacts,
    fetchLatestSession,
    fetchMedications,
    fetchPendingActions,
    fetchProfile,
    fetchTodayCheckin,
    elderName as toElderName,
} from "@/lib/api";
import { DEMO_ANALYSIS } from "@/lib/demo";
import { t, todayVn } from "@/lib/i18n";
import {
    Card,
    Chip,
    Row,
    Rows,
    Section,
    PageHeader,
    StatusIndicator,
} from "@/components/dashboard/Primitives";
import CareCaseCard, {
    type CareCaseData,
} from "@/components/dashboard/CareCaseCard";
import LiveFeed from "@/components/dashboard/LiveFeed";
import ProductFooter from "@/components/ProductFooter";

export const dynamic = "force-dynamic";

const DEMO_MODE_LABEL = "Dữ liệu minh họa cho bản demo";

const DEMO_FALLBACK_CASES: CareCaseData[] = [
    {
        id: "demo-appt-1",
        type: "appointment",
        typeLabel: "Đặt lịch khám tim mạch",
        requestedBy: "Bà Lan",
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 2),
        status: "awaiting_caregiver",
        actionRequired: true,
        goalText:
            "Đợt trước bác sĩ bảo tái khám sau 3 tháng. Bà muốn đặt lịch sáng thứ 3 tuần sau.",
        nextStep: "Người thân xem và Đồng ý / Từ chối",
        actions: [
            { label: "Xem chi tiết", variant: "outline", onClick: () => {} },
            { label: "Đồng ý", variant: "primary", onClick: () => {} },
            { label: "Từ chối", variant: "ghost", onClick: () => {} },
        ],
    },
    {
        id: "demo-med-1",
        type: "medication_refill",
        typeLabel: "Nhắc nhở mua thuốc",
        requestedBy: "Bà Lan",
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5),
        status: "collecting",
        goalText: "Thuốc hạ áp của bà sắp hết, cần mua đơn mới.",
        actions: [
            { label: "Gọi nhà thuốc", variant: "outline", onClick: () => {} },
            { label: "Xem chi tiết", variant: "ghost", onClick: () => {} },
        ],
    },
    {
        id: "demo-ride-1",
        type: "ride",
        typeLabel: "Đưa đón đi khám",
        requestedBy: "Bà Lan",
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 26),
        status: "completed",
        goalText:
            "Ngày khám bà không muốn đi một mình, cần người thân đưa đi.",
        actions: [
            { label: "Xem chi tiết", variant: "ghost", onClick: () => {} },
        ],
    },
];

export default async function DashboardPage() {
    const request = { cookie: (await cookies()).toString() };
    const [
        profile,
        health,
        auth,
        checkin,
        medications,
        contacts,
        latest,
        pending,
        actionLog,
    ] = await Promise.all([
        fetchProfile(request),
        fetchAgentHealth(request),
        fetchAuthStatus(request),
        fetchTodayCheckin(request),
        fetchMedications(request),
        fetchContacts(request),
        fetchLatestSession(request),
        fetchPendingActions(request),
        fetchActionLog(20, request),
    ]);

    const elderName = toElderName(profile);
    const primary =
        contacts.find((contact) => contact.is_primary) ?? contacts[0];
    const demoMode = Boolean(
        health?.demoMode && auth && !auth.caregiver_login_configured,
    );
    const analysis = latest?.analysis ?? (demoMode ? DEMO_ANALYSIS : null);
    const analysisIsIllustrated = !latest && demoMode;
    const checkinDone = Boolean(checkin?.date === todayVn());
    const medsConfirmed = checkin?.tookMedication === true;
    const baseline = analysis?.baseline_comparison;
    const baselineEstablished = Boolean(baseline?.established);
    const sessionsRecorded = baseline?.sessions_recorded ?? 0;
    const sessionsNeeded = baseline?.sessions_needed ?? 0;
    const baselineTarget = sessionsRecorded + sessionsNeeded;
    const hasLiveAttention =
        !demoMode &&
        (pending.length > 0 || latest?.analysis.risk_level === "URGENT");

    const informationStatus = demoMode
        ? "Thông tin minh họa"
        : pending.length
          ? "Có việc đang chờ"
          : checkinDone
            ? "Đã có phản hồi"
            : analysis
              ? "Chưa có phản hồi"
              : "Chưa đủ dữ liệu";

    const familyTaskState = pending.length
        ? "Chờ người thân xác nhận"
        : checkinDone
          ? "Đã hoàn tất"
          : "Đã nhận";

    const primaryCallButton = primary?.phone ? (
        <a
            href={`tel:${primary.phone}`}
            className="pressable inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90"
        >
            <Phone className="h-4 w-4" strokeWidth={2} aria-hidden />
            Gọi hỏi thăm · {elderName}
        </a>
    ) : null;

    return (
        <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-[100rem] flex-col px-5 sm:px-8">
            <PageHeader
                eyebrow="Kề cho người thân"
                title="Bảng theo dõi"
                subtitle="Xem nhanh những việc cần xử lý và trạng thái hôm nay của người được chăm sóc."
                demoMode={demoMode}
                profileName={profile?.name}
                profileRegion={profile?.region}
                actions={primaryCallButton}
            />

            {pending.length > 0 || hasLiveAttention ? (
                <Card emphasis tone="attention" className="relative overflow-hidden">
                    <p className="text-sm font-medium text-primary">
                        {hasLiveAttention ? "Cần chú ý ngay" : "Tổng quan hôm nay"}
                    </p>
                    <h2 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
                        Có {pending.length} việc cần bạn xử lý ngay
                    </h2>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Hãy xem từng yêu cầu và quyết định Đồng ý / Từ chối. Các
                        việc khác không cần hành động ngay sẽ nằm ở mục bên dưới.
                    </p>
                    <div className="mt-5">
                        <LiveFeed
                            elderName={elderName}
                            initialLog={actionLog}
                            initialPending={pending}
                            illustrated={demoMode}
                        />
                    </div>
                </Card>
            ) : (
                <Card emphasis className="relative overflow-hidden">
                    <p className="text-sm font-medium text-primary">
                        Tổng quan hôm nay
                    </p>
                    <p id="caregiver-information-status" className="mt-2 text-sm font-medium text-muted-foreground">
                        Hôm nay gia đình đã có đủ thông tin chưa?
                    </p>
                    <p className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
                        {informationStatus}
                    </p>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Đây là trạng thái phối hợp thông tin, không phải đánh giá sức khỏe.
                    </p>
                </Card>
            )}

            <div className="mt-4 grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col gap-4">
                    <Section
                        title="Việc Kề đang lo"
                        aside={
                            <a
                                href="/caregiver/cases"
                                className="pressable inline-flex items-center text-sm font-semibold text-primary underline underline-offset-4"
                            >
                                Xem tất cả
                            </a>
                        }
                    >
                        <div className="space-y-3">
                            {demoMode ? (
                                DEMO_FALLBACK_CASES.map((caseData) => (
                                    <CareCaseCard
                                        key={caseData.id}
                                        data={caseData}
                                    />
                                ))
                            ) : (
                                <Card>
                                    <p className="py-2 text-sm text-muted-foreground">
                                        Khi có yêu cầu từ ông bà, các thẻ việc
                                        sẽ hiện ở đây. Từ chối / Đồng ý các
                                        yêu cầu ở trên để điều phối.
                                    </p>
                                </Card>
                            )}
                        </div>
                    </Section>

                    <Section title="Cập nhật thường ngày">
                        <Card className="p-0 shadow-none">
                            <Rows className="flex-1">
                                <Row
                                    question="Lần hỏi thăm gần nhất"
                                    answer={
                                        checkinDone
                                            ? "Đã có phản hồi hôm nay"
                                            : "Chưa có phản hồi hôm nay"
                                    }
                                    tone={checkinDone ? "ok" : "attention"}
                                    detail={
                                        !checkinDone && primary?.phone ? (
                                            <a
                                                href={`tel:${primary.phone}`}
                                                className="pressable inline-flex min-h-11 items-center font-semibold text-primary underline decoration-primary/40 underline-offset-4"
                                            >
                                                Gọi hỏi thăm
                                            </a>
                                        ) : null
                                    }
                                />
                                <Row
                                    question="Đã tự xác nhận dùng thuốc chưa?"
                                    answer={
                                        medsConfirmed
                                            ? "Đã có xác nhận"
                                            : "Chưa có xác nhận"
                                    }
                                    tone={medsConfirmed ? "ok" : "attention"}
                                    detail={
                                        <div className="space-y-2">
                                            {medications.length ? (
                                                <ul className="space-y-1">
                                                    {medications
                                                        .slice(0, 2)
                                                        .map((medication, index) => (
                                                            <li
                                                                key={
                                                                    medication._id ??
                                                                    index
                                                                }
                                                            >
                                                                {[
                                                                    medication.time_of_day,
                                                                    medication.name,
                                                                ]
                                                                    .filter(Boolean)
                                                                    .join(" · ")}
                                                                {demoMode ? (
                                                                    <span className="ml-2 font-medium text-primary">
                                                                        Dữ liệu minh họa
                                                                    </span>
                                                                ) : null}
                                                            </li>
                                                        ))}
                                                </ul>
                                            ) : null}
                                            <p>
                                                Trạng thái do {elderName} tự xác
                                                nhận; Kề không đo hoặc kiểm
                                                chứng việc dùng thuốc.
                                            </p>
                                        </div>
                                    }
                                />
                                <Row
                                    question="Việc gia đình cần xử lý"
                                    answer={familyTaskState}
                                    tone={
                                        pending.length ? "attention" : "neutral"
                                    }
                                    detail={
                                        <p>
                                            Trạng thái có thể là: Chờ người thân
                                            xác nhận · Đã nhận · Đang xử lý ·
                                            Đã hoàn tất · Đã hủy.
                                        </p>
                                    }
                                />
                            </Rows>
                        </Card>
                    </Section>
                </div>

                <Section title="Xu hướng giao tiếp" className="flex min-h-0 flex-col">
                    <Card className="flex min-h-0 flex-1 flex-col p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0">
                                <h3 className="text-lg font-semibold">
                                    Thay đổi trong thói quen tương tác
                                </h3>
                                <p className="text-sm text-muted-foreground">
                                    So sánh với thói quen trước đó của chính{" "}
                                    {elderName}
                                </p>
                            </div>
                            <Chip
                                tone="neutral"
                                label={
                                    baselineEstablished
                                        ? "Đủ dữ liệu để so sánh"
                                        : "Chưa đủ dữ liệu"
                                }
                            />
                        </div>

                        <div className="mt-7 flex flex-1 flex-col justify-center gap-5">
                            {baselineEstablished ? (
                                <>
                                    <p className="text-lg leading-relaxed">
                                        Kề đã có đủ số lần tương tác hợp lệ để
                                        so sánh với thói quen trước đó của
                                        chính {elderName}. Đây chỉ là tín hiệu
                                        để gia đình hỏi thăm thêm.
                                    </p>
                                    <dl className="divide-y divide-border border-y border-border text-sm">
                                        <div className="flex items-baseline justify-between gap-4 py-3">
                                            <dt className="text-muted-foreground">
                                                Dữ liệu hợp lệ
                                            </dt>
                                            <dd className="font-semibold tabular-nums">
                                                {sessionsRecorded} lần tương tác
                                            </dd>
                                        </div>
                                        <div className="flex items-baseline justify-between gap-4 py-3">
                                            <dt className="text-muted-foreground">
                                                Độ tin cậy
                                            </dt>
                                            <dd className="font-semibold tabular-nums">
                                                {analysis
                                                    ? `${Math.round(
                                                          analysis.confidence *
                                                              100,
                                                      )}%`
                                                    : "Chưa thể tính"}
                                            </dd>
                                        </div>
                                    </dl>
                                </>
                            ) : (
                                <>
                                    <p className="text-lg leading-relaxed">
                                        Kề cần nhiều lần tương tác hợp lệ trước
                                        khi có thể so sánh với thói quen trước
                                        đó của chính {elderName}.
                                    </p>
                                    <div className="border-y border-border py-3 text-sm">
                                        <p className="font-semibold">
                                            Tiến độ đường cơ sở
                                        </p>
                                        <p className="mt-1 text-muted-foreground">
                                            Dữ liệu hợp lệ: {sessionsRecorded}/
                                            {baselineTarget || 7} lần tương tác
                                            cần thiết cho đường cơ sở của bản
                                            demo.
                                        </p>
                                    </div>
                                </>
                            )}

                            <p className="text-sm text-muted-foreground">
                                Kề không đánh giá trí nhớ hoặc chẩn đoán sức
                                khỏe. Một thay đổi có thể đến từ mệt mỏi, tiếng
                                ồn, chất lượng micro hoặc cuộc trò chuyện ngắn.
                            </p>
                            {analysisIsIllustrated ? (
                                <Chip tone="neutral" label="Dữ liệu minh họa" />
                            ) : null}
                            <p className="font-semibold text-foreground">
                                Gọi hỏi thăm nếu gia đình thấy cần.
                            </p>
                        </div>
                    </Card>
                </Section>
            </div>

            <p className="mt-6 text-sm">
                <a
                    href="/caregiver/cases"
                    className="pressable inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:text-primary"
                >
                    Việc Kề đang lo
                </a>
                <span className="ml-2 text-muted-foreground">
                    — xem Kề đã chia việc và làm những gì.
                </span>
            </p>

            <ProductFooter />
        </main>
    );
}
