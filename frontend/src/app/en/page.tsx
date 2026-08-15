import type { Metadata } from "next";

import LandingPage from "@/components/LandingPage";
import { LANDING } from "@/content/landing";
import { PRODUCT_NAME } from "@/lib/i18n";

/*
 * The English landing page.
 *
 * Only this surface is translated. `/elder` and `/caregiver` stay Vietnamese on
 * purpose: the speech models, the agent prompt and the safety gate's phrase
 * lists are Vietnamese, so an English elder app would advertise a product that
 * does not exist — the one class of claim PRODUCT.md rules out outright.
 *
 * `/` stays the Vietnamese page rather than redirecting to `/vi`. It is the URL
 * that has been shared, and a locale prefix on the canonical language of a
 * Vietnamese product is the wrong default anyway.
 */
export const metadata: Metadata = {
    title: { absolute: LANDING.en.meta.title },
    description: LANDING.en.meta.description,
    alternates: {
        canonical: "/en",
        languages: { vi: "/", en: "/en" },
    },
    openGraph: {
        type: "website",
        // Page-level openGraph replaces the layout's outright rather than merging,
        // so siteName has to be restated here or the card loses its attribution.
        siteName: PRODUCT_NAME,
        locale: "en_US",
        alternateLocale: ["vi_VN"],
        url: "/en",
        title: LANDING.en.meta.title,
        description: LANDING.en.meta.description,
    },
};

export default function EnglishLandingPage() {
    return <LandingPage locale="en" />;
}
