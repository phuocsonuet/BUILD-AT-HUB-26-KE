import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync("src/lib/api.ts", "utf8");
const conversation = readFileSync("src/components/elder/Conversation.tsx", "utf8");

const partnerActionStart = api.indexOf("export interface PartnerAction");
const partnerActionEnd = api.indexOf("export type ActionState", partnerActionStart);
const partnerAction = api.slice(partnerActionStart, partnerActionEnd);
assert.match(partnerAction, /referral\?: \{[\s\S]*?referralId: string;[\s\S]*?category: "ride"/);

const telemetryStart = api.indexOf("export async function recordReferralHandoff");
const telemetryEnd = api.indexOf("export const fetchReferralSummary", telemetryStart);
const telemetry = api.slice(telemetryStart, telemetryEnd);
assert.match(telemetry, /\/api\/referrals\/\$\{encodeURIComponent\(referralId\)\}\/events/);
assert.match(telemetry, /credentials: "include"/);
assert.match(telemetry, /keepalive: true/);
assert.match(telemetry, /body: JSON\.stringify\(\{ status \}\)/);
assert.doesNotMatch(telemetry, /action\.url|url:\s*action|raw.*url/i, "handoff analytics must not send a partner URL");

assert.match(conversation, /recordReferralHandoff\(referralId, "handoff_shown"\)/);
assert.match(conversation, /recordReferralHandoff\(action\.referral\.referralId, "handoff_opened"\)/);
assert.match(conversation, /if \(action\.referral\?\.referralId\)/, "generic buttons only track when server opted into a referral");

console.log("PASS referral handoff remains optional, privacy-minimal, and non-blocking");
