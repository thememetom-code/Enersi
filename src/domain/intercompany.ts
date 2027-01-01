import { asc, inArray, sql } from "drizzle-orm";
import { type Db } from "@/db/client";
import { cashAccountCompanies, cashAccounts, companies } from "@/db/schema";
import { today } from "./cash";
import { UserError } from "./errors";

/**
 * Debts between companies, worked out from the records, so there is nothing to keep in step:
 *
 * - paid_for: one company's account paid for (or received money for) another company's project or workshop.
 *   The project's company owes the payer.
 * - transfer: a transfer from one company's account to another's (or a shared kassa's share moved from one
 *   company to another). The receiver owes the payer; this is also how a debt is settled.
 * - loan / repayment: one company's project lent to another's. The money stays in the lender company's accounts
 *   until it is paid across, so the lender company owes the borrower company that cash.
 * - share: a company's share of a shared kassa is below zero: it spent the other companies' cash. It owes them in
 *   proportion to their shares. This one is not a record; moving the share turns it into a transfer.
 *
 * For every company, what others owe it minus what it owes them (share aside) equals its projects', workshop's
 * and shared money's balances minus the money in its accounts.
 */
export const DEBT_SOURCES = ["paid_for", "transfer", "loan", "repayment", "share"] as const;
export type DebtSource = (typeof DEBT_SOURCES)[number];

export type DebtItem = {
  date: string; source: DebtSource; debtorId: string; creditorId: string;
  /** What the debtor owes the creditor because of this record; negative when it goes the other way. */
  amount: string; refId: string; place: string | null; about: string | null;
  /** The account the money left (for a transfer, the paying side) and, for a transfer, the one it went into. */
  accountName: string | null; counterAccountName: string | null;
};

const COUNTED = sql`e.status in ('approved','cancelled')`;

/** Every record-based item up to and including `upTo`. */
export async function debtItems(db: Db, upTo: string, from?: string): Promise<DebtItem[]> {
  const after = from ?? "0001-01-01";
  const r = await db.execute(sql`
    select e.entry_date::text as date, 'paid_for' as source, coalesce(p.company_id, w.company_id) as debtor_id, e.company_id as creditor_id,
           (-e.signed_amount)::text as amount, e.id as ref_id, coalesce(p.name, w.name) as place,
           coalesce(pt.name, et.name, e.payee, e.comment) as about, a.name as account_name, null::text as counter_account_name
    from core.cash_entries e
    join core.cash_accounts a on a.id = e.cash_account_id
    left join core.projects p on p.id = e.project_id
    left join core.cost_centres w on w.id = e.cost_centre_id and w.kind = 'workshop'
    left join core.partners pt on pt.id = e.partner_id
    left join core.cash_entry_types et on et.id = e.entry_type_id
    where ${COUNTED} and e.kind not in ('transfer_in','transfer_out')
      and coalesce(p.company_id, w.company_id, e.company_id) <> e.company_id
      and e.entry_date between ${after}::date and ${upTo}::date
    union all
    select e.entry_date::text, 'transfer', e.company_id, o.company_id, e.signed_amount::text, e.id, null, e.comment, oa.name, a.name
    from core.cash_entries e
    join core.cash_entries o on o.transfer_id = e.transfer_id and o.kind = 'transfer_out' and (o.reversal_of_id is null) = (e.reversal_of_id is null)
    join core.cash_accounts a on a.id = e.cash_account_id
    join core.cash_accounts oa on oa.id = o.cash_account_id
    where ${COUNTED} and e.kind = 'transfer_in' and e.company_id <> o.company_id
      and e.entry_date between ${after}::date and ${upTo}::date
    union all
    select l.loan_date::text, 'loan', l.lender_company_id, l.borrower_company_id, l.amount::text, l.id,
           coalesce(lp.name, lw.name) || ' → ' || coalesce(bp.name, bw.name, ''), l.reason, null, null
    from core.project_loans l
    left join core.projects lp on lp.id = l.lender_project_id left join core.cost_centres lw on lw.id = l.lender_cost_centre_id
    left join core.projects bp on bp.id = l.borrower_project_id left join core.cost_centres bw on bw.id = l.borrower_cost_centre_id
    where l.status = 'approved' and l.lender_company_id <> l.borrower_company_id
      and l.loan_date between ${after}::date and ${upTo}::date
    union all
    select r.repaid_on::text, 'repayment', l.lender_company_id, l.borrower_company_id, (-r.amount)::text, r.id,
           coalesce(bp.name, bw.name) || ' → ' || coalesce(lp.name, lw.name, ''), l.reason, null, null
    from core.project_loan_repayments r join core.project_loans l on l.id = r.loan_id
    left join core.projects lp on lp.id = l.lender_project_id left join core.cost_centres lw on lw.id = l.lender_cost_centre_id
    left join core.projects bp on bp.id = l.borrower_project_id left join core.cost_centres bw on bw.id = l.borrower_cost_centre_id
    where r.status = 'approved' and l.status = 'approved' and l.lender_company_id <> l.borrower_company_id
      and r.repaid_on between ${after}::date and ${upTo}::date
    order by 1, 2`);
  return (r.rows as Record<string, string | null>[]).map((x) => ({
    date: x.date!, source: x.source as DebtSource, debtorId: x.debtor_id!, creditorId: x.creditor_id!, amount: x.amount!,
    refId: x.ref_id!, place: x.place ?? null, about: x.about ?? null, accountName: x.account_name ?? null, counterAccountName: x.counter_account_name ?? null,
  }));
}

