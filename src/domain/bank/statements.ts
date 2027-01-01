import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, type DbOrTx, withActor } from "@/db/client";
import { bankImports, bankLines, cashAccounts, cashDayCloses, cashEntries, partners, users } from "@/db/schema";
import { type EntryInput, createEntry, sumMoney } from "../cash";
import { type ListSpec, type ListState, amountQuery, isDay, likeText, oneOf } from "@/lib/list";
import { UserError } from "../errors";
import { fileHash, parseStatement } from "./parse";

/** How far apart the bank's date and the cash entry's date may be for a match. */
export const MATCH_DAYS = 5;
const MAX_BYTES = 10 * 1024 * 1024;

type Line = typeof bankLines.$inferSelect;

async function bankAccount(db: DbOrTx, id: string) {
  const [a] = await db.select().from(cashAccounts).where(eq(cashAccounts.id, id));
  if (!a || a.archivedAt) throw new UserError("error.not_found");
  if (a.kind !== "bank" && a.kind !== "card") throw new UserError("bank.not_bank");
  return a;
}

/** The last day closed on an account: nothing may be entered on or before it. */
async function closedUpTo(db: DbOrTx, accountId: string) {
  const [c] = await db.select({ day: sql<string | null>`max(${cashDayCloses.day})::text` }).from(cashDayCloses)
    .where(and(eq(cashDayCloses.cashAccountId, accountId), isNull(cashDayCloses.reopenedAt)));
  return c?.day ?? null;
}

/**
 * Loads a statement file into a bank account. Lines already loaded from an earlier, overlapping statement are
 * skipped. Each new line is matched to a cash entry, or becomes a draft when the partner is known by tax number.
 */
