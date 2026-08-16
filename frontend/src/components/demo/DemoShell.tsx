"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, CircleAlert, CircleDashed, Info, LoaderCircle, MapPin, Mic, PhoneCall, RefreshCw, Send, ShieldAlert, ShieldCheck, Square, Volume2 } from "lucide-react";

import { ACTION_STATE_LABELS, PROVIDER_STATE_LABELS, STEP_STATE_LABELS, TASK_STATE_LABELS } from "@/lib/demo-copy";
import {
    DemoApiError,
    decideDemoAction,
    executeDemoTask,
    fetchDemoHealth,
    fetchDemoState,
    grantVoiceConsent,
    hasVoiceConsent,
    observeDemoTask,
    resetDemo,
    sendDemoText,
    startDemo,
    synthesizeDemoSpeech,
    transcribeDemoAudio,
    type DemoHealth,
    type DemoTranscription,
} from "@/lib/demo-api";
import { DEMO_SCENARIOS, type ConversationTurn, type DemoProjection, type DemoScenario } from "@/lib/demo-view-model";
import { isRecordingSupported, playAudioBlob, startRecording, type Recorder } from "@/lib/audio";

type BusyAction = "starting" | "sending" | "confirming" | "cancelling" | "executing" | "observing" | "resetting" | null;
type VoiceState = "idle" | "permission_requested" | "recording" | "processing" | "success" | "error" | "permission_denied" | "unsupported";

const VOICE_LABELS: Record<VoiceState, string> = {
    idle: "Dùng microphone",
    permission_requested: "Đang xin quyền microphone",
    recording: "Dừng và gửi bản ghi",
    processing: "Đang xử lý giọng nói",
    success: "Thu âm lần nữa",
    error: "Thử microphone lại",
    permission_denied: "Microphone bị từ chối",
    unsupported: "Trình duyệt không hỗ trợ thu âm",
};

const FIELD_LABELS: Record<string, string> = {
    appointmentDate: "Ngày khám",
    appointmentDateText: "Cách gọi ngày",
    appointmentTime: "Giờ khám",
    destination: "Nơi khám",
    specialty: "Chuyên khoa",
    pendingAppointmentTime: "Giờ đang đề xuất",
    locationStatus: "Trạng thái vị trí",
    locationSource: "Nguồn vị trí",
    locationLimitation: "Giới hạn vị trí",
    currentLocationLabel: "Vị trí hiện tại",
    destinationIntent: "Mục tiêu điểm đến",
    homeAddressStatus: "Địa chỉ nhà",
    navigationStatus: "Trạng thái dẫn đường",
};

const evidenceLabels: Record<string, string> = {
    providerConfirmationId: "Mã xác nhận",
    appointmentId: "Mã lịch mô phỏng",
    appointmentDate: "Ngày",
    appointmentTime: "Giờ",
    destination: "Nơi khám",
    source: "Nguồn bằng chứng",
    sandbox: "Dữ liệu sandbox",
};

function displayValue(value: unknown): string {
    if (value === true) return "Có";
    if (value === false) return "Không";
    const labels: Record<string, string> = {
        demo_adapter: "Dữ liệu demo, không phải GPS trực tiếp",
        web_backend: "Ranh giới của bản web",
        available: "Có dữ liệu",
        unavailable: "Không khả dụng",
        permission_denied: "Quyền vị trí bị từ chối",
        not_started: "Chưa bắt đầu",
        home: "Về nhà",
    };
    return labels[String(value)] ?? String(value ?? "");
}

function ScenarioSelector({ active, canReplan, onSelect }: { active: DemoScenario["id"]; canReplan: boolean; onSelect: (scenario: DemoScenario) => void }) {
    return (
        <section className="scenario-section" aria-labelledby="scenario-title">
            <div className="section-heading-row">
                <div><p className="eyebrow">Tình huống mẫu</p><h2 id="scenario-title">Năm luồng dùng cùng backend Kề</h2></div>
                <p className="section-note">{DEMO_SCENARIOS.find((scenario) => scenario.id === active)?.description}</p>
            </div>
            <div className="scenario-list" role="list" aria-label="Các tình huống mẫu">
                {DEMO_SCENARIOS.map((scenario) => {
                    const enabled = scenario.available && (scenario.id !== "replan" || canReplan);
                    return <button className="scenario-button" data-active={active === scenario.id} disabled={!enabled} key={scenario.id} onClick={() => onSelect(scenario)} title={enabled ? undefined : scenario.available ? "Hoàn tất yêu cầu đầu tiên trước khi đổi kế hoạch" : "Chưa kết nối trong phase này"} type="button">{scenario.label}</button>;
                })}
            </div>
        </section>
    );
}

