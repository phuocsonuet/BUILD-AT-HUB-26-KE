/**
 * A file-backed store exposing the small slice of the MongoDB driver this
 * project actually uses.
 *
 * Why: MongoDB was inherited, not chosen. For one household writing a handful of
 * records a day, requiring a database server meant the demo could not run
 * out of the box — two of the five scenarios were permanently skipped, and the
 * check-in that answers the dashboard's first question needed infrastructure
 * setup before it would work at all.
 *
 * The surface used across all 22 tools is uniform and small: findOne, find with
 * sort/limit, insertOne, insertMany, updateOne with $set, replaceOne with upsert,
 * deleteOne, deleteMany, findOneAndDelete, listCollections, drop, and a ping.
 * Implementing exactly that means **zero call sites change** — set
 * MONGODB_CONNECTION_STRING and the real driver is used instead.
 *
 * ponytail: JSON files with a serialised write queue, not SQLite. Node 24 does
 * ship node:sqlite, but using it would mean rewriting every query from Mongo
 * idioms to SQL across eight files. This is the smaller diff for the same
 * outcome. Move to SQLite (or back to Mongo) when there is a second household —
 * only this file changes.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const DATA_DIR = process.env.XYZ_AGENT_DATA_DIR ?? join(process.cwd(), "data");

export type Doc = Record<string, any>;
type Filter = Record<string, any>;

/* ------------------------------------------------------------------ */
/*  Disk                                                               */
/* ------------------------------------------------------------------ */

function pathFor(name: string): string {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    // Collection names come from our own code, never user input, but keep the
    // filename sanitised anyway.
    return join(DATA_DIR, `${name.replace(/[^a-z0-9_-]/gi, "_")}.json`);
}

function readAll(name: string): Doc[] {
    const file = pathFor(name);
    if (!existsSync(file)) return [];
    try {
        const parsed = JSON.parse(readFileSync(file, "utf8"));
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        // A corrupt file must not take the service down.
        console.error(`[fileDb] ${name}.json is unreadable; treating as empty`);
        return [];
    }
}

function writeAll(name: string, docs: Doc[]): void {
    const file = pathFor(name);
    // Write-then-rename so a crash mid-write cannot leave a truncated file.
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(docs, null, 2), "utf8");
    renameSync(tmp, file);
}

/**
 * Serialise read-modify-write per collection.
 *
 * Node is single-threaded but `await` inside a mutation would interleave two
 * callers and lose a write. Chaining on a promise per collection prevents that.
 */
const queues = new Map<string, Promise<unknown>>();

function serialise<T>(name: string, task: () => T): Promise<T> {
    const previous = queues.get(name) ?? Promise.resolve();
    const next = previous.then(task, task);
    // Keep the chain alive but don't leak rejections into the next caller.
    queues.set(
        name,
        next.catch(() => {}),
    );
    return next;
}

/* ------------------------------------------------------------------ */
/*  Query matching                                                     */
/* ------------------------------------------------------------------ */

/** Supports equality plus the operators actually used: $gt, $gte, $lt, $lte, $ne, $in. */
function matches(doc: Doc, filter: Filter): boolean {
    return Object.entries(filter ?? {}).every(([key, condition]) => {
        const value = doc[key];

        if (condition && typeof condition === "object" && !Array.isArray(condition) && !(condition instanceof Date)) {
            return Object.entries(condition).every(([op, operand]) => {
                switch (op) {
                    case "$gt":
                        return compare(value, operand) > 0;
                    case "$gte":
                        return compare(value, operand) >= 0;
                    case "$lt":
                        return compare(value, operand) < 0;
                    case "$lte":
                        return compare(value, operand) <= 0;
                    case "$ne":
                        return !equal(value, operand);
                    case "$in":
                        return Array.isArray(operand) && operand.some((item) => equal(value, item));
                    case "$exists":
                        return (value !== undefined) === Boolean(operand);
                    default:
                        // Unknown operator: fail the match rather than silently
                        // matching everything, which would be the dangerous default.
                        console.error(`[fileDb] unsupported operator ${op}`);
                        return false;
                }
            });
        }

        return equal(value, condition);
    });
}

