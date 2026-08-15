"use client";

import type { MouseEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/*
 * How long a click may look like nothing before the wait needs explaining.
 *
 * The analytics service sits on a Render container that the free plan spins
 * down, so a first visitor's demo can take the better part of a minute. A button
 * that says "Đang chuẩn bị…" for fifty seconds is indistinguishable from a
 * button that is broken, and the visitor leaves before the product loads.
 *
 * Four seconds rather than one: a warm start finishes well inside it, and a
 * message that appears when nothing was wrong teaches people to distrust the
 * next one.
 */
export const SLOW_AFTER_MS = 4000;

export default function DemoRoleLink({
    role,
    href,
    className,
    children,
}: {
    role: "elder" | "caregiver";
    href: string;
    className?: string;
    children: ReactNode;
}) {
    const router = useRouter();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [slow, setSlow] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

    useEffect(() => () => clearTimeout(timer.current), []);

    async function enter(event: MouseEvent<HTMLAnchorElement>) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        setSlow(false);
        timer.current = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
        try {
            const response = await fetch("/api/demo/start", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ role }),
            });
            if (response.status !== 404 && !response.ok) {
                const payload = await response.json().catch(() => ({}));
                setError(payload.message || "Bản demo đã đạt giới hạn. Vui lòng thử lại sau.");
                return;
            }
            router.push(href);
            router.refresh();
        } catch {
            setError("Không thể chuẩn bị bản demo. Vui lòng thử lại.");
        } finally {
            clearTimeout(timer.current);
            setSlow(false);
            setBusy(false);
        }
    }

    return (
        <span className="inline-flex flex-col items-stretch">
            <a href={href} className={className} onClick={enter} aria-busy={busy}>
                {busy ? "Đang mở…" : children}
            </a>
            {/* One slot, two states. `alert` interrupts because a failure needs
                answering; the slow notice is `status` so it is announced without
                taking the screen reader away from what it was reading. */}
            {error ? (
                <span role="alert" className="mt-2 max-w-72 text-sm text-current">
                    {error}
                </span>
            ) : slow ? (
                <span role="status" className="mt-2 max-w-72 text-sm text-current">
                    Máy chủ đang khởi động sau thời gian nghỉ. Lần mở đầu tiên có thể mất khoảng một phút.
                </span>
            ) : null}
        </span>
    );
}
