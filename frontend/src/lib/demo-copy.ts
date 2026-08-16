import type { ActionState, ProviderState, StepState, TaskState } from "./demo-view-model";

export const TASK_STATE_LABELS: Record<TaskState, string> = {
    understanding: "Đang hiểu yêu cầu",
    needs_clarification: "Cần thêm thông tin",
    ready: "Sẵn sàng chuẩn bị",
    executing: "Đang thực hiện",
    waiting_external: "Đang chờ xác nhận từ dịch vụ",
    needs_human: "Cần hỗ trợ bên ngoài",
    completed: "Đã hoàn tất trong mô phỏng",
    failed: "Không thực hiện được",
    cancelled: "Đã hủy",
};

export const STEP_STATE_LABELS: Record<StepState, string> = {
    pending: "Chưa bắt đầu",
    executing: "Đang thực hiện",
    waiting_external: "Đang chờ dịch vụ",
    completed: "Đã hoàn thành bước",
    stale: "Không còn hiệu lực",
    failed: "Bước bị lỗi",
};

export const ACTION_STATE_LABELS: Record<ActionState, string> = {
    pending_elder: "Đang chờ bác xác nhận",
    approved: "Bác đã đồng ý",
    declined: "Bác đã từ chối",
    executing: "Đang thực hiện hành động",
    completed: "Công cụ Kề đã hoàn tất",
    cancelled: "Hành động đã hủy",
    failed: "Hành động bị lỗi",
};

export const PROVIDER_STATE_LABELS: Record<ProviderState, string> = {
    prepared: "Đã chuẩn bị",
    handed_off: "Đã chuyển sang dịch vụ",
    waiting_external: "Đang chờ xác nhận từ dịch vụ",
    completed: "Dịch vụ mô phỏng đã xác nhận",
    failed: "Dịch vụ báo lỗi",
};
