import { and, asc, eq, isNull } from "drizzle-orm";
import { type Db, withActor } from "@/db/client";
import { COST_CENTRE_KINDS, COST_PLACES, cashAccountCompanies, cashAccounts, cashEntryTypes, companies, costCentres } from "@/db/schema";
import { UserError } from "./errors";

const CODE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const name2 = (n: string) => {
  const v = n.trim();
  if (v.length < 2) throw new UserError("error.invalid");
  return v;
};

// ---- Cost centres: the internal destinations (workshop, office, transport, management) ----

export async function listCostCentres(db: Db) {
  const rows = await db.select({ cc: costCentres, companyName: companies.shortName, companyFull: companies.name })
    .from(costCentres).innerJoin(companies, eq(companies.id, costCentres.companyId))
    .where(isNull(companies.archivedAt)).orderBy(asc(companies.name), asc(costCentres.name));
  return rows.map((r) => ({ ...r.cc, companyName: r.companyName ?? r.companyFull }));
}

export async function createCostCentre(db: Db, actorId: string, input: { companyId: string; code: string; name: string; kind: string }) {
  const code = input.code.trim().toLowerCase();
  if (!CODE.test(code)) throw new UserError("error.code");
  if (!(COST_CENTRE_KINDS as readonly string[]).includes(input.kind)) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.insert(costCentres).values({
    companyId: input.companyId, code, name: name2(input.name), kind: input.kind as (typeof COST_CENTRE_KINDS)[number],
  }));
}

export async function renameCostCentre(db: Db, actorId: string, id: string, name: string) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(costCentres).set({ name: name2(name) }).where(eq(costCentres.id, id)));
}

export async function setCostCentreArchived(db: Db, actorId: string, id: string, archived: boolean) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(costCentres).set({ archivedAt: archived ? new Date() : null }).where(eq(costCentres.id, id)));
}

// ---- Expense and other-income types ----

export type EntryTypeInput = { code?: string; name: string; direction?: string; places: string[]; needsComment: boolean };

function places(p: string[]) {
  const v = [...new Set(p)].filter((x) => (COST_PLACES as readonly string[]).includes(x));
  if (v.length === 0) throw new UserError("error.places");
  return v;
}

export async function listEntryTypes(db: Db) {
  return db.select().from(cashEntryTypes).orderBy(asc(cashEntryTypes.direction), asc(cashEntryTypes.name));
}

export async function createEntryType(db: Db, actorId: string, input: EntryTypeInput) {
  const code = (input.code ?? "").trim().toLowerCase();
  if (!CODE.test(code)) throw new UserError("error.code");
  if (input.direction !== "expense" && input.direction !== "income") throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.insert(cashEntryTypes).values({
    code, name: name2(input.name), direction: input.direction as "expense" | "income", places: places(input.places), needsComment: input.needsComment,
  }));
}

/** Name, places and the comment rule can change; code and direction stay. */
export async function updateEntryType(db: Db, actorId: string, id: string, input: EntryTypeInput) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(cashEntryTypes).set({
    name: name2(input.name), places: places(input.places), needsComment: input.needsComment,
  }).where(eq(cashEntryTypes.id, id)));
}

export async function setEntryTypeArchived(db: Db, actorId: string, id: string, archived: boolean) {
  await withActor(db, { userId: actorId }, (tx) => tx.update(cashEntryTypes).set({ archivedAt: archived ? new Date() : null }).where(eq(cashEntryTypes.id, id)));
}

// ---- Kassas shared by several companies ----

export async function listSharedAccounts(db: Db) {
  const accs = await db.select().from(cashAccounts).where(and(eq(cashAccounts.ownership, "shared"), isNull(cashAccounts.archivedAt))).orderBy(asc(cashAccounts.name));
  const links = await db.select().from(cashAccountCompanies).where(isNull(cashAccountCompanies.archivedAt));
  return accs.map((a) => ({ ...a, companyIds: links.filter((l) => l.cashAccountId === a.id).map((l) => l.companyId) }));
}

/** Which companies share this kassa. Links that are taken away are archived, so history keeps them. */
export async function setAccountCompanies(db: Db, actorId: string, accountId: string, companyIds: string[]) {
  const want = new Set(companyIds);
  await withActor(db, { userId: actorId }, async (tx) => {
    const [acc] = await tx.select().from(cashAccounts).where(eq(cashAccounts.id, accountId));
    if (!acc || acc.ownership !== "shared") throw new UserError("error.not_found");
    if (want.size === 1) throw new UserError("error.shared_two");
    const cur = await tx.select().from(cashAccountCompanies).where(eq(cashAccountCompanies.cashAccountId, accountId));
    for (const l of cur) {
      const keep = want.has(l.companyId);
      if (keep && l.archivedAt) await tx.update(cashAccountCompanies).set({ archivedAt: null }).where(eq(cashAccountCompanies.id, l.id));
      if (!keep && !l.archivedAt) await tx.update(cashAccountCompanies).set({ archivedAt: new Date() }).where(eq(cashAccountCompanies.id, l.id));
      want.delete(l.companyId);
    }
    if (want.size) await tx.insert(cashAccountCompanies).values([...want].map((companyId) => ({ cashAccountId: accountId, companyId })));
  });
}
