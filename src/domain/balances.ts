import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, type DbOrTx, withActor } from "@/db/client";
import {
  cashAccounts, cashEntries, companies, costCentres, importFindings, importRuns, projectLoanRepayments, projectLoans, projects, users,
} from "@/db/schema";
import { formatMoney } from "@/lib/format";
import { money, sumMoney, today } from "./cash";
import { UserError } from "./errors";

/**
 * A balance holder: a project, the workshop (a workshop cost centre), or a company's shared money.
 * Written "p:<project id>", "w:<cost centre id>" or "s:<company id>" in forms.
 */
export type Holder = { companyId: string; projectId: string | null; costCentreId: string | null };
export const holderKey = (h: Holder) => (h.projectId ? `p:${h.projectId}` : h.costCentreId ? `w:${h.costCentreId}` : `s:${h.companyId}`);

export async function parseHolder(db: DbOrTx, key: string): Promise<Holder> {
  const [kind, id] = key.split(":");
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new UserError("error.invalid");
  if (kind === "p") {
    const [p] = await db.select().from(projects).where(and(eq(projects.id, id), isNull(projects.archivedAt)));
    if (!p) throw new UserError("error.not_found");
    return { companyId: p.companyId, projectId: p.id, costCentreId: null };
  }
  if (kind === "w") {
    const [cc] = await db.select().from(costCentres).where(and(eq(costCentres.id, id), isNull(costCentres.archivedAt)));
    if (!cc || cc.kind !== "workshop") throw new UserError("error.not_found");
    return { companyId: cc.companyId, projectId: null, costCentreId: cc.id };
  }
  if (kind === "s") {
    const [c] = await db.select().from(companies).where(eq(companies.id, id));
    if (!c) throw new UserError("error.not_found");
    return { companyId: c.id, projectId: null, costCentreId: null };
  }
  throw new UserError("error.invalid");
}

/**
 * Every balance, from the records alone: cash entries (a project's, the workshop's, or else the company's shared
 * money), approved loans and openings, and repayments. All of them together equal the money in the accounts.
 * For one company they differ from its money by what other companies owe it, or it owes them (see intercompany.ts).
 */
const FLOWS = sql`
  with flows as (
    select coalesce(p.company_id, w.company_id, e.company_id) as company_id, e.project_id, w.id as cc_id, e.signed_amount as amt, case when e.kind = 'opening' then 'opening' else 'cash' end as src
    from core.cash_entries e
    left join core.projects p on p.id = e.project_id
    left join core.cost_centres w on w.id = e.cost_centre_id and w.kind = 'workshop'
    -- Transfers change where money is, not whose it is: a transfer between companies settles a debt between them.
    where e.status in ('approved','cancelled') and e.kind not in ('transfer_in','transfer_out')
    union all
    select borrower_company_id, borrower_project_id, borrower_cost_centre_id, amount, kind from core.project_loans where status = 'approved'
    union all
    select lender_company_id, lender_project_id, lender_cost_centre_id, -amount, kind from core.project_loans where status = 'approved'
    union all
    select l.borrower_company_id, l.borrower_project_id, l.borrower_cost_centre_id, -r.amount, 'loan'
    from core.project_loan_repayments r join core.project_loans l on l.id = r.loan_id where r.status = 'approved' and l.status = 'approved'
    union all
    select l.lender_company_id, l.lender_project_id, l.lender_cost_centre_id, r.amount, 'loan'
    from core.project_loan_repayments r join core.project_loans l on l.id = r.loan_id where r.status = 'approved' and l.status = 'approved'
  )
  select company_id, project_id, cc_id,
    coalesce(sum(amt) filter (where src = 'cash' and amt > 0), 0)::numeric(20,2)::text as received,
    coalesce(sum(-amt) filter (where src = 'cash' and amt < 0), 0)::numeric(20,2)::text as paid,
    coalesce(sum(amt) filter (where src = 'loan'), 0)::numeric(20,2)::text as loans,
    coalesce(sum(amt) filter (where src = 'opening'), 0)::numeric(20,2)::text as opening,
    coalesce(sum(amt), 0)::numeric(20,2)::text as balance
  from flows group by company_id, project_id, cc_id`;

type Row = { company_id: string; project_id: string | null; cc_id: string | null; received: string; paid: string; loans: string; opening: string; balance: string };

