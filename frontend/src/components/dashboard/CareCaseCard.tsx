"use client";

import {
    CalendarDays,
    CarFront,
    CircleHelp,
    Pill,
    Receipt,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { formatDateTime } from "@/lib/i18n";
import { describeCareCaseStatus } from "@/lib/i18n";
import { StatusIndicator } from "@/components/dashboard/Primitives";
import { Button } from "@/components/ui/button";

export interface CareCaseData {
    id: string;
    type: "appointment" | "ride" | "medication_refill" | "bill" | "other";
    typeLabel: string;
    requestedBy: string;
    createdAt: string | Date;
    status: string;
    actionRequired?: boolean;
    goalText?: string;
    actions?: {
        label: string;
        onClick: () => void;
        variant?: "primary" | "outline" | "ghost" | "destructive";
    }[];
    nextStep?: string;
}

const TYPE_ICON: Record<CareCaseData["type"], LucideIcon> = {
    appointment: CalendarDays,
    ride: CarFront,
    medication_refill: Pill,
    bill: Receipt,
    other: CircleHelp,
};

type CareAction = {
    label: string;
    onClick: () => void;
    variant?: "primary" | "outline" | "ghost" | "destructive";
};

type SafetyNoteKey = Exclude<CareCaseData["type"], "other">;

const SAFETY_NOTE: Record<SafetyNoteKey, string> = {
    appointment:
        "KHÔNG phải lịch đã được phòng khám xác nhận · Kề chỉ ghi nhận yêu cầu",
    ride: "KHÔNG phải xe đã được gọi · Kề chỉ mở yêu cầu cho người thân",
    medication_refill:
        "KHÔNG phải thuốc đã được mua · Kề chỉ ghi nhắc nhở nội bộ",
    bill: "KHÔNG phải hoá đơn đã được thanh toán · Kề chỉ đánh dấu trạng thái nội bộ",
};

function variantClass(
    variant: CareAction["variant"],
): "default" | "outline" | "ghost" | "destructive" {
    if (variant === "primary" || !variant) return "default";
    return variant;
}

export default function CareCaseCard({
    data,
    className,
}: {
    data: CareCaseData;
    className?: string;
}) {
    const Icon = TYPE_ICON[data.type];
    const status = describeCareCaseStatus(data.status);
    const safetyNoteType: SafetyNoteKey | null =
        data.type !== "other" ? data.type : null;
    const needsSafetyNote =
        safetyNoteType !== null &&
        (data.status === "completed" || data.status === "ready_to_handoff");

    return (
        <article
            aria-labelledby={`care-case-${data.id}-title`}
            className={cn(
                "rounded-2xl border border-border bg-card shadow-sm",
                data.actionRequired &&
                    "border-l-4 border-l-attention ring-1 ring-attention/20",
                className,
            )}
        >
            <div className="p-4 sm:p-5">
                <div className="flex items-start gap-3.5">
                    <div
                        className="shrink-0 rounded-xl bg-accent p-2.5"
                        aria-hidden
                    >
                        <Icon className="h-5 w-5 text-primary" />
                    </div>

                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="min-w-0">
                                <h3
                                    id={`care-case-${data.id}-title`}
                                    className="truncate text-lg font-semibold text-foreground"
                                >
                                    {data.typeLabel}
                                </h3>
                                <p className="mt-0.5 text-sm text-muted-foreground">
                                    Yêu cầu từ {data.requestedBy}
                                </p>
                            </div>
                            <time
                                dateTime={
                                    data.createdAt instanceof Date
                                        ? data.createdAt.toISOString()
                                        : data.createdAt
                                }
                                className="shrink-0 text-xs tabular-nums text-muted-foreground"
                            >
                                {formatDateTime(data.createdAt)}
                            </time>
                        </div>

                        <div className="mt-4">
                            <StatusIndicator
                                tone={status.tone}
                                label={status.label}
                                description={status.description}
                                size="lg"
                            />
                        </div>

                        {data.actionRequired ? (
                            <div className="mt-3">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2.5 py-1 text-xs font-semibold text-attention">
                                    Cần hành động ngay
                                </span>
                            </div>
                        ) : null}

                        {data.goalText ? (
                            <blockquote className="mt-4 rounded-r-md border-l-[3px] border-l-primary/60 bg-primary/5 py-2 pl-3 pr-4 italic text-sm text-foreground/80">
                                “{data.goalText}”
                            </blockquote>
                        ) : null}

                        {data.nextStep ? (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-muted-foreground">
                                    Việc tiếp theo:
                                </span>
                                <span className="inline-flex items-center rounded-full bg-attention-soft px-3 py-1 text-xs font-semibold text-attention">
                                    {data.nextStep}
                                </span>
                            </div>
                        ) : null}

                        {data.actions?.length ? (
                            <div className="mt-5 flex min-h-11 flex-wrap items-center gap-2">
                                {data.actions.map((action, i) => (
                                    <Button
                                        key={i}
                                        variant={variantClass(action.variant)}
                                        size="lg"
                                        onClick={action.onClick}
                                        className="pressable"
                                    >
                                        {action.label}
                                    </Button>
                                ))}
                            </div>
                        ) : null}

                        {needsSafetyNote && safetyNoteType ? (
                            <p className="mt-2.5 mb-0 text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">
                                {SAFETY_NOTE[safetyNoteType]}
                            </p>
                        ) : null}
                    </div>
                </div>
            </div>
        </article>
    );
}
