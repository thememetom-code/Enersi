import { eq, isNotNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { cashAccounts, categories, companies, items, legacyChanges, legacyUsers, partnerDuplicates, partners, projects, unitIssues, warehouses } from "@/db/schema";
import { findDuplicates } from "@/domain/partners";
import { FIELDS, NO_TAX_ID, ORG_TO_COMPANY, TYPE_KEYS, WAREHOUSE_TO_COMPANY, pick, pickText, projectKind, unitCode } from "./shape";

export type LegacyRow = { oldId: string; data: Record<string, unknown>; changed: boolean; removed: boolean };
export type Finding = { kind: string; subject: string; ok: boolean; expected?: string | null; actual?: string | null; detail?: unknown };
export type ListKey = keyof typeof TYPE_KEYS;

/** Which old type key holds each list in this file, or null if none of the candidates is present. */
export async function resolveTypes(tx: Tx): Promise<Record<ListKey, { type: string; table: string } | null>> {
  const reg = (await tx.execute(sql`select type, table_name from legacy.registry`)).rows as { type: string; table_name: string }[];
  const out = {} as Record<ListKey, { type: string; table: string } | null>;
  for (const [list, keys] of Object.entries(TYPE_KEYS) as [ListKey, readonly string[]][]) {
    const hit = keys.map((k) => reg.find((r) => r.type === k)).find(Boolean);
    out[list] = hit ? { type: hit.type, table: hit.table_name } : null;
  }
  return out;
}

export async function readLegacy(tx: Tx, table: string, runId: string): Promise<LegacyRow[]> {
  const r = await tx.execute(sql`select old_id, data, changed_run = ${runId}::uuid as changed, removed_in_run is not null as removed from legacy.${sql.identifier(table)}`);
  return (r.rows as { old_id: string; data: unknown; changed: boolean; removed: boolean }[]).map((x) => ({
    oldId: x.old_id, data: (x.data && typeof x.data === "object" ? x.data : { value: x.data }) as Record<string, unknown>, changed: x.changed, removed: x.removed,
  }));
}

/** Core tables that hold copies of old lists: each has id, legacy_id and archived_at. */
type SyncTable = typeof legacyUsers | typeof partners | typeof categories | typeof items | typeof warehouses | typeof projects | typeof cashAccounts;

/**
 * Bring one list from the old app into core, keeping old IDs.
 * New old records are added; changed ones update only the imported fields (an edit made in the new app
 * stays until the old app changes that record again); records removed in the old app are archived.
 */
async function sync(
  tx: Tx, table: SyncTable, rows: LegacyRow[], map: (row: LegacyRow) => Record<string, unknown> | null,
  /** Fields filled on unchanged records too, but only while they are empty here (fields added after the first copy). */
  fill: string[] = [],
): Promise<{ added: number; updated: number; archived: number; skipped: number }> {
  // Drizzle can't type an update over a union of tables; the shapes are checked by the database.
   
  const t = table as any;
  const existing = new Map(
    ((await tx.select({ id: t.id, legacyId: t.legacyId, archivedAt: t.archivedAt, ...Object.fromEntries(fill.map((f) => [f, t[f]])) }).from(t).where(isNotNull(t.legacyId))) as ({ id: string; legacyId: string; archivedAt: Date | null } & Record<string, unknown>)[])
      .map((e) => [e.legacyId, e]),
  );
  let added = 0, updated = 0, archived = 0, skipped = 0;
  const toInsert: Record<string, unknown>[] = [];
  for (const row of rows) {
    const cur = existing.get(row.oldId);
    if (row.removed) {
      if (cur && !cur.archivedAt) {
        await tx.update(t).set({ archivedAt: new Date() }).where(eq(t.id, cur.id));
        archived++;
      }
      continue;
    }
    // Map every record, so each night's report lists every problem, not only those in changed records.
    const values = map(row);
    if (!values) { skipped++; continue; }
    if (cur && !row.changed) {
      const missing = Object.fromEntries(fill.filter((f) => cur[f] == null && values[f] != null).map((f) => [f, values[f]]));
      if (Object.keys(missing).length) {
        await tx.update(t).set(missing).where(eq(t.id, cur.id));
        updated++;
      }
      continue;
    }
    if (!cur) toInsert.push({ ...values, legacyId: row.oldId });
    else {
      await tx.update(t).set(values).where(eq(t.id, cur.id));
      updated++;
    }
  }
  for (let i = 0; i < toInsert.length; i += 500) {
    const chunk = toInsert.slice(i, i + 500);
    await tx.insert(t).values(chunk);
    added += chunk.length;
  }
  return { added, updated, archived, skipped };
}

export async function cleanIntoCore(tx: Tx, runId: string): Promise<{ findings: Finding[]; stats: Record<string, unknown> }> {
  const findings: Finding[] = [];
  const stats: Record<string, unknown> = {};
  const types = await resolveTypes(tx);
  const rowsOf = async (k: ListKey) => (types[k] ? readLegacy(tx, types[k]!.table, runId) : []);

  for (const [k, v] of Object.entries(types)) {
    if (!v) findings.push({ kind: "unmapped_type", subject: k, ok: false, detail: { looked_for: TYPE_KEYS[k as ListKey] } });
  }

  // Companies: matched by organisation key; never created by the copy.
  const comps = (await tx.select().from(companies)).filter((c) => !c.archivedAt);
  const companyByOrg = new Map<string, string>();
  for (const c of comps) if (c.legacyId) companyByOrg.set(c.legacyId, c.id);
  for (const [org, code] of Object.entries(ORG_TO_COMPANY)) {
    const c = comps.find((x) => x.code === code);
    if (c && !companyByOrg.has(org)) companyByOrg.set(org, c.id);
  }
  const unknownOrgs = new Map<string, number>();
  const orgOf = (row: LegacyRow): string | null | undefined => {
    const org = pickText(row.data, FIELDS.org);
    if (!org) return null;
    const id = companyByOrg.get(org);
    if (!id) unknownOrgs.set(org, (unknownOrgs.get(org) ?? 0) + 1);
    return id;
  };
  // An old organisation not known by key is matched by exactly the same name (ignoring case and spaces).
  const norm = (x: string) => x.toLowerCase().replace(/[\s"'«»“”]+/g, " ").trim();
  for (const o of await rowsOf("organisations")) {
    if (companyByOrg.has(o.oldId)) continue;
    const name = pickText(o.data, FIELDS.name);
    const same = name ? comps.filter((c) => norm(c.name) === norm(name)) : [];
    if (same.length === 1) companyByOrg.set(o.oldId, same[0]!.id);
    else unknownOrgs.set(o.oldId, (unknownOrgs.get(o.oldId) ?? 0) + 1);
  }

  // Old users: names only, so history can say who did what.
  const oldUsers = await rowsOf("users");
  stats.legacy_users = await sync(tx, legacyUsers, oldUsers, (r) => {
    const name = pickText(r.data, FIELDS.name) ?? pickText(r.data, FIELDS.login);
    if (!name) return null;
    const role = pick(r.data, FIELDS.role);
    return { name, login: pickText(r.data, FIELDS.login), role: Array.isArray(role) ? role.join(", ") : role ? String(role) : null };
  });
  const byName = new Map<string, string[]>();
  for (const u of oldUsers.filter((u) => !u.removed)) {
    const n = (pickText(u.data, FIELDS.name) ?? "").toLowerCase().replace(/\s+/g, " ");
    if (n) byName.set(n, [...(byName.get(n) ?? []), u.oldId]);
  }
  for (const [n, ids] of byName) if (ids.length > 1) findings.push({ kind: "duplicate_person", subject: n, ok: false, detail: { old_ids: ids } });

  // Partners: one list for the group.
  stats.partners = await sync(tx, partners, await rowsOf("partners"), (r) => {
    const name = pickText(r.data, FIELDS.name);
    if (!name) return null;
    const typedTax = pickText(r.data, FIELDS.taxId)?.replace(/\s/g, "") ?? null;
    const rawTax = typedTax && NO_TAX_ID.includes(typedTax.toLowerCase()) ? null : typedTax;
    const taxId = rawTax && /^(\d{9}|\d{14})$/.test(rawTax) ? rawTax : null;
    if (rawTax && !taxId) findings.push({ kind: "bad_tax_id", subject: name, ok: false, actual: rawTax });
    const kind = (pickText(r.data, FIELDS.partnerKind) ?? "").toLowerCase();
    return {
      name, taxId,
      isCustomer: /cust|client|mijoz|мижоз|buyer/.test(kind) || kind === "both",
      isSupplier: /supp|vendor|ta'minot|таъминот|postav/.test(kind) || kind === "both",
      phone: pickText(r.data, FIELDS.phone), address: pickText(r.data, FIELDS.address),
    };
  });
  stats.new_duplicate_pairs = await findDuplicates(tx);
  const open = await tx.select({ n: sql<number>`count(*)::int` }).from(partnerDuplicates).where(eq(partnerDuplicates.status, "open"));
  if (open[0]!.n > 0) findings.push({ kind: "duplicate_partner", subject: "partners", ok: false, actual: String(open[0]!.n) });

  // Catalog: categories, then items with their base unit. Unknown units are reported, not guessed.
  stats.categories = await sync(tx, categories, await rowsOf("categories"), (r) => {
    const name = pickText(r.data, FIELDS.name);
    return name ? { name } : null;
  });
  const catIds = new Map((await tx.select({ id: categories.id, legacyId: categories.legacyId }).from(categories).where(isNotNull(categories.legacyId))).map((c) => [c.legacyId!, c.id]));
  const itemRows = await rowsOf("items");
  stats.items = await sync(tx, items, itemRows, (r) => {
    const name = pickText(r.data, FIELDS.name);
    const unitWord = pickText(r.data, FIELDS.unit);
    const base = unitCode(unitWord);
    if (!name) return null;
    const cat = pickText(r.data, FIELDS.categoryRef);
    if (cat && !catIds.has(cat)) findings.push({ kind: "missing_link", subject: `${name} → category ${cat}`, ok: false });
    if (!base) {
      findings.push({ kind: "unknown_unit", subject: name, ok: false, actual: unitWord, detail: { old_id: r.oldId } });
      return null;
    }
    const code = pickText(r.data, FIELDS.ikpu)?.replace(/\s/g, "");
    if (code && !/^\d{17}$/.test(code)) findings.push({ kind: "bad_ikpu", subject: name, ok: false, actual: code, detail: { old_id: r.oldId } });
    const ikpu = code && /^\d{17}$/.test(code) ? code : undefined;
    return { name, baseUnit: base, sku: pickText(r.data, FIELDS.sku), categoryId: cat ? (catIds.get(cat) ?? null) : null, ...(ikpu ? { ikpu } : {}) };
  }, ["ikpu"]);

  // Warehouses and projects belong to a company; cash accounts may be shared.
  const needCompany = (r: LegacyRow, what: string) => {
    const c = orgOf(r);
    if (!c) findings.push({ kind: "unknown_company", subject: `${what}: ${pickText(r.data, FIELDS.name) ?? r.oldId}`, ok: false, actual: pickText(r.data, FIELDS.org) });
    return c ?? null;
  };
  stats.warehouses = await sync(tx, warehouses, await rowsOf("warehouses"), (r) => {
    const name = pickText(r.data, FIELDS.name);
    const byName = name ? WAREHOUSE_TO_COMPANY[norm(name)] : undefined;
    const companyId = byName && !pickText(r.data, FIELDS.org) ? (comps.find((c) => c.code === byName)?.id ?? needCompany(r, "warehouse")) : needCompany(r, "warehouse");
    return name && companyId ? { name, companyId } : null;
  });
  const unknownKinds = new Map<string, number>();
  stats.projects = await sync(tx, projects, await rowsOf("projects"), (r) => {
    const name = pickText(r.data, FIELDS.name);
    const companyId = needCompany(r, "project");
    if (!name || !companyId) return null;
    // Kind and manager come over only when the old app has them, so a value set in the new app isn't wiped.
    const rawKind = pickText(r.data, FIELDS.projectKind);
    const kind = projectKind(rawKind, pickText(r.data, FIELDS.includesInstallation));
    if (rawKind && !kind) unknownKinds.set(rawKind, (unknownKinds.get(rawKind) ?? 0) + 1);
    const managerName = pickText(r.data, FIELDS.manager);
    return { name, companyId, legacyStatus: pickText(r.data, FIELDS.status), ...(kind ? { kind } : {}), ...(managerName ? { managerName } : {}) };
  }, ["kind", "managerName"]);
  for (const [k, n] of unknownKinds) findings.push({ kind: "unknown_project_kind", subject: k, ok: false, actual: String(n) });
  stats.cash_accounts = await sync(tx, cashAccounts, await rowsOf("accounts"), (r) => {
    const name = pickText(r.data, FIELDS.name);
    if (!name) return null;
    const own = (pickText(r.data, FIELDS.ownership) ?? "").toLowerCase();
    const ownership = r.data.shared === true || /shared|umumiy|умумий/.test(own) ? "shared"
      : pickText(r.data, ["founder_partner_id"]) || /founder|ta'sis|таъсис/.test(own) ? "founder" : "company";
    const companyId = orgOf(r) ?? null;
    if (ownership === "company" && !companyId) {
      findings.push({ kind: "unknown_company", subject: `account: ${name}`, ok: false, actual: pickText(r.data, FIELDS.org) });
      return null;
    }
    const k = (pickText(r.data, FIELDS.accountKind) ?? "").toLowerCase();
    const kind = /bank/.test(k) ? "bank" : /card|karta|карта/.test(k) ? "card" : /cash|naqd|нақд|kassa|касса/.test(k) ? "cash" : "other";
    return { name, companyId, ownership, kind } as const;
  });
  for (const [org, n] of unknownOrgs) findings.push({ kind: "unknown_company", subject: org, ok: false, actual: String(n) });

  // The old app's change records, read-only.
  const auditRows = await rowsOf("audit");
  const userNames = new Map(oldUsers.map((u) => [u.oldId, pickText(u.data, FIELDS.name)]));
  const fresh = auditRows.filter((r) => r.changed && !r.removed);
  for (let i = 0; i < fresh.length; i += 500) {
    await tx.insert(legacyChanges).values(fresh.slice(i, i + 500).map((r) => {
      const at = pick(r.data, FIELDS.at);
      const d = at !== undefined ? new Date(at as string | number) : null;
      const user = pickText(r.data, FIELDS.userRef);
      const summary = pick(r.data, FIELDS.summary);
      return {
        legacyId: r.oldId, at: d && !Number.isNaN(d.getTime()) ? d : null, userLegacyId: user, userName: user ? (userNames.get(user) ?? user) : null,
        entity: pickText(r.data, FIELDS.entity), recordRef: pickText(r.data, FIELDS.recordRef), action: pickText(r.data, FIELDS.action),
        summary: summary === undefined ? null : typeof summary === "string" ? summary : JSON.stringify(summary).slice(0, 2000), raw: r.data,
      };
    })).onConflictDoNothing();
  }
  stats.legacy_changes_added = fresh.length;

  await scanUnits(tx, runId, findings);
  return { findings, stats };
}

/**
 * Items recorded in more than one unit across all old records (purchases, issues, counts…)
 * go on the "needs your check" list with the evidence. Nothing is converted by guess.
 */
async function scanUnits(tx: Tx, runId: string, findings: Finding[]) {
  const seen = new Map<string, Map<string, { n: number; examples: string[] }>>();
  const reg = (await tx.execute(sql`select type, table_name from legacy.registry`)).rows as { type: string; table_name: string }[];
  const visit = (v: unknown, where: string) => {
    if (Array.isArray(v)) { v.forEach((x) => visit(x, where)); return; }
    if (!v || typeof v !== "object") return;
    const o = v as Record<string, unknown>;
    const item = pickText(o, FIELDS.itemRef);
    const unit = pickText(o, FIELDS.unit);
    if (item && unit) {
      const m = seen.get(item) ?? new Map();
      const e = m.get(unit) ?? { n: 0, examples: [] };
      e.n++;
      if (e.examples.length < 3) e.examples.push(where);
      m.set(unit, e);
      seen.set(item, m);
    }
    for (const x of Object.values(o)) if (x && typeof x === "object") visit(x, where);
  };
  for (const r of reg) {
    const rows = await readLegacy(tx, r.table_name, runId);
    for (const row of rows) if (!row.removed) visit(row.data, `${r.type}/${row.oldId}`);
  }
  const itemByLegacy = new Map((await tx.select({ id: items.id, legacyId: items.legacyId, baseUnit: items.baseUnit, name: items.name }).from(items).where(isNotNull(items.legacyId))).map((i) => [i.legacyId!, i]));
  for (const [legacyItem, units] of seen) {
    const item = itemByLegacy.get(legacyItem);
    if (!item) {
      findings.push({ kind: "missing_link", subject: `item ${legacyItem}`, ok: false, detail: { seen_in: [...units.values()].flatMap((u) => u.examples).slice(0, 3) } });
      continue;
    }
    const codes = new Set([...units.keys()].map((u) => unitCode(u) ?? `?${u}`));
    codes.add(item.baseUnit);
    if (codes.size <= 1) continue;
    const evidence = { base_unit: item.baseUnit, seen: Object.fromEntries([...units].map(([u, e]) => [u, e])) };
    findings.push({ kind: "mixed_units", subject: item.name, ok: false, detail: evidence });
    await tx.insert(unitIssues).values({ itemId: item.id, kind: "mixed_units", evidence }).onConflictDoUpdate({
      target: [unitIssues.itemId, unitIssues.kind], set: { evidence }, setWhere: eq(unitIssues.status, "open"),
    });
  }
}
