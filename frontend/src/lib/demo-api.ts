import {
    ACTION_STATES,
    PROVIDER_STATES,
    STEP_STATES,
    TASK_STATES,
    type DemoProjection,
} from "./demo-view-model";

type RecordValue = Record<string, unknown>;

export type TranscriptRepair = {
    rawTranscript: string;
    repairedTranscript: string;
    status: "unchanged" | "auto_applied" | "confirmation_required";
    candidates: Array<{
        correctedText: string;
        confidence: number;
        protectedSpanChanges: Array<{ kind: string; original: string; replacement: string }>;
    }>;
};

export type DemoTranscription = {
    rawTranscript: string;
    repairedTranscript: string;
    repair: TranscriptRepair;
    audioQuality: { durationSec: number; rms: number };
};

export type DemoHealth = {
    status: "ok" | "degraded";
    storage: string;
    checks: { llm: boolean; storage: boolean; voice: boolean };
};

export type VoiceTurnInput = {
    rawTranscript: string;
    repairConfirmed: boolean;
};

export class DemoApiError extends Error {
    constructor(
        readonly code: string,
        message: string,
        readonly status: number,
        readonly state?: DemoProjection,
    ) {
        super(message);
        this.name = "DemoApiError";
    }
}

const record = (value: unknown): RecordValue | null =>
    value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;

function parseProjection(value: unknown): DemoProjection {
    const root = record(value);
    if (!root || root.source !== "backend") throw new DemoApiError("inconsistent_state", "Backend trả về trạng thái không hợp lệ.", 502);
    const intervention = root.intervention === null ? null : record(root.intervention);
    if (intervention) {
        if (!["scam_block", "emergency_handoff"].includes(String(intervention.kind))) {
            throw new DemoApiError("inconsistent_state", "Backend trả về can thiệp an toàn không hợp lệ.", 502);
        }
        const action = intervention.action === null ? null : record(intervention.action);
        if (intervention.kind === "scam_block" && (intervention.classification !== "BLOCK_OR_ESCALATE" || action)) {
            throw new DemoApiError("inconsistent_state", "Trạng thái chặn lừa đảo không hợp lệ.", 502);
        }
        if (action && (action.state !== "handed_off" || action.callStarted !== false || !safeHandoffUrl(action.url))) {
            throw new DemoApiError("inconsistent_state", "Backend trả về bàn giao khẩn cấp không an toàn.", 502);
        }
    }
    if (root.task === null) return root as unknown as DemoProjection;

    const task = record(root.task);
    const safety = record(root.safety);
    const external = root.externalAction === null ? null : record(root.externalAction);
    if (!task || !safety || !(TASK_STATES as readonly unknown[]).includes(task.status)) {
        throw new DemoApiError("inconsistent_state", "Backend trả về nhiệm vụ không hợp lệ.", 502);
    }
    if (!Array.isArray(task.steps) || task.steps.some((step) => {
        const item = record(step);
        return !item || !(STEP_STATES as readonly unknown[]).includes(item.status);
    })) throw new DemoApiError("inconsistent_state", "Backend trả về kế hoạch không hợp lệ.", 502);
    if (safety.actionState !== null && !(ACTION_STATES as readonly unknown[]).includes(safety.actionState)) {
        throw new DemoApiError("inconsistent_state", "Backend trả về xác nhận không hợp lệ.", 502);
    }
    if (safety.actionState === "pending_elder" && (!safety.actionId || safety.confirmationOwner !== "elder" || !safety.expiresAt)) {
        throw new DemoApiError("inconsistent_state", "Trạng thái xác nhận thiếu bằng chứng bắt buộc.", 502);
    }
    if (external && !(PROVIDER_STATES as readonly unknown[]).includes(external.state)) {
        throw new DemoApiError("inconsistent_state", "Backend trả về trạng thái dịch vụ không hợp lệ.", 502);
    }
    const externalActions = external && Array.isArray(external.actions) ? external.actions : [];
    if (externalActions.some((action) => !safeHandoffUrl(record(action)?.url))) {
        throw new DemoApiError("inconsistent_state", "Backend trả về đường dẫn bàn giao không an toàn.", 502);
    }
    if (external?.state === "handed_off" && externalActions.length === 0) {
        throw new DemoApiError("inconsistent_state", "Bàn giao thiếu hành động có thể sử dụng.", 502);
    }
    if (external?.state === "handed_off" && externalActions.some((action) => record(action)?.kind === "open_map") && external.navigationStarted !== false) {
        throw new DemoApiError("inconsistent_state", "Bàn giao bản đồ không được phép suy diễn đã bắt đầu dẫn đường.", 502);
    }
    if (task.context && record(task.context)?.taskType === "appointment" && task.status === "completed") {
        const evidence = external && record(external.evidence);
        if (external?.state !== "completed" || !evidence || Object.keys(evidence).length === 0) {
            throw new DemoApiError("inconsistent_state", "Nhiệm vụ hoàn tất nhưng thiếu bằng chứng dịch vụ.", 502);
        }
    }
    return root as unknown as DemoProjection;
}

