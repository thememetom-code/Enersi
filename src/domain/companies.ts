import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { type Db, type Tx, withActor } from "@/db/client";
import { companies, companyBankAccounts, companyDetails, groups, investorShares, investors } from "@/db/schema";
import { UserError } from "./errors";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function assertDate(d: string) {
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new UserError("error.date");
}

export async function listCompanies(db: Db) {
  const list = await db.select().from(companies).orderBy(asc(companies.kind), asc(companies.name));
  const details = await db.select().from(companyDetails).where(and(isNull(companyDetails.validTo), isNull(companyDetails.archivedAt)));
  const banks = await db.select().from(companyBankAccounts).where(and(isNull(companyBankAccounts.validTo), isNull(companyBankAccounts.archivedAt)));
  return list.map((c) => ({ ...c, details: details.find((d) => d.companyId === c.id) ?? null, banks: banks.filter((b) => b.companyId === c.id) }));
}

export async function getCompany(db: Db, id: string) {
  const [c] = await db.select().from(companies).where(eq(companies.id, id));
  if (!c) return null;
  const details = await db.select().from(companyDetails).where(and(eq(companyDetails.companyId, id), isNull(companyDetails.archivedAt))).orderBy(asc(companyDetails.validFrom));
  const banks = await db.select().from(companyBankAccounts).where(and(eq(companyBankAccounts.companyId, id), isNull(companyBankAccounts.archivedAt))).orderBy(asc(companyBankAccounts.validFrom));
  return { ...c, details, banks };
}

export async function createCompany(db: Db, actorId: string, input: { name: string; code: string; kind: "company" | "owner" }) {
  const name = input.name.trim();
  const code = input.code.trim().toLowerCase();
  if (!name) throw new UserError("error.invalid");
  if (!/^[a-z0-9-]{2,40}$/.test(code)) throw new UserError("error.code");
  return withActor(db, { userId: actorId }, async (tx) => {
    const [g] = await tx.select({ id: groups.id }).from(groups).limit(1);
    const [c] = await tx.insert(companies).values({ groupId: g!.id, name, code, kind: input.kind }).returning({ id: companies.id });
    return c!.id;
  });
}

export async function renameCompany(db: Db, actorId: string, id: string, name: string, shortName?: string) {
  if (!name.trim()) throw new UserError("error.invalid");
  const short = shortName?.trim() || null;
  if (short && short.length > 40) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.update(companies).set({ name: name.trim(), shortName: short }).where(eq(companies.id, id)));
}

/** New legal details from a date. The previous version ends that day (end dates are exclusive), so past values stay. */
export async function setCompanyDetails(
  db: Db, actorId: string, companyId: string,
  input: { legalForm?: string; taxId?: string; address?: string; validFrom: string },
) {
  assertDate(input.validFrom);
  const taxId = input.taxId?.replace(/\s/g, "") || null;
  if (taxId && !/^\d{9}$/.test(taxId)) throw new UserError("error.tax_id");
  await withActor(db, { userId: actorId }, async (tx) => {
    await closeCurrent(tx, companyId, input.validFrom);
    await tx.insert(companyDetails).values({
      companyId, legalForm: input.legalForm?.trim() || null, taxId, address: input.address?.trim() || null, validFrom: input.validFrom,
    });
  });
}

async function closeCurrent(tx: Tx, companyId: string, from: string) {
  const [cur] = await tx.select().from(companyDetails).where(and(eq(companyDetails.companyId, companyId), isNull(companyDetails.validTo), isNull(companyDetails.archivedAt)));
  if (!cur) return;
  if (from <= cur.validFrom) throw new UserError("error.date_after", { date: cur.validFrom });
  await tx.update(companyDetails).set({ validTo: from }).where(eq(companyDetails.id, cur.id));
}

