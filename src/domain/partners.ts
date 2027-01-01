import { and, asc, count, eq, ilike, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, type DbOrTx, withActor } from "@/db/client";
import { partnerDuplicates, partners } from "@/db/schema";
import { type ListSpec, type ListState, likeText, oneOf } from "@/lib/list";
import { UserError } from "./errors";
import { nameKey } from "./names";

export const PAGE_SIZE = 50;
/** The most rows an export gives. */
export const MAX_EXPORT = 50_000;

export type PartnerInput = { name: string; taxId?: string; isCustomer: boolean; isSupplier: boolean; phone?: string; address?: string; note?: string };

function clean(input: PartnerInput) {
  const name = input.name.trim();
  if (name.length < 2) throw new UserError("error.invalid");
  const taxId = input.taxId?.replace(/\s/g, "") || null;
  if (taxId && !/^(\d{9}|\d{14})$/.test(taxId)) throw new UserError("error.partner_tax_id");
  return {
    name, taxId, isCustomer: input.isCustomer, isSupplier: input.isSupplier,
    phone: input.phone?.trim() || null, address: input.address?.trim() || null, note: input.note?.trim() || null,
  };
}

export const PARTNER_LIST: ListSpec<"kind" | "status" | "tax"> = {
  sorts: ["name", "taxId", "createdAt"],
  defaultSort: "name",
  filters: { kind: oneOf("customer", "supplier", "both", "none"), status: oneOf("active", "archived", "all"), tax: oneOf("with", "without") },
};

/** The partner list as filtered on screen; `all` returns every row (for export) instead of one page. */
export async function listPartners(db: Db, s: ListState<"kind" | "status" | "tax">, opts: { all?: boolean } = {}) {
  const k = s.f.kind;
  const where = and(
    s.f.status === "archived" ? isNotNull(partners.archivedAt) : s.f.status === "all" ? undefined : isNull(partners.archivedAt),
    k === "customer" ? eq(partners.isCustomer, true) : undefined,
    k === "supplier" ? eq(partners.isSupplier, true) : undefined,
    k === "both" ? and(eq(partners.isCustomer, true), eq(partners.isSupplier, true)) : undefined,
    k === "none" ? and(eq(partners.isCustomer, false), eq(partners.isSupplier, false)) : undefined,
    s.f.tax === "with" ? isNotNull(partners.taxId) : s.f.tax === "without" ? isNull(partners.taxId) : undefined,
    s.q ? or(ilike(partners.name, likeText(s.q)), ilike(partners.taxId, likeText(s.q)), ilike(partners.phone, likeText(s.q)), ilike(partners.address, likeText(s.q))) : undefined,
  );
  const col = s.sort === "taxId" ? partners.taxId : s.sort === "createdAt" ? partners.createdAt : partners.name;
  const order = [s.dir === "desc" ? sql`${col} desc nulls last` : sql`${col} asc nulls last`, asc(partners.id)];
  const rows = opts.all
    ? await db.select().from(partners).where(where).orderBy(...order).limit(MAX_EXPORT)
    : await db.select().from(partners).where(where).orderBy(...order).limit(PAGE_SIZE).offset((s.page - 1) * PAGE_SIZE);
  const [total] = await db.select({ n: count() }).from(partners).where(where);
  return { rows, total: total?.n ?? 0, page: s.page, pageSize: PAGE_SIZE };
}

export async function getPartner(db: Db, id: string) {
  const [p] = await db.select().from(partners).where(eq(partners.id, id));
  return p ?? null;
}

export async function createPartner(db: Db, actorId: string, input: PartnerInput): Promise<string> {
  const v = clean(input);
  return withActor(db, { userId: actorId }, async (tx) => {
    const [p] = await tx.insert(partners).values(v).returning({ id: partners.id });
    await findDuplicates(tx, p!.id);
    return p!.id;
  });
}

export async function updatePartner(db: Db, actorId: string, id: string, input: PartnerInput) {
  const v = clean(input);
  await withActor(db, { userId: actorId }, async (tx) => {
    await tx.update(partners).set(v).where(eq(partners.id, id));
    await findDuplicates(tx, id);
  });
}

