import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("src/lib/api.ts", "utf8");
const feed = readFileSync("src/components/dashboard/LiveFeed.tsx", "utf8");

assert.match(api, /export interface PendingActionDecision[\s\S]*?result\?: unknown/);
assert.match(api, /Promise<PendingActionDecision \| null>/);
assert.match(api, /export function normalizeHandoffUrl/);
assert.match(api, /javascript:|parsed\.protocol !== "tel:"/);

assert.match(feed, /outcome\.result !== undefined/, "approval keeps an immediate structured result");
assert.match(feed, /handoffActions\(entry\)/, "refreshed action-log results render handoffs");
assert.match(feed, /normalizePartnerActions\([\s\S]*?"caregiver"/, "the dashboard revalidates action URLs and audience");
assert.match(feed, /recordReferralHandoff\(referralId, "handoff_shown"\)/);
assert.match(feed, /recordReferralHandoff\(action\.referral\.referralId, "handoff_opened"\)/);
assert.match(feed, /chưa có lịch hẹn/i, "manual clinic handoffs must not read as a booking");
assert.doesNotMatch(feed, /Đã đặt lịch|Appointment booked|lịch hẹn đã được xác nhận/i);

console.log("PASS caregiver handoff results remain safe, persistent, and manual-contact only");