function ConversationPanel({ turns, draft, error, feedback, busy, voiceState, showVoiceConsent, voiceConsentPurpose, pendingRepair, readAloud, onDraftChange, onSample, onSubmit, onMicrophone, onGrantVoice, onDismissVoice, onConfirmRepair, onRejectRepair, onReadAloudChange }: {
    turns: ConversationTurn[]; draft: string; error: string; feedback: string; busy: boolean; voiceState: VoiceState;
    showVoiceConsent: boolean; voiceConsentPurpose: "microphone" | "tts" | null; pendingRepair: DemoTranscription | null; readAloud: boolean;
    onDraftChange: (value: string) => void; onSample: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
    onMicrophone: () => void; onGrantVoice: () => void; onDismissVoice: () => void;
    onConfirmRepair: () => void; onRejectRepair: () => void; onReadAloudChange: (enabled: boolean) => void;
}) {
    const inputId = useId();
    const errorId = `${inputId}-error`;
    return (
        <section className="conversation-panel" aria-labelledby="conversation-title">
            <div className="panel-heading"><div><p className="eyebrow">Cuộc trò chuyện hiện tại</p><h2 id="conversation-title">Bác nói điều bác cần</h2></div><span className="fixture-label">Dữ liệu backend</span></div>
            <div className="conversation-thread" aria-label="Nội dung hội thoại" aria-live="polite">
                {turns.length ? turns.map((turn) => <article className={`message message-${turn.speaker}`} key={turn.id}><p className="message-speaker">{turn.speaker === "elder" ? "Bác" : "Kề"}</p><p>{turn.text}</p></article>) : <div className="conversation-empty"><p>Chọn một tình huống hoặc nói điều bác cần.</p><small>Kề sẽ hiển thị trạng thái do backend trả về.</small></div>}
                {busy ? <div className="conversation-loading"><LoaderCircle aria-hidden="true" className="spin" size={18} />Kề đang chờ backend cập nhật…</div> : null}
            </div>
            <form className="composer" onSubmit={onSubmit} noValidate>
                <label htmlFor={inputId}>Nhập lời bác muốn nói</label>
                <div className="composer-row">
                    <input aria-describedby={error ? errorId : undefined} aria-invalid={Boolean(error)} className="composer-input" disabled={busy} id={inputId} onChange={(event) => onDraftChange(event.target.value)} placeholder="Ví dụ: Khoảng chín giờ sáng" value={draft} />
                    <button aria-label={VOICE_LABELS[voiceState]} aria-pressed={voiceState === "recording"} className="icon-button microphone-button" data-state={voiceState} disabled={busy || voiceState === "processing" || voiceState === "permission_requested" || voiceState === "unsupported"} onClick={onMicrophone} title={VOICE_LABELS[voiceState]} type="button">{voiceState === "recording" ? <Square aria-hidden="true" size={20} /> : voiceState === "processing" || voiceState === "permission_requested" ? <LoaderCircle aria-hidden="true" className="spin" size={22} /> : <Mic aria-hidden="true" size={22} />}<span className="sr-only">{VOICE_LABELS[voiceState]}</span></button>
                    <button aria-busy={busy} className="button button-primary send-button" disabled={busy} type="submit">{busy ? <LoaderCircle aria-hidden="true" className="spin" size={20} /> : <Send aria-hidden="true" size={20} />}<span>Gửi</span></button>
                </div>
                <div className="composer-support"><button className="text-button" disabled={busy} onClick={onSample} type="button">Dùng câu mẫu</button><label className="tts-toggle"><input checked={readAloud} onChange={(event) => onReadAloudChange(event.target.checked)} type="checkbox" /><Volume2 aria-hidden="true" size={16} />Đọc câu trả lời</label></div>
                <p className="microphone-privacy"><Info aria-hidden="true" size={16} />Âm thanh được gửi tới dịch vụ giọng nói của Kề để chuyển thành chữ. Mã hiện tại không lưu tệp âm thanh thô. Chế độ chữ luôn dùng được.</p>
                {showVoiceConsent ? <div className="voice-consent" role="group" aria-labelledby={`${inputId}-voice-consent`}><strong id={`${inputId}-voice-consent`}>Bác có đồng ý cho Kề xử lý giọng nói không?</strong><p>Quyền này dùng cho chuyển âm thanh thành chữ hoặc đọc câu trả lời. Lưu bản ghi và chia sẻ gia đình không được tự động bật.</p><div className="action-controls"><button className="button button-primary" onClick={onGrantVoice} type="button">{voiceConsentPurpose === "tts" ? "Đồng ý và bật đọc" : "Đồng ý và mở microphone"}</button><button className="button button-secondary" onClick={onDismissVoice} type="button">Tiếp tục bằng chữ</button></div></div> : null}
                {pendingRepair ? <div className="transcript-confirmation" role="alert"><p className="eyebrow">Kề cần bác xác nhận điều đã nghe</p><p><span>Âm thanh:</span> “{pendingRepair.rawTranscript}”</p><p><span>Kề đề xuất:</span> “{pendingRepair.repairedTranscript}”</p><div className="action-controls"><button className="button button-primary" disabled={busy} onClick={onConfirmRepair} type="button">Đúng, tiếp tục</button><button className="button button-secondary" disabled={busy} onClick={onRejectRepair} type="button">Không đúng, thu lại</button></div></div> : null}
                {error ? <p className="field-message field-error" id={errorId} role="alert"><CircleAlert aria-hidden="true" size={18} />{error}</p> : null}
                <p className="field-message" data-voice-state={voiceState} aria-live="polite">{voiceState === "recording" ? "Kề đang nghe. Bác bấm nút vuông khi nói xong." : feedback}</p>
            </form>
        </section>
    );
}

