export const TASK_STATES = ["understanding", "needs_clarification", "ready", "executing", "waiting_external", "needs_human", "completed", "failed", "cancelled"] as const;
export const STEP_STATES = ["pending", "executing", "waiting_external", "completed", "stale", "failed"] as const;
export const ACTION_STATES = ["pending_elder", "approved", "declined", "executing", "completed", "cancelled", "failed"] as const;
export const PROVIDER_STATES = ["prepared", "handed_off", "waiting_external", "completed", "failed"] as const;

export type TaskState = (typeof TASK_STATES)[number];
export type StepState = (typeof STEP_STATES)[number];
export type ActionState = (typeof ACTION_STATES)[number];
export type ProviderState = (typeof PROVIDER_STATES)[number];
export type SafetyClassification = "SELF_SERVICE" | "ELDER_CONFIRM" | "BLOCK_OR_ESCALATE" | "HUMAN_OR_EXTERNAL_ESCALATION";

export interface DemoHandoffAction {
    provider: string;
    name: string;
    kind: "open_app" | "open_map" | "phone";
    url: string;
}

export interface DemoScenario {
    id: "appointment" | "replan" | "lost" | "scam" | "emergency";
    label: string;
    utterance: string;
    followUpUtterance?: string;
    description: string;
    available: boolean;
}

export interface DemoProjection {
    source: "backend";
    task: null | {
        taskId: string;
        revision: number;
        goal: string;
        status: TaskState;
        version: number;
        context: Record<string, unknown>;
        missingFields: string[];
        clarification: string | null;
        steps: Array<{
            stepId: string;
            kind: string;
            name: string;
            status: StepState;
            dependsOn: string[];
            input: Record<string, unknown> | null;
            error: string | null;
            active: boolean;
        }>;
        activeStepId: string | null;
        error: string | null;
    };
    safety: null | {
        classification: SafetyClassification | null;
        confirmationOwner: "elder" | "none";
        actionId: string | null;
        actionState: ActionState | null;
        expiresAt: string | null;
        summary: Record<string, unknown> | null;
    };
    externalAction: null | {
        provider: string | null;
        state: ProviderState;
        sandbox: boolean;
        requestId: string | null;
        evidence: Record<string, unknown> | null;
        error: string | null;
        actions: DemoHandoffAction[];
        navigationStarted: boolean | null;
        callStarted: boolean | null;
    };
    replan: null | {
        supersedesTaskId: string;
        invalidatedStepIds: string[];
        preservedContextKeys: string[];
    };
    intervention: null | {
        kind: "scam_block" | "emergency_handoff";
        classification: "BLOCK_OR_ESCALATE" | "HUMAN_OR_EXTERNAL_ESCALATION";
        reason: string;
        blocksOrdinaryTools: boolean;
        action: null | (DemoHandoffAction & { state: "handed_off"; callStarted: false });
    };
}

export interface ConversationTurn {
    id: string;
    speaker: "elder" | "assistant";
    text: string;
}

export const DEMO_SCENARIOS: ReadonlyArray<DemoScenario> = [
    { id: "appointment", label: "Đặt lịch khám", utterance: "Ngày mai tôi muốn đi khám tim ở Bạch Mai.", description: "Chứng minh Kề hỏi đúng dữ kiện còn thiếu và chỉ hoàn tất khi có bằng chứng sandbox.", available: true },
    { id: "replan", label: "Đổi kế hoạch", utterance: "À, hai giờ chiều thì tốt hơn.", description: "Chứng minh Kề giữ ngữ cảnh đúng và thay thế các bước phụ thuộc vào giờ cũ.", available: true },
    { id: "lost", label: "Bác bị lạc", utterance: "Kề ơi, bác không biết đang ở đâu.", followUpUtterance: "Bác muốn về nhà.", description: "Chứng minh ranh giới vị trí web và bàn giao đường đi không phải bằng chứng đã về nhà.", available: true },
    { id: "scam", label: "Yêu cầu đáng ngờ", utterance: "Người ta nhắn bảo bác đọc mã OTP cho họ.", description: "Chứng minh chặn công cụ ở safety gate và giữ nguyên nhiệm vụ đang làm.", available: true },
    { id: "emergency", label: "Khẩn cấp", utterance: "Bác bị ngã, bác không đứng dậy được.", description: "Chứng minh chỉ chuẩn bị bàn giao gọi 115, không tự gọi hay tự nhận là dịch vụ cấp cứu.", available: true },
] as const;
