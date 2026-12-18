import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { type Db, withActor } from "@/db/client";
import { importFindings, importRuns } from "@/db/schema";
import { sendAlert } from "@/lib/alert";
import { link } from "@/lib/app-url";
import { todayTashkent } from "@/lib/format";
import { cleanIntoCore, type Finding } from "./clean";
import { runChecks } from "./checks";
import { loadLegacy } from "./load";

export const RAW_KEEP_DAYS = 30;

export type RunResult = { runId: string; status: "ok" | "mismatch" | "failed"; findings: number; problems: number; error?: string };

/**
 * One night's copy: keep the raw file, load every old data type, fill the core lists, check, report.
 * All database work is one transaction: if anything fails, nothing changes and last night's copy stays.
 * Running it twice on the same file gives the same result.
 */
export async function runNightlyImport(db: Db, opts: { sourceFile: string; dataDir: string; now?: Date; alert?: boolean }): Promise<RunResult> {
  const now = opts.now ?? new Date();
  const [run] = await db.insert(importRuns).values({ sourceFile: opts.sourceFile }).returning({ id: importRuns.id });
  const runId = run!.id;
  try {
    const bytes = await readFile(opts.sourceFile);
    const sha = createHash("sha256").update(bytes).digest("hex");
    const dayDir = path.join(opts.dataDir, todayTashkent(now));
    await mkdir(dayDir, { recursive: true });
    const rawPath = path.join(dayDir, `storage-${sha.slice(0, 12)}.json`);
    await copyFile(opts.sourceFile, rawPath);
    await pruneRaw(opts.dataDir, now);
    await db.update(importRuns).set({ sourceSha256: sha, sourceBytes: bytes.length, rawPath }).where(eq(importRuns.id, runId));

    const file = JSON.parse(bytes.toString("utf8")) as unknown;
    if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error("the old app's file is not a JSON object of data types");

    const { findings, stats } = await withActor(db, { source: "import" }, async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('enersi.nightly_import'))`);
      const loaded = await loadLegacy(tx, runId, file as Record<string, unknown>);
      // Types that were in earlier files but not in tonight's: all their records count as removed.
      const missing = await tx.execute(sql`select type, table_name from legacy.registry where type not in (select jsonb_object_keys(${JSON.stringify(file)}::jsonb))`);
      for (const m of missing.rows as { type: string; table_name: string }[]) {
        await tx.execute(sql`update legacy.${sql.identifier(m.table_name)} set removed_in_run = ${runId}::uuid where removed_in_run is null`);
        await tx.execute(sql`update legacy.registry set row_count = 0, last_run_id = ${runId}::uuid where type = ${m.type}`);
      }
      const cleaned = await cleanIntoCore(tx, runId);
      const checks = await runChecks(tx, loaded);
      const all: Finding[] = [...checks, ...cleaned.findings];
      for (let i = 0; i < all.length; i += 500) {
        await tx.insert(importFindings).values(all.slice(i, i + 500).map((f) => ({
          runId, kind: f.kind, subject: f.subject.slice(0, 500), ok: f.ok, expected: f.expected ?? null, actual: f.actual ?? null, detail: f.detail ?? null,
        })));
      }
      return { findings: all, stats: { types: loaded.length, loaded, ...cleaned.stats } };
    });

    const problems = findings.filter((f) => !f.ok).length;
    const status = problems ? "mismatch" : "ok";
    await db.update(importRuns).set({ status, finishedAt: new Date(), stats }).where(eq(importRuns.id, runId));
    if (opts.alert !== false) {
      // The short morning report.
      const lines = problems
        ? findings.filter((f) => !f.ok).slice(0, 15).map((f) => `• ${f.kind}: ${f.subject}${f.expected || f.actual ? ` (${f.expected ?? "—"} / ${f.actual ?? "—"})` : ""}`)
        : ["Ҳамма текширувлар мос келди."];
      const more = problems > 15 ? `\n…ва яна ${problems - 15} та. ` : "";
      const ok = await sendAlert(problems ? `тунги нусха: ${problems} та фарқ` : "тунги нусха: ҳаммаси мос", lines.join("\n") + more + `\n\nТўлиқ ҳисобот: ${link(`/imports/${runId}`)}`);
      await db.update(importRuns).set({ alertSent: ok }).where(eq(importRuns.id, runId));
    }
    return { runId, status, findings: findings.length, problems };
  } catch (e) {
    const error = e instanceof Error ? `${e.message}${(e as { cause?: Error }).cause ? ` (${(e as { cause?: Error }).cause!.message})` : ""}` : String(e);
    await db.update(importRuns).set({ status: "failed", finishedAt: new Date(), error: error.slice(0, 4000) }).where(eq(importRuns.id, runId));
    if (opts.alert !== false) {
      const ok = await sendAlert("тунги нусха бажарилмади", `Янги илова охирги яхши нусхада қолди.\n\n${error}\n\n${link(`/imports/${runId}`)}`);
      await db.update(importRuns).set({ alertSent: ok }).where(eq(importRuns.id, runId));
    }
    return { runId, status: "failed", findings: 0, problems: 0, error };
  }
}

/** Raw copies are kept 30 days. */
async function pruneRaw(dataDir: string, now: Date) {
  const cutoff = now.getTime() - RAW_KEEP_DAYS * 86_400_000;
  for (const name of await readdir(dataDir)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(name)) continue;
    const p = path.join(dataDir, name);
    if ((await stat(p)).isDirectory() && Date.parse(name + "T00:00:00+05:00") < cutoff) await rm(p, { recursive: true });
  }
}
