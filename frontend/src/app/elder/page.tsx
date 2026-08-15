import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import ElderApp from "@/components/elder/ElderApp";
import DemoRoleLink from "@/components/DemoRoleLink";
import ProductFooter from "@/components/ProductFooter";
import { PRODUCT_NAME } from "@/lib/i18n";

export const metadata: Metadata = { title: "Kề cho ông bà" };

/**
 * The elder app is a browser-first demo surface. It fills the available window
 * so the conversation and caregiver dashboard can sit side by side without
 * pretending the browser is a phone.
 */
export default function ElderPage() {
    return (
        <div className="flex min-h-[100dvh] flex-col bg-surface">
            <header className="chrome scroll-edge relative z-40 shrink-0">
                <div className="mx-auto flex h-16 w-full max-w-[100rem] items-center justify-between gap-4 px-5 sm:px-8">
                    <Link href="/" className="relative z-10 flex shrink-0 items-center gap-2.5 text-foreground">
                        <Image
                            src="/images/logo-dark.png"
                            alt=""
                            width={30}
                            height={30}
                            priority
                            className="rounded-lg"
                        />
                        <span className="text-lg font-bold tracking-tight">{PRODUCT_NAME}</span>
                    </Link>
                    {/* min-h-11, not min-h-10. This is a control on the elder
                        surface, whose whole premise is that a target does not
                        assume fine motor control — its own buttons floor at 64px.
                        Chrome does not need to match that, but it should not sit
                        under the 44px this product clears everywhere else. */}
                    <DemoRoleLink
                        role="caregiver"
                        href="/caregiver"
                        className="pressable flex min-h-11 items-center gap-1.5 rounded-full border border-border-strong bg-background px-4 text-sm font-semibold text-primary hover:bg-surface"
                    >
                        Mở Kề cho người thân
                        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
                    </DemoRoleLink>
                </div>
            </header>

            <main className="flex min-h-0 flex-1 px-5 pb-2 pt-4 sm:px-8 sm:pt-5">
                <div className="mx-auto h-[calc(100dvh-9rem)] min-h-[34rem] w-full max-w-[100rem] overflow-hidden rounded-[1.75rem] border border-border bg-background shadow-[0_24px_80px_color-mix(in_srgb,var(--foreground)_10%,transparent)]">
                    <ElderApp />
                </div>
            </main>

            <ProductFooter className="pb-2 pt-1" />
        </div>
    );
}
