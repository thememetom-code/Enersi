import { and, asc, count, eq, ilike, isNull, or } from "drizzle-orm";
import { type Db, withActor } from "@/db/client";
import { categories, itemUnits, items, unitIssues, units } from "@/db/schema";
import { UserError } from "./errors";

export const PAGE_SIZE = 50;

export async function listUnits(db: Db) {
  return db.select().from(units).where(isNull(units.archivedAt)).orderBy(asc(units.dimension), asc(units.code));
}

export async function listCategories(db: Db) {
  const rows = await db.select().from(categories).where(isNull(categories.archivedAt)).orderBy(asc(categories.name));
  const counts = await db.select({ categoryId: items.categoryId, n: count() }).from(items).where(isNull(items.archivedAt)).groupBy(items.categoryId);
  return rows.map((c) => ({ ...c, itemCount: counts.find((x) => x.categoryId === c.id)?.n ?? 0 }));
}

export async function listItems(db: Db, opts: { q?: string; categoryId?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const where = and(
    isNull(items.archivedAt),
    opts.categoryId ? eq(items.categoryId, opts.categoryId) : undefined,
    q ? or(ilike(items.name, `%${q}%`), ilike(items.sku, `%${q}%`)) : undefined,
  );
  const [rows, [total]] = await Promise.all([
    db.select({ item: items, categoryName: categories.name, unitName: units.name })
      .from(items).leftJoin(categories, eq(categories.id, items.categoryId)).innerJoin(units, eq(units.code, items.baseUnit))
      .where(where).orderBy(asc(items.name)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(items).where(where),
  ]);
  return { rows, total: total?.n ?? 0, page, pageSize: PAGE_SIZE };
}

export async function getItem(db: Db, id: string) {
  const [row] = await db.select({ item: items, categoryName: categories.name }).from(items).leftJoin(categories, eq(categories.id, items.categoryId)).where(eq(items.id, id));
  if (!row) return null;
  const conv = await db.select({ u: itemUnits, unitName: units.name }).from(itemUnits).innerJoin(units, eq(units.code, itemUnits.unit))
    .where(and(eq(itemUnits.itemId, id), isNull(itemUnits.archivedAt))).orderBy(asc(itemUnits.factor));
  const issues = await db.select().from(unitIssues).where(eq(unitIssues.itemId, id));
  return { ...row, conversions: conv.map((c) => ({ ...c.u, unitName: c.unitName })), issues };
}

export async function createCategory(db: Db, actorId: string, name: string, parentId?: string) {
  if (!name.trim()) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.insert(categories).values({ name: name.trim(), parentId: parentId || null }));
}

export async function renameCategory(db: Db, actorId: string, id: string, name: string) {
  if (!name.trim()) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.update(categories).set({ name: name.trim() }).where(eq(categories.id, id)));
}

/** IKPU (product classification code): 17 digits, spaces ignored; empty is allowed. */
function ikpuOf(v?: string) {
  const code = v?.replace(/\s/g, "") || null;
  if (code && !/^\d{17}$/.test(code)) throw new UserError("error.ikpu");
  return code;
}

export async function createItem(db: Db, actorId: string, input: { name: string; sku?: string; categoryId?: string; baseUnit: string; ikpu?: string }): Promise<string> {
  if (input.name.trim().length < 2) throw new UserError("error.invalid");
  const ikpu = ikpuOf(input.ikpu);
  return withActor(db, { userId: actorId }, async (tx) => {
    const [i] = await tx.insert(items).values({ name: input.name.trim(), sku: input.sku?.trim() || null, categoryId: input.categoryId || null, baseUnit: input.baseUnit, ikpu }).returning({ id: items.id });
    return i!.id;
  });
}

/** Name, code and category can change; the base unit cannot (the database refuses it). */
export async function updateItem(db: Db, actorId: string, id: string, input: { name: string; sku?: string; categoryId?: string; ikpu?: string }) {
  if (input.name.trim().length < 2) throw new UserError("error.invalid");
  const ikpu = ikpuOf(input.ikpu);
  await withActor(db, { userId: actorId }, (tx) => tx.update(items).set({ name: input.name.trim(), sku: input.sku?.trim() || null, categoryId: input.categoryId || null, ikpu }).where(eq(items.id, id)));
}

export async function setItemArchived(db: Db, actorId: string, id: string, archived: boolean) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(items).set({ archivedAt: archived ? new Date() : null }).where(eq(items.id, id)));
}

/** One `unit` equals `factor` base units, e.g. 1 t = 1000 kg; 1 sheet (1.25×2.5 m, 2 mm) = 49.0625 kg. */
export async function addConversion(db: Db, actorId: string, itemId: string, unit: string, factor: string) {
  const f = factor.replace(",", ".").replace(/\s/g, "");
  if (!/^\d+(\.\d{1,8})?$/.test(f) || Number(f) <= 0) throw new UserError("error.factor");
  await withActor(db, { userId: actorId }, (tx) => tx.insert(itemUnits).values({ itemId, unit, factor: f }));
}

export async function archiveConversion(db: Db, actorId: string, id: string) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(itemUnits).set({ archivedAt: new Date() }).where(eq(itemUnits.id, id)));
}

export async function listUnitIssues(db: Db, status: "open" | "resolved" = "open") {
  return db.select({ issue: unitIssues, itemName: items.name, baseUnit: items.baseUnit }).from(unitIssues).innerJoin(items, eq(items.id, unitIssues.itemId))
    .where(eq(unitIssues.status, status)).orderBy(asc(items.name));
}

export async function resolveUnitIssue(db: Db, actorId: string, id: string) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(unitIssues).set({ status: "resolved", resolvedBy: actorId, resolvedAt: new Date() }).where(eq(unitIssues.id, id)));
}
