import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({ variable: "--font-be-vietnam", subsets: ["vietnamese", "latin"], weight: ["400", "500", "600", "700"], display: "swap" });
const siteUrl = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3002");

export const metadata: Metadata = {
    metadataBase: new URL(siteUrl),
    title: { default: "Kề | Bản demo kỹ thuật", template: "%s | Kề" },
    description: "Bản demo kỹ thuật của Kề, trợ lý nhiệm vụ tiếng Việt cho người cao tuổi.",
    applicationName: "Kề",
    openGraph: { type: "website", siteName: "Kề", locale: "vi_VN" },
};

export const viewport: Viewport = { themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1311" },
] };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return <html lang="vi"><body className={beVietnam.variable}>{children}</body></html>;
}