/** The balance of one holder right now (inside a transaction, it sees that transaction's changes). */
export async function holderBalance(db: DbOrTx, h: Holder): Promise<string> {
  const r = await db.execute(sql`select balance from (${FLOWS}) x
    where company_id = ${h.companyId} and project_id is not distinct from ${h.projectId}::uuid and cc_id is not distinct from ${h.costCentreId}::uuid`);
  return (r.rows[0] as { balance: string } | undefined)?.balance ?? "0.00";
}

/** Every holder's balance in these companies, with names, projects first, then the workshop, then shared money. */
export async function listBalances(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  const rows = (await db.execute(sql`select * from (${FLOWS}) x`)).rows as Row[];
  const names = await holderNames(db);
  return rows.filter((r) => companyIds.includes(r.company_id)).map((r) => {
    const holder: Holder = { companyId: r.company_id, projectId: r.project_id, costCentreId: r.cc_id };
    return { key: holderKey(holder), holder, kind: r.project_id ? "project" as const : r.cc_id ? "workshop" as const : "shared" as const,
      name: names.get(holderKey(holder)) ?? "?", companyName: names.get(`c:${r.company_id}`) ?? "?",
      received: r.received, paid: r.paid, loans: r.loans, opening: r.opening, balance: r.balance };
  }).sort((a, b) => ["project", "workshop", "shared"].indexOf(a.kind) - ["project", "workshop", "shared"].indexOf(b.kind) || a.name.localeCompare(b.name));
}

/** Names for every holder key, and "c:<id>" for company short names. */
async function holderNames(db: DbOrTx) {
  const m = new Map<string, string>();
  for (const c of await db.select({ id: companies.id, n: sql<string>`coalesce(${companies.shortName}, ${companies.name})` }).from(companies)) {
    m.set(`c:${c.id}`, c.n);
    m.set(`s:${c.id}`, c.n);
  }
  for (const p of await db.select({ id: projects.id, name: projects.name }).from(projects)) m.set(`p:${p.id}`, p.name);
  for (const w of await db.select({ id: costCentres.id, name: costCentres.name }).from(costCentres).where(eq(costCentres.kind, "workshop"))) m.set(`w:${w.id}`, w.name);
  return m;
}

/** What a person can pick as lender or borrower: active projects, workshops and each company's shared money. */
export async function holderOptions(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  const [comps, projs, shops] = await Promise.all([
    db.select({ id: companies.id, n: sql<string>`coalesce(${companies.shortName}, ${companies.name})` }).from(companies).where(inArray(companies.id, companyIds)).orderBy(asc(companies.name)),
    db.select({ id: projects.id, name: projects.name, companyId: projects.companyId }).from(projects).where(and(inArray(projects.companyId, companyIds), isNull(projects.archivedAt))).orderBy(asc(projects.name)),
    db.select({ id: costCentres.id, name: costCentres.name, companyId: costCentres.companyId }).from(costCentres)
      .where(and(inArray(costCentres.companyId, companyIds), eq(costCentres.kind, "workshop"), isNull(costCentres.archivedAt))),
  ]);
  const cn = new Map(comps.map((c) => [c.id, c.n]));
  return [
    ...comps.map((c) => ({ key: `s:${c.id}`, kind: "shared" as const, label: c.n, companyId: c.id })),
    ...shops.map((w) => ({ key: `w:${w.id}`, kind: "workshop" as const, label: `${w.name} (${cn.get(w.companyId)})`, companyId: w.companyId })),
    ...projs.map((p) => ({ key: `p:${p.id}`, kind: "project" as const, label: `${p.name} (${cn.get(p.companyId)})`, companyId: p.companyId })),
  ];
}

// ---- Loans between projects, the workshop and shared money ----

const text = (v?: string | null) => v?.trim() || null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function day(v?: string, allowFuture = false) {
  const d = (v ?? "").trim();
  if (!DATE.test(d) || Number.isNaN(Date.parse(d))) throw new UserError("cash.bad_date");
  if (!allowFuture && d > today()) throw new UserError("cash.future_date");
  return d;
}
const sameHolder = (a: Holder, b: Holder) => holderKey(a) === holderKey(b);

export type LoanInput = { lender: string; borrower: string; date: string; amount: string; dueDate: string; reason?: string };