export async function addBankAccount(db: Db, actorId: string, companyId: string, input: { bankName: string; bankCode?: string; accountNumber: string; validFrom: string }) {
  assertDate(input.validFrom);
  const accountNumber = input.accountNumber.replace(/\s/g, "");
  if (!/^\d{20}$/.test(accountNumber)) throw new UserError("error.account_number");
  const bankCode = input.bankCode?.replace(/\s/g, "") || null;
  if (bankCode && !/^\d{5}$/.test(bankCode)) throw new UserError("error.bank_code");
  if (!input.bankName.trim()) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.insert(companyBankAccounts).values({ companyId, bankName: input.bankName.trim(), bankCode, accountNumber, validFrom: input.validFrom }));
}

export async function closeBankAccount(db: Db, actorId: string, id: string, validTo: string) {
  assertDate(validTo);
  await withActor(db, { userId: actorId }, async (tx) => {
    const [b] = await tx.select().from(companyBankAccounts).where(eq(companyBankAccounts.id, id));
    if (!b) throw new UserError("error.not_found");
    if (validTo <= b.validFrom) throw new UserError("error.date_after", { date: b.validFrom });
    await tx.update(companyBankAccounts).set({ validTo }).where(eq(companyBankAccounts.id, id));
  });
}

// ---------------------------------------------------------------- investors

export async function listInvestors(db: Db) {
  const list = await db.select().from(investors).orderBy(asc(investors.fullName));
  const shares = await db
    .select({ s: investorShares, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})` })
    .from(investorShares)
    .innerJoin(companies, eq(companies.id, investorShares.companyId))
    .where(isNull(investorShares.archivedAt))
    .orderBy(asc(investorShares.validFrom));
  return list.map((i) => ({ ...i, shares: shares.filter((s) => s.s.investorId === i.id).map((s) => ({ ...s.s, companyName: s.companyName })) }));
}

export async function createInvestor(db: Db, actorId: string, input: { fullName: string; phone?: string; note?: string }) {
  const fullName = input.fullName.trim();
  if (fullName.length < 2) throw new UserError("error.invalid");
  return withActor(db, { userId: actorId }, async (tx) => {
    const [i] = await tx.insert(investors).values({ fullName, phone: input.phone?.trim() || null, note: input.note?.trim() || null }).returning({ id: investors.id });
    return i!.id;
  });
}

export async function updateInvestor(db: Db, actorId: string, id: string, input: { fullName: string; phone?: string; note?: string }) {
  const fullName = input.fullName.trim();
  if (fullName.length < 2) throw new UserError("error.invalid");
  await withActor(db, { userId: actorId }, (tx) => tx.update(investors).set({ fullName, phone: input.phone?.trim() || null, note: input.note?.trim() || null }).where(eq(investors.id, id)));
}

/**
 * Set an investor's share in a company from a date. The current share (if any) ends that day.
 * A share of 0 just ends the current one. Totals over 100% are refused by the database.
 */
export async function setInvestorShare(db: Db, actorId: string, input: { investorId: string; companyId: string; percent: string; validFrom: string }) {
  assertDate(input.validFrom);
  const pct = input.percent.replace(",", ".").trim();
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(pct) || Number(pct) > 100) throw new UserError("error.percent");
  await withActor(db, { userId: actorId }, async (tx) => {
    const [cur] = await tx.select().from(investorShares).where(and(
      eq(investorShares.investorId, input.investorId), eq(investorShares.companyId, input.companyId),
      isNull(investorShares.validTo), isNull(investorShares.archivedAt),
    ));
    if (cur) {
      if (input.validFrom <= cur.validFrom) throw new UserError("error.date_after", { date: cur.validFrom });
      await tx.update(investorShares).set({ validTo: input.validFrom }).where(eq(investorShares.id, cur.id));
    } else if (Number(pct) === 0) {
      throw new UserError("error.no_share");
    }
    if (Number(pct) > 0) {
      await tx.insert(investorShares).values({ investorId: input.investorId, companyId: input.companyId, sharePercent: pct, validFrom: input.validFrom });
    }
  });
}
