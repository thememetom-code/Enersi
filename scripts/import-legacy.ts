/**
 * Nightly copy of the old app's data. Usage:
 *   pnpm import:legacy /path/to/storage.json
 * The file must already be a read-only copy taken from the old server (see ops/fetch-legacy.sh);
 * this script never connects to the old app.
 */
import { createDb, createPool } from "../src/db/client";
import { runNightlyImport } from "../src/import/run";

const source = process.argv[2];
if (!source) {
  console.error("usage: import-legacy <storage.json>");
  process.exit(2);
}
const pool = createPool();
try {
  const r = await runNightlyImport(createDb(pool), { sourceFile: source, dataDir: process.env.IMPORT_DATA_DIR ?? "./data/imports" });
  console.log(JSON.stringify(r));
  process.exitCode = r.status === "failed" ? 1 : 0;
} finally {
  await pool.end();
}
