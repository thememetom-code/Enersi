import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

// Exact decimals stay strings in JS: numeric (1700) is never turned into a float.
pg.types.setTypeParser(1700, (v) => v);
// Plain business dates (1082) stay "YYYY-MM-DD" strings, never shifted by time zones.
pg.types.setTypeParser(1082, (v) => v);

const globalForDb = globalThis as unknown as { enersiPool?: pg.Pool };

export function createPool(url = process.env.DATABASE_URL): pg.Pool {
  if (!url) throw new Error("DATABASE_URL is not set");
  return new pg.Pool({ connectionString: url, max: 10 });
}

export function getPool(): pg.Pool {
  globalForDb.enersiPool ??= createPool();
  return globalForDb.enersiPool;
}

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

let defaultDb: Db | undefined;
export function getDb(): Db {
  defaultDb ??= createDb(getPool());
  return defaultDb;
}

export type Actor = { userId: string; source?: "app" } | { userId?: null; source: "import" | "system" | "migration" };

/**
 * Run writes as a known person (or process), in one transaction.
 * The change-history triggers read app.user_id / app.source; a change from the app without a user is refused.
 */
export async function withActor<T>(db: Db, actor: Actor, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    const source = actor.source ?? "app";
    await tx.execute(sql`select set_config('app.source', ${source}, true), set_config('app.user_id', ${actor.userId ?? ""}, true)`);
    return fn(tx);
  });
}