function ImmediateAction({ state, busy, onDecision, onExecute, onObserve }: {
    state: DemoProjection | null; busy: BusyAction;
    onDecision: (decision: "confirm" | "cancel") => void; onExecute: () => void; onObserve: () => void;
}) {
    const task = state?.task;
    const safety = state?.safety;
    const external = state?.externalAction;
    const intervention = state?.intervention;
    let title = "Nhập hoặc nói yêu cầu để bắt đầu";
    let detail = "Kề sẽ dùng backend để tạo nhiệm vụ hoặc can thiệp an toàn phù hợp.";
    let controls: React.ReactNode = null;
    let variant = "ordinary";

    if (intervention?.kind === "scam_block") {
        variant = "blocked";
        title = "Kề đã chặn yêu cầu chia sẻ thông tin bảo mật";
        detail = "Safety gate không cho phép bất kỳ công cụ gửi dữ liệu hay liên hệ bên ngoài nào chạy. Nhiệm vụ đang làm được giữ nguyên.";
    } else if (intervention?.kind === "emergency_handoff") {
        variant = "emergency";
        title = "Bác hãy gọi ngay 115 và nhờ người ở gần giúp";
        detail = "Kề không phải dịch vụ cấp cứu. Kề chỉ chuẩn bị số gọi; chưa có cuộc gọi nào bắt đầu và chưa báo cho người thân.";
        controls = intervention.action ? <a className="button button-emergency" href={intervention.action.url}><PhoneCall aria-hidden="true" size={20} />Mở số 115</a> : null;
    } else if (task?.status === "needs_clarification") {
        title = "Kề cần thêm một thông tin";
        detail = task.clarification ?? "Hãy trả lời câu hỏi trong hội thoại.";
    } else if (safety?.actionState === "pending_elder" && safety.actionId) {
        title = "Bác quyết định yêu cầu có được tiếp tục";
        detail = "Yêu cầu mới chỉ được chuẩn bị. Chưa có dữ liệu nào được gửi tới phòng khám mô phỏng.";
        controls = <div className="action-controls"><button className="button button-primary" disabled={Boolean(busy)} onClick={() => onDecision("confirm")} type="button">Xác nhận</button><button className="button button-secondary" disabled={Boolean(busy)} onClick={() => onDecision("cancel")} type="button">Từ chối</button></div>;
    } else if (external?.state === "prepared") {
        title = "Đã xác nhận và chuẩn bị yêu cầu";
        detail = "Bác đã xác nhận. Yêu cầu sandbox đã được tạo nhưng chưa chuyển tới nhà cung cấp mô phỏng.";
        controls = <button className="button button-primary" disabled={Boolean(busy)} onClick={onExecute} type="button">Gửi tới phòng khám mô phỏng</button>;
    } else if (external?.state === "handed_off") {
        title = task?.context.taskType === "location_recovery" ? "Sẵn sàng mở đường về nhà" : "Đã bàn giao, chưa hoàn tất";
        detail = task?.context.taskType === "location_recovery" ? "Mở bản đồ không có nghĩa là dẫn đường đã bắt đầu hoặc bác đã về đến nhà." : "Kề chưa có bằng chứng công việc bên ngoài đã hoàn tất.";
        const action = external.actions?.[0];
        controls = action ? <a className="button button-primary" href={action.url} rel="noreferrer" target={action.kind === "phone" ? undefined : "_blank"}>{action.kind === "phone" ? <PhoneCall aria-hidden="true" size={20} /> : <MapPin aria-hidden="true" size={20} />}{action.name}</a> : null;
    } else if (external?.state === "waiting_external") {
        title = "Đang chờ phòng khám mô phỏng";
        detail = "Kề chỉ hoàn tất nhiệm vụ sau khi đọc được bằng chứng từ nhà cung cấp.";
        controls = <button className="button button-primary" disabled={Boolean(busy)} onClick={onObserve} type="button">Kiểm tra bằng chứng</button>;
    } else if (task?.status === "completed") {
        title = "Phòng khám mô phỏng đã xác nhận yêu cầu";
        detail = "Nhiệm vụ chỉ được hoàn tất vì backend đã lưu bằng chứng sandbox phù hợp.";
    } else if (task?.status === "failed") {
        title = "Yêu cầu không thực hiện được";
        detail = task.error ?? external?.error ?? "Không có trạng thái thành công nào được ghi nhận.";
    } else if (task?.status === "cancelled") {
        title = "Bác đã từ chối yêu cầu";
        detail = "Hành động đã bị hủy và không được gửi tới dịch vụ.";
    }
    return <section className="immediate-action" data-variant={variant} aria-labelledby="required-action-title"><div className="action-icon" aria-hidden="true">{busy ? <LoaderCircle className="spin" size={24} /> : variant === "blocked" ? <ShieldAlert size={24} /> : variant === "emergency" ? <PhoneCall size={24} /> : <CircleAlert size={24} />}</div><div><p className="eyebrow">{variant === "blocked" ? "Bảo vệ chống lừa đảo" : variant === "emergency" ? "Ứng phó khẩn cấp" : "Việc cần làm ngay"}</p><h2 id="required-action-title">{title}</h2><p>{detail}</p>{controls}</div></section>;
}

