/**
 * Applies the generated SQL migrations to whichever database is configured.
 *
 * Works against both the embedded PGlite instance and a real PostgreSQL
 * server, so local demo and production use the exact same DDL.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { execRaw, isEmbedded } from "../src/db/client";

async function main() {
  const dir = path.join(process.cwd(), "drizzle");
  if (!fs.existsSync(dir)) {
    console.error("No drizzle/ directory. Run: npx drizzle-kit generate");
    process.exit(1);
  }

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (files.length === 0) {
    console.error("No migration files found in drizzle/.");
    process.exit(1);
  }

  console.log(
    `→ Target: ${isEmbedded() ? "embedded PGlite (./.pgdata)" : "PostgreSQL server"}`,
  );

  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), "utf8");
    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);

    for (const statement of statements) {
      try {
        await execRaw(statement);
      } catch (error) {
        const message = String(error);
        // Re-running push over an existing database is a normal operation.
        if (
          message.includes("already exists") ||
          message.includes("duplicate")
        ) {
          continue;
        }
        console.error(`\nFailed on statement from ${file}:\n${statement}\n`);
        throw error;
      }
    }
    console.log(`  applied ${file} (${statements.length} statements)`);
  }

  console.log("✓ Schema is up to date.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