function safeHandoffUrl(value: unknown): boolean {
    if (typeof value !== "string") return false;
    try {
        const protocol = new URL(value).protocol;
        return protocol === "https:" || protocol === "http:" || protocol === "tel:";
    } catch { return false; }
}

async function request(path: string, init?: RequestInit): Promise<RecordValue | null> {
    let response: Response;
    try {
        response = await fetch(path, {
            cache: "no-store",
            credentials: "include",
            signal: AbortSignal.timeout(20_000),
            ...init,
            headers: { "Content-Type": "application/json", ...init?.headers },
        });
    } catch (error) {
        const timeout = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
        throw new DemoApiError(timeout ? "timeout" : "network_error", timeout
            ? "Yêu cầu đã hết thời gian chờ. Chưa có việc nào được xác nhận hoàn tất."
            : "Không kết nối được với hệ thống Kề.", 0);
    }
    if (response.status === 204) return null;
    const body = record(await response.json().catch(() => null));
    if (!response.ok) {
        const state = body?.state ? parseProjection(body.state) : undefined;
        throw new DemoApiError(
            typeof body?.error === "string" ? body.error : "request_failed",
            typeof body?.message === "string" ? body.message : "Yêu cầu không thực hiện được.",
            response.status,
            state,
        );
    }
    if (!body) throw new DemoApiError("invalid_response", "Backend không trả về dữ liệu hợp lệ.", 502);
    return body;
}

export async function startDemo(): Promise<void> {
    await request("/api/demo/start", { method: "POST", body: JSON.stringify({ role: "elder" }) });
}

export async function fetchDemoState(): Promise<DemoProjection> {
    return parseProjection(await request("/proxy/agent/api/demo/state"));
}

export async function sendDemoText(utterance: string, voice?: VoiceTurnInput): Promise<{ response: string; state: DemoProjection }> {
    const body = await request("/proxy/agent/api/demo/text-turn", {
        method: "POST",
        body: JSON.stringify({ utterance, ...voice }),
    });
    if (typeof body?.response !== "string") throw new DemoApiError("invalid_response", "Backend thiếu câu trả lời.", 502);
    return { response: body.response, state: parseProjection(body.state) };
}

async function fetchJson(path: string, init?: RequestInit, timeoutMs = 20_000): Promise<{ response: Response; body: RecordValue | null }> {
    try {
        const response = await fetch(path, {
            cache: "no-store",
            credentials: "include",
            signal: AbortSignal.timeout(timeoutMs),
            ...init,
        });
        return { response, body: record(await response.json().catch(() => null)) };
    } catch (error) {
        const timeout = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
        throw new DemoApiError(timeout ? "timeout" : "network_error", timeout
            ? "Yêu cầu giọng nói đã hết thời gian chờ. Bác vẫn có thể nhập bằng chữ."
            : "Không kết nối được với dịch vụ giọng nói. Bác vẫn có thể nhập bằng chữ.", 0);
    }
}

