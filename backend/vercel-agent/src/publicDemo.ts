import { createHash } from "node:crypto";
import type { Db, Document } from "mongodb";

import type { SessionClaims } from "./auth.js";
import { getDb, usingMongo } from "./db.js";
import { today_vn } from "./time.js";

export const DEMO_SESSION_SECONDS = 2 * 60 * 60;
export const DEMO_DATA_SECONDS = 24 * 60 * 60;
export const DEMO_HOUSEHOLDS_PER_IP_PER_DAY = 3;
export const DEMO_HOUSEHOLDS_GLOBAL_PER_DAY = 100;
export const DEMO_CONVERSATIONS_PER_HOUSEHOLD = 15;
export const DEMO_TTS_PER_HOUSEHOLD = 10;
export const DEMO_WRITES_PER_HOUSEHOLD = 60;

export type DemoUsageKind = "conversation" | "tts" | "write";

const DEMO_COLLECTIONS = [
    "user_profile",
    "medications",
    "medication_log",
    "emergency_contacts",
    "bill_reminders",
    "checkins",
    "refill_requests",
    "action_log",
    "pending_actions",
    "ride_lookups",
    "appointment_requests",
    "referral_events",
    "care_cases",
    "care_events",
    "tasks",
] as const;

const ELDERS = [
    { name: "Nguyễn Thị Lan", address_form: "bà Lan", title: "bà", city: "Hà Nội" },
    { name: "Trần Văn Minh", address_form: "ông Minh", title: "ông", city: "Hải Phòng" },
    { name: "Lê Thị Hương", address_form: "bà Hương", title: "bà", city: "Huế" },
    { name: "Phạm Văn Thành", address_form: "ông Thành", title: "ông", city: "Đà Nẵng" },
    { name: "Võ Thị Mai", address_form: "bà Mai", title: "bà", city: "TP. Hồ Chí Minh" },
    { name: "Đặng Văn An", address_form: "ông An", title: "ông", city: "Cần Thơ" },
] as const;

const CAREGIVERS = ["Trần Minh Anh", "Nguyễn Hoàng Nam", "Lê Thu Hà", "Phạm Quang Huy", "Võ Ngọc Linh", "Đặng Thanh Sơn"] as const;

interface StringIdDocument extends Document { _id: string }
const stringIds = (db: Db, name: string) => db.collection<StringIdDocument>(name);

export class PublicDemoError extends Error {
    constructor(readonly statusCode: number, readonly code: string, message: string) {
        super(message);
        this.name = "PublicDemoError";
    }
}

function demoClaims(claims: SessionClaims): asserts claims is SessionClaims & Required<Pick<SessionClaims, "elder_id" | "caregiver_id" | "ip_hash" | "demo_expires_at">> {
    if (claims.demo !== true || !claims.elder_id || !claims.caregiver_id || !claims.ip_hash || !claims.demo_expires_at) {
        throw new PublicDemoError(403, "not_public_demo", "A signed public-demo session is required.");
    }
    const now = Math.floor(Date.now() / 1000);
    if (claims.demo_expires_at <= now || claims.demo_expires_at > now + DEMO_DATA_SECONDS + 60) {
        throw new PublicDemoError(401, "demo_expired", "This demo has expired. Start a new one.");
    }
}

function duplicateKey(error: unknown): boolean {
    return Boolean(error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === 11000);
}

function dayKey(now = new Date()): string {
    return now.toISOString().slice(0, 10);
}

async function consumeDailyBucket(id: string, limit: number, expiresAtMs: number): Promise<boolean> {
    const db = await getDb();
    try {
        const result = await stringIds(db, "demo_quota_buckets").updateOne(
            { _id: id, count: { $lt: limit } },
            {
                $inc: { count: 1 },
                $setOnInsert: { created_at: new Date().toISOString() },
                $set: { expires_at_ms: expiresAtMs, updated_at: new Date().toISOString() },
            },
            { upsert: true },
        );
        return result.matchedCount === 1 || result.upsertedId !== null;
    } catch (error) {
        if (duplicateKey(error)) return false;
        throw error;
    }
}

