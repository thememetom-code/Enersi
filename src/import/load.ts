import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { FIELDS, pick } from "./shape";

export type LoadedType = { type: string; table: string; sourceCount: number; withoutId: number; changed: number; removed: number };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** Stable JSON (sorted keys), so an unchanged record always hashes the same. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/**
 * The records of one top-level value: an array of records, an object keyed by id, or a single value.
 * Records keep their old id; one without an id gets "hash:<content hash>" and is reported.
 */
export function recordsOf(value: unknown): { oldId: string; data: unknown; hasId: boolean }[] {
  const rows: { oldId: string; data: unknown; hasId: boolean }[] = [];
  const add = (data: unknown, fallbackId?: string) => {
    const own = data && typeof data === "object" && !Array.isArray(data) ? pick(data as Record<string, unknown>, FIELDS.id) : undefined;
    const id = own !== undefined ? String(own) : fallbackId;
    rows.push({ oldId: id ?? `hash:${sha(stableJson(data)).slice(0, 32)}`, data, hasId: id !== undefined });
  };
  if (Array.isArray(value)) value.forEach((v) => add(v));
  else if (value && typeof value === "object" && Object.values(value).every((v) => v && typeof v === "object" && !Array.isArray(v))) {
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => add(v, k));
  } else add(value, "_value");
  // Two records with the same id: keep both, the second under a suffixed id, so counts still match.
  const seen = new Map<string, number>();
  for (const r of rows) {
    const n = seen.get(r.oldId) ?? 0;
    seen.set(r.oldId, n + 1);
    if (n > 0) r.oldId = `${r.oldId}#${n + 1}`;
  }
  return rows;
}

/** Load every top-level type of the old file into its own legacy table. Re-running with the same file changes nothing. */
export async function loadLegacy(tx: Tx, runId: string, file: Record<string, unknown>): Promise<LoadedType[]> {
  const out: LoadedType[] = [];
  for (const [type, value] of Object.entries(file)) {
    const res = await tx.execute(sql`select legacy.ensure_table(${type}) as t`);
    const table = String((res.rows[0] as { t: string }).t);
    const rows = recordsOf(value);
    const ident = sql.identifier(table);
    let changed = 0;
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000).map((r) => ({ id: r.oldId, data: r.data, hash: sha(stableJson(r.data)) }));
      const r = await tx.execute(sql`
        insert into legacy.${ident} as t (old_id, data, row_hash, first_seen_run, last_seen_run, changed_run)
        select x->>'id', x->'data', x->>'hash', ${runId}::uuid, ${runId}::uuid, ${runId}::uuid
        from jsonb_array_elements(${JSON.stringify(chunk)}::jsonb) x
        on conflict (old_id) do update set
          data = excluded.data,
          row_hash = excluded.row_hash,
          last_seen_run = excluded.last_seen_run,
          changed_run = case when t.row_hash is distinct from excluded.row_hash or t.removed_in_run is not null then excluded.changed_run else t.changed_run end,
          removed_in_run = null
        returning (changed_run = ${runId}::uuid) as changed`);
      changed += (r.rows as { changed: boolean }[]).filter((x) => x.changed).length;
    }
    const removed = await tx.execute(sql`
      update legacy.${ident} set removed_in_run = ${runId}::uuid
      where last_seen_run <> ${runId}::uuid and removed_in_run is null returning old_id`);
    await tx.execute(sql`update legacy.registry set last_run_id = ${runId}::uuid, row_count = ${rows.length} where type = ${type}`);
    out.push({ type, table, sourceCount: rows.length, withoutId: rows.filter((r) => !r.hasId).length, changed, removed: removed.rows.length });
  }
  return out;
}
