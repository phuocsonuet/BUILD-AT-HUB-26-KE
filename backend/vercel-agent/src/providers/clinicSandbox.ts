import { createHash } from "node:crypto";
import { chromium, type Browser, type Page } from "playwright-core";
import { z } from "zod";

import type { ExternalActionProvider, ExternalActionResult } from "../externalActions.js";

const requestSchema = z.object({
    appointmentDate: z.string().trim().min(1).max(40),
    appointmentTime: z.string().trim().min(1).max(40),
    destination: z.string().trim().min(1).max(240),
    mode: z.enum(["automated", "handoff"]).default("automated"),
    outcome: z.enum(["waiting", "completed", "failed"]).default("waiting"),
}).strict();

export type ClinicSandboxRequest = z.input<typeof requestSchema>;
type Prepared = Extract<ExternalActionResult, { state: "prepared" }>;
type Execution = Extract<ExternalActionResult, { state: "handed_off" | "waiting_external" }>;
type Observation = Exclude<ExternalActionResult, { state: "prepared" }>;

const BROWSER_TIMEOUT_MS = 2_500;
const OBSERVE_TIMEOUT_MS = 500;
const MAX_ATTEMPTS = 2;
const observations = new Map<string, Observation>();

function reference(value: unknown): string {
    return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12).toUpperCase();
}

function preparedData(action: Prepared) {
    return requestSchema.extend({
        requestId: z.string().length(12),
        sandbox: z.literal(true),
    }).parse(action.data);
}

function sandboxUrl(): string {
    const url = new URL(
        process.env.DEMO_CLINIC_SANDBOX_URL
            ?? new URL("../../sandbox/demo-clinic.html", import.meta.url).href,
    );
    if (url.protocol === "file:") return url.href;
    if ((url.protocol === "http:" || url.protocol === "https:") && ["127.0.0.1", "localhost"].includes(url.hostname)) {
        return url.href;
    }
    throw new Error("Demo clinic automation accepts only a local sandbox URL.");
}

async function openAndSubmit(request: ReturnType<typeof preparedData>): Promise<{ browser: Browser; page: Page }> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
        let browser: Browser | undefined;
        try {
            browser = await chromium.launch({
                headless: true,
                ...(process.env.DEMO_BROWSER_EXECUTABLE
                    ? { executablePath: process.env.DEMO_BROWSER_EXECUTABLE }
                    : { channel: process.env.DEMO_BROWSER_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chrome") }),
            });
            const page = await browser.newPage();
            page.setDefaultTimeout(BROWSER_TIMEOUT_MS);
            await page.goto(sandboxUrl(), { waitUntil: "domcontentloaded", timeout: BROWSER_TIMEOUT_MS });
            await page.locator('[data-appointment-id="DEMO-APPT-001"]').waitFor();
            await page.locator('[name="appointmentDate"]').fill(request.appointmentDate);
            await page.locator('[name="appointmentTime"]').fill(request.appointmentTime);
            await page.locator('[name="destination"]').fill(request.destination);
            await page.locator('[name="outcome"]').evaluate((element, outcome) => {
                (element as HTMLInputElement).value = String(outcome);
            }, request.outcome);
            await page.locator('button[type="submit"]').click();
            await page.locator('#result[data-status="waiting_external"]').waitFor();
            return { browser, page };
        } catch (error) {
            lastError = error;
            await browser?.close().catch(() => undefined);
        }
    }
    throw lastError;
}

async function structuredObservation(request: ReturnType<typeof preparedData>, session: { browser: Browser; page: Page }): Promise<Observation> {
    try {
        await session.page.locator('#result[data-status="completed"], #result[data-status="failed"]').waitFor({ timeout: OBSERVE_TIMEOUT_MS });
        const result = session.page.locator("#result");
        const status = await result.getAttribute("data-status");
        if (status === "failed") {
            return { state: "failed", provider: "clinic-sandbox", error: "Sandbox clinic rejected the request." };
        }
        const confirmation = await result.getAttribute("data-confirmation");
        if (!confirmation) return { state: "failed", provider: "clinic-sandbox", error: "Sandbox confirmation was malformed." };
        return {
            state: "completed",
            provider: "clinic-sandbox",
            evidence: {
                providerConfirmationId: confirmation,
                appointmentId: await session.page.locator('[name="appointmentId"]').inputValue(),
                appointmentDate: await session.page.locator('[name="appointmentDate"]').inputValue(),
                appointmentTime: await session.page.locator('[name="appointmentTime"]').inputValue(),
                destination: await session.page.locator('[name="destination"]').inputValue(),
                source: "sandbox_browser",
                sandbox: true,
            },
        };
    } catch {
        return { state: "waiting_external", provider: "clinic-sandbox", data: { ...request, sandbox: true } };
    } finally {
        await session.browser.close().catch(() => undefined);
    }
}

/** Deterministic browser demo. It accepts only a local sandbox and never creates a real booking. */
export const clinicSandboxProvider: ExternalActionProvider<ClinicSandboxRequest> = {
    id: "clinic-sandbox",

    async prepare(input) {
        const request = requestSchema.parse(input);
        return {
            state: "prepared",
            provider: this.id,
            data: { ...request, requestId: reference(request), sandbox: true },
        };
    },

    async execute(action) {
        const request = preparedData(action);
        if (request.mode === "handoff") {
            return {
                state: "handed_off",
                provider: this.id,
                data: {
                    ...request,
                    sandbox: true,
                    actions: [{
                        provider: this.id,
                        name: "Mở dịch vụ phòng khám mô phỏng",
                        kind: "open_app",
                        url: `https://sandbox.ke.local/clinic/${request.requestId}`,
                        audience: "elder",
                    }],
                },
            };
        }
        try {
            const session = await openAndSubmit(request);
            observations.set(request.requestId, await structuredObservation(request, session));
        } catch {
            return { state: "failed", provider: this.id, error: "Sandbox browser automation failed safely." };
        }
        return { state: "waiting_external", provider: this.id, data: { ...request, sandbox: true } };
    },

    async observe(execution: Execution) {
        if (execution.state === "handed_off") return execution;
        const request = preparedData({ state: "prepared", provider: this.id, data: execution.data });
        const cached = observations.get(request.requestId);
        if (cached) return cached;
        return { state: "failed", provider: this.id, error: "Sandbox browser observation is unavailable." };
    },
};
