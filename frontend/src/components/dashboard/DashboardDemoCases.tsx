"use client";

import CareCaseCard, { type CareCaseData } from "./CareCaseCard";

/**
 * Demo fallback cards rendered on the caregiver dashboard when the backend
 * reports demo mode and no real pending actions exist.
 *
 * Lives in its own client component because the action buttons carry
 * `onClick` functions, which a Server Component cannot serialize across the
 * network boundary. This wrapper keeps the onClick lambdas (they are demo
 * no-ops) on the client side only — the server page imports this file as a
 * opaque `<DashboardDemoCases />` element with zero function props.
 */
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
        goalText: "Ngày khám bà không muốn đi một mình, cần người thân đưa đi.",
        actions: [
            { label: "Xem chi tiết", variant: "ghost", onClick: () => {} },
        ],
    },
];

export default function DashboardDemoCases() {
    return (
        <div className="space-y-3">
            {DEMO_FALLBACK_CASES.map((caseData) => (
                <CareCaseCard key={caseData.id} data={caseData} />
            ))}
        </div>
    );
}
