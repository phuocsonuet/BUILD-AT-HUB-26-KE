import { tool } from "ai";
import { z } from "zod";
import { clinicContactHandoff } from "../providers/clinics.js";
import { getScopedDb as getDb } from "../scopedDb.js";

const MANUAL_CONTACT_NOTICE = "Appointment availability is not connected. A family caregiver must contact the clinic directly.";

function unavailableAppointmentResult() {
    const handoff = clinicContactHandoff();
    return {
        availability: "unavailable" as const,
        availableSlots: [],
        bookingIsManual: true,
        booked: false,
        ...handoff,
        message: handoff.handoffAvailable
            ? MANUAL_CONTACT_NOTICE
            : "No clinic contact route is configured. No appointment has been arranged.",
    };
}

/**
 * Tool names stay stable because benchmarks and saved conversations reference
 * them. There is no availability adapter in this deployment, so these tools
 * return only the explicit manual-contact state — never generated time slots.
 */
export const getEventTypes = tool({
    description: "Check whether appointment availability is connected. It is unavailable unless a verified clinic adapter is installed.",
    parameters: z.object({}),
    execute: async () => ({ eventTypes: [], ...unavailableAppointmentResult() }),
});

export const getAvailableSlots = tool({
    description: "Check clinic availability only when a verified clinic adapter provides it. Otherwise return a manual-contact handoff.",
    parameters: z.object({
        durationMinutes: z.number().describe("Requested appointment length in minutes"),
        startDate: z.string().describe("Start date in YYYY-MM-DD format"),
        endDate: z.string().describe("End date in YYYY-MM-DD format"),
    }),
    execute: async ({ durationMinutes, startDate, endDate }) => ({
        durationMinutes,
        startDate,
        endDate,
        ...unavailableAppointmentResult(),
    }),
});

export const bookAppointment = tool({
    description: "Prepare a clinic-contact request. This is high risk and requires a family caregiver to confirm; it never books an appointment.",
    parameters: z.object({
        durationMinutes: z.number().describe("Requested appointment length in minutes"),
        startTimeUtc: z.string().describe("Requested time, if the family has already agreed one with the clinic"),
        notes: z.string().optional().describe("Optional reason to pass to the family caregiver"),
    }),
    execute: async ({ durationMinutes, startTimeUtc, notes }) => {
        // This raw execute path is reached only after `withSafety` has received
        // caregiver confirmation for the high-risk tool. Record a request, not
        // a booking, and leave the real contact step to the family.
        const handoff = clinicContactHandoff();
        const db = await getDb();
        const createdAt = new Date().toISOString();
        const record = await db.collection("appointment_requests").insertOne({
            durationMinutes,
            requestedStartTimeUtc: startTimeUtc,
            notes: notes ?? null,
            status: handoff.handoffAvailable ? "manual_contact_required" : "clinic_contact_unavailable",
            bookingIsManual: true,
            booked: false,
            createdAt,
        });

        return {
            appointmentRequestId: String(record.insertedId),
            bookingIsManual: true,
            booked: false,
            ...handoff,
            message: handoff.handoffAvailable
                ? "Appointment request recorded. A family caregiver must contact the clinic directly; no appointment has been arranged."
                : "Appointment request recorded, but no clinic contact route is configured. No appointment has been arranged.",
        };
    },
});

export const getUpcomingAppointments = tool({
    description: "Check for appointment records. This deployment does not have a verified clinic scheduling adapter.",
    parameters: z.object({}),
    execute: async () => ({ appointments: [], ...unavailableAppointmentResult() }),
});

export const appointmentTools = {
    getEventTypes,
    getAvailableSlots,
    bookAppointment,
    getUpcomingAppointments,
};
