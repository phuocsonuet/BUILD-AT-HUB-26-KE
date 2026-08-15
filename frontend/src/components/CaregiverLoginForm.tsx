"use client";

import { useState, type FormEvent } from "react";

import { loginCaregiver } from "@/lib/api";

export default function CaregiverLoginForm() {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const next = "/caregiver";

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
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
        <main className="mx-auto flex min-h-[100dvh] max-w-xl items-center px-4 py-8 sm:px-6">
            <section aria-labelledby="caregiver-login-title" className="w-full rounded-[1.75rem] border border-border bg-background p-6 shadow-sm sm:p-8">
                <p className="text-sm font-semibold text-primary">Kề cho người thân</p>
                <h1 id="caregiver-login-title" className="mt-2 text-3xl font-bold tracking-tight">
                    Đăng nhập để xem thông tin gia đình
                </h1>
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
                            onChange={(event) => setEmail(event.target.value)}
                            className="min-h-12 w-full rounded-xl border border-input bg-background px-4 text-foreground"
                        />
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
                            onChange={(event) => setPassword(event.target.value)}
                            className="min-h-12 w-full rounded-xl border border-input bg-background px-4 text-foreground"
                        />
                    </div>
                    {error ? <p role="alert" className="text-sm font-medium text-urgent">{error}</p> : null}
                    <button
                        type="submit"
                        disabled={busy}
                        className="pressable flex min-h-12 w-full items-center justify-center rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-60"
                    >
                        {busy ? "Đang đăng nhập" : "Đăng nhập"}
                    </button>
                </form>
            </section>
        </main>
    );
}