/** A draft loan. It counts once a head approves it, and only if the lender's balance covers it. */
export async function createLoan(db: Db, actorId: string, input: LoanInput) {
  const lender = await parseHolder(db, input.lender);
  const borrower = await parseHolder(db, input.borrower);
  if (sameHolder(lender, borrower)) throw new UserError("loan.same_sides");
  const loanDate = day(input.date);
  const dueDate = day(input.dueDate, true);
  if (dueDate < loanDate) throw new UserError("loan.due_before");
  const amount = money(input.amount);
  const [row] = await withActor(db, { userId: actorId }, (tx) => tx.insert(projectLoans).values({
    kind: "loan", loanDate, amount, dueDate, reason: text(input.reason), createdBy: actorId,
    lenderCompanyId: lender.companyId, lenderProjectId: lender.projectId, lenderCostCentreId: lender.costCentreId,
    borrowerCompanyId: borrower.companyId, borrowerProjectId: borrower.projectId, borrowerCostCentreId: borrower.costCentreId,
  }).returning({ id: projectLoans.id }));
  return row!.id;
}

const lenderOf = (l: typeof projectLoans.$inferSelect): Holder => ({ companyId: l.lenderCompanyId, projectId: l.lenderProjectId, costCentreId: l.lenderCostCentreId });
const borrowerOf = (l: typeof projectLoans.$inferSelect): Holder => ({ companyId: l.borrowerCompanyId, projectId: l.borrowerProjectId, costCentreId: l.borrowerCostCentreId });
const negative = (v: string) => v.startsWith("-");

export async function getLoan(db: DbOrTx, id: string) {
  const [l] = await db.select().from(projectLoans).where(eq(projectLoans.id, id));
  return l ?? null;
}

/** A project can't lend more than its balance. */
export async function approveLoan(db: Db, actorId: string, id: string) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLoan(tx, id);
    if (!l || l.kind !== "loan") throw new UserError("error.not_found");
    if (l.status !== "draft") throw new UserError("cash.not_draft");
    const has = await holderBalance(tx, lenderOf(l));
    if (negative(sumMoney([has, `-${l.amount}`]))) throw new UserError("loan.lender_short", { balance: formatMoney(has) });
    await tx.update(projectLoans).set({ status: "approved", approvedBy: actorId, approvedAt: new Date() }).where(eq(projectLoans.id, id));
  });
}

async function repaidSum(db: DbOrTx, loanId: string) {
  const [r] = await db.select({ s: sql<string>`coalesce(sum(${projectLoanRepayments.amount}), 0)::numeric(20,2)::text` }).from(projectLoanRepayments)
    .where(and(eq(projectLoanRepayments.loanId, loanId), eq(projectLoanRepayments.status, "approved")));
  return r?.s ?? "0.00";
}

/** A draft, or an approved loan nothing has been repaid on, is cancelled with a reason. */
export async function cancelLoan(db: Db, actorId: string, id: string, reason: string) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLoan(tx, id);
    if (!l) throw new UserError("error.not_found");
    if (l.status === "cancelled") throw new UserError("cash.already_cancelled");
    if ((await repaidSum(tx, id)) !== "0.00") throw new UserError("loan.has_repayments");
    // Taking an approved loan (or opening) back must not leave the borrower spending money it no longer has.
    if (l.status === "approved") {
      const left = sumMoney([await holderBalance(tx, borrowerOf(l)), `-${l.amount}`]);
      if (negative(left) && l.kind === "loan") throw new UserError("loan.borrower_spent");
    }
    await tx.update(projectLoans).set({ status: "cancelled", cancelledBy: actorId, cancelledAt: new Date(), cancelReason: why }).where(eq(projectLoans.id, id));
  });
}

/** Repaying is a new record, up to what is left, and only from money the borrower has. */
export async function repayLoan(db: Db, actorId: string, loanId: string, input: { amount: string; date: string }) {
  const amount = money(input.amount);
  const repaidOn = day(input.date);
  await withActor(db, { userId: actorId }, async (tx) => {
    const l = await getLoan(tx, loanId);
    if (!l || l.kind !== "loan" || l.status !== "approved") throw new UserError("error.not_found");
    if (repaidOn < l.loanDate) throw new UserError("loan.repay_before");
    const left = sumMoney([l.amount, `-${await repaidSum(tx, loanId)}`]);
    if (negative(sumMoney([left, `-${amount}`]))) throw new UserError("loan.repay_too_much", { left: formatMoney(left) });
    const has = await holderBalance(tx, borrowerOf(l));
    if (negative(sumMoney([has, `-${amount}`]))) throw new UserError("loan.borrower_short", { balance: formatMoney(has) });
    await tx.insert(projectLoanRepayments).values({ loanId, repaidOn, amount, createdBy: actorId });
  });
}