export async function importStatement(db: Db, actorId: string, accountId: string, file: { name: string; bytes: Buffer }) {
  if (file.bytes.length > MAX_BYTES) throw new UserError("bank.too_big");
  const account = await bankAccount(db, accountId);
  const st = await parseStatement(file.bytes, file.name);
  if (st.lines.length === 0) throw new UserError("bank.no_lines");
  const hash = fileHash(file.bytes);
  return withActor(db, { userId: actorId }, async (tx) => {
    if (st.accountNumber) {
      if (account.bankAccountNumber && account.bankAccountNumber !== st.accountNumber) throw new UserError("bank.wrong_account", { number: account.bankAccountNumber });
      const [other] = await tx.select({ name: cashAccounts.name }).from(cashAccounts)
        .where(and(eq(cashAccounts.bankAccountNumber, st.accountNumber), sql`${cashAccounts.id} <> ${accountId}`));
      if (other) throw new UserError("bank.number_elsewhere", { account: other.name });
      if (!account.bankAccountNumber) await tx.update(cashAccounts).set({ bankAccountNumber: st.accountNumber }).where(eq(cashAccounts.id, accountId));
    }
    const [same] = await tx.select({ id: bankImports.id }).from(bankImports).where(and(eq(bankImports.cashAccountId, accountId), eq(bankImports.fileHash, hash)));
    if (same) throw new UserError("bank.same_file");
    const known = new Set((await tx.select({ h: bankLines.lineHash }).from(bankLines)
      .where(and(eq(bankLines.cashAccountId, accountId), inArray(bankLines.lineHash, st.lines.map((l) => l.hash))))).map((r) => r.h));
    const fresh = st.lines.filter((l) => !known.has(l.hash));
    const [imp] = await tx.insert(bankImports).values({
      cashAccountId: accountId, fileName: file.name.slice(0, 200), fileHash: hash, format: st.format, periodFrom: st.periodFrom, periodTo: st.periodTo,
      openingBalance: st.openingBalance, closingBalance: st.closingBalance, lineCount: st.lines.length, newLines: fresh.length, uploadedBy: actorId,
    }).returning();
    const taxIds = [...new Set(fresh.map((l) => l.counterpartyTaxId).filter((x): x is string => !!x))];
    const byTax = new Map(taxIds.length === 0 ? [] : (await tx.select({ id: partners.id, taxId: partners.taxId }).from(partners)
      .where(and(inArray(partners.taxId, taxIds), isNull(partners.archivedAt), isNull(partners.mergedIntoId)))).map((p) => [p.taxId!, p.id]));
    const inserted = fresh.length === 0 ? [] : await tx.insert(bankLines).values(fresh.map((l) => ({
      importId: imp!.id, cashAccountId: accountId, lineDate: l.date, direction: l.direction, amount: l.amount, docNumber: l.docNumber,
      counterpartyName: l.counterpartyName, counterpartyTaxId: l.counterpartyTaxId, counterpartyAccount: l.counterpartyAccount,
      purpose: l.purpose, lineHash: l.hash, partnerId: l.counterpartyTaxId ? byTax.get(l.counterpartyTaxId) ?? null : null,
    }))).returning();
    let matched = 0, drafts = 0;
    const closed = await closedUpTo(tx, accountId);
    for (const line of inserted.sort((a, b) => a.lineDate.localeCompare(b.lineDate))) {
      const entryId = await bestMatch(tx, line);
      if (entryId) {
        await tx.update(bankLines).set({ status: "matched", cashEntryId: entryId, matchedBy: actorId }).where(eq(bankLines.id, line.id));
        matched++;
      } else if (line.partnerId && account.companyId && (!closed || line.lineDate > closed)) {
        // A known partner: the payment is a customer receipt or a supplier payment, entered as a draft to complete.
        const [e] = await tx.insert(cashEntries).values({
          companyId: account.companyId, cashAccountId: accountId, entryDate: line.lineDate, kind: line.direction === "in" ? "customer_in" : "supplier_out",
          amount: line.amount, partnerId: line.partnerId, comment: line.purpose ?? line.counterpartyName, createdBy: actorId,
        }).returning({ id: cashEntries.id });
        await tx.update(bankLines).set({ status: "matched", cashEntryId: e!.id, matchedBy: actorId }).where(eq(bankLines.id, line.id));
        drafts++;
      }
    }
    return { importId: imp!.id, lines: st.lines.length, fresh: fresh.length, matched, drafts, unmatched: fresh.length - matched - drafts, skipped: st.skipped };
  });
}

/** Cash entries a line could be: same account and signed amount, within the days allowed, not matched yet. */
async function candidates(db: DbOrTx, line: Line, days: number) {
  return db.select({ e: cashEntries }).from(cashEntries).where(and(
    eq(cashEntries.cashAccountId, line.cashAccountId), sql`${cashEntries.signedAmount} = ${line.signedAmount}::numeric`,
    sql`${cashEntries.status} in ('draft','approved')`, isNull(cashEntries.reversalOfId),
    sql`abs(${cashEntries.entryDate} - ${line.lineDate}::date) <= ${days}`,
    sql`not exists (select 1 from core.bank_lines b where b.cash_entry_id = ${cashEntries.id})`,
  )).then((r) => r.map((x) => x.e));
}

/** One clear best candidate: the same partner first, then the closest date. Ties are left for a person. */
async function bestMatch(db: DbOrTx, line: Line) {
  const list = await candidates(db, line, MATCH_DAYS);
  if (list.length === 0) return null;
  const score = (e: (typeof list)[number]) =>
    (line.partnerId && e.partnerId === line.partnerId ? 100 : 0) - Math.abs(Date.parse(e.entryDate) - Date.parse(line.lineDate)) / 86_400_000;
  const ranked = list.map((e) => ({ e, s: score(e) })).sort((a, b) => b.s - a.s);
  if (ranked.length > 1 && ranked[0]!.s === ranked[1]!.s) return null;
  return ranked[0]!.e.id;
}

async function getLine(db: DbOrTx, id: string) {
  const [l] = await db.select().from(bankLines).where(eq(bankLines.id, id));
  if (!l) throw new UserError("error.not_found");
  return l;
}

