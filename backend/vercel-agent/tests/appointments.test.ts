import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { clinicContactHandoff } from "../src/providers/clinics.js";
import { appointmentTools, getAvailableSlots } from "../src/tools/appointments.js";
import { ACTION_POLICY, RISK } from "../src/safety.js";

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
    const previous = new Map(Object.keys(vars).map((key) => [key, process.env[key]]));
    for (const [key, value] of Object.entries(vars)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
    try {
        fn();
    } finally {
        for (const [key, value] of previous) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    }
}

test("appointment preparation belongs to the elder and still requires confirmation", () => {
    assert.deepEqual(Object.keys(appointmentTools), ["getEventTypes", "getAvailableSlots", "bookAppointment", "getUpcomingAppointments"]);
    assert.equal(ACTION_POLICY.bookAppointment, "ELDER_CONFIRM");
    assert.equal(RISK.bookAppointment, "medium");
});

test("availability is explicitly unavailable rather than fabricated", async () => {
    const result = await getAvailableSlots.execute({
        durationMinutes: 30,
        startDate: "2026-08-10",
        endDate: "2026-08-11",
    }) as {
        availability: string;
        availableSlots: unknown[];
        bookingIsManual: boolean;
        booked: boolean;
    };

    assert.equal(result.availability, "unavailable");
    assert.deepEqual(result.availableSlots, []);
    assert.equal(result.bookingIsManual, true);
    assert.equal(result.booked, false);
});

test("blank clinic configuration produces no dead handoff link", () => {
    withEnv({
        CLINIC_CONTACT_PROVIDER_ID: undefined,
        CLINIC_CONTACT_NAME: undefined,
        CLINIC_CONTACT_APP_URL: undefined,
        CLINIC_CONTACT_URL: undefined,
        CLINIC_CONTACT_PHONE: undefined,
    }, () => {
        const handoff = clinicContactHandoff();
        assert.equal(handoff.handoffAvailable, false);
        assert.deepEqual(handoff.actions, []);
    });
});

test("clinic handoff actions are usable configured contacts only", () => {
    withEnv({
        CLINIC_CONTACT_NAME: "Clinic contact",
        CLINIC_CONTACT_APP_URL: "https://example.com/contact",
        CLINIC_CONTACT_URL: "",
        CLINIC_CONTACT_PHONE: " 0123 456 789 ",
    }, () => {
        const handoff = clinicContactHandoff();
        assert.equal(handoff.handoffAvailable, true);
        assert.deepEqual(handoff.actions.map((action) => action.url), ["https://example.com/contact", "tel:0123 456 789"]);
        assert.ok(handoff.actions.every((action) => action.audience === "both"));
        assert.ok(handoff.actions.every((action) => action.url !== "tel:"));
    });
});

test("configured HTTP and javascript clinic handoffs are never exposed", () => {
    withEnv({
        CLINIC_CONTACT_NAME: "Unsafe clinic contact",
        CLINIC_CONTACT_APP_URL: "javascript:alert(1)",
        CLINIC_CONTACT_URL: "http://clinic.example/contact",
        CLINIC_CONTACT_PHONE: "0123 456 789",
    }, () => {
        const handoff = clinicContactHandoff();
        assert.deepEqual(handoff.actions.map((action) => action.url), ["tel:0123 456 789"]);
        assert.ok(handoff.actions.every((action) => !/^javascript:|^http:/i.test(action.url)));
    });
});

test("appointment implementation has no scheduling-service or false-booking semantics", () => {
    const source = readFileSync(new URL("../src/tools/appointments.ts", import.meta.url), "utf8");
    const cardSource = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");

    assert.doesNotMatch(source, /cal\.com|america\/los_angeles|en-us|gmail_email|cal_api_key/i);
    assert.doesNotMatch(source, /booked:\s*true|success:\s*true|appointment booked/i);
    assert.match(source, /bookingIsManual:\s*true/);
    assert.match(source, /booked:\s*false/);
    assert.match(source, /collection\("appointment_requests"\)\.insertOne/);
    assert.match(cardSource, /result\.booked === true/);
    assert.match(cardSource, /typeof result\.providerConfirmationId === "string"/);
    assert.doesNotMatch(cardSource, /title:\s*"Appointment booked"/i);
});