export async function cancelRepayment(db: Db, actorId: string, id: string, reason: string) {
  const why = text(reason);
  if (!why) throw new UserError("cash.needs_reason");
  await withActor(db, { userId: actorId }, async (tx) => {
    const [r] = await tx.select().from(projectLoanRepayments).where(eq(projectLoanRepayments.id, id));
    if (!r || r.status !== "approved") throw new UserError("error.not_found");
    await tx.update(projectLoanRepayments).set({ status: "cancelled", cancelledBy: actorId, cancelledAt: new Date(), cancelReason: why }).where(eq(projectLoanRepayments.id, id));
  });
}

/** The loans report: lent, repaid and left, with due dates. Newest first. */
export async function listLoans(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return [];
  const creator = alias(users, "creator");
  const rows = await db.select({ l: projectLoans, creatorName: creator.fullName }).from(projectLoans)
    .leftJoin(creator, eq(creator.id, projectLoans.createdBy))
    .where(and(eq(projectLoans.kind, "loan"), sql`(${inArray(projectLoans.lenderCompanyId, companyIds)} or ${inArray(projectLoans.borrowerCompanyId, companyIds)})`))
    .orderBy(desc(projectLoans.loanDate), desc(projectLoans.createdAt));
  if (rows.length === 0) return [];
  const reps = await db.select().from(projectLoanRepayments).where(inArray(projectLoanRepayments.loanId, rows.map((r) => r.l.id))).orderBy(asc(projectLoanRepayments.repaidOn));
  const names = await holderNames(db);
  const balances = new Map((await listBalances(db, [...new Set(rows.flatMap((r) => [r.l.lenderCompanyId, r.l.borrowerCompanyId]))])).map((b) => [b.key, b.balance]));
  const now = today();
  return rows.map(({ l, creatorName }) => {
    const mine = reps.filter((r) => r.loanId === l.id);
    const repaid = sumMoney(mine.filter((r) => r.status === "approved").map((r) => r.amount));
    const left = l.status === "approved" ? sumMoney([l.amount, `-${repaid}`]) : "0.00";
    const borrowerBalance = balances.get(holderKey(borrowerOf(l))) ?? "0.00";
    return {
      ...l, creatorName, repayments: mine, repaid, left,
      lenderName: names.get(holderKey(lenderOf(l))) ?? "?", borrowerName: names.get(holderKey(borrowerOf(l))) ?? "?",
      lenderCompany: names.get(`c:${l.lenderCompanyId}`) ?? "?", borrowerCompany: names.get(`c:${l.borrowerCompanyId}`) ?? "?",
      /** Lent from one company to another: a debt between the companies too. */
      betweenCompanies: l.lenderCompanyId !== l.borrowerCompanyId,
      overdue: l.status === "approved" && left !== "0.00" && !!l.dueDate && l.dueDate < now,
      /** The borrower has money now: suggest repaying up to this much. */
      canRepay: l.status === "approved" && left !== "0.00" && !negative(borrowerBalance) && borrowerBalance !== "0.00"
        ? (negative(sumMoney([borrowerBalance, `-${left}`])) ? borrowerBalance : left) : null,
    };
  });
}

// ---- Opening balances for the day the new app takes over ----

/**
 * The money in one account for one company on the switch day: an approved opening entry, not for the official
 * books (it is not a transaction). Only one per account and company, and nothing may be dated before it.
 */
export async function setAccountOpening(db: Db, actorId: string, input: { accountId: string; companyId: string; date: string; amount: string }) {
  const entryDate = day(input.date);
  const amount = money(input.amount);
  await withActor(db, { userId: actorId }, async (tx) => {
    const [earlier] = await tx.select({ id: cashEntries.id }).from(cashEntries).where(and(
      eq(cashEntries.cashAccountId, input.accountId), sql`${cashEntries.kind} <> 'opening'`, sql`${cashEntries.status} <> 'cancelled'`,
      sql`${cashEntries.entryDate} < ${entryDate}`)).limit(1);
    if (earlier) throw new UserError("opening.entries_before");
    const [exists] = await tx.select({ id: cashEntries.id }).from(cashEntries).where(and(
      eq(cashEntries.cashAccountId, input.accountId), eq(cashEntries.companyId, input.companyId), eq(cashEntries.kind, "opening"),
      sql`${cashEntries.status} <> 'cancelled'`)).limit(1);
    if (exists) throw new UserError("opening.exists");
    await tx.insert(cashEntries).values({
      companyId: input.companyId, cashAccountId: input.accountId, entryDate, kind: "opening", amount, status: "approved",
      createdBy: actorId, approvedBy: actorId, approvedAt: new Date(), officialStatus: "not_official", officialNote: "Бошланғич қолдиқ",
      comment: "Бошланғич қолдиқ",
    });
  });
}

