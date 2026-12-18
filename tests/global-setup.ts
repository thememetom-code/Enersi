import pg from "pg";
import { runMigrations } from "../src/db/migrate";

/** Builds a fresh test database from the migrations, once per test run. */
export default async function setup() {
  const admin = process.env.TEST_ADMIN_DATABASE_URL ?? "postgres://enersi:enersi@localhost:5432/postgres";
  const name = process.env.TEST_DATABASE_NAME ?? "enersi_test";
  const client = new pg.Client({ connectionString: admin });
  await client.connect();
  await client.query(`drop database if exists ${name} with (force)`);
  await client.query(`create database ${name}`);
  await client.end();
  const url = new URL(admin);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.toString();
  await runMigrations(url.toString());
}
