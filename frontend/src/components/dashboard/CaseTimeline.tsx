import { Card, Chip, Section, type Tone } from "@/components/dashboard/Primitives";
import type { CareCaseEvent, CareCaseTimeline, CaseStatus } from "@/lib/api";
import { t } from "@/lib/i18n";

const tones: Record<CaseStatus, Tone> = { collecting: "neutral", awaiting_elder: "attention", awaiting_caregiver: "attention", ready_to_handoff: "attention", awaiting_external: "attention", completed: "ok", failed: "urgent", cancelled: "neutral" };
function time(iso: string) { return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso)); }
function eventText(event: CareCaseEvent) { return `${event.from_status ?? "new"} → ${event.to_status}`; }

export default function CaseTimeline({ timeline }: { timeline: CareCaseTimeline }) {
    const record = timeline.case;
    return <Card tone={tones[record.status]} emphasis>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><Chip tone={tones[record.status]} label={t(`care.status.${record.status}`)} />{record.demo_mode ? <span className="text-xs text-muted-foreground">Dữ liệu minh họa</span> : null}</div>
        <p className="mt-3 text-sm text-muted-foreground">Bà nói</p><p className="mt-0.5 text-lg font-semibold">“{record.goal_text}”</p>
        {record.status === "collecting" ? <p className="mt-3 rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm">Kề mới ghi nhận yêu cầu; chưa thực hiện việc đặt lịch.</p> : null}
        <p className="mt-4 text-sm font-semibold">Diễn biến</p><ol className="mt-1 space-y-1">{timeline.events.map((event) => <li key={`${event.version}-${event.occurred_at}`} className="text-sm"><span className="tabular-nums text-xs text-muted-foreground">{time(event.occurred_at)}</span> <span>{eventText(event)}</span>{event.payload.prompt ? <span className="block pl-12 text-muted-foreground">{event.payload.prompt}</span> : null}</li>)}</ol>
    </Card>;
}
export function CaseList({ timelines }: { timelines: CareCaseTimeline[] }) { return <Section title="Việc Kề đang lo">{timelines.length ? <div className="space-y-4">{timelines.map((timeline) => <CaseTimeline key={timeline.case.case_id} timeline={timeline} />)}</div> : <Card><p className="text-sm text-muted-foreground">Chưa có việc nào.</p></Card>}</Section>; }