/**
 * A project's or the workshop's balance on the switch day. It is moved from the company's shared money
 * (or, when negative, to it), so all balances still add up to the money in the accounts.
 */
export async function setHolderOpening(db: Db, actorId: string, input: { holder: string; date: string; amount: string }) {
  const h = await parseHolder(db, input.holder);
  if (!h.projectId && !h.costCentreId) throw new UserError("error.invalid");
  const loanDate = day(input.date);
  const raw = input.amount.trim();
  const neg = /^[-−]/.test(raw);
  const amount = money(raw.replace(/^[-−]\s*/, ""));
  const shared: Holder = { companyId: h.companyId, projectId: null, costCentreId: null };
  const [lender, borrower] = neg ? [h, shared] : [shared, h];
  await withActor(db, { userId: actorId }, async (tx) => {
    const [exists] = await tx.select({ id: projectLoans.id }).from(projectLoans).where(and(
      eq(projectLoans.kind, "opening"), eq(projectLoans.status, "approved"),
      h.projectId
        ? sql`(${projectLoans.lenderProjectId} = ${h.projectId} or ${projectLoans.borrowerProjectId} = ${h.projectId})`
        : sql`(${projectLoans.lenderCostCentreId} = ${h.costCentreId} or ${projectLoans.borrowerCostCentreId} = ${h.costCentreId})`,
    )).limit(1);
    if (exists) throw new UserError("opening.exists");
    await tx.insert(projectLoans).values({
      kind: "opening", loanDate, amount, reason: "Бошланғич қолдиқ", status: "approved", createdBy: actorId, approvedBy: actorId, approvedAt: new Date(),
      lenderCompanyId: lender.companyId, lenderProjectId: lender.projectId, lenderCostCentreId: lender.costCentreId,
      borrowerCompanyId: borrower.companyId, borrowerProjectId: borrower.projectId, borrowerCostCentreId: borrower.costCentreId,
    });
  });
}

/** Openings entered so far: accounts (per company) and projects or the workshop. */
export async function listOpenings(db: Db, companyIds: string[]) {
  if (companyIds.length === 0) return { accounts: [], holders: [] };
  const accounts = await db.select({ e: cashEntries, accountName: cashAccounts.name, companyName: sql<string>`coalesce(${companies.shortName}, ${companies.name})` })
    .from(cashEntries).innerJoin(cashAccounts, eq(cashAccounts.id, cashEntries.cashAccountId)).innerJoin(companies, eq(companies.id, cashEntries.companyId))
    .where(and(eq(cashEntries.kind, "opening"), inArray(cashEntries.companyId, companyIds))).orderBy(asc(cashAccounts.name));
  const loans = await db.select().from(projectLoans)
    .where(and(eq(projectLoans.kind, "opening"), sql`(${inArray(projectLoans.lenderCompanyId, companyIds)} or ${inArray(projectLoans.borrowerCompanyId, companyIds)})`))
    .orderBy(asc(projectLoans.createdAt));
  const names = await holderNames(db);
  return {
    accounts: accounts.map((a) => ({ ...a.e, accountName: a.accountName, companyName: a.companyName })),
    holders: loans.map((l) => {
      const toShared = !l.borrowerProjectId && !l.borrowerCostCentreId;
      const h = toShared ? lenderOf(l) : borrowerOf(l);
      return { ...l, key: holderKey(h), name: names.get(holderKey(h)) ?? "?", companyName: names.get(`c:${h.companyId}`) ?? "?", signed: toShared ? `-${l.amount}` : l.amount };
    }),
  };
}

/**
 * The old app's balance for each account, as the latest nightly copy worked it out (by account name),
 * to fill in the opening form. Shown for reference; a person enters the amount.
 */
export async function legacyBalances(db: Db) {
  const [run] = await db.select({ id: importRuns.id }).from(importRuns).orderBy(desc(importRuns.startedAt)).limit(1);
  if (!run) return new Map<string, string>();
  const rows = await db.select({ subject: importFindings.subject, actual: importFindings.actual }).from(importFindings)
    .where(and(eq(importFindings.runId, run.id), eq(importFindings.kind, "cash_balance")));
  return new Map(rows.filter((r) => r.actual !== null).map((r) => [r.subject, r.actual!]));
}
