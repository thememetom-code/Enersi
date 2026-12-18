import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  schemaFilter: ["core", "legacy", "audit"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://enersi:enersi@localhost:5432/enersi" },
  migrations: { table: "migrations", schema: "public" },
});
