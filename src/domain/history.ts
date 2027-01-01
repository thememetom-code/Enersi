import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

export const PAGE_SIZE = 50;

export type HistoryEntry = {
  origin: "new" | "old";
  entryId: string;
  at: Date | null;
  actorName: string | null;
  source: string;
  tableName: string | null;
  recordId: string | null;
  action: string | null;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  summary: string | null;
};

export type HistoryFilter = { table?: string; recordId?: string; actor?: string; from?: string; to?: string; origin?: "new" | "old"; action?: string; page?: number };

export const HISTORY_ACTIONS = ["create", "update", "archive", "restore"] as const;

/** The filter as it stands in the address (the page and its export read it the same way). */
export function historyFilter(sp: Record<string, string | undefined>): HistoryFilter {
  return {
    table: sp.table, recordId: sp.record, actor: sp.actor, from: sp.from, to: sp.to,
    origin: sp.origin === "new" || sp.origin === "old" ? sp.origin : undefined,
    action: (HISTORY_ACTIONS as readonly string[]).includes(sp.action ?? "") ? sp.action : undefined,
    page: Number(sp.page) || 1,
  };
}

/** The most rows one history export gives. */
export const MAX_HISTORY_EXPORT = 50_000;

/**
 * New-app changes and the old app's change records on one list, newest first.
 * Filters: record (table + id), person (name contains), dates (Tashkent days, inclusive).
 */
export async function queryHistory(db: Db, f: HistoryFilter, opts: { all?: boolean } = {}): Promise<{ rows: HistoryEntry[]; page: number; hasMore: boolean }> {
  const page = Math.max(1, f.page ?? 1);
  const actor = f.actor?.trim() ? `%${f.actor.trim()}%` : null;
  const from = f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from) ? f.from : null;
  const to = f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to) ? f.to : null;
  const table = f.table?.trim() || null;
  const record = f.recordId?.trim() || null;
  const includeNew = f.origin !== "old";
  const includeOld = f.origin !== "new";
  const action = f.action ?? null;
  const limit = opts.all ? MAX_HISTORY_EXPORT : PAGE_SIZE + 1;
  const offset = opts.all ? 0 : (page - 1) * PAGE_SIZE;

  const result = await db.execute(sql`
    select * from (
      select 'new' as origin, c.id::text as entry_id, c.at, coalesce(u.full_name, case c.source when 'import' then 'Тунги нусха' when 'migration' then 'Тизим' else null end) as actor_name,
             c.source, c.table_name, c.record_id, c.action, c.changes, null::text as summary
      from audit.change_log c left join core.users u on u.id = c.actor_user_id
      where ${includeNew}
        and (${table}::text is null or c.table_name = ${table})
        and (${record}::text is null or c.record_id = ${record})
        and (${action}::text is null or c.action = ${action})
        and (${actor}::text is null or u.full_name ilike ${actor})
        and (${from}::date is null or c.at >= (${from}::date)::timestamp at time zone 'Asia/Tashkent')
        and (${to}::date is null or c.at < (${to}::date + 1)::timestamp at time zone 'Asia/Tashkent')
      union all
      select 'old', l.legacy_id, l.at, coalesce(lu.name, l.user_name), 'old_app', l.entity, l.record_ref, l.action, null, l.summary
      from audit.legacy_changes l left join core.legacy_users lu on lu.legacy_id = l.user_legacy_id
      where ${includeOld}
        and (${table}::text is null or l.entity = ${table})
        and (${record}::text is null or l.record_ref = ${record})
        and (${action}::text is null or l.action = ${action})
        and (${actor}::text is null or coalesce(lu.name, l.user_name) ilike ${actor})
        and (${from}::date is null or l.at >= (${from}::date)::timestamp at time zone 'Asia/Tashkent')
        and (${to}::date is null or l.at < (${to}::date + 1)::timestamp at time zone 'Asia/Tashkent')
    ) h
    order by h.at desc nulls last, h.entry_id desc
    limit ${limit} offset ${offset}
  `);
  const rows = (result.rows as Record<string, unknown>[]).map((r) => ({
    origin: r.origin as "new" | "old",
    entryId: String(r.entry_id),
    at: r.at ? new Date(r.at as string) : null,
    actorName: (r.actor_name as string) ?? null,
    source: String(r.source),
    tableName: (r.table_name as string) ?? null,
    recordId: (r.record_id as string) ?? null,
    action: (r.action as string) ?? null,
    changes: (r.changes as HistoryEntry["changes"]) ?? null,
    summary: (r.summary as string) ?? null,
  }));
  if (opts.all) return { rows, page: 1, hasMore: false };
  return { rows: rows.slice(0, PAGE_SIZE), page, hasMore: rows.length > PAGE_SIZE };
}
