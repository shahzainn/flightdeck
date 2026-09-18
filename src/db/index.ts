import * as schema from "./schema";
import { getDb, type Database } from "./client";

export { schema };
export type { Database };

/**
 * Lazily-resolved database handle.
 *
 * Every property access is proxied through to the real Drizzle instance so
 * that callers can `import { db }` at module scope without triggering driver
 * initialisation during the Next.js build.
 */
export const db = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const real = getDb();
    const value = Reflect.get(real as object, prop, receiver);
    return typeof value === "function" ? value.bind(real) : value;
  },
}) as Database;
