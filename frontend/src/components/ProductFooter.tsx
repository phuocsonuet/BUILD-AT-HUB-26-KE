import { DEFAULT_MARKET } from "../../../shared/market";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/*
 * The footer both app surfaces share.
 *
 * The emergency line is here, not only on the landing page. It used to live in
 * the marketing footer alone, which put it on the one screen nobody is reading
 * at 11pm and left it off the caregiver dashboard entirely — the screen a
 * worried adult child actually opens. The elder app states it inline as well;
 * repeating it costs one line and removes the only surface that never said it.
 */
export default function ProductFooter({ className }: { className?: string }) {
    return (
        <footer
            className={cn(
                "shrink-0 space-y-0.5 py-2 text-center text-xs font-medium tracking-[0.01em] text-muted-foreground",
                className,
            )}
        >
            <p>{t("elder.help.emergency_disclaimer", { emergencyNumber: DEFAULT_MARKET.medicalEmergencyNumber })}</p>
            <p>Built with care for Build@Hub 2026</p>
        </footer>
    );
}