async function deleteHouseholdData(householdId: string): Promise<void> {
    const db = await getDb();
    await Promise.all(DEMO_COLLECTIONS.map((name) => db.collection(name).deleteMany({ household_id: householdId })));
    await stringIds(db, "demo_households").deleteOne({ _id: householdId });
}

export async function purgeExpiredPublicDemos(nowMs = Date.now()): Promise<number> {
    const db = await getDb();
    const expired = await stringIds(db, "demo_households")
        .find({ expires_at_ms: { $lte: nowMs } })
        .limit(100)
        .toArray();
    for (const record of expired) await deleteHouseholdData(String(record._id));
    await stringIds(db, "demo_quota_buckets").deleteMany({ expires_at_ms: { $lte: nowMs } });
    return expired.length;
}

function personaFor(householdId: string) {
    const digest = createHash("sha256").update(householdId).digest();
    const elder = ELDERS[digest[0] % ELDERS.length];
    const caregiver = CAREGIVERS[digest[1] % CAREGIVERS.length];
    return { elder, caregiver };
}

async function seedPublicDemoHousehold(claims: SessionClaims & Required<Pick<SessionClaims, "elder_id" | "caregiver_id" | "demo_expires_at">>) {
    const db = await getDb();
    const { elder, caregiver } = personaFor(claims.household_id);
    const suffix = claims.household_id.slice(-8);
    const expiresAtMs = claims.demo_expires_at * 1000;
    const common = { household_id: claims.household_id, demo_mode: true, demo_expires_at_ms: expiresAtMs };

    await db.collection("user_profile").insertOne({
        ...common,
        elder_id: claims.elder_id,
        name: elder.name,
        address_form: elder.address_form,
        title: elder.title,
        date_of_birth: "1954-04-12",
        region: `${elder.city} — hồ sơ hư cấu cho bản demo`,
        city: elder.city,
        email: `elder-${suffix}@example.com`,
        phone: "+84000000001",
        address: `Địa chỉ minh họa, ${elder.city}`,
        allergies: "Không có thông tin trong bản demo",
        primary_doctor: "BS. Lê Văn Hùng — nhân vật minh họa",
        hospital: "Cơ sở y tế minh họa",
        pharmacy_name: "Nhà thuốc minh họa",
        pharmacy_phone: "+84000000010",
        interests: "Làm vườn, nghe nhạc, nấu ăn, xem ảnh gia đình",
        notes: `Hồ sơ hoàn toàn hư cấu. Thích được gọi là ${elder.address_form}.`,
    });
    await db.collection("medications").insertMany([
        { ...common, name: "Amlodipine", dosage: "5mg", frequency: "Một lần mỗi ngày", time_of_day: "08:00", prescribing_doctor: "BS. Lê Văn Hùng", notes: "Dữ liệu minh họa — không phải hướng dẫn điều trị." },
        { ...common, name: "Metformin", dosage: "500mg", frequency: "Hai lần mỗi ngày", time_of_day: "08:30, 19:00", prescribing_doctor: "BS. Lê Văn Hùng", notes: "Dữ liệu minh họa — không phải hướng dẫn điều trị." },
    ]);
    await db.collection("emergency_contacts").insertMany([
        { ...common, caregiver_id: claims.caregiver_id, name: caregiver, relation: "Người thân", phone: "+84000000002", email: `caregiver-${suffix}@example.com`, location: "Một thành phố khác", is_primary: true },
        { ...common, name: "Nguyễn Văn Đức", relation: "Người thân", phone: "+84000000003", email: `family-${suffix}@example.com`, location: "Đà Nẵng", is_primary: false },
    ]);
    await db.collection("checkins").insertOne({
        ...common,
        date: today_vn(),
        ate: true,
        tookMedication: true,
        mood: "good",
        updated_at: new Date().toISOString(),
        source: "public-demo",
    });
    await db.collection("action_log").insertOne({
        ...common,
        actionId: `DEMO-${suffix.toUpperCase()}`,
        toolName: "recordCheckin",
        risk: "low",
        state: "completed",
        confirmedBy: "elder",
        demoMode: true,
        createdAt: new Date().toISOString(),
        resolvedAt: new Date().toISOString(),
    });
    await db.collection("bill_reminders").insertMany([
        { ...common, name: "Tiền điện", amount: "320.000đ", due_day: 10, notes: "Dữ liệu minh họa" },
        { ...common, name: "Tiền nước", amount: "95.000đ", due_day: 15, notes: "Dữ liệu minh họa" },
    ]);
    return { elderName: elder.address_form, caregiverName: caregiver };
}