function equal(a: unknown, b: unknown): boolean {
    if (a instanceof Date || b instanceof Date) return compare(a, b) === 0;
    return a === b || String(a) === String(b);
}

/** Ordering that works for the mixed strings, numbers and Dates in these records. */
function compare(a: unknown, b: unknown): number {
    const toValue = (x: unknown): number | string => {
        if (x instanceof Date) return x.getTime();
        if (typeof x === "number") return x;
        if (typeof x === "string") {
            // ISO date strings sort correctly as strings, so leave them alone.
            return x;
        }
        return String(x ?? "");
    };

    const left = toValue(a);
    const right = toValue(b);

    if (typeof left === "number" && typeof right === "number") return left - right;
    return String(left).localeCompare(String(right));
}

function sortDocs(docs: Doc[], spec: Record<string, 1 | -1>): Doc[] {
    const entries = Object.entries(spec ?? {});
    if (!entries.length) return docs;

    return [...docs].sort((a, b) => {
        for (const [key, direction] of entries) {
            const result = compare(a[key], b[key]);
            if (result !== 0) return direction === -1 ? -result : result;
        }
        return 0;
    });
}

/** Apply the Mongo update operators used by the application. */
function applyUpdate(doc: Doc, update: Doc, isInsert = false): Doc {
    if (update.$set || update.$unset || update.$inc || update.$setOnInsert) {
        const next = { ...doc, ...(isInsert ? update.$setOnInsert ?? {} : {}), ...(update.$set ?? {}) };
        for (const [key, amount] of Object.entries(update.$inc ?? {})) {
            next[key] = Number(next[key] ?? 0) + Number(amount);
        }
        for (const key of Object.keys(update.$unset ?? {})) delete next[key];
        return next;
    }
    // A bare document replaces everything but the id, matching Mongo.
    return { _id: doc._id, ...update };
}

function duplicateKey(id: unknown): Error & { code: number } {
    const error = new Error(`Duplicate _id: ${String(id)}`) as Error & { code: number };
    error.code = 11000;
    return error;
}

/* ------------------------------------------------------------------ */
/*  Collection                                                         */
/* ------------------------------------------------------------------ */

class FileCursor {
    constructor(
        private docs: Doc[],
        private sortSpec: Record<string, 1 | -1> = {},
        private limitCount: number | null = null,
    ) {}

    sort(spec: Record<string, 1 | -1>): FileCursor {
        return new FileCursor(this.docs, spec, this.limitCount);
    }

    limit(count: number): FileCursor {
        return new FileCursor(this.docs, this.sortSpec, count);
    }

    async toArray(): Promise<Doc[]> {
        const sorted = sortDocs(this.docs, this.sortSpec);
        return this.limitCount === null ? sorted : sorted.slice(0, this.limitCount);
    }
}

class FileCollection {
    constructor(private name: string) {}

    async findOne(filter: Filter = {}): Promise<Doc | null> {
        return readAll(this.name).find((doc) => matches(doc, filter)) ?? null;
    }

    find(filter: Filter = {}): FileCursor {
        return new FileCursor(readAll(this.name).filter((doc) => matches(doc, filter)));
    }

    async countDocuments(filter: Filter = {}): Promise<number> {
        return readAll(this.name).filter((doc) => matches(doc, filter)).length;
    }

    async insertOne(doc: Doc): Promise<{ insertedId: string; acknowledged: true }> {
        return serialise(this.name, () => {
            const withId = { _id: doc._id ?? randomUUID(), ...doc };
            const existing = readAll(this.name);
            if (existing.some((item) => equal(item._id, withId._id))) throw duplicateKey(withId._id);
            writeAll(this.name, [...existing, withId]);
            return { insertedId: withId._id as string, acknowledged: true as const };
        });
    }

    async insertMany(docs: Doc[]): Promise<{ insertedCount: number; acknowledged: true }> {
        return serialise(this.name, () => {
            const withIds = docs.map((doc) => ({ _id: doc._id ?? randomUUID(), ...doc }));
            const existing = readAll(this.name);
            const ids = new Set(existing.map((item) => String(item._id)));
            for (const doc of withIds) {
                if (ids.has(String(doc._id))) throw duplicateKey(doc._id);
                ids.add(String(doc._id));
            }
            writeAll(this.name, [...existing, ...withIds]);
            return { insertedCount: withIds.length, acknowledged: true as const };
        });
    }

