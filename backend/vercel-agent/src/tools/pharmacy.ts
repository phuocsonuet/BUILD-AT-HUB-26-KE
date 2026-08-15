/**
 * Pharmacy / refill preparation.
 *
 * Vietnamese pharmacy chains (Long Châu, Pharmacity, An Khang) have no public
 * ordering API, and buying medicine is a high-risk action regardless: it must go
 * through a caregiver, never an elder alone talking to a voice assistant.
 *
 * So `requestRefill` is medium risk — the elder may flag that a medicine is
 * running low, which is information their family needs. Actually purchasing is
 * out of scope for this product and there is deliberately no tool for it.
 */

import { tool } from "ai";
import { z } from "zod";

import { getScopedDb as getDb } from "../scopedDb.js";
import { phoneAction, type PartnerAction } from "../providers/rides.js";
import { now_vn_iso } from "../time.js";

/**
 * The elder's own pharmacy, as a tappable call button.
 *
 * Long Châu, Pharmacity and An Khang have no ordering API, and the shop the
 * elder actually uses is already on their profile — so the useful thing is not
 * an account with a chain, it is the number of the counter they know. Returns
 * an empty list when the profile has no pharmacy phone, never a dead tel: link.
 */
async function pharmacyActions(): Promise<PartnerAction[]> {
    try {
        const db = await getDb();
        const profile = await db.collection("user_profile").findOne({});
        return phoneAction("pharmacy", String(profile?.pharmacy_name ?? "Nhà thuốc"), profile?.pharmacy_phone as string | undefined);
    } catch {
        return [];
    }
}

export const requestRefill = tool({
    description:
        "Record that the elder is running low on a medicine, so their family can arrange more. " +
        "Does NOT buy anything and does not contact a pharmacy. Use when the elder says something " +
        "like 'thuốc huyết áp của tôi sắp hết'.",
    parameters: z.object({
        medicationName: z.string().describe("The medicine, in the elder's words"),
        daysRemaining: z.number().optional().describe("How many days left, if they said"),
        note: z.string().optional().describe("Anything else they mentioned"),
    }),
    execute: async ({ medicationName, daysRemaining, note }) => {
        const request = {
            medication_name: medicationName,
            days_remaining: daysRemaining ?? null,
            note: note ?? null,
            status: "awaiting_family",
            created_at: now_vn_iso(),
        };

        try {
            const db = await getDb();
            await db.collection("refill_requests").insertOne(request);
        } catch {
            // Losing the record is bad but must not stop us telling the family.
            console.error("[pharmacy] could not persist refill request");
        }

        return {
            ...request,
            purchaseIsOutOfScope: true,
            // Reaching a pharmacist is not buying. The elder may want to ask a
            // question; the no-purchase rule above is unaffected.
            actions: await pharmacyActions(),
            notice:
                "Noted for the family. Nothing has been ordered and no pharmacy has been contacted. " +
                "Tell the elder you have written it down and their family will arrange it. " +
                "Never offer to buy medicine, and never suggest a dose or a substitute.",
        };
    },
});

export const getRefillRequests = tool({
    description: "List medicines the elder has said are running low, and whether family has dealt with them.",
    parameters: z.object({}),
    execute: async () => {
        try {
            const db = await getDb();
            const requests = await db.collection("refill_requests").find().sort({ created_at: -1 }).limit(20).toArray();
            return requests.map(({ _id, ...rest }) => rest);
        } catch {
            return [];
        }
    },
});

export const pharmacyTools = { requestRefill, getRefillRequests };