function TaskSummary({ state }: { state: DemoProjection | null }) {
    const task = state?.task;
    if (!task) return <section className="task-summary" aria-labelledby="task-summary-title"><p className="eyebrow">Nhiệm vụ hiện tại</p><h2 id="task-summary-title">Chưa có nhiệm vụ</h2><p className="empty-copy">Backend chưa nhận một mục tiêu nào.</p></section>;
    const known = Object.entries(task.context).filter(([key]) => FIELD_LABELS[key] && key !== "pendingAppointmentTime" && key !== "appointmentDate");
    const fieldLabel = (key: string) => key === "destination" && task.context.taskType === "location_recovery" ? "Điểm đến" : FIELD_LABELS[key] ?? key;
    return <section className="task-summary" aria-labelledby="task-summary-title">
        <div className="panel-heading"><div><p className="eyebrow">Nhiệm vụ hiện tại · Phiên bản {task.revision}</p><h2 id="task-summary-title">{task.goal}</h2></div><span className={`status-badge ${task.status === "completed" ? "status-success" : task.status === "failed" || task.status === "cancelled" ? "status-danger" : "status-warning"}`}><CircleAlert aria-hidden="true" size={16} />{TASK_STATE_LABELS[task.status]}</span></div>
        <div className="fact-groups"><div><h3>Thông tin đã xác nhận</h3><dl className="fact-list">{known.length ? known.map(([key, value]) => <div key={key}><dt>{fieldLabel(key)}</dt><dd>{displayValue(value)}</dd></div>) : <div><dd>Chưa có</dd></div>}</dl></div><div><h3>Thông tin còn thiếu</h3><ul className="missing-list">{task.missingFields.length ? task.missingFields.map((field) => <li key={field}><CircleDashed aria-hidden="true" size={18} />{fieldLabel(field)}</li>) : <li className="complete-field"><Check aria-hidden="true" size={18} />Đã đủ thông tin bắt buộc</li>}</ul></div></div>
        {typeof task.context.pendingAppointmentTime === "string" ? <div className="pending-change"><strong>Đề xuất chưa xác nhận</strong><span>{displayValue(task.context.appointmentTime)} → {task.context.pendingAppointmentTime}</span></div> : null}
    </section>;
}

