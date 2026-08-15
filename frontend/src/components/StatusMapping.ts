import type { CaseStatus, ActionState } from "@/lib/api";

export type Tone = "ok" | "attention" | "urgent" | "neutral";

export interface StatusDescription {
  label: string;
  description: string;
  tone: Tone;
}

export const UNKNOWN_STATUS: StatusDescription = {
  label: "Trạng thái chưa rõ",
  description: "Kề chưa cập nhật được trạng thái này.",
  tone: "neutral",
};

export const CARE_CASE_STATUS_LABELS: Record<CaseStatus, StatusDescription> = {
  collecting: {
    label: "Đang ghi nhận yêu cầu",
    description: "Kề mới ghi nhận yêu cầu; chưa thực hiện việc đặt lịch hay phối hợp.",
    tone: "neutral",
  },
  awaiting_elder: {
    label: "Đang chờ người lớn tuổi xác nhận",
    description: "Kề đã chuẩn bị xong; đang đợi ông bà xem lại và đồng ý.",
    tone: "attention",
  },
  awaiting_caregiver: {
    label: "Đang chờ người thân xác nhận",
    description: "Việc này chưa được thực hiện; Kề đã gửi yêu cầu cho người thân.",
    tone: "attention",
  },
  ready_to_handoff: {
    label: "Sẵn sàng bàn giao",
    description: "Tất cả các bước chuẩn bị đã xong; chờ đối tác bên ngoài thực hiện.",
    tone: "neutral",
  },
  awaiting_external: {
    label: "Đang chờ phản hồi bên ngoài",
    description: "Kề đã gửi yêu cầu; đang đợi phòng khám, nhà thuốc hay bên thứ ba xác nhận.",
    tone: "attention",
  },
  completed: {
    label: "✓ Đã hoàn tất",
    description: "Người thân đã ghi nhận kết quả cuối cùng; việc này đã xong.",
    tone: "ok",
  },
  failed: {
    label: "Không thể tiếp tục",
    description: "Kề đã thử lại nhiều lần nhưng chưa được. Cần người thân hỗ trợ trực tiếp.",
    tone: "urgent",
  },
  cancelled: {
    label: "Đã hủy",
    description: "Yêu cầu này đã được hủy bởi người thân hay ông bà.",
    tone: "neutral",
  },
};

export const ACTION_STATE_LABELS: Record<ActionState, StatusDescription> = {
  info_retrieved: {
    label: "Đã tra xong thông tin",
    description: "Kề đã tra cứu thông tin cần thiết; chưa thực hiện hành động.",
    tone: "neutral",
  },
  pending_elder: {
    label: "Chờ ông bà xác nhận",
    description: "Kề đã chuẩn bị xong; đang đợi ông bà xem lại và nhấn Đồng ý.",
    tone: "attention",
  },
  pending_caregiver: {
    label: "Chờ người thân xác nhận",
    description: "Yêu cầu đã được gửi; việc này chưa được thực hiện.",
    tone: "attention",
  },
  approved: {
    label: "Người thân đã đồng ý",
    description: "Người thân đã phê duyệt; Kề sắp thực hiện các bước tiếp theo.",
    tone: "neutral",
  },
  executing: {
    label: "Đang thực hiện",
    description: "Kề đang chạy các bước trong việc này.",
    tone: "attention",
  },
  completed: {
    label: "✓ Đã làm xong",
    description: "Kề và người thân đã hoàn tất các bước bên trong.",
    tone: "ok",
  },
  cancelled: {
    label: "Đã huỷ",
    description: "Người thân hay ông bà đã không đồng ý việc này.",
    tone: "neutral",
  },
  failed: {
    label: "Không làm được",
    description: "Đã xảy ra lỗi trong quá trình thực hiện. Cần người thân hỗ trợ.",
    tone: "urgent",
  },
};
