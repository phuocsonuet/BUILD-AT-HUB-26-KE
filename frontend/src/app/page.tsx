import type { Metadata } from "next";

import LandingPage from "@/components/LandingPage";
import { LANDING } from "@/content/landing";
import { PRODUCT_NAME } from "@/lib/i18n";

/* Vietnamese is canonical and keeps `/`. See app/en/page.tsx for why there is no
   `/vi`, and why only this surface is translated. */
export const metadata: Metadata = {
    alternates: {
        canonical: "/",
        languages: { vi: "/", en: "/en" },
    },
    openGraph: {
        type: "website",
        // Page-level openGraph replaces the layout's outright rather than merging,
        // so siteName has to be restated here or the card loses its attribution.
        siteName: PRODUCT_NAME,
        locale: "vi_VN",
        alternateLocale: ["en_US"],
        url: "/",
        title: LANDING.vi.meta.title,
        description: LANDING.vi.meta.description,
    },
};

export default function Page() {
    return <LandingPage locale="vi" />;
}
