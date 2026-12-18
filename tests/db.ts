import { createDb, createPool, type Db } from "@/db/client";
import pg from "pg";

let pool: pg.Pool | undefined;
export function testDb(): Db {
  const name = process.env.TEST_DATABASE_NAME ?? "enersi_test";
  const admin = new URL(process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://enersi:enersi@localhost:5432/postgres");
  admin.pathname = `/${name}`;
  pool ??= createPool(admin.toString());
  return createDb(pool);
}
