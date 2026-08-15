import Link from "next/link";
import { cookies } from "next/headers";

import { fetchCaseTimeline, fetchCases, type CareCaseTimeline } from "@/lib/api";
import { CaseList } from "@/components/dashboard/CaseTimeline";
import ProductFooter from "@/components/ProductFooter";

export const dynamic = "force-dynamic";

/** Enough to show what Kề has been doing without becoming a wall to scroll. */
const MAX_CASES = 5;

export default async function CasesPage() {
    const request = { cookie: (await cookies()).toString() };
    const cases = (await fetchCases(request)).slice(0, MAX_CASES);

    // Each case's full trail, fetched together. A caregiver opening this page
    // wants to read what happened, not click through to find out.
    const timelines = (await Promise.all(
        cases.map((record) => fetchCaseTimeline(record.case_id, request)),
    )).filter((timeline): timeline is CareCaseTimeline => timeline !== null);

    return (
        <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
            <Link href="/caregiver" className="text-sm text-muted-foreground underline underline-offset-4">
                ← Tổng quan
            </Link>
            <div className="mt-4">
                <CaseList timelines={timelines} />
            </div>
            <ProductFooter />
        </main>
    );
}
