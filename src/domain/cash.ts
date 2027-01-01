import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, type DbOrTx, withActor } from "@/db/client";
import {
  CASH_KINDS, type CashKind, ENTRY_STATUSES, OFFICIAL_STATUSES, approvalRules, bankLines, cashAccountCompanies, cashAccounts, cashDayCloses, cashEntries, cashEntryTypes,
  companies, costCentres, partners, projects, users,
} from "@/db/schema";
import { formatDate, formatMoney } from "@/lib/format";
import { holderBalance } from "./balances";
import { type ListSpec, type ListState, amountMatches, amountQuery, isDay, isUuid, oneOf } from "@/lib/list";
import { UserError } from "./errors";

/** Kinds a person enters one by one; transfers are entered as one document with two sides. */
export const SINGLE_KINDS = CASH_KINDS.filter((k) => k !== "transfer_in" && k !== "transfer_out" && k !== "opening");
/** Entries that count in a balance: approved ones, and cancelled ones (whose reversal cancels them out). */
const COUNTS = sql`${cashEntries.status} in ('approved','cancelled')`;

/** Today's date in Tashkent, as YYYY-MM-DD. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function day(v: string | undefined, key = "cash.bad_date"): string {
  const d = (v ?? "").trim();
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new UserError(key);
  if (d > today()) throw new UserError("cash.future_date");
  return d;
}

/** "1 250 000,50" or "1250000.5" → "1250000.50". Money is kept exact, never as a float. */
export function money(v: string | undefined, allowZero = false): string {
  const s = (v ?? "").replace(/[\s\u00a0']/g, "").replace(",", ".");
  if (!/^\d{1,18}(\.\d{1,2})?$/.test(s)) throw new UserError("cash.bad_amount");
  const [int, frac = ""] = s.split(".");
  const out = `${BigInt(int!).toString()}.${frac.padEnd(2, "0")}`;
  if (!allowZero && /^0\.00$/.test(out)) throw new UserError("cash.bad_amount");
  return out;
}

const text = (v?: string | null) => v?.trim() || null;

// ---- Accounts and balances ----

/** Accounts this person's companies use: their own, shared ones they are part of, and (for the owner's books) the founder's. */
export async function listAccounts(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  const owners = await db.select({ id: companies.id }).from(companies).where(and(eq(companies.kind, "owner"), inArray(companies.id, companyIds)));
  const links = await db.select().from(cashAccountCompanies).where(isNull(cashAccountCompanies.archivedAt));
  const accs = await db.select().from(cashAccounts).where(isNull(cashAccounts.archivedAt)).orderBy(asc(cashAccounts.name));
  const names = new Map((await db.select({ id: companies.id, n: sql<string>`coalesce(${companies.shortName}, ${companies.name})` }).from(companies)).map((c) => [c.id, c.n]));
  const visible = accs.map((a) => ({ ...a, companyIds: a.companyId ? [a.companyId] : links.filter((l) => l.cashAccountId === a.id).map((l) => l.companyId) }))
    .filter((a) => a.companyIds.some((c) => companyIds.includes(c)) || (a.companyIds.length === 0 && owners.length > 0));
  if (visible.length === 0) return [];
  const ids = visible.map((a) => a.id);
  const shares = await db.select({ accountId: cashEntries.cashAccountId, companyId: cashEntries.companyId, total: sql<string>`sum(${cashEntries.signedAmount})` })
    .from(cashEntries).where(and(inArray(cashEntries.cashAccountId, ids), COUNTS)).groupBy(cashEntries.cashAccountId, cashEntries.companyId);
  const drafts = await db.select({ accountId: cashEntries.cashAccountId, n: sql<number>`count(*)::int` })
    .from(cashEntries).where(and(inArray(cashEntries.cashAccountId, ids), eq(cashEntries.status, "draft"))).groupBy(cashEntries.cashAccountId);
  const closes = await db.select({ accountId: cashDayCloses.cashAccountId, day: sql<string>`max(${cashDayCloses.day})` })
    .from(cashDayCloses).where(and(inArray(cashDayCloses.cashAccountId, ids), isNull(cashDayCloses.reopenedAt))).groupBy(cashDayCloses.cashAccountId);
  return visible.map((a) => {
    const mine = shares.filter((s) => s.accountId === a.id);
    return {
      ...a,
      companyNames: a.companyIds.map((c) => names.get(c) ?? "?"),
      balance: sumMoney(mine.map((s) => s.total)),
      /** Each company's share of the balance. Below zero: it has spent another company's cash. */
      shares: a.ownership === "shared" ? a.companyIds.map((c) => ({ companyId: c, name: names.get(c) ?? "?", balance: sumMoney(mine.filter((s) => s.companyId === c).map((s) => s.total)) })) : [],
      drafts: drafts.find((d) => d.accountId === a.id)?.n ?? 0,
      closedUpTo: closes.find((c) => c.accountId === a.id)?.day ?? null,
    };
  });
}

/** Add exact decimals given as strings. */
export function sumMoney(xs: (string | null | undefined)[]): string {
  let cents = 0n;
  for (const x of xs) {
    if (!x) continue;
    const neg = x.startsWith("-");
    const [i, f = ""] = x.replace("-", "").split(".");
    const v = BigInt(i!) * 100n + BigInt((f + "00").slice(0, 2));
    cents += neg ? -v : v;
  }
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  return `${neg ? "-" : ""}${abs / 100n}.${(abs % 100n).toString().padStart(2, "0")}`;
}

export async function getAccount(db: DbOrTx, id: string) {
  const [a] = await db.select().from(cashAccounts).where(eq(cashAccounts.id, id));
  if (!a) return null;
  const links = await db.select({ companyId: cashAccountCompanies.companyId }).from(cashAccountCompanies)
    .where(and(eq(cashAccountCompanies.cashAccountId, id), isNull(cashAccountCompanies.archivedAt)));
  return { ...a, companyIds: a.companyId ? [a.companyId] : links.map((l) => l.companyId) };
}

/** Balance of an account at the end of `upTo` (or now). */
export async function balanceOf(db: DbOrTx, accountId: string, upTo?: string) {
  const [r] = await db.select({ total: sql<string>`coalesce(sum(${cashEntries.signedAmount}), 0)::numeric(20,2)::text` }).from(cashEntries)
    .where(and(eq(cashEntries.cashAccountId, accountId), COUNTS, upTo ? lte(cashEntries.entryDate, upTo) : undefined));
  return r?.total ?? "0.00";
}

/** An account's entries for a period, oldest first, with the balance after each counted entry. */
export async function ledger(db: Db, accountId: string, from: string, to: string) {
  const counter = alias(cashAccounts, "counter");
  const creator = alias(users, "creator");
  const opening = await db.select({ total: sql<string>`coalesce(sum(${cashEntries.signedAmount}), 0)::numeric(20,2)::text` }).from(cashEntries)
    .where(and(eq(cashEntries.cashAccountId, accountId), COUNTS, sql`${cashEntries.entryDate} < ${from}`));
  const rows = await db.select({
    e: cashEntries, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`, partnerName: partners.name, typeName: cashEntryTypes.name,
    projectName: projects.name, costCentreName: costCentres.name, counterName: counter.name, creatorName: creator.fullName,
  })
    .from(cashEntries)
    .innerJoin(companies, eq(companies.id, cashEntries.companyId))
    .leftJoin(partners, eq(partners.id, cashEntries.partnerId))
    .leftJoin(cashEntryTypes, eq(cashEntryTypes.id, cashEntries.entryTypeId))
    .leftJoin(projects, eq(projects.id, cashEntries.projectId))
    .leftJoin(costCentres, eq(costCentres.id, cashEntries.costCentreId))
    .leftJoin(counter, eq(counter.id, cashEntries.counterAccountId))
    .leftJoin(creator, eq(creator.id, cashEntries.createdBy))
    .where(and(eq(cashEntries.cashAccountId, accountId), gte(cashEntries.entryDate, from), lte(cashEntries.entryDate, to)))
    .orderBy(asc(cashEntries.entryDate), asc(cashEntries.createdAt), asc(cashEntries.id));
  let running = opening[0]?.total ?? "0.00";
  const out = rows.map((r) => {
    if (r.e.status !== "draft") running = sumMoney([running, r.e.signedAmount]);
    return { ...r.e, companyName: r.companyName, partnerName: r.partnerName, typeName: r.typeName, projectName: r.projectName,
      costCentreName: r.costCentreName, counterName: r.counterName, creatorName: r.creatorName, balanceAfter: r.e.status === "draft" ? null : running };
  });
  return { opening: opening[0]?.total ?? "0.00", rows: out, closing: running };
}

export type LedgerFilter = "from" | "to" | "kind" | "status" | "official" | "company" | "project" | "centre" | "type";
export const LEDGER_LIST: ListSpec<LedgerFilter> = {
  sorts: ["date", "amount"],
  defaultSort: "date",
  filters: {
    from: isDay, to: isDay, kind: oneOf(...CASH_KINDS), status: oneOf(...ENTRY_STATUSES), official: oneOf(...OFFICIAL_STATUSES),
    company: isUuid, project: (v) => v === "none" || isUuid(v), centre: isUuid, type: isUuid,
  },
};

/** The period a ledger view covers: the chosen dates, else the last 30 days up to today. */
export function ledgerPeriod(s: ListState<LedgerFilter>) {
  const to = s.f.to && s.f.to <= today() ? s.f.to : today();
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 30);
  const from = s.f.from && s.f.from <= to ? s.f.from : d.toISOString().slice(0, 10);
  return { from, to };
}

type LedgerRow = Awaited<ReturnType<typeof ledger>>["rows"][number];

/**
 * A ledger view with filters. The account's opening and closing balances, and each row's balance after it,
 * stay those of the whole account: a filter only hides rows. `shown` sums what is left on screen.
 */
export async function filteredLedger(db: Db, accountId: string, s: ListState<LedgerFilter>) {
  const { from, to } = ledgerPeriod(s);
  const book = await ledger(db, accountId, from, to);
  const f = s.f;
  const q = s.q.toLowerCase();
  const amount = amountQuery(s.q);
  const keep = (e: LedgerRow) =>
    (!f.kind || e.kind === f.kind) && (!f.status || e.status === f.status) && (!f.official || (e.status !== "draft" && e.officialStatus === f.official))
    && (!f.company || e.companyId === f.company) && (!f.type || e.entryTypeId === f.type) && (!f.centre || e.costCentreId === f.centre)
    && (!f.project || (f.project === "none" ? !e.projectId && !e.costCentreId : e.projectId === f.project))
    && (!q || [e.partnerName, e.typeName, e.projectName, e.costCentreName, e.counterName, e.payee, e.comment, e.creatorName, e.cancelReason]
      .some((x) => x?.toLowerCase().includes(q)) || amountMatches(amount, e.amount));
  let rows = book.rows.filter(keep);
  if (s.sort === "amount") rows = [...rows].sort((a, b) => Number(a.amount) - Number(b.amount));
  if (s.dir === "desc") rows = [...rows].reverse();
  // Drafts don't count yet; cancelled entries and their reversals both count, so together they make zero.
  const counted = rows.filter((e) => e.status !== "draft");
  return {
    ...book, from, to, rows,
    shown: {
      count: rows.length,
      in: sumMoney(counted.filter((e) => !e.signedAmount.startsWith("-")).map((e) => e.signedAmount)),
      out: sumMoney(counted.filter((e) => e.signedAmount.startsWith("-")).map((e) => e.signedAmount.slice(1))),
    },
  };
}

export async function getEntry(db: DbOrTx, id: string) {
  const [e] = await db.select().from(cashEntries).where(eq(cashEntries.id, id));
  return e ?? null;
}

// ---- Entering money ----

export type EntryInput = {
  accountId: string; companyId: string; date: string; kind: string; amount: string;
  partnerId?: string; entryTypeId?: string; projectId?: string; costCentreId?: string; payee?: string; comment?: string;
};

async function checkAccountCompany(db: DbOrTx, accountId: string, companyId: string) {
  const a = await getAccount(db, accountId);
  if (!a || a.archivedAt) throw new UserError("error.not_found");
  if (!a.companyIds.includes(companyId)) throw new UserError("cash.wrong_company");
  return a;
}

/** A new draft entry. Nothing counts in a balance until it is approved. */
export async function createEntry(db: Db, actorId: string, input: EntryInput) {
  const kind = input.kind as CashKind;
  if (!(SINGLE_KINDS as readonly string[]).includes(kind)) throw new UserError("error.invalid");
  const date = day(input.date);
  const amount = money(input.amount);
  await checkAccountCompany(db, input.accountId, input.companyId);
  const projectId = input.projectId || null;
  const costCentreId = input.costCentreId || null;
  if (projectId && costCentreId) throw new UserError("cash.one_destination");
  const comment = text(input.comment);
  const payee = text(input.payee);
  let partnerId = input.partnerId || null;
  let entryTypeId = input.entryTypeId || null;

  if (kind === "customer_in" || kind === "supplier_out") {
    if (!partnerId) throw new UserError("cash.needs_partner");
  } else partnerId = null;

  if (kind === "expense" || kind === "other_income") {
    if (!entryTypeId) throw new UserError("cash.needs_type");
    const [type] = await db.select().from(cashEntryTypes).where(eq(cashEntryTypes.id, entryTypeId));
    if (!type || type.archivedAt) throw new UserError("error.not_found");
    if (type.direction !== (kind === "expense" ? "expense" : "income")) throw new UserError("cash.wrong_type");
    if (type.needsComment && !comment) throw new UserError("cash.needs_comment");
    if (kind === "expense" && !projectId && !costCentreId) throw new UserError("cash.needs_destination");
    if (projectId && !type.places.includes("project")) throw new UserError("cash.place_not_allowed");
    if (costCentreId) {
      const [cc] = await db.select().from(costCentres).where(eq(costCentres.id, costCentreId));
      if (!cc || cc.archivedAt) throw new UserError("error.not_found");
      if (cc.companyId !== input.companyId) throw new UserError("cash.cost_centre_company");
      if (!type.places.includes(cc.kind === "workshop" ? "workshop" : "overhead")) throw new UserError("cash.place_not_allowed");
    }
  } else {
    entryTypeId = null;
    if (costCentreId) {
      const [cc] = await db.select().from(costCentres).where(eq(costCentres.id, costCentreId));
      if (!cc || cc.companyId !== input.companyId) throw new UserError("cash.cost_centre_company");
    }
  }
  if (kind === "salary" && !payee) throw new UserError("cash.needs_payee");
  if (projectId) {
    const [p] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, projectId), isNull(projects.archivedAt)));
    if (!p) throw new UserError("error.not_found");
  }

  const [row] = await withActor(db, { userId: actorId }, (tx) => tx.insert(cashEntries).values({
    companyId: input.companyId, cashAccountId: input.accountId, entryDate: date, kind, amount, partnerId, entryTypeId,
    projectId, costCentreId, payee, comment, createdBy: actorId,
  }).returning({ id: cashEntries.id }));
  return row!.id;
}

export type TransferInput = { fromAccountId: string; fromCompanyId: string; toAccountId: string; toCompanyId: string; date: string; amount: string; comment?: string };

/** One document that moves both sides at once: two draft entries with one transfer id. */
export async function createTransfer(db: Db, actorId: string, input: TransferInput) {
  // Within one account, only a shared kassa's share moving from one company to another makes sense.
  const shareMove = input.fromAccountId === input.toAccountId;
  if (shareMove && input.fromCompanyId === input.toCompanyId) throw new UserError("cash.same_account");
  const date = day(input.date);
  const amount = money(input.amount);
  await checkAccountCompany(db, input.fromAccountId, input.fromCompanyId);
  await checkAccountCompany(db, input.toAccountId, input.toCompanyId);
  const transferId = randomUUID();
  const comment = text(input.comment);
  // No money moves in a share move, so it is never for the official books.
  const official = shareMove ? { officialStatus: "not_official" as const, officialNote: "Касса улушини бир компаниядан бошқасига ўтказиш" } : {};
  await withActor(db, { userId: actorId }, (tx) => tx.insert(cashEntries).values([
    { companyId: input.fromCompanyId, cashAccountId: input.fromAccountId, counterAccountId: input.toAccountId, kind: "transfer_out", entryDate: date, amount, transferId, comment, createdBy: actorId, ...official },
    { companyId: input.toCompanyId, cashAccountId: input.toAccountId, counterAccountId: input.fromAccountId, kind: "transfer_in", entryDate: date, amount, transferId, comment, createdBy: actorId, ...official },
  ]));
  return transferId;
}

/** The entry and, for a transfer, its other side. */
async function withSides(db: DbOrTx, id: string) {
  const e = await getEntry(db, id);
  if (!e) throw new UserError("error.not_found");
  if (!e.transferId) return [e];
  return db.select().from(cashEntries).where(and(eq(cashEntries.transferId, e.transferId), e.reversalOfId ? sql`${cashEntries.reversalOfId} is not null` : isNull(cashEntries.reversalOfId)));
}

/**
 * Maker and checker: when an approval rule for cash covers this amount, the person who entered it
 * can't approve it too.
 */
async function needsSecondPerson(db: DbOrTx, companyId: string, amount: string) {
  const [r] = await db.select({ id: approvalRules.id }).from(approvalRules).where(and(
    eq(approvalRules.area, "cash"), eq(approvalRules.action, "approve"), isNull(approvalRules.archivedAt),
    or(isNull(approvalRules.companyId), eq(approvalRules.companyId, companyId)),
    sql`${approvalRules.minAmount} is not null and ${approvalRules.minAmount} <= ${amount}::numeric`,
  )).limit(1);
  return !!r;
}

export async function approveEntry(db: Db, actorId: string, id: string) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const sides = await withSides(tx, id);
    for (const e of sides) {
      if (e.status !== "draft") throw new UserError("cash.not_draft");
      if (e.createdBy === actorId && await needsSecondPerson(tx, e.companyId, e.amount)) throw new UserError("cash.needs_second_person");
    }
    await tx.update(cashEntries).set({ status: "approved", approvedBy: actorId, approvedAt: new Date() })
      .where(inArray(cashEntries.id, sides.map((e) => e.id)));
    // A payment may not take a project or the workshop below zero: the money has to come from a loan first.
    for (const e of sides) {
      if (!e.signedAmount.startsWith("-") || (!e.projectId && !e.costCentreId)) continue;
      const holder = await holderOf(tx, e.projectId, e.costCentreId);
      if (!holder) continue;
      const left = await holderBalance(tx, holder.holder);
      if (left.startsWith("-")) throw new UserError("cash.project_short", { name: holder.name, short: formatMoney(left.slice(1)) });
    }
  });
}

/** The project or workshop an entry is booked to; other cost centres are the company's shared money. */
async function holderOf(db: DbOrTx, projectId: string | null, costCentreId: string | null) {
  if (projectId) {
    const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
    return p ? { name: p.name, holder: { companyId: p.companyId, projectId: p.id, costCentreId: null } } : null;
  }
  const [cc] = await db.select().from(costCentres).where(eq(costCentres.id, costCentreId!));
  return cc?.kind === "workshop" ? { name: cc.name, holder: { companyId: cc.companyId, projectId: null, costCentreId: cc.id } } : null;
}

/**
 * A draft is simply cancelled. An approved entry is cancelled and reversed: a new approved entry on `on`
 * (today by default) takes its money back out, so the days already counted stay as they were.
 */
export async function cancelEntry(db: Db, actorId: string, id: string, reason: string, on = today()) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  const date = day(on);
  await withActor(db, { userId: actorId }, async (tx) => {
    const sides = await withSides(tx, id);
    if (sides.some((e) => e.status === "cancelled")) throw new UserError("cash.already_cancelled");
    if (sides.some((e) => e.reversalOfId)) throw new UserError("cash.reversal_fixed");
    const approved = sides[0]!.status === "approved";
    await tx.update(cashEntries).set({ status: "cancelled", cancelledBy: actorId, cancelledAt: new Date(), cancelReason: why })
      .where(inArray(cashEntries.id, sides.map((e) => e.id)));
    // The bank's line still happened: it waits for the right record again.
    await tx.update(bankLines).set({ status: "unmatched", cashEntryId: null, matchedBy: null }).where(inArray(bankLines.cashEntryId, sides.map((e) => e.id)));
    if (!approved) return;
    const transferId = sides[0]!.transferId ? randomUUID() : null;
    await tx.insert(cashEntries).values(sides.map((e) => ({
      companyId: e.companyId, cashAccountId: e.cashAccountId, entryDate: date, kind: e.kind, amount: e.amount, partnerId: e.partnerId,
      entryTypeId: e.entryTypeId, projectId: e.projectId, costCentreId: e.costCentreId, counterAccountId: e.counterAccountId, transferId,
      payee: e.payee, comment: why, status: "approved" as const, createdBy: actorId, approvedBy: actorId, approvedAt: new Date(), reversalOfId: e.id,
      // A reversal of something already in the official books needs posting too; otherwise it follows the original.
      officialStatus: e.officialStatus === "not_official" ? "not_official" as const : "no_documents" as const,
      officialNote: e.officialStatus === "not_official" ? e.officialNote : null,
    })));
  });
}

// ---- Closing the day ----

/** The cashier's count: locks every entry of the account up to and including `day`. */
export async function closeDay(db: Db, actorId: string, input: { accountId: string; day: string; counted: string; note?: string }) {
  const d = day(input.day);
  const counted = money(input.counted, true);
  const note = text(input.note);
  await withActor(db, { userId: actorId }, async (tx) => {
    const [drafts] = await tx.select({ n: sql<number>`count(*)::int` }).from(cashEntries)
      .where(and(eq(cashEntries.cashAccountId, input.accountId), eq(cashEntries.status, "draft"), lte(cashEntries.entryDate, d)));
    if ((drafts?.n ?? 0) > 0) throw new UserError("cash.drafts_open", { n: drafts!.n });
    const [last] = await tx.select({ day: sql<string | null>`max(${cashDayCloses.day})` }).from(cashDayCloses)
      .where(and(eq(cashDayCloses.cashAccountId, input.accountId), isNull(cashDayCloses.reopenedAt)));
    if (last?.day && last.day >= d) throw new UserError("cash.already_closed", { day: formatDate(last.day) });
    const expected = await balanceOf(tx, input.accountId, d);
    if (counted !== expected && !note) throw new UserError("cash.difference_needs_note");
    await tx.insert(cashDayCloses).values({ cashAccountId: input.accountId, day: d, expected, counted, note, closedBy: actorId });
  });
}

/** Reopen the latest close of an account, with a reason. Older closes are reopened one by one, newest first. */
export async function reopenDay(db: Db, actorId: string, closeId: string, reason: string) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, async (tx) => {
    const [c] = await tx.select().from(cashDayCloses).where(eq(cashDayCloses.id, closeId));
    if (!c || c.reopenedAt) throw new UserError("error.not_found");
    const [later] = await tx.select({ id: cashDayCloses.id }).from(cashDayCloses)
      .where(and(eq(cashDayCloses.cashAccountId, c.cashAccountId), isNull(cashDayCloses.reopenedAt), sql`${cashDayCloses.day} > ${c.day}`)).limit(1);
    if (later) throw new UserError("cash.reopen_latest");
    await tx.update(cashDayCloses).set({ reopenedAt: new Date(), reopenedBy: actorId, reopenReason: why }).where(eq(cashDayCloses.id, closeId));
  });
}

export async function listCloses(db: Db, accountId: string, limit = 30) {
  const closer = alias(users, "closer");
  const reopener = alias(users, "reopener");
  const rows = await db.select({ c: cashDayCloses, closedByName: closer.fullName, reopenedByName: reopener.fullName }).from(cashDayCloses)
    .leftJoin(closer, eq(closer.id, cashDayCloses.closedBy)).leftJoin(reopener, eq(reopener.id, cashDayCloses.reopenedBy))
    .where(eq(cashDayCloses.cashAccountId, accountId)).orderBy(desc(cashDayCloses.day), desc(cashDayCloses.createdAt)).limit(limit);
  return rows.map((r) => ({ ...r.c, closedByName: r.closedByName, reopenedByName: r.reopenedByName }));
}

/** Choices for the entry form. */
export async function entryFormLists(db: Db, companyIds: string[]) {
  const [types, ccs, projs, parts] = await Promise.all([
    db.select().from(cashEntryTypes).where(isNull(cashEntryTypes.archivedAt)).orderBy(asc(cashEntryTypes.name)),
    db.select().from(costCentres).where(and(isNull(costCentres.archivedAt), inArray(costCentres.companyId, companyIds.length ? companyIds : [randomUUID()]))).orderBy(asc(costCentres.name)),
    db.select({ id: projects.id, name: projects.name, companyId: projects.companyId }).from(projects)
      .where(and(isNull(projects.archivedAt), inArray(projects.companyId, companyIds.length ? companyIds : [randomUUID()]))).orderBy(asc(projects.name)),
    db.select({ id: partners.id, name: partners.name, isCustomer: partners.isCustomer, isSupplier: partners.isSupplier }).from(partners)
      .where(isNull(partners.archivedAt)).orderBy(asc(partners.name)),
  ]);
  return { types, costCentres: ccs, projects: projs, partners: parts };
}

