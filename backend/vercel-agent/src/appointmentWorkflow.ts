import { getTask, type Task, type TaskContext } from "./tasks.js";

type Decision = {
    kind: "create" | "continue";
    goal?: string;
    confirmedContext: Record<string, string>;
    clarificationQuestion?: string;
    nextStep?: { name: string; input?: Record<string, string> };
};

export interface AppointmentTurnPlan {
    decision: Decision;
    allowedTools: string[];
    targetTask?: Task;
    contextPatch?: Record<string, string>;
    removeContextKeys?: string[];
    refreshWait?: { input: Record<string, string>; output: Record<string, unknown> };
    invalidate?: {
        taskId: string;
        reason: string;
        actionId?: string;
        context: Record<string, string>;
    };
    waitForAppointment?: boolean;
    successorOf?: Task;
    cancelTarget?: boolean;
    replacePendingStep?: boolean;
    responseHint?: string;
}

function plain(value: string): string {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
}

function vietnamDate(now: Date): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);
}

function addDays(date: string, days: number): string {
    const value = new Date(`${date}T00:00:00Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
}

const HOURS: Record<string, number> = {
    mot: 1, hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6,
    bay: 7, tam: 8, chin: 9, muoi: 10, "muoi mot": 11, "muoi hai": 12,
};

function appointmentSlots(utterance: string, now: Date): Record<string, string> {
    const normalized = plain(utterance);
    const slots: Record<string, string> = {};
    if (/\b(ngay )?mai\b/.test(normalized)) {
        slots.appointmentDate = addDays(vietnamDate(now), 1);
        slots.appointmentDateText = "ngày mai";
    } else if (/\bhom nay\b/.test(normalized)) {
        slots.appointmentDate = vietnamDate(now);
        slots.appointmentDateText = "hôm nay";
    }

    const numeric = normalized.match(/\b(\d{1,2})(?::(\d{2}))?\s*gio\b/);
    const word = normalized.match(/\b(muoi hai|muoi mot|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)\s*gio\b/);
    let hour = numeric ? Number(numeric[1]) : word ? HOURS[word[1]] : undefined;
    const minute = numeric?.[2] ? Number(numeric[2]) : 0;
    if (hour !== undefined && hour <= 23 && minute <= 59) {
        if (hour < 12 && /\b(chieu|toi)\b/.test(normalized)) hour += 12;
        slots.appointmentTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }

    const destination = utterance.match(/(?:ở|tại|đến)\s+([^,.!?]+)(?:[,.!?]|$)/iu)?.[1]?.trim();
    if (destination && !/^(đâu|nào)$/iu.test(destination)) slots.destination = destination;
    const specialty = utterance.match(/khám\s+([^,.!?]+?)\s+(?:ở|tại|đến)\s/iu)?.[1]?.trim();
    if (specialty && !/^(ở|tại|đến)$/iu.test(specialty)) slots.specialty = specialty;
    return slots;
}

function stringContext(context: TaskContext): Record<string, string> {
    return Object.fromEntries(
        Object.entries(context).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
}

function reminderContext(context: Record<string, string>): Record<string, string> {
    if (!context.appointmentDate || !context.appointmentTime) return {};
    const [hour, minute] = context.appointmentTime.split(":").map(Number);
    const reminderMinutes = hour * 60 + minute - 60;
    const normalized = (reminderMinutes + 24 * 60) % (24 * 60);
    return {
        reminderStatus: "prepared_local_task",
        reminderCapability: "durable_task_only_no_calendar_provider",
        reminderLeadMinutes: "60",
        reminderDate: reminderMinutes < 0 ? addDays(context.appointmentDate, -1) : context.appointmentDate,
        reminderTime: `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`,
        appointmentStatus: "user_reported_not_provider_confirmed",
    };
}

function missingQuestion(context: Record<string, string>): string | null {
    if (!context.appointmentDate) return "Bác đi khám ngày nào ạ?";
    if (!context.appointmentTime) return "Bác đi khám lúc mấy giờ ạ?";
    if (!context.destination) return "Bác đi khám ở đâu ạ?";
    return null;
}

function spokenTime(value: string): string {
    const hour = Number(value.slice(0, 2));
    const names: Record<number, string> = {
        1: "một", 2: "hai", 3: "ba", 4: "bốn", 5: "năm", 6: "sáu",
        7: "bảy", 8: "tám", 9: "chín", 10: "mười", 11: "mười một", 12: "mười hai",
    };
    const display = hour > 12 ? hour - 12 : hour;
    return `${names[display] ?? String(display)} giờ${hour >= 12 ? " chiều" : " sáng"}`;
}

function appointmentReply(context: Record<string, string>): string {
    return `${context.appointmentDateText ?? context.appointmentDate}, bác đi khám lúc ${spokenTime(context.appointmentTime)} ở ${context.destination} ạ.`;
}

function isAppointmentTask(task: Task | null): boolean {
    return task?.context.taskType === "appointment";
}

function isRideTask(task: Task | null): boolean {
    return task?.context.taskType === "ride_to_appointment";
}

async function linkedAppointment(active: Task | null): Promise<Task | null> {
    if (isAppointmentTask(active)) return active;
    const linked = isRideTask(active) ? active?.context.appointmentTaskId : null;
    return typeof linked === "string" ? getTask(linked) : null;
}

/** The deliberately narrow Vietnamese hero path; other goals stay with the generic decider. */
export async function planAppointmentTurn(
    utterance: string,
    active: Task | null,
    now = new Date(),
): Promise<AppointmentTurnPlan | null> {
    const normalized = plain(utterance);
    const appointment = await linkedAppointment(active);
    const asksRide = /\b(goi|dat|chuan bi) xe\b/.test(normalized) && /\bkham\b/.test(normalized);
    const asksTime = /\bkham\b/.test(normalized) && /\b(may gio|luc nao)\b/.test(normalized);
    const pendingTime = appointment?.context.pendingAppointmentTime;
    const acceptsChange = typeof pendingTime === "string"
        && /^(vang|da|dong y|dung|xac nhan|duoc)(\b|$)/.test(normalized.trim());
    const rejectsChange = typeof pendingTime === "string"
        && /^(khong|thoi|huy|giu gio cu)(\b|$)/.test(normalized.trim());

    if (appointment && typeof pendingTime === "string" && (acceptsChange || rejectsChange)) {
        const context = stringContext(appointment.context);
        const cleanup = [
            "pendingAppointmentTime",
            "pendingPreviousAppointmentTime",
            "pendingTransportTaskId",
            "pendingTransportActionId",
        ];
        if (rejectsChange) {
            return {
                decision: { kind: "continue", confirmedContext: {} },
                allowedTools: [],
                targetTask: appointment,
                removeContextKeys: cleanup,
                ...(appointment.supersedesTaskId ? { cancelTarget: true } : {}),
                responseHint: `Kề giữ nguyên lịch khám lúc ${spokenTime(context.appointmentTime)} ạ.`,
            };
        }

        const updated: Record<string, string> = { ...context, appointmentTime: pendingTime };
        const reminder = reminderContext(updated);
        const transportTaskId = typeof appointment.context.pendingTransportTaskId === "string"
            ? appointment.context.pendingTransportTaskId
            : undefined;
        const transportActionId = typeof appointment.context.pendingTransportActionId === "string"
            ? appointment.context.pendingTransportActionId
            : undefined;
        const successor = Boolean(appointment.supersedesTaskId);
        const preparesSandbox = successor || appointment.status !== "waiting_external";
        return {
            decision: {
                kind: "continue",
                confirmedContext: {},
                ...(preparesSandbox ? { nextStep: {
                    name: "Gửi yêu cầu tới phòng khám mô phỏng",
                    input: { date: updated.appointmentDate, time: pendingTime, destination: updated.destination },
                } } : {}),
            },
            allowedTools: preparesSandbox ? ["submitClinicSandboxRequest"] : [],
            targetTask: appointment,
            ...(preparesSandbox && !successor ? { replacePendingStep: true } : {}),
            contextPatch: { appointmentTime: pendingTime, ...reminder },
            removeContextKeys: cleanup,
            ...(!preparesSandbox ? { refreshWait: {
                input: {
                    date: updated.appointmentDate,
                    time: pendingTime,
                    destination: updated.destination,
                },
                output: {
                    kind: "local_appointment_reminder",
                    providerConfirmed: false,
                    reminderStatus: reminder.reminderStatus,
                    reminderDate: reminder.reminderDate,
                    reminderTime: reminder.reminderTime,
                },
            } } : {}),
            ...(transportTaskId ? {
                invalidate: {
                    taskId: transportTaskId,
                    reason: "appointment_time_changed",
                    ...(transportActionId ? { actionId: transportActionId } : {}),
                    context: {
                        rideStatus: "stale_appointment_time_changed",
                        appointmentTime: pendingTime,
                    },
                },
            } : {}),
            responseHint: preparesSandbox
                ? `Kề đã giữ nguyên nơi khám và ngày khám, đổi giờ sang ${spokenTime(pendingTime)}. Kề đã chuẩn bị yêu cầu mới cho phòng khám mô phỏng và đang chờ bác xác nhận.`
                : transportTaskId
                ? `Kề đã đổi giờ khám sang ${spokenTime(pendingTime)} và cập nhật nhắc lịch. Phần chuẩn bị xe theo giờ cũ đã hết hiệu lực. Bác có muốn Kề chuẩn bị lại xe không ạ?`
                : `Kề đã đổi giờ khám sang ${spokenTime(pendingTime)} và cập nhật nhắc lịch ạ.`,
        };
    }

    const proposed = appointmentSlots(utterance, now);
    const proposesTimeChange = appointment && proposed.appointmentTime
        && (/\b(doi lich|doi gio|chuyen lich|tot hon)\b/.test(normalized) || appointment.status === "completed");
    if (appointment && proposesTimeChange && proposed.appointmentTime !== appointment.context.appointmentTime) {
        const currentTime = String(appointment.context.appointmentTime);
        if (appointment.status === "completed") {
            const preserved = stringContext(appointment.context);
            return {
                decision: {
                    kind: "create",
                    goal: appointment.goal,
                    confirmedContext: {
                        ...preserved,
                        pendingAppointmentTime: proposed.appointmentTime,
                        pendingPreviousAppointmentTime: currentTime,
                    },
                    clarificationQuestion: `Bác muốn đổi giờ khám từ ${spokenTime(currentTime)} sang ${spokenTime(proposed.appointmentTime)}, đúng không ạ?`,
                },
                allowedTools: [],
                successorOf: appointment,
                responseHint: `Bác muốn đổi giờ khám từ ${spokenTime(currentTime)} sang ${spokenTime(proposed.appointmentTime)}, đúng không ạ?`,
            };
        }
        const transportTaskId = isRideTask(active) ? active!.taskId : undefined;
        const transportActionId = isRideTask(active) && typeof active!.context.pendingActionId === "string"
            ? active!.context.pendingActionId
            : undefined;
        return {
            decision: { kind: "continue", confirmedContext: {} },
            allowedTools: [],
            targetTask: appointment,
            contextPatch: {
                pendingAppointmentTime: proposed.appointmentTime,
                pendingPreviousAppointmentTime: currentTime,
                ...(transportTaskId ? { pendingTransportTaskId: transportTaskId } : {}),
                ...(transportActionId ? { pendingTransportActionId: transportActionId } : {}),
            },
            responseHint: `Bác muốn đổi giờ khám từ ${spokenTime(currentTime)} sang ${spokenTime(proposed.appointmentTime)}, đúng không ạ?`,
        };
    }

    if (asksTime && appointment) {
        const context = stringContext(appointment.context);
        return {
            decision: { kind: "continue", confirmedContext: {} },
            allowedTools: [],
            targetTask: appointment,
            responseHint: context.appointmentTime
                ? appointmentReply(context)
                : "Bác chưa cho Kề biết giờ khám ạ.",
        };
    }

    if (asksRide && appointment) {
        const context = stringContext(appointment.context);
        const missing = missingQuestion(context);
        if (missing) {
            return {
                decision: { kind: "continue", confirmedContext: {}, clarificationQuestion: missing },
                allowedTools: [],
                responseHint: missing,
            };
        }
        if (isRideTask(active) && active?.context.rideStatus === "stale_appointment_time_changed") {
            return {
                decision: {
                    kind: "continue",
                    confirmedContext: {
                        appointmentTime: context.appointmentTime,
                        rideStatus: "not_booked",
                    },
                    nextStep: {
                        name: "Chuẩn bị lại đường dẫn hoặc số gọi xe",
                        input: {
                            pickup: String(active.context.pickup ?? "nhà"),
                            destination: context.destination,
                            when: `${context.appointmentDateText ?? context.appointmentDate} ${context.appointmentTime}`,
                        },
                    },
                },
                allowedTools: ["requestRide"],
                responseHint: `Hãy nhắc lại chuyến xe đến ${context.destination} theo giờ khám mới ${spokenTime(context.appointmentTime)}, rồi xin bác xác nhận. Chưa có xe nào được đặt.`,
            };
        }
        if (isRideTask(active)) {
            return {
                decision: { kind: "continue", confirmedContext: {} },
                allowedTools: ["requestRide"],
                responseHint: `Kề vẫn đang chuẩn bị xe đến ${context.destination}; chưa có xe nào được đặt ạ.`,
            };
        }
        return {
            decision: {
                kind: "create",
                goal: `Chuẩn bị xe đi khám ở ${context.destination}`,
                confirmedContext: {
                    taskType: "ride_to_appointment",
                    appointmentTaskId: appointment.taskId,
                    destination: context.destination,
                    appointmentDate: context.appointmentDate,
                    appointmentTime: context.appointmentTime,
                    pickup: "nhà",
                    rideStatus: "not_booked",
                },
                nextStep: {
                    name: "Chuẩn bị đường dẫn hoặc số gọi xe",
                    input: {
                        pickup: "nhà",
                        destination: context.destination,
                        when: `${context.appointmentDateText ?? context.appointmentDate} ${context.appointmentTime}`,
                    },
                },
            },
            allowedTools: ["requestRide"],
            responseHint: `Hãy nhắc lại chuyến xe từ nhà đến ${context.destination} cho lịch khám lúc ${spokenTime(context.appointmentTime)}, rồi xin bác xác nhận. Chưa có xe nào được đặt.`,
        };
    }

    const parsed = appointmentSlots(utterance, now);
    const activeContext = isAppointmentTask(active) ? stringContext(active!.context) : {};
    const suppliesExpectedSlot = isAppointmentTask(active) && active?.status === "needs_clarification"
        && Object.keys(parsed).length > 0;
    if (!/\bkham\b/.test(normalized) && !suppliesExpectedSlot) return null;

    const context: Record<string, string> = { ...activeContext, ...parsed, taskType: "appointment" };
    const missing = missingQuestion(context);
    const confirmedContext = { ...parsed, taskType: "appointment", ...(missing ? {} : reminderContext(context)) };
    const decision: Decision = {
        kind: isAppointmentTask(active) ? "continue" : "create",
        ...(!isAppointmentTask(active) ? {
            goal: context.destination
                ? `${context.specialty ? `Khám ${context.specialty}` : "Đi khám"} ở ${context.destination}`
                : context.specialty ? `Khám ${context.specialty}` : "Đi khám",
        } : {}),
        confirmedContext,
        ...(missing
            ? { clarificationQuestion: missing }
            : { nextStep: { name: "Gửi yêu cầu tới phòng khám mô phỏng", input: { date: context.appointmentDate, time: context.appointmentTime, destination: context.destination } } }),
    };
    return {
        decision,
        allowedTools: missing ? [] : ["submitClinicSandboxRequest"],
        responseHint: missing
            ?? `Kề đã chuẩn bị yêu cầu cho phòng khám mô phỏng: ${appointmentReply(context)} Kề đang chờ bác xác nhận trước khi gửi.`,
    };
}
