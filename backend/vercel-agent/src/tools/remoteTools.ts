/**
 * When TOOLS_SERVERLESS_URL is set, the main server uses these proxy tools:
 * same schema and description, but execute() calls the serverless endpoint.
 * That way the (heavy) tool logic runs on Vercel serverless while the
 * main Express app can run on Vercel too or elsewhere.
 */
import type { AllTools } from "./index.js";
import { currentRequestContext } from "../requestContext.js";

const TOOLS_RUN_PATH = "/api/tools/run";

function makeRemoteTools(baseUrl: string, toolMap: AllTools): AllTools {
    const internalSecret = process.env.TOOLS_INTERNAL_SECRET;
    if (!internalSecret || internalSecret.length < 32) {
        throw new Error("TOOLS_INTERNAL_SECRET must be configured with at least 32 characters for remote tools.");
    }
    const url = baseUrl.replace(/\/$/, "") + TOOLS_RUN_PATH;
    const result: Record<string, { description: string; parameters: unknown; execute: (args: unknown) => Promise<unknown> }> = {};
    for (const [name, tool] of Object.entries(toolMap)) {
        const t = tool as { description: string; parameters: unknown; execute: (args: unknown) => Promise<unknown> };
        result[name] = {
            description: t.description,
            parameters: t.parameters,
            async execute(args: unknown) {
                // This metadata is service-generated from AsyncLocalStorage,
                // never copied from model-controlled tool arguments.
                const context = currentRequestContext();
                const trustedRole = context?.role ?? "system";
                const res = await fetch(url, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "X-Ke-Tool-Secret": internalSecret,
                    },
                    body: JSON.stringify({
                        tool: name,
                        args,
                        trustedContext: { role: trustedRole, household_id: context?.householdId },
                    }),
                    signal: AbortSignal.timeout(15_000),
                });
                if (!res.ok) {
                    const text = await res.text();
                    throw new Error(`Tool ${name} failed: ${res.status} - ${text}`);
                }
                const data = await res.json();
                return data.result;
            },
        };
    }
    return result as unknown as AllTools;
}

export function getRemoteTools(baseUrl: string, toolMap: AllTools): AllTools {
    return makeRemoteTools(baseUrl, toolMap);
}