export async function setPartnerArchived(db: Db, actorId: string, id: string, archived: boolean) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(partners).set({ archivedAt: archived ? new Date() : null }).where(eq(partners.id, id)));
}

/**
 * List pairs that look like the same partner: same tax ID, or the same name once quotes,
 * legal form and script are set aside. Only lists them; a person decides. `onlyId` limits the check to one partner.
 */
export async function findDuplicates(db: DbOrTx, onlyId?: string): Promise<number> {
  const all = await db.select({ id: partners.id, name: partners.name, taxId: partners.taxId }).from(partners).where(and(isNull(partners.archivedAt), isNull(partners.mergedIntoId)));
  const byKey = new Map<string, typeof all>();
  for (const p of all) {
    for (const key of [p.taxId ? `tax:${p.taxId}` : null, `name:${nameKey(p.name)}`]) {
      if (!key || key === "name:") continue;
      byKey.set(key, [...(byKey.get(key) ?? []), p]);
    }
  }
  const pairs = new Map<string, { a: string; b: string; reason: string }>();
  for (const [key, list] of byKey) {
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = [list[i]!.id, list[j]!.id].sort() as [string, string];
        if (onlyId && a !== onlyId && b !== onlyId) continue;
        const k = `${a}:${b}`;
        const reason = key.startsWith("tax:") ? "same_tax_id" : "same_name";
        if (!pairs.has(k) || reason === "same_tax_id") pairs.set(k, { a, b, reason });
      }
  }
  if (!pairs.size) return 0;
  const values = [...pairs.values()].map((p) => ({ partnerAId: p.a, partnerBId: p.b, reason: p.reason }));
  const inserted = await db.insert(partnerDuplicates).values(values).onConflictDoNothing().returning({ id: partnerDuplicates.id });
  return inserted.length;
}

export async function listDuplicates(db: Db, status: "open" | "not_duplicate" | "merged" = "open") {
  const a = alias(partners, "a");
  const b = alias(partners, "b");
  return db
    .select({ id: partnerDuplicates.id, reason: partnerDuplicates.reason, status: partnerDuplicates.status, a, b })
    .from(partnerDuplicates)
    .innerJoin(a, eq(a.id, partnerDuplicates.partnerAId))
    .innerJoin(b, eq(b.id, partnerDuplicates.partnerBId))
    .where(eq(partnerDuplicates.status, status))
    .orderBy(asc(a.name));
}

export async function countOpenDuplicates(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(partnerDuplicates).where(eq(partnerDuplicates.status, "open"));
  return r?.n ?? 0;
}

/**
 * A person's decision on a pair. "merged" keeps `keepId` and archives the other, pointing it at the one kept.
 * Later stages follow merged_into_id when they read old records.
 */
export async function decideDuplicate(db: Db, actorId: string, id: string, decision: { status: "not_duplicate" } | { status: "merged"; keepId: string }) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const [d] = await tx.select().from(partnerDuplicates).where(eq(partnerDuplicates.id, id));
    if (!d || d.status !== "open") throw new UserError("error.not_found");
    if (decision.status === "merged") {
      if (decision.keepId !== d.partnerAId && decision.keepId !== d.partnerBId) throw new UserError("error.invalid");
      const drop = decision.keepId === d.partnerAId ? d.partnerBId : d.partnerAId;
      await tx.update(partners).set({ mergedIntoId: decision.keepId, archivedAt: new Date() }).where(eq(partners.id, drop));
      // Other open pairs with the archived partner no longer apply.
      await tx.update(partnerDuplicates).set({ status: "not_duplicate", decidedBy: actorId, decidedAt: new Date() })
        .where(and(eq(partnerDuplicates.status, "open"), sql`${partnerDuplicates.id} <> ${id}`, or(eq(partnerDuplicates.partnerAId, drop), eq(partnerDuplicates.partnerBId, drop))));
    }
    await tx.update(partnerDuplicates).set({ status: decision.status, decidedBy: actorId, decidedAt: new Date() }).where(eq(partnerDuplicates.id, id));
  });
}
