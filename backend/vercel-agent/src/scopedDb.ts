import type { Db } from "mongodb";
import { getDb } from "./db.js";
import { requireTrustedHouseholdId } from "./requestContext.js";

function scopeFilter(filter: Record<string, unknown> = {}, householdId: string) {
    return { ...filter, household_id: householdId };
}

function scopeDocument(document: Record<string, unknown>, householdId: string) {
    return { ...document, household_id: householdId };
}

/** DB proxy that structurally scopes every tool collection operation. */
export async function getScopedDb(): Promise<Db> {
    const householdId = requireTrustedHouseholdId();
    const db = await getDb();
    return scopeDb(db, householdId);
}

export function scopeDb(db: Db, householdId: string): Db {
    if (!householdId) throw new Error("Trusted household context is required.");
    return new Proxy(db, {
        get(target, property) {
            if (property !== "collection") {
                const value = Reflect.get(target, property);
                return typeof value === "function" ? value.bind(target) : value;
            }
            return (name: string) => {
                const collection: any = target.collection(name);
                return new Proxy(collection, {
                    get(collectionTarget, operation) {
                        const fn = Reflect.get(collectionTarget, operation);
                        if (typeof fn !== "function") return fn;
                        if (["find", "findOne", "countDocuments", "deleteOne", "deleteMany", "findOneAndDelete"].includes(String(operation))) {
                            return (filter: Record<string, unknown> = {}, ...args: unknown[]) =>
                                fn.call(collectionTarget, scopeFilter(filter, householdId), ...args);
                        }
                        if (operation === "insertOne") {
                            return (document: Record<string, unknown>, ...args: unknown[]) =>
                                fn.call(collectionTarget, scopeDocument(document, householdId), ...args);
                        }
                        if (operation === "insertMany") {
                            return (documents: Record<string, unknown>[], ...args: unknown[]) =>
                                fn.call(collectionTarget, documents.map((doc) => scopeDocument(doc, householdId)), ...args);
                        }
                        if (operation === "updateOne") {
                            return (filter: Record<string, unknown>, update: any, ...args: unknown[]) => {
                                const scopedUpdate = update?.$set
                                    ? { ...update, $set: scopeDocument(update.$set, householdId) }
                                    : scopeDocument(update, householdId);
                                return fn.call(collectionTarget, scopeFilter(filter, householdId), scopedUpdate, ...args);
                            };
                        }
                        if (operation === "replaceOne") {
                            return (filter: Record<string, unknown>, replacement: Record<string, unknown>, ...args: unknown[]) =>
                                fn.call(collectionTarget, scopeFilter(filter, householdId), scopeDocument(replacement, householdId), ...args);
                        }
                        return fn.bind(collectionTarget);
                    },
                });
            };
        },
    }) as Db;
}