function TechnicalDetails({ state }: { state: DemoProjection | null }) {
    const task = state?.task;
    const intervention = state?.intervention;
    if (!task) return <section className="technical-details"><p className="eyebrow">Trạng thái có cấu trúc</p><h2>{intervention ? "Can thiệp an toàn trước nhiệm vụ" : "Đang chờ nhiệm vụ thật"}</h2>{intervention ? <dl className="state-ledger intervention-ledger"><div><dt>Phân loại</dt><dd><strong>{intervention.classification}</strong><small>Lý do: {intervention.reason}</small></dd></div><div><dt>Công cụ thông thường</dt><dd><strong>{intervention.blocksOrdinaryTools ? "Đã chặn" : "Không bị chặn"}</strong><small>Quyết định này đến từ backend.</small></dd></div><div><dt>Bàn giao</dt><dd><strong>{intervention.action ? `${intervention.action.provider}: handed_off` : "Không có hành động bên ngoài"}</strong><small>{intervention.action ? "Cuộc gọi chưa bắt đầu." : "Không có công cụ gửi dữ liệu nào được chạy."}</small></dd></div></dl> : null}</section>;
    const safety = state?.safety;
    const external = state?.externalAction;
    return <section className="technical-details" aria-labelledby="technical-title">
        <div className="technical-heading"><div><p className="eyebrow">Trạng thái có cấu trúc</p><h2 id="technical-title">Kế hoạch và ranh giới thực thi</h2></div><code>{task.status}</code></div>
        <div className="plan-block"><h3>Kế hoạch hiện tại</h3>{task.steps.length ? <ol className="step-list">{task.steps.map((step, index) => <li data-active={step.active} key={step.stepId}><span className="step-marker" aria-hidden="true">{step.status === "completed" ? <Check size={16} /> : index + 1}</span><span><strong>{step.name}</strong><small>{step.active ? "Bước đang hoạt động" : STEP_STATE_LABELS[step.status]}</small></span></li>)}</ol> : <p className="empty-copy">Chưa tạo bước thực thi vì nhiệm vụ còn thiếu thông tin.</p>}</div>
        <dl className="state-ledger">
            <div><dt>An toàn</dt><dd>{intervention?.classification || safety?.classification ? <span className={`status-badge ${intervention?.kind === "scam_block" || intervention?.kind === "emergency_handoff" ? "status-danger" : "status-information"}`}><ShieldCheck aria-hidden="true" size={16} />{intervention?.classification ?? safety?.classification}</span> : <strong>Chưa phân loại hành động</strong>}<small>{intervention ? `Can thiệp ${intervention.reason}; công cụ thông thường đã bị chặn.` : "Phân loại này do safety gate của backend trả về."}</small></dd></div>
            <div><dt>Xác nhận</dt><dd><strong>{safety?.actionState ? ACTION_STATE_LABELS[safety.actionState] : "Chưa có hành động cần xác nhận"}</strong><small>{safety?.actionId ? `Mã hành động: ${safety.actionId}` : "Không có mã hành động đang chờ."}</small></dd></div>
            <div><dt>Công cụ và dịch vụ</dt><dd><strong>{intervention?.action ? `${intervention.action.provider}: Đã bàn giao` : external ? `${external.provider ?? "Dịch vụ"}: ${PROVIDER_STATE_LABELS[external.state]}` : intervention?.kind === "scam_block" ? "Không có công cụ bên ngoài" : "Chưa chọn"}</strong><small>{intervention?.action ? "callStarted=false" : external?.navigationStarted === false ? "navigationStarted=false; chưa có bằng chứng đã về nhà." : external?.requestId ? `Mã yêu cầu sandbox: ${external.requestId}` : "Chưa có yêu cầu nhà cung cấp."}</small></dd></div>
            <div><dt>Bằng chứng hoàn tất</dt><dd>{external?.evidence ? <dl className="evidence-list">{Object.entries(external.evidence).map(([key, value]) => <div key={key}><dt>{evidenceLabels[key] ?? key}</dt><dd>{displayValue(value)}</dd></div>)}</dl> : <><strong>Chưa có</strong><small>Vì vậy giao diện không tự nhận nhiệm vụ đã xong.</small></>}</dd></div>
            {state.replan ? <div><dt>Replan</dt><dd><strong>Thay thế nhiệm vụ trước</strong><small>Giữ: {state.replan.preservedContextKeys.join(", ") || "không có"}. Bước phụ thuộc cũ: {state.replan.invalidatedStepIds.join(", ") || "không có"}.</small></dd></div> : null}
        </dl>
    </section>;
}

function ServiceHealth({ health, failed }: { health: DemoHealth | null; failed: boolean }) {
    const services = [
        ["Agent", health?.checks.llm],
        ["Lưu nhiệm vụ", health?.checks.storage],
        ["Voice", health?.checks.voice],
    ] as const;
    return <div className="service-health" aria-label="Trạng thái dịch vụ Kề">
        {services.map(([label, ready]) => <span className="service-health-item" data-ready={ready === true ? "true" : ready === false || failed ? "false" : "checking"} key={label}><span aria-hidden="true" />{label}</span>)}
    </div>;
}

