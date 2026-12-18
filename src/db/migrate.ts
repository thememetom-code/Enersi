import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb, createPool } from "./client";

export async function runMigrations(url: string): Promise<void> {
  const pool = createPool(url);
  try {
    await migrate(createDb(pool), {
      migrationsFolder: path.resolve(import.meta.dirname, "../../drizzle"),
      migrationsSchema: "public",
      migrationsTable: "migrations",
    });
  } finally {
    await pool.end();
  }
}
