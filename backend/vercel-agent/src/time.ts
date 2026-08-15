/**
 * Vietnam time. Use these instead of `new Date().toISOString()` anywhere a date
 * is compared against the elder's day — a server in UTC would roll over to
 * "tomorrow" at 7am Vietnam time and mark the morning medication as missed.
 */

export const TIMEZONE = process.env.DEFAULT_TIMEZONE ?? "Asia/Ho_Chi_Minh";

/** Full timestamp, for records. */
export function now_vn_iso(): string {
    return new Date().toISOString();
}

/** Today's date in Vietnam as YYYY-MM-DD — the daily check-in key. */
export function today_vn(): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE }).format(new Date());
}

/** HH:MM in Vietnam, 24-hour. */
export function time_vn(date: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: TIMEZONE,
    }).format(date);
}

/** DD/MM/YYYY in Vietnam. */
export function date_vn(date: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: TIMEZONE,
    }).format(date);
}
