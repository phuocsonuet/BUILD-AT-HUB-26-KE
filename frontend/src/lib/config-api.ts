import { AGENT as API_BASE } from "./api";

function getConnectionHint(): string {
    return `Make sure the agent API is running (e.g. \`npm run dev\` in backend/vercel-agent) and reachable at ${API_BASE}.`;
}

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
    let res: Response;
    try {
        res = await fetch(`${API_BASE}${path}`, {
            ...options,
            credentials: "include",
            headers: { "Content-Type": "application/json", ...options?.headers },
        });
    } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg === "Failed to fetch" || msg.includes("fetch")) {
            throw new Error(`Could not reach the agent API. ${getConnectionHint()}`);
        }
        throw e;
    }
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error((err as { error?: string }).error ?? "Request failed");
    }
    return res.json();
}

export interface UserProfile {
    _id?: string;
    name: string;
    email: string;
    date_of_birth: string;
    allergies: string;
    primary_doctor: string;
    pharmacy_name: string;
    pharmacy_phone: string;
    address: string;
    notes: string;
}

export interface Medication {
    _id: string;
    name: string;
    dosage: string;
    frequency: string;
    time_of_day: string;
    start_date?: string;
    prescribing_doctor?: string;
    notes?: string;
}

export interface EmergencyContact {
    _id: string;
    name: string;
    phone: string;
    email: string;
    relation: string;
    is_primary: boolean;
}

/**
 * Two shapes reach this collection, so both are described here.
 *
 * Seeded and caregiver-entered records use `amount` as an already-localised
 * string ("320.000đ") and `due_day` as a day of the month, because a Vietnamese
 * household bill recurs monthly and is quoted in đồng. The agent's
 * `addBillReminder` tool still writes the older `due_date`/`recurrence`/`paid`
 * shape with a numeric amount, so those stay optional rather than assumed.
 *
 * The previous declaration described only the tool shape and typed `amount` as a
 * number, which is why the settings screen called `.toFixed(2)` on a string and
 * threw before it could paint.
 */
export interface BillReminder {
    _id: string;
    name: string;
    amount?: string | number;
    /** Day of the month a monthly bill falls due. */
    due_day?: number;
    notes?: string;
    due_date?: string;
    recurrence?: string;
    paid?: boolean;
}

export const configApi = {
    getProfile: () => fetchApi<UserProfile | null>("/api/config/profile"),
    putProfile: (body: Partial<UserProfile>) => fetchApi<UserProfile>("/api/config/profile", { method: "PUT", body: JSON.stringify(body) }),

    getMedications: () => fetchApi<Medication[]>("/api/config/medications"),
    postMedication: (body: Partial<Medication>) => fetchApi<Medication>("/api/config/medications", { method: "POST", body: JSON.stringify(body) }),
    putMedication: (id: string, body: Partial<Medication>) => fetchApi<Medication>(`/api/config/medications/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteMedication: (id: string) => fetchApi<{ success: boolean }>(`/api/config/medications/${id}`, { method: "DELETE" }),

    getEmergencyContacts: () => fetchApi<EmergencyContact[]>("/api/config/emergency-contacts"),
    postEmergencyContact: (body: Partial<EmergencyContact>) => fetchApi<EmergencyContact>("/api/config/emergency-contacts", { method: "POST", body: JSON.stringify(body) }),
    putEmergencyContact: (id: string, body: Partial<EmergencyContact>) => fetchApi<EmergencyContact>(`/api/config/emergency-contacts/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteEmergencyContact: (id: string) => fetchApi<{ success: boolean }>(`/api/config/emergency-contacts/${id}`, { method: "DELETE" }),

    getBillReminders: () => fetchApi<BillReminder[]>("/api/config/bill-reminders"),
    postBillReminder: (body: Partial<BillReminder>) => fetchApi<BillReminder>("/api/config/bill-reminders", { method: "POST", body: JSON.stringify(body) }),
    putBillReminder: (id: string, body: Partial<BillReminder>) => fetchApi<BillReminder>(`/api/config/bill-reminders/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    deleteBillReminder: (id: string) => fetchApi<{ success: boolean }>(`/api/config/bill-reminders/${id}`, { method: "DELETE" }),
};
