import * as schema from "./schema";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/**
 * Both drivers expose an identical Drizzle query API, so callers are typed
 * against a single shape regardless of which one is active.
 */
export type Database = NodePgDatabase<typeof schema>;

declare global {
  // eslint-disable-next-line no-var
  var __flightdeck_db: Database | undefined;
  // eslint-disable-next-line no-var
  var __flightdeck_pglite: unknown | undefined;
}

const PGDATA_DIR = process.env.PGLITE_DATA_DIR ?? "./.pgdata";

function connectionString(): string | null {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;

  // node-postgres currently treats `sslmode=require` as certificate
  // verification. Supabase's transaction pooler can present a certificate
  // chain that is not available in serverless build images, so explicitly use
  // the driver's encrypted, non-verifying mode for that connection-string
  // spelling. This retains TLS in transit without making deployments depend on
  // a platform-specific CA bundle.
  return url.replace(/([?&])sslmode=require(?=&|$)/i, "$1sslmode=no-verify");
}

/** True when running against the embedded WASM PostgreSQL. */
export function isEmbedded(): boolean {
  return connectionString() === null;
}

function create(): Database {
  const url = connectionString();

  if (url) {
    // Real PostgreSQL server (production / Vercel).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { drizzle } = require("drizzle-orm/node-postgres");

    const pool = new Pool({
      connectionString: url,
      ssl: url.includes("sslmode=no-verify")
        ? { rejectUnauthorized: false }
        : undefined,
      max: 10,
    });
    return drizzle(pool, { schema}) as Database;
  }

  // Embedded PostgreSQL (PGlite). Persisted to disk so data survives restarts.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PGlite } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { drizzle } = require("drizzle-orm/pglite");

  const client =
    (globalThis.__flightdeck_pglite as InstanceType<typeof PGlite>) ??
    new PGlite(PGDATA_DIR);
  globalThis.__flightdeck_pglite = client;

  return drizzle(client, { schema}) as unknown as Database;
}

/**
 * Returns the process-wide Drizzle instance, creating it on first use.
 * Cached on `globalThis` so Next.js dev-server hot reloads don't open a new
 * PGlite instance (which would lock the data directory) on every edit.
 */
export function getDb(): Database {
  if (!globalThis.__flightdeck_db) {
    globalThis.__flightdeck_db = create();
  }
  return globalThis.__flightdeck_db;
}

/** Raw driver access, for DDL and maintenance scripts. */
export async function execRaw(sql: string): Promise<void> {
  const url = connectionString();
  if (url) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pool } = require("pg") as typeof import("pg");
    const pool = new Pool({
      connectionString: url,
      ssl: url.includes("sslmode=no-verify")
        ? { rejectUnauthorized: false }
        : undefined,
    });
    await pool.query(sql);
    await pool.end();
    return;
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PGlite } = require("@electric-sql/pglite") as typeof import("@electric-sql/pglite");
  const client =
    (globalThis.__flightdeck_pglite as InstanceType<typeof PGlite>) ??
    new PGlite(PGDATA_DIR);
  globalThis.__flightdeck_pglite = client;
  await client.exec(sql);
}