export async function provisionPublicDemo(claims: SessionClaims) {
    demoClaims(claims);
    if (process.env.VERCEL && !usingMongo()) {
        throw new PublicDemoError(503, "demo_storage_required", "Public demo storage is not configured.");
    }
    await purgeExpiredPublicDemos();
    const db = await getDb();
    const existing = await stringIds(db, "demo_households").findOne({ _id: claims.household_id });
    if (existing) {
        if (
            existing.elder_id !== claims.elder_id || existing.caregiver_id !== claims.caregiver_id ||
            existing.ip_hash !== claims.ip_hash || Number(existing.expires_at_ms) <= Date.now()
        ) {
            throw new PublicDemoError(403, "demo_identity_mismatch", "The demo identity does not match its household.");
        }
        if (existing.status !== "active") {
            throw new PublicDemoError(503, "demo_preparing", "The demo is still being prepared. Try again.");
        }
        return { ok: true, householdId: claims.household_id, elderName: existing.elder_name, caregiverName: existing.caregiver_name };
    }

    const tomorrowUtc = Date.parse(`${dayKey(new Date(Date.now() + 24 * 60 * 60 * 1000))}T00:10:00.000Z`);
    const ipAllowed = await consumeDailyBucket(`ip:${dayKey()}:${claims.ip_hash}`, DEMO_HOUSEHOLDS_PER_IP_PER_DAY, tomorrowUtc);
    if (!ipAllowed) throw new PublicDemoError(429, "ip_demo_limit", "This network has reached today’s demo limit.");
    const globalAllowed = await consumeDailyBucket(`global:${dayKey()}`, DEMO_HOUSEHOLDS_GLOBAL_PER_DAY, tomorrowUtc);
    if (!globalAllowed) throw new PublicDemoError(429, "global_demo_limit", "The public demo has reached today’s capacity.");

    try {
        await stringIds(db, "demo_households").insertOne({
            _id: claims.household_id,
            household_id: claims.household_id,
            elder_id: claims.elder_id,
            caregiver_id: claims.caregiver_id,
            ip_hash: claims.ip_hash,
            status: "provisioning",
            conversation_count: 0,
            tts_count: 0,
            write_count: 0,
            created_at: new Date().toISOString(),
            expires_at_ms: claims.demo_expires_at * 1000,
        });
    } catch (error) {
        if (!duplicateKey(error)) throw error;
        return provisionPublicDemo(claims);
    }

    try {
        const names = await seedPublicDemoHousehold(claims);
        await stringIds(db, "demo_households").updateOne(
            { _id: claims.household_id },
            { $set: { status: "active", elder_name: names.elderName, caregiver_name: names.caregiverName } },
        );
        return { ok: true, householdId: claims.household_id, ...names };
    } catch (error) {
        await deleteHouseholdData(claims.household_id);
        throw error;
    }
}

export async function consumePublicDemoUsage(claims: SessionClaims, kind: DemoUsageKind): Promise<void> {
    if (claims.demo !== true) return;
    demoClaims(claims);
    const config = {
        conversation: { field: "conversation_count", limit: DEMO_CONVERSATIONS_PER_HOUSEHOLD },
        tts: { field: "tts_count", limit: DEMO_TTS_PER_HOUSEHOLD },
        write: { field: "write_count", limit: DEMO_WRITES_PER_HOUSEHOLD },
    } as const;
    const { field, limit } = config[kind];
    const db = await getDb();
    const result = await stringIds(db, "demo_households").updateOne(
        { _id: claims.household_id, status: "active", expires_at_ms: { $gt: Date.now() }, [field]: { $lt: limit } },
        { $inc: { [field]: 1 }, $set: { last_used_at: new Date().toISOString() } },
    );
    if (result.matchedCount !== 1) {
        throw new PublicDemoError(429, `${kind}_limit`, `This demo has reached its ${kind} limit.`);
    }
}
