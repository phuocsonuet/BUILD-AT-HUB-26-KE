import type { Task } from "./tasks.js";
import { currentLocation, savedHomeAddress, trustedContact } from "./tools/location.js";

type Decision = {
    kind: "ignore" | "create" | "continue";
    goal?: string;
    confirmedContext: Record<string, string>;
    clarificationQuestion?: string;
    nextStep?: { name: string; input?: Record<string, string> };
};

export interface LocationTurnPlan {
    decision: Decision;
    allowedTools: string[];
    targetTask?: Task;
    contextPatch?: Record<string, string>;
    removeContextKeys?: string[];
    invalidate?: { taskId: string; reason: string; actionId?: string; context: Record<string, string> };
    refreshWait?: { input: Record<string, string>; output: Record<string, unknown> };
    waitForAppointment?: boolean;
    responseHint?: string;
}

function plain(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
}

function isLocationTask(task: Task | null): boolean {
    return task?.context.taskType === "location_recovery";
}

export async function planLocationRecoveryTurn(
    utterance: string,
    active: Task | null,
    env: NodeJS.ProcessEnv = process.env,
): Promise<LocationTurnPlan | null> {
    const normalized = plain(utterance).trim();
    const locationTask = isLocationTask(active) ? active : null;
    const saysLost = /\b(khong biet (minh )?dang o dau|bi lac|lac duong)\b/.test(normalized);

    if (saysLost && !locationTask) {
        const location = currentLocation(env);
        const confirmedContext: Record<string, string> = {
            taskType: "location_recovery",
            locationStatus: location.status,
            locationSource: location.source,
        };
        if (location.status === "available") {
            Object.assign(confirmedContext, {
                currentLatitude: String(location.latitude),
                currentLongitude: String(location.longitude),
                currentLocationLabel: location.label,
            });
        } else {
            confirmedContext.locationLimitation = location.limitation;
        }
        const question = "Bác muốn đi đâu ạ?";
        return {
            decision: {
                kind: "create",
                goal: "Tìm đường an toàn",
                confirmedContext,
                clarificationQuestion: question,
            },
            allowedTools: [],
            responseHint: location.status === "available"
                ? `Kề có vị trí demo là ${location.label}; đây không phải GPS trực tiếp từ điện thoại. ${question}`
                : location.status === "permission_denied"
                    ? `Kề không đọc được vị trí vì quyền vị trí đã bị từ chối. ${question}`
                    : `Bản web của Kề không đọc được vị trí điện thoại hiện tại. ${question}`,
        };
    }

    if (!locationTask) return null;

    const wantsHome = /\b(ve nha|muon ve nha)\b/.test(normalized);
    if (wantsHome) {
        const home = await savedHomeAddress();
        if (!home) {
            const question = "Kề chưa có địa chỉ nhà của bác. Bác muốn đến địa chỉ nào ạ?";
            return {
                decision: {
                    kind: "continue",
                    confirmedContext: { destinationIntent: "home", homeAddressStatus: "missing" },
                    clarificationQuestion: question,
                },
                allowedTools: [],
                responseHint: question,
            };
        }
        const origin = locationTask.context.locationStatus === "available"
            ? `${locationTask.context.currentLatitude},${locationTask.context.currentLongitude}`
            : undefined;
        return {
            decision: {
                kind: "continue",
                confirmedContext: {
                    destinationIntent: "home",
                    destination: home,
                    homeAddressStatus: "available",
                    navigationStatus: "not_started",
                },
                nextStep: {
                    name: "Mở đường về nhà",
                    input: { destination: home, ...(origin ? { origin } : {}) },
                },
            },
            allowedTools: ["prepareNavigation"],
            responseHint: `Kề sẽ chuẩn bị mở Google Maps đến địa chỉ nhà đã lưu: ${home}. Mở Maps không có nghĩa là bác đã về đến nhà.`,
        };
    }

    const cannotContinue = /\b(khong di duoc|khong the di|khong tu di duoc)\b/.test(normalized);
    if (cannotContinue) {
        const contact = await trustedContact();
        const hasLiveStep = locationTask.steps.some((step) => !["completed", "failed", "stale"].includes(step.status));
        const contactContext = contact ? {
            contactOffer: contact.name,
            contactPhoneAvailable: "true",
        } : { contactOffer: "none", contactPhoneAvailable: "false" };
        return {
            decision: { kind: "continue", confirmedContext: {} },
            allowedTools: [],
            targetTask: locationTask,
            contextPatch: contactContext,
            ...(hasLiveStep ? {
                invalidate: {
                    taskId: locationTask.taskId,
                    reason: "navigation_unusable",
                    context: { ...contactContext, navigationStatus: "stale_cannot_continue" },
                },
            } : {}),
            responseHint: contact
                ? `Bác có muốn Kề chuẩn bị gọi ${contact.name}, người liên hệ tin cậy đã lưu, không ạ? Kề sẽ không tự gọi hay báo vị trí.`
                : "Kề chưa có người liên hệ tin cậy. Nếu bác đang gặp nguy hiểm ngay lúc này, hãy gọi 115 hoặc nhờ người ở gần giúp; Kề sẽ không tự báo cho gia đình.",
        };
    }

    const offeredContact = typeof locationTask.context.contactOffer === "string"
        && locationTask.context.contactOffer !== "none"
        ? locationTask.context.contactOffer
        : null;
    if (offeredContact && /^(khong|thoi|khong can)(\b|$)/.test(normalized)) {
        return {
            decision: { kind: "continue", confirmedContext: { contactDeclined: "true" } },
            allowedTools: [],
            targetTask: locationTask,
            removeContextKeys: ["contactOffer", "contactPhoneAvailable"],
            responseHint: "Kề sẽ không liên lạc với ai. Nếu bác thấy không an toàn hoặc cần cấp cứu, bác hãy gọi 115 hoặc nhờ người ở gần giúp ạ.",
        };
    }

    const wantsShare = offeredContact && /\b(chia se|gui) (vi tri|cho o)\b/.test(normalized);
    if (wantsShare) {
        const location = typeof locationTask.context.currentLocationLabel === "string"
            ? locationTask.context.currentLocationLabel
            : null;
        if (!location) {
            const question = "Kề chưa xác định được vị trí để chia sẻ. Bác có muốn Kề chuẩn bị gọi người liên hệ không ạ?";
            return {
                decision: { kind: "continue", confirmedContext: {}, clarificationQuestion: question },
                allowedTools: [],
                targetTask: locationTask,
                responseHint: question,
            };
        }
        return {
            decision: {
                kind: "continue",
                confirmedContext: { selectedContact: offeredContact },
                nextStep: {
                    name: `Chuẩn bị báo vị trí cho ${offeredContact}`,
                    input: { contactName: offeredContact, location },
                },
            },
            allowedTools: ["prepareLocationShare"],
            targetTask: locationTask,
            responseHint: `Kề sẽ chỉ chuẩn bị báo vị trí ${location} cho ${offeredContact} sau khi bác xác nhận. Bản web không tự gửi vị trí.`,
        };
    }

    if (offeredContact && /\b(goi|lien lac)\b/.test(normalized)) {
        return {
            decision: {
                kind: "continue",
                confirmedContext: { selectedContact: offeredContact },
                nextStep: {
                    name: `Chuẩn bị gọi ${offeredContact}`,
                    input: { contactName: offeredContact },
                },
            },
            allowedTools: ["prepareTrustedContactCall"],
            targetTask: locationTask,
            responseHint: `Kề sẽ chuẩn bị gọi ${offeredContact}. Bác cần xác nhận trước; Kề chưa gọi ai cả.`,
        };
    }

    return null;
}
