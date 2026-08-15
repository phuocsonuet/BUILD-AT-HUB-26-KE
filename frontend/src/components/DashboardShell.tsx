"use client";

/**
 * Caregiver chrome.
 *
 * The nav is defined once. It used to be written out twice — an inline row for
 * desktop and a separate scrolling row for mobile — which meant two copies of
 * the active-route test that had already drifted apart (only one of them had
 * press feedback) and about 116px of sticky bar on a phone.
 *
 * Now one definition takes two shapes: a bottom tab bar within thumb reach on a
 * phone, and an inline row in the header on a desktop.
 */

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { LayoutDashboard, MessageSquareText, Settings, Smartphone } from "lucide-react";

import { cn } from "@/lib/utils";
import { PRODUCT_NAME } from "@/lib/i18n";
import { elderName, type Profile } from "@/lib/api";
import DemoRoleLink from "@/components/DemoRoleLink";

/**
 * Caregiver routes only. The elder app is not one of these — see below.
 *
 * Labels are short enough for the tab bar, so there is one per item rather than
 * a long and a short form. "Nội dung nói chuyện" carried the long form, and it
 * was also what crowded the desktop bar; "Nói chuyện" reads the same and fits
 * both shapes. Never an unlabelled icon — that is a guess, and these are the
 * only three places to go.
 */
const navItems = [
    { href: "/caregiver", icon: LayoutDashboard, label: "Tổng quan" },
    { href: "/caregiver/transcript", icon: MessageSquareText, label: "Nói chuyện" },
    { href: "/caregiver/settings", icon: Settings, label: "Cài đặt" },
];

export default function DashboardShell({ children, profile }: { children: React.ReactNode; profile: Profile | null }) {
    const pathname = usePathname();

    return (
        <div className="min-h-screen bg-surface">
            <a href="#noi-dung" className="skip-link">
                Tới nội dung chính
            </a>

            <header className="chrome scroll-edge sticky top-0 z-40">
                <div className="mx-auto flex h-16 max-w-[100rem] items-center justify-between gap-4 px-5 sm:px-8">
                    <Link href="/" className="flex shrink-0 items-center gap-2.5">
                        <Image src="/images/logo-dark.png" alt="" width={30} height={30} className="rounded-lg" />
                        <span className="text-lg font-bold tracking-tight">{PRODUCT_NAME}</span>
                    </Link>

                    <Nav pathname={pathname} />

                    <div className="flex min-w-0 shrink items-center gap-3">
                        {/*
                         * Whose data this is. The caregiver knows who they are;
                         * what the screen has to answer is who it is about.
                         * Plain text, because there is no account to open — the
                         * avatar that used to sit here looked like a button and
                         * was not one.
                         */}
                        <p className="min-w-0 truncate text-sm font-medium text-foreground">{elderName(profile)}</p>

                        {/*
                         * Leaving the caregiver app for the elder's own screen.
                         * Styled as its own control rather than a fourth tab:
                         * it does not navigate within this app, and the demo
                         * depends on having both open at once.
                         */}
                        <DemoRoleLink
                            role="elder"
                            href="/elder"
                            aria-label="Mở Kề cho ông bà"
                            className="pressable flex h-10 shrink-0 items-center gap-2 rounded-full border border-border-strong bg-background px-3 text-sm font-semibold hover:bg-surface sm:px-4"
                        >
                            <Smartphone className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
                            <span className="hidden sm:inline">Mở Kề cho ông bà</span>
                        </DemoRoleLink>
                    </div>
                </div>
            </header>

            {/* Clears the tab bar plus the home indicator on the phone layout. */}
            <div id="noi-dung" className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">
                {children}
            </div>

            <Nav pathname={pathname} compact />
        </div>
    );
}

/**
 * The one nav. `compact` decides whether it is a bottom tab bar or an inline
 * header row; the items and the active-route test are the same either way.
 *
 * Both are in the tree, but the hidden one is `display: none` and so is out of
 * the accessibility tree too — the page still has a single "Chính" landmark.
 */
function Nav({ pathname, compact }: { pathname: string; compact?: boolean }) {
    return (
        <nav
            aria-label="Chính"
            className={
                compact
                    ? "chrome fixed inset-x-0 bottom-0 z-40 flex border-t border-border pb-[env(safe-area-inset-bottom)] md:hidden"
                    : "hidden items-center gap-1 md:flex"
            }
        >
            {navItems.map((item) => {
                const isActive =
                    pathname === item.href || (item.href !== "/caregiver" && pathname.startsWith(item.href));
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={cn(
                            "pressable flex items-center justify-center font-medium",
                            compact
                                ? "min-h-14 flex-1 flex-col gap-1 py-2 text-center text-xs"
                                : "h-10 gap-2 rounded-lg px-3.5 text-sm",
                            isActive
                                ? cn("text-primary", !compact && "bg-accent")
                                : cn("text-muted-foreground hover:text-foreground", !compact && "hover:bg-surface"),
                        )}
                    >
                        <item.icon
                            className={compact ? "h-5 w-5 shrink-0" : "h-4 w-4 shrink-0"}
                            strokeWidth={1.75}
                            aria-hidden
                        />
                        <span className="leading-tight">{item.label}</span>
                    </Link>
                );
            })}
        </nav>
    );
}
