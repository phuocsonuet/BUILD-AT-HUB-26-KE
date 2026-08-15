import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";

import { PRODUCT_NAME } from "@/lib/i18n";
import PublicDemoBootstrap from "@/components/PublicDemoBootstrap";
import "./globals.css";

/*
 * Be Vietnam Pro, drawn by a Vietnamese foundry, is here for a functional
 * reason rather than a stylistic one: it ships a real `vietnamese` subset with
 * properly drawn stacked diacritics. Fonts without one fall back per-glyph, so
 * a word like "khoẻ" renders in two different typefaces mid-word.
 */
const beVietnam = Be_Vietnam_Pro({
    variable: "--font-be-vietnam",
    subsets: ["vietnamese", "latin"],
    weight: ["400", "500", "600", "700"],
    display: "swap",
});

/*
 * The origin the page's own URLs are built against.
 *
 * `alternates` and `openGraph.url` are written as paths, and Next needs an
 * origin to resolve them into the absolute URLs a crawler and a share unfurl
 * require. Vercel supplies its production hostname; SITE_URL overrides it for
 * any other host; localhost is the development fallback and never ships.
 */
const siteUrl =
    process.env.SITE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3002");

/*
 * There is deliberately no `openGraph.images` here yet.
 *
 * The page has exactly one photograph and it is 1122x1402 and 1.8MB — portrait,
 * where a card wants 1200x630, and heavy enough to slow the unfurl it exists to
 * improve. A generated card via next/og would be the right answer, and it needs
 * the Be Vietnam Pro file at build time: without it the Vietnamese title renders
 * through a fallback face that draws stacked diacritics per-glyph, which is the
 * exact failure this product self-hosts a Vietnamese subset to avoid. Shipping a
 * card with broken diacritics is worse than shipping none.
 *
 * Title, description, canonical and hreflang are what a link unfurl leads with
 * in any case, and they are all set. The image is a named gap, not an oversight.
 */
export const metadata: Metadata = {
    metadataBase: new URL(siteUrl),
    title: {
        default: `${PRODUCT_NAME} — Trợ lý giọng nói giúp gia đình chăm sóc người cao tuổi`,
        template: `%s · ${PRODUCT_NAME}`,
    },
    description:
        "Ông bà chỉ cần nói; việc quan trọng luôn chờ xác nhận; người thân biết khi nào cần hỏi thăm.",
    applicationName: PRODUCT_NAME,
    openGraph: {
        type: "website",
        siteName: PRODUCT_NAME,
        locale: "vi_VN",
    },
    twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
    themeColor: [
        { media: "(prefers-color-scheme: light)", color: "#ffffff" },
        { media: "(prefers-color-scheme: dark)", color: "#0d1614" },
    ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="vi">
            <body className={`${beVietnam.variable} font-sans antialiased`}>
                <PublicDemoBootstrap enabled={process.env.PUBLIC_DEMO_MODE?.trim().toLowerCase() === "true"} />
                {children}
            </body>
        </html>
    );
}