    async updateOne(
        filter: Filter,
        update: Doc,
        options: { upsert?: boolean } = {},
    ): Promise<{ matchedCount: number; modifiedCount: number; upsertedId: string | null }> {
        return serialise(this.name, () => {
            const docs = readAll(this.name);
            const index = docs.findIndex((doc) => matches(doc, filter));

            if (index === -1) {
                if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedId: null };
                // Upsert seeds the new document from the filter's equality terms,
                // as Mongo does — that is what makes `{date}` upserts work.
                const seed: Doc = { _id: randomUUID() };
                for (const [key, value] of Object.entries(filter)) {
                    if (typeof value !== "object" || value === null) seed[key] = value;
                }
                if (docs.some((doc) => equal(doc._id, seed._id))) throw duplicateKey(seed._id);
                const created = applyUpdate(seed, update, true);
                writeAll(this.name, [...docs, created]);
                return { matchedCount: 0, modifiedCount: 0, upsertedId: created._id as string };
            }

            docs[index] = applyUpdate(docs[index], update);
            writeAll(this.name, docs);
            return { matchedCount: 1, modifiedCount: 1, upsertedId: null };
        });
    }

    async replaceOne(
        filter: Filter,
        replacement: Doc,
        options: { upsert?: boolean } = {},
    ): Promise<{ matchedCount: number; modifiedCount: number }> {
        return serialise(this.name, () => {
            const docs = readAll(this.name);
            const index = docs.findIndex((doc) => matches(doc, filter));

            if (index === -1) {
                if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 };
                writeAll(this.name, [...docs, { _id: randomUUID(), ...replacement }]);
                return { matchedCount: 0, modifiedCount: 1 };
            }

            docs[index] = { _id: docs[index]._id, ...replacement };
            writeAll(this.name, docs);
            return { matchedCount: 1, modifiedCount: 1 };
        });
    }

    async deleteOne(filter: Filter): Promise<{ deletedCount: number }> {
        return serialise(this.name, () => {
            const docs = readAll(this.name);
            const index = docs.findIndex((doc) => matches(doc, filter));
            if (index === -1) return { deletedCount: 0 };
            docs.splice(index, 1);
            writeAll(this.name, docs);
            return { deletedCount: 1 };
        });
    }

    async deleteMany(filter: Filter): Promise<{ deletedCount: number }> {
        return serialise(this.name, () => {
            const docs = readAll(this.name);
            const kept = docs.filter((doc) => !matches(doc, filter));
            writeAll(this.name, kept);
            return { deletedCount: docs.length - kept.length };
        });
    }

    /** Returns the removed document, matching the driver's findOneAndDelete. */
    async findOneAndDelete(filter: Filter): Promise<Doc | null> {
        return serialise(this.name, () => {
            const docs = readAll(this.name);
            const index = docs.findIndex((doc) => matches(doc, filter));
            if (index === -1) return null;
            const [removed] = docs.splice(index, 1);
            writeAll(this.name, docs);
            return removed;
        });
    }

    async drop(): Promise<boolean> {
        return serialise(this.name, () => {
            writeAll(this.name, []);
            return true;
        });
    }
}

/* ------------------------------------------------------------------ */
/*  Db                                                                 */
/* ------------------------------------------------------------------ */

class FileDb {
    collection(name: string): FileCollection {
        return new FileCollection(name);
    }

    /** Health checks call `db.command({ ping: 1 })`. Files are always reachable. */
    async command(_: Doc): Promise<{ ok: 1 }> {
        pathFor("_ping");
        return { ok: 1 };
    }

    listCollections(filter: { name?: string } = {}) {
        return {
            async toArray() {
                if (!filter.name) return [];
                return existsSync(pathFor(filter.name)) ? [{ name: filter.name }] : [];
            },
        };
    }
}

export const fileDb = new FileDb();
export const dataDir = DATA_DIR;