export default function DemoShell() {
    const appointment = DEMO_SCENARIOS[0];
    const [activeScenario, setActiveScenario] = useState<DemoScenario["id"]>(appointment.id);
    const [draft, setDraft] = useState("");
    const [turns, setTurns] = useState<ConversationTurn[]>([]);
    const [state, setState] = useState<DemoProjection | null>(null);
    const [busy, setBusy] = useState<BusyAction>("starting");
    const [health, setHealth] = useState<DemoHealth | null>(null);
    const [healthFailed, setHealthFailed] = useState(false);
    const [error, setError] = useState("");
    const [feedback, setFeedback] = useState("Đang kết nối phiên demo…");
    const [voiceState, setVoiceState] = useState<VoiceState>("idle");
    const [voiceConsent, setVoiceConsent] = useState<boolean | null>(null);
    const [showVoiceConsent, setShowVoiceConsent] = useState(false);
    const [pendingRepair, setPendingRepair] = useState<DemoTranscription | null>(null);
    const [readAloud, setReadAloud] = useState(false);
    const [voiceConsentPurpose, setVoiceConsentPurpose] = useState<"microphone" | "tts" | null>(null);
    const recorder = useRef<Recorder | null>(null);

    const selectedScenario = DEMO_SCENARIOS.find((scenario) => scenario.id === activeScenario) ?? appointment;
    const append = (speaker: ConversationTurn["speaker"], text: string) => setTurns((current) => [...current, { id: crypto.randomUUID(), speaker, text }]);
    const applyError = (caught: unknown) => {
        const issue = caught instanceof DemoApiError ? caught : new DemoApiError("unknown", "Có lỗi không xác định.", 0);
        if (issue.state) setState(issue.state);
        setError(issue.message);
        setFeedback(issue.code === "stale_state" ? "Trạng thái đã thay đổi. Kề đã tải bản mới nhất." : "Không có trạng thái thành công nào được ghi nhận.");
    };

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                await startDemo();
                const projection = await fetchDemoState();
                if (!active) return;
                setState(projection);
                setFeedback("Phiên backend Kề đã kết nối. Bác có thể nói hoặc nhập bằng chữ.");
                void fetchDemoHealth().then((serviceHealth) => {
                    if (!active) return;
                    setHealth(serviceHealth); setHealthFailed(false);
                }).catch(() => {
                    if (active) setHealthFailed(true);
                });
            } catch (caught) {
                if (!active) return;
                setHealthFailed(true);
                applyError(caught);
            } finally {
                if (active) setBusy(null);
            }
        })();
        return () => { active = false; void recorder.current?.cancel(); recorder.current = null; };
    }, []);

    async function selectScenario(scenario: DemoScenario) {
        if (busy) return;
        setBusy("resetting"); setError("");
        try {
            await recorder.current?.cancel(); recorder.current = null; setVoiceState("idle"); setPendingRepair(null);
            if (scenario.id === "appointment" || scenario.id === "lost") {
                await resetDemo();
                setTurns([]);
            }
            setState(await fetchDemoState());
            setActiveScenario(scenario.id); setDraft(scenario.utterance);
            setFeedback(`${scenario.description} Câu mẫu đã sẵn sàng trong ô nhập.`);
        } catch (caught) { applyError(caught); } finally { setBusy(null); }
    }

    function useSample() {
        const needsLostDestination = selectedScenario.id === "lost"
            && state?.task?.context.taskType === "location_recovery"
            && state.task.missingFields.includes("destination");
        const sample = needsLostDestination ? selectedScenario.followUpUtterance ?? selectedScenario.utterance : selectedScenario.utterance;
        setDraft(sample); setError(""); setFeedback(`Đã đưa câu mẫu “${sample}” vào ô nhập.`);
    }

    function speak(response: string) {
        if (!readAloud) return;
        void (async () => {
            try {
                const audio = await synthesizeDemoSpeech(response);
                if (!await playAudioBlob(audio)) setFeedback("Không phát được âm thanh. Câu trả lời bằng chữ vẫn đầy đủ.");
            } catch {
                setFeedback("TTS chưa sẵn sàng. Câu trả lời bằng chữ vẫn đầy đủ.");
            }
        })();
    }

    async function runTurn(utterance: string, voice?: { rawTranscript: string; repairConfirmed: boolean }) {
        setBusy("sending"); setError(""); setDraft(""); append("elder", utterance);
        try {
            const result = await sendDemoText(utterance, voice);
            setState(result.state); append("assistant", result.response); setFeedback("Đã cập nhật từ trạng thái backend.");
            if (voice) setVoiceState("success");
            speak(result.response);
        } catch (caught) {
            if (voice) setVoiceState("error");
            applyError(caught);
        } finally { setBusy(null); }
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const utterance = draft.trim();
        if (!utterance) { setError("Bác hãy nhập một câu trước khi gửi."); setFeedback(""); return; }
        setPendingRepair(null);
        await runTurn(utterance);
    }

    async function beginRecording() {
        if (!isRecordingSupported()) {
            setVoiceState("unsupported");
            setError("Trình duyệt này không hỗ trợ thu âm phù hợp. Bác vẫn có thể nhập bằng chữ.");
            return;
        }
        setVoiceState("permission_requested"); setError("");
        try {
            recorder.current = await startRecording();
            setVoiceState("recording");
            setFeedback("Kề đang nghe. Bác bấm nút vuông khi nói xong.");
        } catch (caught) {
            const denied = caught instanceof DOMException && (caught.name === "NotAllowedError" || caught.name === "SecurityError");
            setVoiceState(denied ? "permission_denied" : "error");
            setError(denied ? "Quyền microphone đã bị từ chối. Bác vẫn có thể nhập bằng chữ." : "Không mở được microphone. Bác vẫn có thể nhập bằng chữ.");
        }
    }

    async function microphone() {
        if (voiceState === "recording") {
            const activeRecorder = recorder.current;
            recorder.current = null;
            setVoiceState("processing"); setBusy("sending"); setError(""); setFeedback("Kề đang chuyển lời nói thành chữ…");
            try {
                const clip = await activeRecorder?.stop();
                if (!clip) throw new DemoApiError("empty_recording", "Kề chưa nghe thấy lời nói. Bác có thể thử lại hoặc nhập bằng chữ.", 422);
                const transcription = await transcribeDemoAudio(clip);
                setDraft(transcription.repairedTranscript);
                if (transcription.repair.status === "confirmation_required") {
                    setPendingRepair(transcription);
                    setVoiceState("success");
                    setBusy(null);
                    setFeedback("Bản sửa có giá trị được bảo vệ nên Kề đang chờ bác xác nhận.");
                    return;
                }
                await runTurn(transcription.repairedTranscript, { rawTranscript: transcription.rawTranscript, repairConfirmed: false });
            } catch (caught) {
                setVoiceState("error"); setBusy(null); applyError(caught);
            }
            return;
        }

        setVoiceState("permission_requested"); setError("");
        try {
            const granted = voiceConsent ?? await hasVoiceConsent();
            setVoiceConsent(granted);
            if (!granted) {
                setVoiceConsentPurpose("microphone");
                setShowVoiceConsent(true);
                setFeedback("Kề đang chờ lựa chọn xử lý giọng nói của bác.");
                return;
            }
            await beginRecording();
        } catch (caught) {
            setVoiceState("error"); applyError(caught);
        }
    }

    async function grantVoice() {
        setVoiceState("permission_requested"); setError("");
        try {
            const purpose = voiceConsentPurpose;
            await grantVoiceConsent();
            setVoiceConsent(true); setShowVoiceConsent(false); setVoiceConsentPurpose(null);
            if (purpose === "tts") {
                setReadAloud(true); setVoiceState("idle"); setFeedback("Kề sẽ đọc các câu trả lời tiếp theo.");
            } else await beginRecording();
        } catch (caught) {
            setShowVoiceConsent(false); setVoiceState("error"); applyError(caught);
        }
    }

    function dismissVoice() {
        setShowVoiceConsent(false); setVoiceConsentPurpose(null); setVoiceState("idle");
        setFeedback("Chế độ chữ vẫn sẵn sàng.");
    }

    function changeReadAloud(enabled: boolean) {
        if (!enabled || voiceConsent === true) {
            setReadAloud(enabled);
            return;
        }
        setVoiceConsentPurpose("tts"); setShowVoiceConsent(true);
        setFeedback("Kề cần bác đồng ý xử lý giọng nói trước khi đọc câu trả lời.");
    }

    async function confirmRepair() {
        if (!pendingRepair) return;
        const repair = pendingRepair;
        setPendingRepair(null);
        await runTurn(repair.repairedTranscript, { rawTranscript: repair.rawTranscript, repairConfirmed: true });
    }

    async function rejectRepair() {
        setPendingRepair(null); setDraft(""); setVoiceState("idle");
        setFeedback("Kề chưa gửi nội dung đó vào nhiệm vụ. Bác có thể thu lại hoặc nhập bằng chữ.");
        await microphone();
    }

    async function decide(decision: "confirm" | "cancel") {
        const actionId = state?.safety?.actionId;
        if (!actionId) return;
        setBusy(decision === "confirm" ? "confirming" : "cancelling"); setError("");
        try {
            const next = await decideDemoAction(actionId, decision); setState(next);
            append("assistant", decision === "confirm" ? "Kề đã ghi nhận xác nhận của bác và chuẩn bị yêu cầu sandbox. Yêu cầu chưa được gửi đi." : "Kề đã ghi nhận bác từ chối. Yêu cầu không được gửi đi.");
            setFeedback("Quyết định đã được safety gate ghi nhận.");
        } catch (caught) { applyError(caught); } finally { setBusy(null); }
    }

    async function execute() {
        if (!state?.task) return;
        setBusy("executing"); setError("");
        try {
            const next = await executeDemoTask(state.task.taskId, state.task.version); setState(next);
            append("assistant", "Kề đã chuyển yêu cầu tới phòng khám mô phỏng. Việc này chưa được tính là hoàn tất."); setFeedback("Đang chờ bằng chứng nhà cung cấp.");
        } catch (caught) { applyError(caught); } finally { setBusy(null); }
    }

    async function observe() {
        if (!state?.task) return;
        setBusy("observing"); setError("");
        try {
            const next = await observeDemoTask(state.task.taskId, state.task.version); setState(next);
            append("assistant", next.task?.status === "completed" ? "Phòng khám mô phỏng đã xác nhận yêu cầu. Kề đã lưu bằng chứng sandbox." : "Phòng khám mô phỏng chưa xác nhận xong.");
            setFeedback("Đã đọc một lần trạng thái nhà cung cấp.");
        } catch (caught) { applyError(caught); } finally { setBusy(null); }
    }

    async function reset() {
        setBusy("resetting"); setError("");
        try { await recorder.current?.cancel(); recorder.current = null; await resetDemo(); setState(await fetchDemoState()); setTurns([]); setDraft(""); setPendingRepair(null); setShowVoiceConsent(false); setVoiceState("idle"); setActiveScenario(appointment.id); setFeedback("Đã xóa nhiệm vụ demo của phiên này."); }
        catch (caught) { applyError(caught); } finally { setBusy(null); }
    }

    return <main className="demo-page">
        <header className="product-header"><Link className="wordmark" href="/" aria-label="Kề, về trang giới thiệu">Kề<span>.</span></Link><div className="header-context"><span>Bản demo sandbox</span><ServiceHealth failed={healthFailed} health={health} /></div><nav aria-label="Điều hướng bản demo"><Link className="header-link" href="/demo/architecture">Kiến trúc</Link><button aria-busy={busy === "resetting"} className="button button-secondary reset-button" disabled={Boolean(busy)} onClick={reset} type="button"><RefreshCw aria-hidden="true" size={18} />Bắt đầu lại</button></nav></header>
        <div className="demo-container"><div className="demo-intro"><div><p className="eyebrow">Từ lời nói đến trạng thái có thể kiểm chứng</p><h1>Kề hiểu mục tiêu, hỏi điều còn thiếu và không nhận xong khi chưa có bằng chứng.</h1></div><p>Giọng nói tiếng Việt và nhập chữ cùng đi vào nhiệm vụ bền vững, safety gate và bộ mô phỏng phòng khám chạy trên backend Kề.</p></div>
            <ScenarioSelector active={activeScenario} canReplan={state?.task?.status === "completed"} onSelect={(scenario) => { void selectScenario(scenario); }} />
            <div className="demo-workspace"><ConversationPanel busy={Boolean(busy)} draft={draft} error={error} feedback={feedback} onConfirmRepair={confirmRepair} onDismissVoice={dismissVoice} onDraftChange={(value) => { setDraft(value); if (error) setError(""); }} onGrantVoice={grantVoice} onMicrophone={microphone} onReadAloudChange={changeReadAloud} onRejectRepair={rejectRepair} onSample={useSample} onSubmit={submit} pendingRepair={pendingRepair} readAloud={readAloud} showVoiceConsent={showVoiceConsent} turns={turns} voiceConsentPurpose={voiceConsentPurpose} voiceState={voiceState} /><ImmediateAction busy={busy} onDecision={decide} onExecute={execute} onObserve={observe} state={state} /><TaskSummary state={state} /><TechnicalDetails state={state} /></div>
            <aside className="sandbox-note" aria-label="Giới hạn bản demo"><Info aria-hidden="true" size={20} /><p><strong>Sandbox công khai:</strong> phòng khám mô phỏng là nhà cung cấp giả lập. Kề không liên hệ Bạch Mai thật, không thanh toán, không chẩn đoán và không gọi dịch vụ khẩn cấp.</p></aside>
        </div>
    </main>;
}
