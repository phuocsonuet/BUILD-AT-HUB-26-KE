import { tool } from "ai";
import { z } from "zod";

import { externalActionAdapter } from "../externalActions.js";
import { clinicSandboxProvider } from "../providers/clinicSandbox.js";

const inputSchema = z.object({
    taskId: z.string().uuid(),
    appointmentDate: z.string().trim().min(1).max(40),
    appointmentTime: z.string().trim().min(1).max(40),
    destination: z.string().trim().min(1).max(240),
}).strict();

export const clinicSandboxAdapter = externalActionAdapter(clinicSandboxProvider);

const clinicSandboxRequestTool = tool({
    description: "Prepare an appointment request for the fictional clinic sandbox. It never contacts a real hospital.",
    parameters: inputSchema,
    execute: async (input) => clinicSandboxAdapter.prepare(input.taskId, {
        appointmentDate: input.appointmentDate,
        appointmentTime: input.appointmentTime,
        destination: input.destination,
        mode: "automated",
        outcome: "completed",
    }).then(({ result }) => result),
});

export const submitClinicSandboxRequest = Object.assign({}, clinicSandboxRequestTool, {
    summarize: async (input: z.infer<typeof inputSchema>) => ({
        provider: "clinic-sandbox",
        sandbox: true,
        appointmentDate: input.appointmentDate,
        appointmentTime: input.appointmentTime,
        destination: input.destination,
    }),
});

export const clinicSandboxTools = { submitClinicSandboxRequest };