/** A person links a line to an entry: same account and the same amount, in the same direction. */
export async function linkLine(db: Db, actorId: string, lineId: string, entryId: string) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLine(tx, lineId);
    if (l.status !== "unmatched") throw new UserError("bank.line_done");
    const [e] = await tx.select().from(cashEntries).where(eq(cashEntries.id, entryId));
    if (!e || e.cashAccountId !== l.cashAccountId || e.status === "cancelled" || e.reversalOfId) throw new UserError("error.not_found");
    if (e.signedAmount !== l.signedAmount) throw new UserError("bank.amount_differs");
    const [taken] = await tx.select({ id: bankLines.id }).from(bankLines).where(eq(bankLines.cashEntryId, entryId));
    if (taken) throw new UserError("bank.entry_taken");
    await tx.update(bankLines).set({ status: "matched", cashEntryId: entryId, matchedBy: actorId }).where(eq(bankLines.id, lineId));
  });
}

/** A new draft for a line nobody entered, with the line's date, amount and direction, then linked. */
export async function entryForLine(db: Db, actorId: string, lineId: string, input: Omit<EntryInput, "accountId" | "date" | "amount">) {
  const l = await getLine(db, lineId);
  if (l.status !== "unmatched") throw new UserError("bank.line_done");
  const incoming = ["customer_in", "founder_in", "other_income"].includes(input.kind);
  if (incoming !== (l.direction === "in")) throw new UserError("bank.wrong_direction");
  const id = await createEntry(db, actorId, { ...input, accountId: l.cashAccountId, date: l.lineDate, amount: l.amount, comment: input.comment || l.purpose || undefined });
  await linkLine(db, actorId, lineId, id);
  return id;
}

export async function unlinkLine(db: Db, actorId: string, lineId: string) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLine(tx, lineId);
    if (l.status !== "matched") throw new UserError("bank.line_done");
    await tx.update(bankLines).set({ status: "unmatched", cashEntryId: null, matchedBy: null }).where(eq(bankLines.id, lineId));
  });
}

/** Only for lines that are no money event of this account (a mistaken bank line reversed the next day). */
export async function ignoreLine(db: Db, actorId: string, lineId: string, reason: string) {
  const why = reason.trim();
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLine(tx, lineId);
    if (l.status !== "unmatched") throw new UserError("bank.line_done");
    await tx.update(bankLines).set({ status: "ignored", ignoreReason: why, matchedBy: actorId }).where(eq(bankLines.id, lineId));
  });
}

export async function unignoreLine(db: Db, actorId: string, lineId: string) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLine(tx, lineId);
    if (l.status !== "ignored") throw new UserError("bank.line_done");
    await tx.update(bankLines).set({ status: "unmatched", ignoreReason: null, matchedBy: null }).where(eq(bankLines.id, lineId));
  });
}

/** The account's ledger balance at the end of a day: approved entries (and cancelled ones with their reversals). */
async function balanceAt(db: DbOrTx, accountId: string, day: string) {
  const [r] = await db.select({ s: sql<string>`coalesce(sum(${cashEntries.signedAmount}), 0)::numeric(20,2)::text` }).from(cashEntries)
    .where(and(eq(cashEntries.cashAccountId, accountId), sql`${cashEntries.status} in ('approved','cancelled')`, sql`${cashEntries.entryDate} <= ${day}::date`));
  return r?.s ?? "0.00";
}
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Statements loaded for an account, newest first, each with the bank's balances against the app's. */
export async function listImports(db: Db, accountId: string) {
  const who = alias(users, "who");
  const rows = await db.select({ i: bankImports, by: who.fullName }).from(bankImports).leftJoin(who, eq(who.id, bankImports.uploadedBy))
    .where(eq(bankImports.cashAccountId, accountId)).orderBy(desc(bankImports.createdAt));
  return Promise.all(rows.map(async ({ i, by }) => {
    const appOpening = i.periodFrom && i.openingBalance !== null ? await balanceAt(db, accountId, dayBefore(i.periodFrom)) : null;
    const appClosing = i.periodTo && i.closingBalance !== null ? await balanceAt(db, accountId, i.periodTo) : null;
    return {
      ...i, by, appOpening, appClosing,
      closingDiff: appClosing !== null ? sumMoney([i.closingBalance!, `-${appClosing}`.replace("--", "")]) : null,
      openingDiff: appOpening !== null ? sumMoney([i.openingBalance!, `-${appOpening}`.replace("--", "")]) : null,
    };
  }));
}

