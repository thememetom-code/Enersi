import { isNotNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { cashAccounts, categories, items, legacyUsers, partners, projects, warehouses } from "@/db/schema";
import type { LoadedType } from "./load";
import { type Finding, resolveTypes } from "./clean";
import { CANCELLED, FIELDS, INCOMING, OUTGOING } from "./shape";

/** SQL text for "the first of these JSON fields that is set", as text. */
function field(alias: string, names: readonly string[]) {
  return sql.raw(`coalesce(${names.map((n) => `nullif(${alias}.data->>'${n.replace(/'/g, "''")}', '')`).join(", ")})`);
}
function list(words: string[]) {
  return sql.raw(`(${words.map((w) => `'${w.replace(/'/g, "''")}'`).join(",")})`);
}

/**
 * The morning checks:
 * 1. counts for every old data type (file vs legacy table);
 * 2. counts for every list copied into core;
 * 3. each cash account's balance and each partner's debt, recomputed here and compared with what the old app stores;
 * 4. stock that is below zero.
 */
export async function runChecks(tx: Tx, loaded: LoadedType[]): Promise<Finding[]> {
  const out: Finding[] = [];

  for (const l of loaded) {
    const r = await tx.execute(sql`select count(*)::int as n from legacy.${sql.identifier(l.table)} where removed_in_run is null`);
    const n = (r.rows[0] as { n: number }).n;
    out.push({ kind: "count", subject: l.type, ok: n === l.sourceCount, expected: String(l.sourceCount), actual: String(n) });
    // A table with no id column at all (e.g. a key/value list) is fine: its rows are keyed by content.
    if (l.withoutId) out.push({ kind: "no_id", subject: l.type, ok: l.withoutId === l.sourceCount, actual: String(l.withoutId) });
  }

  const types = await resolveTypes(tx);
  const core: [keyof typeof types, string, { legacyId: never; archivedAt: never }][] = [
    ["users", "legacy_users", legacyUsers as never], ["partners", "partners", partners as never], ["categories", "categories", categories as never],
    ["items", "items", items as never], ["warehouses", "warehouses", warehouses as never], ["projects", "projects", projects as never], ["accounts", "cash_accounts", cashAccounts as never],
  ];
  for (const [list_, name, table] of core) {
    const t = types[list_];
    if (!t) continue;
    const src = (await tx.execute(sql`select count(*)::int as n from legacy.${sql.identifier(t.table)} where removed_in_run is null`)).rows[0] as { n: number };
     
    const tt = table as any;
    const [dst] = await tx.select({ n: sql<number>`count(*)::int` }).from(tt).where(sql`${isNotNull(tt.legacyId)} and ${tt.archivedAt} is null`);
    out.push({ kind: "core_count", subject: name, ok: src.n === dst!.n, expected: String(src.n), actual: String(dst!.n) });
  }

  // Cash balances: opening + money in − money out, per account, from the old transactions.
  if (types.accounts && types.transactions) {
    const r = await tx.execute(sql`
      with t as (
        select ${field("x", FIELDS.accountRef)} as acc, nullif(x.data->>'to_account_id', '') as to_acc,
               lower(${field("x", FIELDS.direction)}) as dir, legacy.to_num(${field("x", FIELDS.amount)}) as amt
        from legacy.${sql.identifier(types.transactions.table)} x
        where x.removed_in_run is null and lower(coalesce(${field("x", FIELDS.status)}, '')) not in ${list(CANCELLED)}
      ), legs as (
        -- A transfer moves money out of one account and into another; anything else is in or out by its kind.
        select acc, case when to_acc is not null then -amt when dir in ${list(INCOMING)} then amt when dir in ${list(OUTGOING)} then -amt end as delta,
               (amt is null or (to_acc is null and not (dir in ${list(INCOMING)} or dir in ${list(OUTGOING)}))) as unreadable
        from t
        union all
        select to_acc, amt, amt is null from t where to_acc is not null
      ), moved as (
        select acc, sum(coalesce(delta, 0)) as net, count(*) filter (where unreadable) as unreadable from legs group by acc
      )
      select a.old_id, ${field("a", FIELDS.name)} as name,
             coalesce(legacy.to_num(${field("a", FIELDS.openingBalance)}), 0) + coalesce(m.net, 0) as computed,
             legacy.to_num(${field("a", FIELDS.accountBalance)}) as stored,
             coalesce(m.unreadable, 0)::int as unreadable
      from legacy.${sql.identifier(types.accounts.table)} a left join moved m on m.acc = a.old_id
      where a.removed_in_run is null`);
    for (const row of r.rows as { old_id: string; name: string | null; computed: string; stored: string | null; unreadable: number }[]) {
      const subject = row.name ?? row.old_id;
      if (row.stored === null) {
        out.push({ kind: "cash_balance", subject, ok: true, actual: row.computed, detail: { note: "old app stores no balance for this account; shown for reference", unreadable: row.unreadable } });
      } else {
        out.push({ kind: "cash_balance", subject, ok: Number(row.stored) === Number(row.computed) && row.unreadable === 0, expected: row.stored, actual: row.computed, detail: row.unreadable ? { unreadable: row.unreadable } : undefined });
      }
    }
  }

  // Partner debts: purchases owed to suppliers minus payments to them; compared with a stored debt if any.
  if (types.partners && types.purchases) {
    const tx_ = types.transactions;
    const r = await tx.execute(sql`
      with bought as (
        select ${field("p", FIELDS.partnerRef)} as partner, sum(legacy.to_num(${field("p", FIELDS.amount)})) as total
        from legacy.${sql.identifier(types.purchases.table)} p
        where p.removed_in_run is null and lower(coalesce(${field("p", FIELDS.status)}, '')) not in ${list(CANCELLED)} group by 1
      ), paid as (
        ${tx_ ? sql`select ${field("t", FIELDS.partnerRef)} as partner, sum(case when lower(${field("t", FIELDS.direction)}) in ${list(OUTGOING)} then legacy.to_num(${field("t", FIELDS.amount)}) else 0 end) as total
          from legacy.${sql.identifier(tx_.table)} t
          where t.removed_in_run is null and lower(coalesce(${field("t", FIELDS.status)}, '')) not in ${list(CANCELLED)} group by 1` : sql`select null::text as partner, 0::numeric as total where false`}
      )
      select x.old_id, ${field("x", FIELDS.name)} as name, coalesce(b.total, 0) - coalesce(pd.total, 0) as computed,
             legacy.to_num(${field("x", ["debt", "balance", "debtAmount"])}) as stored
      from legacy.${sql.identifier(types.partners.table)} x
      left join bought b on b.partner = x.old_id left join paid pd on pd.partner = x.old_id
      where x.removed_in_run is null and (b.total is not null or pd.total is not null or ${field("x", ["debt", "balance", "debtAmount"])} is not null)`);
    for (const row of r.rows as { old_id: string; name: string | null; computed: string; stored: string | null }[]) {
      const subject = row.name ?? row.old_id;
      if (row.stored === null) out.push({ kind: "partner_debt", subject, ok: true, actual: row.computed, detail: { note: "old app stores no debt for this partner; shown for reference" } });
      else out.push({ kind: "partner_debt", subject, ok: Number(row.stored) === Number(row.computed), expected: row.stored, actual: row.computed });
    }
  }

  // Stock below zero anywhere the old app keeps a quantity on an item.
  if (types.items) {
    const r = await tx.execute(sql`
      select x.old_id, ${field("x", FIELDS.name)} as name, legacy.to_num(${field("x", FIELDS.stockQty)}) as qty
      from legacy.${sql.identifier(types.items.table)} x
      where x.removed_in_run is null and legacy.to_num(${field("x", FIELDS.stockQty)}) < 0`);
    for (const row of r.rows as { old_id: string; name: string | null; qty: string }[]) {
      out.push({ kind: "negative_stock", subject: row.name ?? row.old_id, ok: false, actual: row.qty });
    }
  }
  return out;
}
