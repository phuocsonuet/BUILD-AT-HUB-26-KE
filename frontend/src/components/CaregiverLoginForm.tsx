"use client";

import { useState, useEffect, type FormEvent } from "react";
import Image from "next/image";
import { ShieldCheck, Users, Phone } from "lucide-react";

import { loginCaregiver } from "@/lib/api";
import DemoRoleLink from "@/components/DemoRoleLink";

export default function CaregiverLoginForm() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [emailError, setEmailError] = useState("");
    const [passwordError, setPasswordError] = useState("");
    const [isDemoMode, setIsDemoMode] = useState(false);
    const next = "/caregiver";

    useEffect(() => {
        setIsDemoMode(process.env.PUBLIC_DEMO_MODE?.trim().toLowerCase() === "true");
    }, []);

    function isValidEmail(value: string): boolean {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;

        setEmailError("");
        setPasswordError("");
        let hasError = false;

        if (!isValidEmail(email)) {
            setEmailError("Email chưa đúng định dạng, bạn thử lại nhé.");
            hasError = true;
        }
        if (password.length < 8) {
            setPasswordError("Mật khẩu cần ít nhất 8 ký tự.");
            hasError = true;
        }
        if (hasError) return;

        setBusy(true);
        setError("");
        const ok = await loginCaregiver(email, password);
        if (ok) window.location.assign(next);
        else {
            setError("Không thể đăng nhập. Hãy kiểm tra email và mật khẩu rồi thử lại.");
            setBusy(false);
        }
    }

    return (
        <main className="min-h-[100dvh] bg-surface sm:bg-background">
            <div className="mx-auto flex min-h-[100dvh] max-w-7xl flex-col sm:flex-row">
                <section className="bg-field text-field-foreground sm:w-2/5">
                    <div className="flex flex-col gap-4 p-6 sm:p-10">
                        <div className="flex items-center gap-2.5">
                            <Image src="/images/logo-dark.png" alt="" width={30} height={30} className="rounded-lg" />
                            <span className="text-lg font-bold tracking-tight">Kề</span>
                        </div>

                        <h1 className="mt-6 text-2xl font-bold tracking-tight">
                            Đăng nhập cho người chăm sóc
                        </h1>

                        <p className="mt-3 text-sm text-field-muted leading-relaxed">
                            Kề giúp bạn phối hợp việc hàng ngày cho ông bà — đặt lịch khám, nhắc dùng thuốc, gọi xe và nói chuyện. Bạn chỉ đăng nhập khi được gia đình mời.
                        </p>

                        <div className="mt-6 space-y-4">
                            <div className="flex items-start gap-3">
                                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-field-muted" aria-hidden />
                                <p className="text-sm">Mọi việc cần xác nhận đều chờ bạn</p>
                            </div>
                            <div className="flex items-start gap-3">
                                <Users className="mt-0.5 h-5 w-5 shrink-0 text-field-muted" aria-hidden />
                                <p className="text-sm">Không có theo dõi ẩn — ông bà đồng ý riêng từng mục</p>
                            </div>
                            <div className="flex items-start gap-3">
                                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-field-muted" aria-hidden />
                                <p className="text-sm">Gọi cấp cứu 115 luôn nằm ở màn hình lớn tuổi</p>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="flex items-center sm:w-3/5">
                    <div className="w-full p-6 sm:p-10">
                        <section aria-labelledby="caregiver-login-title" className="mx-auto max-w-xl w-full rounded-[1.75rem] border border-border bg-background p-6 shadow-sm sm:p-8">
                            <p className="text-sm font-semibold text-primary">Kề cho người thân</p>
                            <h2 id="caregiver-login-title" className="mt-2 text-3xl font-bold tracking-tight">
                                Đăng nhập để xem thông tin gia đình
                            </h2>
                            <p className="mt-3 text-muted-foreground">
                                Chỉ người thân đã được mời mới có thể mở bảng thông tin này.
                            </p>
                            <form onSubmit={submit} className="mt-7 space-y-4">
                                <div>
                                    <label htmlFor="caregiver-email" className="mb-1.5 block text-sm font-semibold">
                                        Email
                                    </label>
                                    <input
                                        id="caregiver-email"
                                        type="email"
                                        autoComplete="email"
                                        required
                                        value={email}
                                        onChange={(event) => {
                                            setEmail(event.target.value);
                                            if (emailError) setEmailError("");
                                        }}
                                        className="min-h-12 w-full rounded-xl border border-input bg-background px-4 text-foreground"
                                    />
                                    {emailError ? <p className="mt-1.5 text-xs text-urgent">{emailError}</p> : null}
                                </div>
                                <div>
                                    <label htmlFor="caregiver-password" className="mb-1.5 block text-sm font-semibold">
                                        Mật khẩu
                                    </label>
                                    <input
                                        id="caregiver-password"
                                        type="password"
                                        autoComplete="current-password"
                                        minLength={8}
                                        required
                                        value={password}
                                        onChange={(event) => {
                                            setPassword(event.target.value);
                                            if (passwordError) setPasswordError("");
                                        }}
                                        className="min-h-12 w-full rounded-xl border border-input bg-background px-4 text-foreground"
                                    />
                                    {passwordError ? (
                                        <p className="mt-1.5 text-xs text-urgent">{passwordError}</p>
                                    ) : (
                                        <p className="mt-1.5 text-xs text-muted-foreground">
                                            Mật khẩu ít nhất 8 ký tự. Không dùng lại mật khẩu ngân hàng.
                                        </p>
                                    )}
                                </div>
                                {error ? <p role="alert" className="text-sm font-medium text-urgent">{error}</p> : null}
                                <button
                                    type="submit"
                                    disabled={busy}
                                    className="pressable flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-60"
                                >
                                    {busy ? "Đang đăng nhập" : "Đăng nhập"}
                                </button>
                                <p className="text-xs text-muted-foreground mt-3">
                                    Quên mật khẩu · Liên hệ người đã mời bạn để đặt lại.
                                </p>
                            </form>

                            {isDemoMode ? (
                                <div className="mt-6 rounded-xl border border-border bg-card p-4">
                                    <p className="text-sm">
                                        💡 Bản demo: ở chế độ minh họa, bạn có thể vào thẳng trang mà không cần đăng nhập.
                                    </p>
                                    <div className="mt-3">
                                        <DemoRoleLink
                                            role="caregiver"
                                            href="/caregiver"
                                            className="pressable inline-flex min-h-10 items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
                                        >
                                            Vào bản demo
                                        </DemoRoleLink>
                                    </div>
                                </div>
                            ) : null}
                        </section>
                    </div>
                </section>
            </div>
        </main>
    );
}
