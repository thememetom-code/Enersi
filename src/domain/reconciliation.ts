import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, withActor } from "@/db/client";
import { bankLines, cashAccounts, cashEntries, cashEntryTypes, companies, costCentres, officialEntries, officialLinks, partners, projects, users } from "@/db/schema";
import { money, sumMoney, today } from "./cash";
import { type ListSpec, type ListState, amountMatches, amountQuery, isDay, isUuid, oneOf } from "@/lib/list";
import { UserError } from "./errors";

const text = (v?: string | null) => v?.trim() || null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function date(v?: string) {
  const d = (v ?? "").trim();
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new UserError("cash.bad_date");
  return d;
}

/** Posted amount of each cash entry: the sum of its active links to posted official entries. */
const postedSum = sql<string>`(
  select coalesce(sum(l.amount), 0)::numeric(20,2) from core.official_links l
  join core.official_entries o on o.id = l.official_entry_id
  where l.cash_entry_id = ${cashEntries.id} and l.archived_at is null and o.status = 'posted')`;

export type GapKind = "documents_pending" | "no_documents" | "difference" | "management_missing";
export type Gap = {
  gap: GapKind; id: string; source: "cash" | "official" | "bank"; accountId?: string; companyId: string; companyName: string; date: string; amount: string;
  ageDays: number; kind: string; accountName: string | null; projectName: string | null; partnerOrNote: string | null;
  dueDate: string | null; overdue: boolean; responsibleName: string | null; posted: string | null; difference: string | null;
};

/**
 * The gap list: every money record not in the official books yet, every posted record whose official amount
 * differs, and every official entry still waiting for its management record. Nothing can be hidden from it:
 * a record leaves it only when posted in full or marked Not for official books with a reason.
 */
