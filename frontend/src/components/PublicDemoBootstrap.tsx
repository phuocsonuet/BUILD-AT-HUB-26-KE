"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { SLOW_AFTER_MS } from "./DemoRoleLink";

/*
 * Wake the analytics service while someone is still reading.
 *
 * The agent runs on Vercel and answers cold in about a second; analytics runs on
 * a Render container that holds sherpa-onnx and the TTS weights, and the free
 * plan spins it down when idle. So `/api/demo/start` succeeds, the visitor lands
 * in the elder app, presses the one button the screen offers, and *that* is
 * where the thirty-second wait happens — on the only control the product has.
 *
 * A HEAD on the health route from the page they arrive at buys back however long
 * they spend reading it.
 *
 * ponytail: this is a workaround for the free plan's spin-down, not a fix. The
 * fix is `plan: starter` in render.yaml, which the file already documents.
 */
let warmed = false;

function warmAnalytics() {
    if (warmed) return;
    warmed = true;
    void fetch("/proxy/analytics/health", { method: "HEAD", cache: "no-store" }).catch(() => {});
}

export default function PublicDemoBootstrap({ enabled }: { enabled: boolean }) {
    const pathname = usePathname();
    const router = useRouter();
    const started = useRef(false);
    const [message, setMessage] = useState("Đang chuẩn bị hồ sơ demo riêng…");
    const [slow, setSlow] = useState(false);

    const role = pathname.startsWith("/caregiver") || pathname === "/login"
        ? "caregiver"
        : pathname.startsWith("/elder") ? "elder" : null;

    /* Only from a page that is not already an app surface — inside one, the
       service is about to be called for real and a probe races it. Deliberately
       not gated on `enabled`: the elder app needs speech whether or not this
       deployment hands out public demo households. */
    useEffect(() => {
        if (!role) warmAnalytics();
    }, [role]);

    useEffect(() => {
        if (!enabled || !role || started.current) return;
        started.current = true;
        void fetch("/api/demo/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ role }),
        }).then(async (response) => {
            if (!response.ok) {
                const payload = await response.json().catch(() => ({}));
                throw new Error(payload.message || "Bản demo hiện chưa sẵn sàng.");
            }
            if (pathname === "/login") router.replace("/caregiver");
            else router.refresh();
            setMessage("");
        }).catch((error) => setMessage(error instanceof Error ? error.message : "Bản demo hiện chưa sẵn sàng."));
    }, [enabled, pathname, role, router]);

    /* The same four seconds the demo links wait before explaining themselves.
       This overlay covers the whole app, so it is the one a visitor actually
       sits and looks at. */
    useEffect(() => {
        if (!enabled || !role) return;
        const id = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
        return () => clearTimeout(id);
    }, [enabled, role]);

    if (!enabled || !role || !message) return null;
    return (
        <div className="fixed inset-0 z-[100] grid place-items-center bg-background/95 px-6 text-center" role="status">
            <div className="max-w-md">
                <p className="text-xl font-semibold">{message}</p>
                <p className="mt-2 text-sm text-muted-foreground">Không cần tài khoản, mật khẩu hoặc mã kết nối.</p>
                {slow ? (
                    <p className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">
                        Máy chủ đang khởi động sau thời gian nghỉ. Lần mở đầu tiên có thể mất khoảng một phút.
                    </p>
                ) : null}
            </div>
        </div>
    );
}
