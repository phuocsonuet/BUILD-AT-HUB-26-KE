/**
 * Demo profile — the fictional household from docs/DEMO.md.
 *
 * Everything here is invented. The profile this replaced contained a real Gmail
 * address committed to the repository; nothing in this file should ever be a
 * live contact detail, so phone numbers use the reserved 0000 range and the
 * email uses example.com.
 *
 * Run: npm run seed
 */

import "dotenv/config";

import { closeDb, getDb } from "./db.js";
import { today_vn } from "./time.js";

/**
 * The demo elder, per region.
 *
 * Northern is the default because that is where the product is demonstrated —
 * anyone speaking into the microphone at the demo will speak Northern Vietnamese,
 * and the assistant answers in a Northern voice. The Central profile is the one
 * from the original spec and is kept for a Huế deployment.
 *
 * Every detail is fictional: example.com addresses and reserved phone numbers.
 */
const ELDER_BY_REGION: Record<string, Record<string, string>> = {
    bac: {
        name: "Nguyễn Thị Lan",
        // How the assistant addresses her. The prompt and the locale strings both
        // read these rather than guessing from the name.
        address_form: "bà Lan",
        title: "bà",
        date_of_birth: "1954-04-12", // 72 in 2026
        region: "Miền Bắc (Hà Nội) — giọng Bắc",
        city: "Hà Nội",
        email: "lan.nguyen@example.com",
        phone: "+84000000001",
        address: "Phường Kim Liên, Quận Đống Đa, Hà Nội",
        allergies: "Không có",
        primary_doctor: "BS. Lê Văn Hùng — Khoa Tim mạch",
        hospital: "Bệnh viện Bạch Mai",
        pharmacy_name: "Nhà thuốc Long Châu Đống Đa",
        pharmacy_phone: "+84000000010",
        interests: "Làm vườn, nghe chèo và dân ca, nấu ăn, xem ảnh gia đình",
        notes: "Nghe rõ hơn khi nói chậm. Thích được gọi là bà Lan.",
    },
    trung: {
        name: "Nguyễn Thị Lan",
        address_form: "bà Lan",
        title: "bà",
        date_of_birth: "1954-04-12",
        region: "Miền Trung (Huế) — giọng Huế",
        city: "Huế",
        email: "lan.nguyen@example.com",
        phone: "+84000000001",
        address: "Phường Vĩnh Ninh, Thành phố Huế",
        allergies: "Không có",
        primary_doctor: "BS. Lê Văn Hùng — Khoa Tim mạch",
        hospital: "Bệnh viện Trung ương Huế",
        pharmacy_name: "Nhà thuốc Long Châu Huế",
        pharmacy_phone: "+84000000010",
        interests: "Làm vườn, nhạc truyền thống (ca Huế), nấu ăn, xem ảnh gia đình",
        notes: "Nghe rõ hơn khi nói chậm. Thích được gọi là bà Lan.",
    },
    nam: {
        name: "Nguyễn Thị Lan",
        address_form: "bà Lan",
        title: "bà",
        date_of_birth: "1954-04-12",
        region: "Miền Nam (TP. Hồ Chí Minh) — giọng Nam",
        city: "TP. Hồ Chí Minh",
        email: "lan.nguyen@example.com",
        phone: "+84000000001",
        address: "Phường 7, Quận Phú Nhuận, TP. Hồ Chí Minh",
        allergies: "Không có",
        primary_doctor: "BS. Lê Văn Hùng — Khoa Tim mạch",
        hospital: "Bệnh viện Chợ Rẫy",
        pharmacy_name: "Nhà thuốc Long Châu Phú Nhuận",
        pharmacy_phone: "+84000000010",
        interests: "Làm vườn, nghe cải lương, nấu ăn, xem ảnh gia đình",
        notes: "Nghe rõ hơn khi nói chậm. Thích được gọi là bà Lan.",
    },
};

const COLLECTIONS = [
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
];

export function seedHouseholdId(): string {
    const configured = process.env.HOUSEHOLD_ID?.trim();
    if (configured) return configured;
    if (process.env.DEMO_MODE !== "false") {
        // Explicitly demo-only. Production/non-demo seeding fails closed.
        console.warn("  HOUSEHOLD_ID unset; using demo-only household id 'demo-household'.");
        return "demo-household";
    }
    throw new Error("HOUSEHOLD_ID is required when DEMO_MODE is not enabled.");
}