export type BankLineFilter = "status" | "direction" | "from" | "to";
export const BANK_LINE_LIST: ListSpec<BankLineFilter> = {
  sorts: ["date", "amount"],
  defaultSort: "status",
  filters: { status: oneOf("unmatched", "matched", "ignored", "all"), direction: oneOf("in", "out"), from: isDay, to: isDay },
};
/** The page opens on the lines still needing a person. */
export const lineStatus = (s: ListState<BankLineFilter>) => (s.f.status ?? "unmatched") as "unmatched" | "matched" | "ignored" | "all";

/**
 * An account's lines as filtered on screen, the ones needing a person first, each with its entry and,
 * on the page (not in an export), the entries it could be.
 */
export async function listLines(db: Db, accountId: string, s: ListState<BankLineFilter>, opts: { all?: boolean } = {}) {
  const status = lineStatus(s);
  const q = s.q.trim();
  const amount = amountQuery(q);
  const like = `%${likeText(q)}%`;
  const dir = s.dir === "desc" ? desc : asc;
  const rows = await db.select({ l: bankLines, partnerName: partners.name, e: cashEntries }).from(bankLines)
    .leftJoin(partners, eq(partners.id, bankLines.partnerId)).leftJoin(cashEntries, eq(cashEntries.id, bankLines.cashEntryId))
    .where(and(
      eq(bankLines.cashAccountId, accountId), status !== "all" ? eq(bankLines.status, status) : undefined,
      s.f.direction ? eq(bankLines.direction, s.f.direction as "in" | "out") : undefined,
      s.f.from ? gte(bankLines.lineDate, s.f.from) : undefined, s.f.to ? lte(bankLines.lineDate, s.f.to) : undefined,
      q ? or(
        ilike(bankLines.counterpartyName, like), ilike(bankLines.purpose, like), ilike(bankLines.docNumber, like), ilike(bankLines.counterpartyTaxId, like),
        ilike(partners.name, like), ...(amount ? [sql`${bankLines.amount}::text like ${`${amount}%`}`] : []),
      ) : undefined,
    ))
    .orderBy(...(s.sort === "amount" ? [dir(bankLines.amount)] : s.sort === "date" ? [dir(bankLines.lineDate)]
      : [sql`case ${bankLines.status} when 'unmatched' then 0 when 'matched' then 1 else 2 end`, desc(bankLines.lineDate)]), asc(bankLines.createdAt));
  return Promise.all(rows.map(async ({ l, partnerName, e }) => ({
    ...l, partnerName, entry: e,
    suggestions: l.status === "unmatched" && !opts.all ? (await candidates(db, l, 31)).sort((a, b) => Math.abs(Date.parse(a.entryDate) - Date.parse(l.lineDate)) - Math.abs(Date.parse(b.entryDate) - Date.parse(l.lineDate))).slice(0, 5) : [],
  })));
}

/** Counts per account for the cash page. */
export async function lineCounts(db: Db) {
  const r = await db.select({ accountId: bankLines.cashAccountId, unmatched: sql<number>`count(*) filter (where ${bankLines.status} = 'unmatched')::int`,
    lastDate: sql<string | null>`max(${bankLines.lineDate})::text` }).from(bankLines).groupBy(bankLines.cashAccountId);
  return new Map(r.map((x) => [x.accountId, x]));
}