export async function gaps(db: Db, companyIds: string[]): Promise<Gap[]> {
  if (companyIds.length === 0) return [];
  const original = alias(cashEntries, "original");
  const responsible = alias(users, "responsible");
  const now = today();
  const rows = await db.select({
    e: cashEntries, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`, accountName: cashAccounts.name,
    projectName: sql<string | null>`coalesce(${projects.name}, ${costCentres.name})`, responsibleName: responsible.fullName, posted: postedSum,
    originalStatus: original.officialStatus, partnerName: partners.name, typeName: cashEntryTypes.name,
  })
    .from(cashEntries)
    .innerJoin(companies, eq(companies.id, cashEntries.companyId))
    .innerJoin(cashAccounts, eq(cashAccounts.id, cashEntries.cashAccountId))
    .leftJoin(projects, eq(projects.id, cashEntries.projectId))
    .leftJoin(costCentres, eq(costCentres.id, cashEntries.costCentreId))
    .leftJoin(partners, eq(partners.id, cashEntries.partnerId))
    .leftJoin(cashEntryTypes, eq(cashEntryTypes.id, cashEntries.entryTypeId))
    .leftJoin(responsible, eq(responsible.id, cashEntries.docResponsibleId))
    .leftJoin(original, eq(original.id, cashEntries.reversalOfId))
    .where(and(
      inArray(cashEntries.companyId, companyIds),
      // Approved entries; a cancelled entry matters only if it had reached the official books (then its reversal must too).
      sql`(${cashEntries.status} = 'approved' or (${cashEntries.status} = 'cancelled' and ${cashEntries.officialStatus} = 'posted'))`,
      sql`${cashEntries.officialStatus} <> 'not_official'`,
    ));
  const out: Gap[] = [];
  for (const r of rows) {
    const e = r.e;
    // A reversal of something never posted cancels out with it: neither needs documents.
    if (e.reversalOfId && r.originalStatus !== "posted") continue;
    const base = {
      id: e.id, source: "cash" as const, companyId: e.companyId, companyName: r.companyName, date: e.entryDate, amount: e.amount,
      ageDays: Math.max(0, Math.round((Date.parse(now) - Date.parse(e.entryDate)) / 86_400_000)), kind: e.kind,
      accountName: r.accountName, projectName: r.projectName, partnerOrNote: [r.partnerName, r.typeName, e.payee, e.comment].filter(Boolean).join(" · ") || null, dueDate: e.docDueDate,
      overdue: !!e.docDueDate && e.docDueDate < now, responsibleName: r.responsibleName, posted: null as string | null, difference: null as string | null,
    };
    if (e.officialStatus === "posted") {
      const diff = sumMoney([e.amount, `-${r.posted}`]);
      if (diff !== "0.00") out.push({ ...base, gap: "difference", posted: r.posted, difference: diff });
    } else if (e.status === "approved") {
      out.push({ ...base, gap: e.officialStatus as "documents_pending" | "no_documents" });
    }
  }
  const unmatched = await db.select({ o: officialEntries, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})` })
    .from(officialEntries).innerJoin(companies, eq(companies.id, officialEntries.companyId))
    .where(and(
      inArray(officialEntries.companyId, companyIds), eq(officialEntries.kind, "unmatched"), eq(officialEntries.status, "posted"),
      sql`not exists (select 1 from core.official_links l where l.official_entry_id = ${officialEntries.id} and l.archived_at is null)`,
    ));
  for (const r of unmatched) {
    out.push({
      gap: "management_missing", id: r.o.id, source: "official", companyId: r.o.companyId, companyName: r.companyName, date: r.o.entryDate,
      amount: r.o.amount, ageDays: Math.max(0, Math.round((Date.parse(now) - Date.parse(r.o.entryDate)) / 86_400_000)), kind: "unmatched",
      accountName: null, projectName: null, partnerOrNote: r.o.description ?? r.o.documentRef, dueDate: null, overdue: false, responsibleName: null,
      posted: null, difference: null,
    });
  }
  // Bank lines nobody has recorded yet, or recorded only as a draft: the bank says money moved.
  const lines = await db.select({ l: bankLines, companyId: cashAccounts.companyId, accountName: cashAccounts.name, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})` })
    .from(bankLines).innerJoin(cashAccounts, eq(cashAccounts.id, bankLines.cashAccountId)).innerJoin(companies, eq(companies.id, cashAccounts.companyId))
    .leftJoin(cashEntries, eq(cashEntries.id, bankLines.cashEntryId))
    .where(and(inArray(cashAccounts.companyId, companyIds), sql`(${bankLines.status} = 'unmatched' or (${bankLines.status} = 'matched' and ${cashEntries.status} = 'draft'))`));
  for (const r of lines) {
    out.push({
      gap: "management_missing", id: r.l.id, source: "bank", accountId: r.l.cashAccountId, companyId: r.companyId!, companyName: r.companyName, date: r.l.lineDate,
      amount: r.l.amount, ageDays: Math.max(0, Math.round((Date.parse(now) - Date.parse(r.l.lineDate)) / 86_400_000)), kind: r.l.direction === "in" ? "bank_in" : "bank_out",
      accountName: r.accountName, projectName: null, partnerOrNote: [r.l.counterpartyName, r.l.purpose].filter(Boolean).join(" · ") || null,
      dueDate: null, overdue: false, responsibleName: null, posted: null, difference: null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Totals of the gap list by company and month: how many records and how much money. */
export type GapFilter = "gap" | "company" | "source" | "overdue" | "from" | "to";
export const GAP_LIST: ListSpec<GapFilter> = {
  sorts: ["date", "amount", "age", "due"],
  defaultSort: "date",
  filters: {
    gap: oneOf("documents_pending", "no_documents", "difference", "management_missing"), company: isUuid, source: oneOf("cash", "bank", "official"),
    overdue: oneOf("yes"), from: isDay, to: isDay,
  },
};

/** The gap list as filtered on screen (the page and its export read it the same way). */
export function filterGaps(list: Gap[], s: ListState<GapFilter>) {
  const f = s.f;
  const q = s.q.toLowerCase();
  const amount = amountQuery(s.q);
  let out = list.filter((g) => (!f.gap || g.gap === f.gap) && (!f.company || g.companyId === f.company) && (!f.source || g.source === f.source)
    && (!f.overdue || g.overdue) && (!f.from || g.date >= f.from) && (!f.to || g.date <= f.to)
    && (!q || [g.accountName, g.projectName, g.partnerOrNote, g.responsibleName].some((x) => x?.toLowerCase().includes(q))
      || amountMatches(amount, g.amount)));
  const by: Record<string, (a: Gap, b: Gap) => number> = {
    date: (a, b) => a.date.localeCompare(b.date), amount: (a, b) => Number(a.difference ?? a.amount) - Number(b.difference ?? b.amount),
    age: (a, b) => a.ageDays - b.ageDays, due: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
  };
  // gaps() comes oldest first; a stable sort keeps that order within equal values.
  out = [...out].sort(by[s.sort] ?? by.date!);
  return s.dir === "desc" ? out.reverse() : out;
}

export function gapTotals(list: Gap[]) {
  const m = new Map<string, { companyName: string; month: string; count: number; amount: string }>();
  for (const g of list) {
    const key = `${g.companyId}|${g.date.slice(0, 7)}`;
    const cur = m.get(key) ?? { companyName: g.companyName, month: g.date.slice(0, 7), count: 0, amount: "0.00" };
    cur.count++;
    cur.amount = sumMoney([cur.amount, g.difference ?? g.amount]);
    m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => a.companyName.localeCompare(b.companyName) || b.month.localeCompare(a.month));
}

async function approvedEntry(db: Db, id: string) {
  const [e] = await db.select().from(cashEntries).where(eq(cashEntries.id, id));
  if (!e) throw new UserError("error.not_found");
  if (e.status === "draft") throw new UserError("rec.not_approved");
  return e;
}

/**
 * Documents pending (with a due date and who brings them) or No documents. Moving a record that is already
 * posted, or back from Not for official books, is for the accountant (`canSettle`).
 */
export async function setDocumentsStatus(db: Db, actorId: string, id: string, input: { status: string; dueDate?: string; responsibleId?: string }, canSettle: boolean) {
  const e = await approvedEntry(db, id);
  if (input.status !== "documents_pending" && input.status !== "no_documents") throw new UserError("error.invalid");
  if (e.officialStatus === "posted") throw new UserError("rec.already_posted");
  if (e.officialStatus === "not_official" && !canSettle) throw new UserError("error.forbidden");
  const due = input.status === "documents_pending" ? date(input.dueDate) : null;
  await withActor(db, { userId: actorId }, (tx) => tx.update(cashEntries).set({
    officialStatus: input.status as "documents_pending" | "no_documents", docDueDate: due,
    docResponsibleId: input.status === "documents_pending" ? input.responsibleId || null : null,
  }).where(eq(cashEntries.id, id)));
}

/** The accountant marks a record that never belongs in the official books. The reason is required and stays on it. */
export async function markNotOfficial(db: Db, actorId: string, id: string, reason: string) {
  const e = await approvedEntry(db, id);
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  if (e.officialStatus === "posted") throw new UserError("rec.already_posted");
  await withActor(db, { userId: actorId }, (tx) => tx.update(cashEntries).set({ officialStatus: "not_official", officialNote: why, docDueDate: null, docResponsibleId: null })
    .where(eq(cashEntries.id, id)));
}

export type PostInput = {
  links: { cashEntryId: string; amount: string }[]; date: string; amount?: string;
  debitAccount?: string; creditAccount?: string; documentRef?: string; description?: string;
};

/**
 * Post management records to the official books: one official entry with its own amount, date and accounts,
 * linked to the records it covers. The records themselves never change, apart from their status.
 */
export async function postToOfficial(db: Db, actorId: string, input: PostInput) {
  if (input.links.length === 0) throw new UserError("error.invalid");
  const d = date(input.date);
  const links = input.links.map((l) => ({ cashEntryId: l.cashEntryId, amount: money(l.amount) }));
  const entries = await Promise.all(links.map((l) => approvedEntry(db, l.cashEntryId)));
  const companyId = entries[0]!.companyId;
  if (entries.some((e) => e.companyId !== companyId)) throw new UserError("rec.one_company");
  if (entries.some((e) => e.officialStatus === "not_official")) throw new UserError("rec.not_official_error");
  const amount = input.amount ? money(input.amount) : sumMoney(links.map((l) => l.amount));
  return withActor(db, { userId: actorId }, async (tx) => {
    const [o] = await tx.insert(officialEntries).values({
      companyId, entryDate: d, amount, kind: "linked", debitAccount: text(input.debitAccount), creditAccount: text(input.creditAccount),
      documentRef: text(input.documentRef), description: text(input.description), createdBy: actorId,
    }).returning({ id: officialEntries.id });
    await tx.insert(officialLinks).values(links.map((l) => ({ officialEntryId: o!.id, cashEntryId: l.cashEntryId, amount: l.amount })));
    await tx.update(cashEntries).set({ officialStatus: "posted", docDueDate: null, docResponsibleId: null })
      .where(inArray(cashEntries.id, links.map((l) => l.cashEntryId)));
    return o!.id;
  });
}

export type OfficialInput = {
  companyId: string; date: string; amount: string; debitAccount?: string; creditAccount?: string; documentRef?: string; description?: string; reason?: string;
};

/**
 * An official entry with no management record behind it. official_only: nothing real happened (depreciation,
 * accruals), the reason is required. unmatched: something real the management side hasn't entered yet; it stays
 * in the gap list as Management record missing until a record is linked.
 */
export async function addOfficialEntry(db: Db, actorId: string, kind: "official_only" | "unmatched", input: OfficialInput) {
  const reason = text(input.reason);
  if (kind === "official_only" && !reason) throw new UserError("cash.needs_reason");
  const [o] = await withActor(db, { userId: actorId }, (tx) => tx.insert(officialEntries).values({
    companyId: input.companyId, entryDate: date(input.date), amount: money(input.amount), kind, reason,
    debitAccount: text(input.debitAccount), creditAccount: text(input.creditAccount), documentRef: text(input.documentRef),
    description: text(input.description), createdBy: actorId,
  }).returning({ id: officialEntries.id }));
  return o!.id;
}

/** Link the management record that was missing; the official entry then leaves the gap list. */
export async function linkUnmatched(db: Db, actorId: string, officialId: string, cashEntryId: string, amount?: string) {
  const [o] = await db.select().from(officialEntries).where(eq(officialEntries.id, officialId));
  if (!o || o.kind !== "unmatched" || o.status !== "posted") throw new UserError("error.not_found");
  const e = await approvedEntry(db, cashEntryId);
  if (e.companyId !== o.companyId) throw new UserError("rec.one_company");
  await withActor(db, { userId: actorId }, async (tx) => {
    await tx.insert(officialLinks).values({ officialEntryId: o.id, cashEntryId, amount: amount ? money(amount) : e.amount });
    await tx.update(cashEntries).set({ officialStatus: "posted", docDueDate: null, docResponsibleId: null }).where(eq(cashEntries.id, cashEntryId));
  });
}

/** The accountant decides an unmatched entry was official only after all, with a reason. */
export async function markOfficialOnly(db: Db, actorId: string, officialId: string, reason: string) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, (tx) => tx.update(officialEntries).set({ kind: "official_only", reason: why })
    .where(and(eq(officialEntries.id, officialId), eq(officialEntries.kind, "unmatched"))));
}

/**
 * Cancel an official entry with a reason. Its links are archived, and a record it covered goes back to
 * No documents unless another posted entry still covers it.
 */
export async function cancelOfficial(db: Db, actorId: string, officialId: string, reason: string) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, async (tx) => {
    const [o] = await tx.select().from(officialEntries).where(eq(officialEntries.id, officialId));
    if (!o || o.status !== "posted") throw new UserError("error.not_found");
    await tx.update(officialEntries).set({ status: "cancelled", cancelReason: why }).where(eq(officialEntries.id, officialId));
    const links = await tx.update(officialLinks).set({ archivedAt: new Date() })
      .where(and(eq(officialLinks.officialEntryId, officialId), isNull(officialLinks.archivedAt))).returning({ cashEntryId: officialLinks.cashEntryId });
    for (const l of links) {
      const [still] = await tx.select({ id: officialLinks.id }).from(officialLinks)
        .innerJoin(officialEntries, eq(officialEntries.id, officialLinks.officialEntryId))
        .where(and(eq(officialLinks.cashEntryId, l.cashEntryId), isNull(officialLinks.archivedAt), eq(officialEntries.status, "posted"))).limit(1);
      if (!still) await tx.update(cashEntries).set({ officialStatus: "no_documents" }).where(eq(cashEntries.id, l.cashEntryId));
    }
  });
}

/** Recent official entries, newest first, with what they cover. */
export async function listOfficial(db: Db, companyIds: string[], limit = 50) {
  if (companyIds.length === 0) return [];
  const rows = await db.select({
    o: officialEntries, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})`,
    covers: sql<number>`(select count(*)::int from core.official_links l where l.official_entry_id = ${officialEntries.id} and l.archived_at is null)`,
  }).from(officialEntries).innerJoin(companies, eq(companies.id, officialEntries.companyId))
    .where(inArray(officialEntries.companyId, companyIds)).orderBy(desc(officialEntries.entryDate), desc(officialEntries.createdAt)).limit(limit);
  return rows.map((r) => ({ ...r.o, companyName: r.companyName, covers: r.covers }));
}
