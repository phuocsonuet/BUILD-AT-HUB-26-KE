import { medicationTools } from "./medication.js";
import { contactTools } from "./contacts.js";
import { billTools } from "./bills.js";
import { weatherTools } from "./weather.js";
import { appointmentTools } from "./appointments.js";
import { emailTools } from "./email.js";
import { vietnamRideTools } from "./vietnamRides.js";
import { pharmacyTools } from "./pharmacy.js";
import { checkinTools } from "./checkin.js";
import { locationTools } from "./location.js";
import { clinicSandboxTools } from "./clinicSandbox.js";
import { withSafety } from "../safety.js";

/** Every tool, before the safety gate. Not exported — nothing should use these raw. */
const rawTools = {
    // MongoDB-backed
    ...medicationTools,
    ...contactTools,
    ...billTools,
    ...checkinTools,
    ...pharmacyTools,
    ...locationTools,
    ...clinicSandboxTools,

    // External APIs
    ...weatherTools,
    ...appointmentTools,
    ...emailTools,

    // Vietnamese ride providers (estimates + app links + hotline)
    ...vietnamRideTools,
};

/**
 * The tools the model may call.
 *
 * Everything passes through withSafety, which is the single choke point where
 * risk tiers, confirmation states, and the action log are applied. This is a
 * deliberate bottleneck: a new tool added to rawTools is gated automatically,
 * and an unclassified one defaults to high risk rather than running freely.
 */
export const allTools = withSafety(rawTools);

export type AllTools = typeof allTools;

export { getRemoteTools } from "./remoteTools.js";