export async function transcribeDemoAudio(clip: { formValue: Blob; filename: string }): Promise<DemoTranscription> {
    const form = new FormData();
    form.append("audio", clip.formValue, clip.filename);
    const { response, body } = await fetchJson("/proxy/agent/api/demo/voice/transcribe", { method: "POST", body: form }, 65_000);
    if (!response.ok) throw new DemoApiError(
        typeof body?.error === "string" ? body.error : "stt_unavailable",
        typeof body?.message === "string" ? body.message : "Kề chưa chuyển được lời nói thành chữ. Bác vẫn có thể nhập bằng chữ.",
        response.status,
    );
    if (!body || typeof body.rawTranscript !== "string" || typeof body.repairedTranscript !== "string" || !record(body.repair)) {
        throw new DemoApiError("invalid_transcript", "Dịch vụ giọng nói trả về dữ liệu không hợp lệ.", 502);
    }
    return body as unknown as DemoTranscription;
}

export async function fetchDemoHealth(): Promise<DemoHealth> {
    const { response, body } = await fetchJson("/proxy/agent/api/health", undefined, 12_000);
    const checks = record(body?.checks);
    if ((!response.ok && response.status !== 503) || !body || !checks) {
        throw new DemoApiError("health_unavailable", "Không đọc được trạng thái dịch vụ.", response.status);
    }
    return {
        status: body.status === "ok" ? "ok" : "degraded",
        storage: typeof body.storage === "string" ? body.storage : "unknown",
        checks: { llm: checks.llm === true, storage: checks.storage === true, voice: checks.voice === true },
    };
}

export async function hasVoiceConsent(): Promise<boolean> {
    const { response, body } = await fetchJson("/proxy/analytics/consent", undefined, 12_000);
    if (!response.ok) throw new DemoApiError("consent_unavailable", "Không đọc được lựa chọn xử lý giọng nói.", response.status);
    return body?.may_process_voice === true;
}

export async function grantVoiceConsent(): Promise<void> {
    const { response, body } = await fetchJson("/proxy/analytics/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: "voice_processing", granted: true, actor: "elder" }),
    }, 12_000);
    if (!response.ok) throw new DemoApiError(
        typeof body?.error === "string" ? body.error : "consent_unavailable",
        "Chưa lưu được lựa chọn giọng nói. Bác vẫn có thể nhập bằng chữ.",
        response.status,
    );
}

export async function synthesizeDemoSpeech(text: string): Promise<Blob> {
    let response: Response;
    try {
        response = await fetch("/proxy/agent/api/tts", {
            method: "POST",
            cache: "no-store",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, speed: 0.92 }),
            signal: AbortSignal.timeout(35_000),
        });
    } catch {
        throw new DemoApiError("tts_unavailable", "Không đọc được câu trả lời. Nội dung chữ vẫn đầy đủ.", 0);
    }
    if (!response.ok) throw new DemoApiError("tts_unavailable", "Không đọc được câu trả lời. Nội dung chữ vẫn đầy đủ.", response.status);
    return response.blob();
}

export async function decideDemoAction(actionId: string, decision: "confirm" | "cancel"): Promise<DemoProjection> {
    const body = await request(`/proxy/agent/api/elder-actions/${encodeURIComponent(actionId)}/${decision}`, {
        method: "POST",
        body: "{}",
    });
    return parseProjection(body?.state);
}

export async function executeDemoTask(taskId: string, version: number): Promise<DemoProjection> {
    const body = await request(`/proxy/agent/api/demo/tasks/${encodeURIComponent(taskId)}/execute`, {
        method: "POST",
        headers: { "If-Match": `\"${version}\"` },
        body: "{}",
    });
    return parseProjection(body?.state);
}

export async function observeDemoTask(taskId: string, version: number): Promise<DemoProjection> {
    const body = await request(`/proxy/agent/api/demo/tasks/${encodeURIComponent(taskId)}/observe`, {
        method: "POST",
        headers: { "If-Match": `\"${version}\"` },
        body: "{}",
    });
    return parseProjection(body?.state);
}

export async function resetDemo(): Promise<void> {
    await request("/proxy/agent/api/demo/reset", { method: "POST", body: "{}" });
}