export async function seed() {
    const db = await getDb();
    const householdId = seedHouseholdId();

    for (const name of COLLECTIONS) {
        const result = await db.collection(name).deleteMany({ household_id: householdId });
        if (result.deletedCount) console.log(`  cleared ${name} for ${householdId}`);
    }

    // --- The elder -----------------------------------------------------------
    //
    // Region-driven, because the accent has to match wherever the product is
    // actually being used. VOICE_REGION also selects the TTS voice, so the
    // household and the voice it speaks with always agree — an elder in Hà Nội
    // hearing a Southern voice notices immediately.
    const region = (process.env.VOICE_REGION ?? "bac").toLowerCase();
    const profile: Record<string, string> = {
        ...((ELDER_BY_REGION[region] ?? ELDER_BY_REGION.bac) as Record<string, string>),
        household_id: householdId,
    };

    await db.collection("user_profile").insertOne(profile);
    console.log(`  seeded user_profile (${region}: ${profile.address_form}, ${profile.city})`);

    // --- Medications (from the spec's demo profile) ---------------------------
    await db.collection("medications").insertMany([
        {
            household_id: householdId,
            name: "Amlodipine",
            dosage: "5mg",
            frequency: "Một lần mỗi ngày",
            time_of_day: "08:00",
            start_date: "2025-11-02",
            prescribing_doctor: "BS. Lê Văn Hùng",
            notes: "Thuốc huyết áp. Uống sau khi ăn sáng.",
        },
        {
            household_id: householdId,
            name: "Metformin",
            dosage: "500mg",
            frequency: "Hai lần mỗi ngày",
            time_of_day: "08:30, 19:00",
            start_date: "2025-06-18",
            prescribing_doctor: "BS. Lê Văn Hùng",
            notes: "Uống sau khi ăn sáng và sau khi ăn tối.",
        },
    ]);
    console.log("  seeded medications (2)");

    // --- Family --------------------------------------------------------------
    await db.collection("emergency_contacts").insertMany([
        {
            household_id: householdId,
            name: "Trần Minh Anh",
            relation: "Con gái",
            phone: "+84000000002",
            email: "minhanh.tran@example.com",
            // Deliberately a different city from her mother — the whole point of
            // the caregiver dashboard is that she is not in the room.
            location: region === "bac" ? "TP. Hồ Chí Minh" : "Hà Nội",
            is_primary: true,
            alert_preferences: {
                missed_medication: true,
                missed_checkin: true,
                fall_or_urgent_symptoms: true,
                significant_communication_change: true,
            },
        },
        {
            household_id: householdId,
            name: "Nguyễn Văn Đức",
            relation: "Con trai",
            phone: "+84000000003",
            email: "duc.nguyen@example.com",
            location: "Đà Nẵng",
            is_primary: false,
            alert_preferences: {
                missed_medication: false,
                missed_checkin: false,
                fall_or_urgent_symptoms: true,
                significant_communication_change: false,
            },
        },
    ]);
    // Emergency medical services are a market-level safety route, not a family
    // contact. The elder UI reads that number from the active market profile.
    console.log("  seeded emergency_contacts (2 family contacts)");

    // --- A completed check-in for today, so the dashboard has something real --
    await db.collection("checkins").insertOne({
        household_id: householdId,
        date: today_vn(),
        ate: true,
        tookMedication: true,
        mood: "good",
        updated_at: new Date().toISOString(),
        source: "demo",
    });
    console.log("  seeded checkins (today)");

    // A short, coherent activity feed. Each row is a different action and only
    // its final state is present, so the default dashboard never shows the same
    // request as cancelled, waiting and completed at once.
    const now = Date.now();
    await db.collection("action_log").insertMany([
        {
            household_id: householdId,
            actionId: "DEMO-CHECKIN",
            toolName: "recordCheckin",
            risk: "low",
            state: "completed",
            confirmedBy: "elder",
            demoMode: true,
            createdAt: new Date(now - 18 * 60 * 1000).toISOString(),
            resolvedAt: new Date(now - 18 * 60 * 1000).toISOString(),
        },
        {
            household_id: householdId,
            actionId: "DEMO-MEDICATION",
            toolName: "logMedicationTaken",
            risk: "medium",
            state: "completed",
            confirmedBy: "elder",
            demoMode: true,
            createdAt: new Date(now - 12 * 60 * 1000).toISOString(),
            resolvedAt: new Date(now - 11 * 60 * 1000).toISOString(),
        },
        {
            household_id: householdId,
            actionId: "DEMO-CANCELLED",
            toolName: "sendEmail",
            risk: "medium",
            state: "declined",
            confirmedBy: "elder",
            demoMode: true,
            createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
            resolvedAt: new Date(now - 4 * 60 * 1000).toISOString(),
        },
    ]);
    console.log("  seeded action_log (3 coherent events)");

    await db.collection("bill_reminders").insertMany([
        { household_id: householdId, name: "Tiền điện", amount: "320.000đ", due_day: 10, notes: `EVN ${profile.city}` },
        { household_id: householdId, name: "Tiền nước", amount: "95.000đ", due_day: 15, notes: "" },
    ]);
    console.log("  seeded bill_reminders (2)");

    const daughterCity = region === "bac" ? "TP. Hồ Chí Minh" : "Hà Nội";
    console.log(
        `\nDemo household ready: ${profile.address_form} (${profile.city}) ` +
            `— con gái Trần Minh Anh (${daughterCity}) · household=${householdId}`,
    );
    console.log(`Hospital for the ride scenario: ${profile.hospital}`);
    await closeDb();
}

seed().catch((err) => {
    console.error("Seed failed:", err.message);
    process.exit(1);
});