const cents = (v: string) => {
  const neg = v.startsWith("-");
  const [i, f = ""] = v.replace("-", "").split(".");
  const c = BigInt(i!) * 100n + BigInt((f + "00").slice(0, 2));
  return neg ? -c : c;
};
const fromCents = (c: bigint) => {
  const neg = c < 0n;
  const a = neg ? -c : c;
  return `${neg ? "-" : ""}${a / 100n}.${String(a % 100n).padStart(2, "0")}`;
};

/**
 * Negative shares of shared accounts on `upTo`: who has spent whose cash, split between the companies with a
 * positive share in proportion to it.
 */
export async function shareDebts(db: Db, upTo: string) {
  const r = await db.execute(sql`
    select e.cash_account_id as account_id, a.name as account_name, e.company_id, sum(e.signed_amount)::numeric(20,2)::text as share
    from core.cash_entries e join core.cash_accounts a on a.id = e.cash_account_id
    where ${COUNTED} and e.entry_date <= ${upTo}::date
      and (select count(*) from core.cash_account_companies c where c.cash_account_id = e.cash_account_id) > 1
    group by 1, 2, 3`);
  const rows = r.rows as { account_id: string; account_name: string; company_id: string; share: string }[];
  const out: { accountId: string; accountName: string; debtorId: string; creditorId: string; amount: string }[] = [];
  for (const accountId of new Set(rows.map((x) => x.account_id))) {
    const mine = rows.filter((x) => x.account_id === accountId);
    const pos = mine.filter((x) => cents(x.share) > 0n);
    const total = pos.reduce((s, x) => s + cents(x.share), 0n);
    for (const n of mine.filter((x) => cents(x.share) < 0n)) {
      if (total === 0n) continue;
      const owed = -cents(n.share);
      let given = 0n;
      pos.forEach((p, i) => {
        const part = i === pos.length - 1 ? owed - given : (owed * cents(p.share)) / total;
        given += part;
        if (part !== 0n) out.push({ accountId, accountName: n.account_name, debtorId: n.company_id, creditorId: p.company_id, amount: fromCents(part) });
      });
    }
  }
  return out;
}

export type PairBalance = {
  /** The pair, in a fixed order by name; `amount` > 0 means `a` owes `b`. */
  a: string; b: string; aName: string; bName: string;
  bySource: Record<DebtSource, string>; amount: string;
};

async function companyNames(db: Db) {
  return new Map((await db.select({ id: companies.id, n: sql<string>`coalesce(${companies.shortName}, ${companies.name})` }).from(companies)).map((c) => [c.id, c.n]));
}

