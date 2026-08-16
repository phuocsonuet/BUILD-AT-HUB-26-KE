/**
 * The data store.
 *
 * MongoDB when `MONGODB_CONNECTION_STRING` is set; otherwise a file-backed store
 * exposing the same slice of the driver's API (see fileDb.ts). Callers cannot
 * tell the difference — no query in the codebase changes.
 *
 * This exists because requiring a database server meant a fresh clone could not
 * run the product: the daily check-in that answers the caregiver dashboard's
 * first question needed infrastructure setup before it did anything, and two of
 * the five demo scenarios were permanently skipped.
 */

import { MongoClient, ServerApiVersion, type Db } from "mongodb";

import { dataDir, fileDb } from "./fileDb.js";

let client: MongoClient | null = null;
let db: Db | null = null;
let dbPromise: Promise<Db> | null = null;
let announced = false;

/** True when a real MongoDB connection string is configured. */
export function usingMongo(): boolean {
    return Boolean(process.env.MONGODB_CONNECTION_STRING?.trim());
}

export async function getDb(): Promise<Db> {
    if (db) return db;

    const uri = process.env.MONGODB_CONNECTION_STRING?.trim();

    if (!uri) {
        if (!announced) {
            console.log(`  Storage: local files in ${dataDir} (set MONGODB_CONNECTION_STRING to use MongoDB)`);
            announced = true;
        }
        // Structurally compatible with the subset of Db the codebase uses.
        return fileDb as unknown as Db;
    }

    dbPromise ??= (async () => {
        const nextClient = new MongoClient(uri, {
            serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
        });
        try {
            await nextClient.connect();
            await nextClient.db("admin").command({ ping: 1 });
        } catch (error) {
            await nextClient.close().catch(() => {});
            throw error;
        }
        client = nextClient;
        db = nextClient.db(process.env.MONGODB_DB_NAME ?? "xyz");
        console.log("  Storage: MongoDB");
        return db;
    })().catch((error) => {
        dbPromise = null;
        throw error;
    });
    return dbPromise;
}

export async function closeDb(): Promise<void> {
    if (client) {
        await client.close();
        client = null;
        db = null;
        dbPromise = null;
    }
}
