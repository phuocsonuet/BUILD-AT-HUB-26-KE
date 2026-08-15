/**
 * The daily check-in — the single most important record in the product.
 *
 * The caregiver dashboard's first question is "is she okay today?", and this is
 * what answers it. Keyed by the date in VIETNAM, not UTC: a server in UTC would
 * roll over at 07:00 Vietnam time and report the morning's completed check-in
 * as belonging to yesterday.
 */

import { tool } from "ai";
import { z } from "zod";

import { getScopedDb as getDb } from "../scopedDb.js";
import { now_vn_iso, today_vn } from "../time.js";

export const recordCheckin = tool({
    description:
        "Record the elder's answers to the daily check-in: whether they have eaten, taken their " +
        "medicine, and how they feel. Call this as soon as they answer, even partially — a partial " +
        "check-in is far more useful to the family than none.",
    parameters: z.object({
        ate: z.boolean().optional().describe("Have they eaten?"),
        tookMedication: z.boolean().optional().describe("Have they taken their medicine?"),
        mood: z.enum(["good", "ok", "unwell"]).optional().describe("How they say they feel"),
        symptoms: z.string().optional().describe("Anything they reported, in their own words"),
        note: z.string().optional(),
    }),
    execute: async (answers) => {
        const date = today_vn();
        const record = { date, ...answers, updated_at: now_vn_iso() };

        try {
            const db = await getDb();
            // Upsert on the date so a follow-up answer later in the day updates
            // today's record rather than creating a second one.
            await db.collection("checkins").updateOne({ date }, { $set: record }, { upsert: true });
        } catch {
            console.error("[checkin] could not persist — the family will see no check-in today");
            return { ...record, saved: false, notice: "Could not save. Tell the elder you will try again later." };
        }

        return {
            ...record,
            saved: true,
            notice: "Recorded. Thank the elder briefly and do not re-ask what they already answered.",
        };
    },
});

export const getTodayCheckin = tool({
    description: "Check whether the elder has already done today's check-in, so you do not ask twice.",
    parameters: z.object({}),
    execute: async () => {
        try {
            const db = await getDb();
            const doc = await db.collection("checkins").findOne({ date: today_vn() });
            if (!doc) return { date: today_vn(), completed: false };
            const { _id, ...rest } = doc;
            return { ...rest, completed: true };
        } catch {
            return { date: today_vn(), completed: false, unknown: true };
        }
    },
});

export const checkinTools = { recordCheckin, getTodayCheckin };