/** Net debt between every pair of companies touching `companyIds`, as of `upTo`. */
export async function pairBalances(db: Db, companyIds: string[], upTo: string): Promise<PairBalance[]> {
  const [items, shares, names] = await Promise.all([debtItems(db, upTo), shareDebts(db, upTo), companyNames(db)]);
  const pairs = new Map<string, { a: string; b: string; src: Record<DebtSource, bigint> }>();
  const add = (debtor: string, creditor: string, source: DebtSource, amount: string) => {
    if (!companyIds.includes(debtor) && !companyIds.includes(creditor)) return;
    const [a, b] = [debtor, creditor].sort((x, y) => (names.get(x) ?? x).localeCompare(names.get(y) ?? y) || x.localeCompare(y)) as [string, string];
    const key = `${a}:${b}`;
    const p = pairs.get(key) ?? { a, b, src: Object.fromEntries(DEBT_SOURCES.map((s) => [s, 0n])) as Record<DebtSource, bigint> };
    p.src[source] += debtor === a ? cents(amount) : -cents(amount);
    pairs.set(key, p);
  };
  for (const i of items) add(i.debtorId, i.creditorId, i.source, i.amount);
  for (const s of shares) add(s.debtorId, s.creditorId, "share", s.amount);
  return [...pairs.values()].map((p) => ({
    a: p.a, b: p.b, aName: names.get(p.a) ?? "?", bName: names.get(p.b) ?? "?",
    bySource: Object.fromEntries(DEBT_SOURCES.map((s) => [s, fromCents(p.src[s])])) as Record<DebtSource, string>,
    amount: fromCents(DEBT_SOURCES.reduce((s, k) => s + p.src[k], 0n)),
  }));
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export function monthBounds(month: string) {
  if (!MONTH.test(month)) throw new UserError("error.invalid");
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = `${month}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const before = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  return { first, last, before };
}

/**
 * The month's statement for every pair: owed at the start, what each record in the month added, and owed at the
 * end (today, for the month under way), with the amount to settle.
 */
export async function monthStatement(db: Db, companyIds: string[], month: string) {
  const { first, last, before } = monthBounds(month);
  const end = last < today() ? last : today();
  const [opening, closing, items, names] = await Promise.all([
    pairBalances(db, companyIds, before), pairBalances(db, companyIds, end), debtItems(db, end, first), companyNames(db),
  ]);
  const key = (x: string, y: string) => [x, y].sort().join(":");
  return closing.map((c) => {
    const o = opening.find((p) => key(p.a, p.b) === key(c.a, c.b));
    const mine = items.filter((i) => key(i.debtorId, i.creditorId) === key(c.a, c.b)).map((i) => ({
      ...i, debtorName: names.get(i.debtorId) ?? "?", creditorName: names.get(i.creditorId) ?? "?",
    }));
    const owes = !c.amount.startsWith("-");
    return {
      ...c, opening: o?.amount ?? "0.00", items: mine, openingShare: o?.bySource.share ?? "0.00",
      debtorId: owes ? c.a : c.b, creditorId: owes ? c.b : c.a, debtorName: owes ? c.aName : c.bName, creditorName: owes ? c.bName : c.aName,
      toSettle: c.amount.replace("-", ""), settled: c.amount === "0.00",
    };
  }).filter((p) => p.opening !== "0.00" || p.amount !== "0.00" || p.items.length > 0);
}

/** Accounts a debtor can pay from and a creditor can be paid into; a shared kassa of both can move the share. */
export async function settlementAccounts(db: Db, debtorId: string, creditorId: string) {
  const accs = await db.select({ id: cashAccounts.id, name: cashAccounts.name, companyId: cashAccounts.companyId }).from(cashAccounts)
    .where(sql`${cashAccounts.archivedAt} is null`).orderBy(asc(cashAccounts.name));
  const links = await db.select().from(cashAccountCompanies).where(inArray(cashAccountCompanies.companyId, [debtorId, creditorId]));
  const belongs = (accountId: string, companyId: string, own: string | null) => own === companyId || links.some((l) => l.cashAccountId === accountId && l.companyId === companyId);
  return {
    from: accs.filter((a) => belongs(a.id, debtorId, a.companyId)),
    to: accs.filter((a) => belongs(a.id, creditorId, a.companyId)),
  };
}

/** Settlements entered but not yet approved: draft transfers between two companies. */
export async function pendingSettlements(db: Db) {
  const r = await db.execute(sql`
    select e.id, e.entry_date::text as date, e.amount::text as amount, e.company_id as to_company, o.company_id as from_company,
           e.cash_account_id as to_account_id, a.name as to_account, oa.name as from_account
    from core.cash_entries e
    join core.cash_entries o on o.transfer_id = e.transfer_id and o.kind = 'transfer_out' and o.reversal_of_id is null
    join core.cash_accounts a on a.id = e.cash_account_id join core.cash_accounts oa on oa.id = o.cash_account_id
    where e.kind = 'transfer_in' and e.reversal_of_id is null and e.status = 'draft' and e.company_id <> o.company_id
    order by e.entry_date`);
  return (r.rows as Record<string, string>[]).map((x) => ({
    id: x.id!, date: x.date!, amount: x.amount!, toCompanyId: x.to_company!, fromCompanyId: x.from_company!,
    toAccountId: x.to_account_id!, toAccount: x.to_account!, fromAccount: x.from_account!,
  }));
}
