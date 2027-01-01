import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, date, index, numeric, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { MONEY, core, id, stamps } from "./common";
import { companies } from "./org";
import { users } from "./access";
import { cashAccounts, cashEntryTypes, costCentres, partners, projects } from "./catalog";

/**
 * Fixed kinds of cash entry (the plan's cash section). Each needs its own link:
 * customer and supplier payments a partner, expense and other income a type, a transfer the other account.
 */
export const CASH_KINDS = [
  "customer_in", "supplier_out", "expense", "salary", "transfer_in", "transfer_out", "founder_in", "founder_out", "other_income", "opening",
] as const;
export type CashKind = (typeof CASH_KINDS)[number];
/** `opening`: the money in the account on the day the new app takes over; one per account and company. */
export const INCOMING_KINDS: readonly CashKind[] = ["customer_in", "transfer_in", "founder_in", "other_income", "opening"];

export const ENTRY_STATUSES = ["draft", "approved", "cancelled"] as const;

/** The management record's official status (plan: Official status and the reconciliation view). */
export const OFFICIAL_STATUSES = ["posted", "documents_pending", "no_documents", "not_official"] as const;
export type OfficialStatus = (typeof OFFICIAL_STATUSES)[number];

const inList = (xs: readonly string[]) => sql.raw(xs.map((x) => `'${x}'`).join(","));

/**
 * The cash ledger: one row per movement of money in one kassa or bank account, dated by the day it moved.
 * Balances are only ever sums of these rows. An approved entry is never changed: cancelling it adds a
 * reversal entry (reversal_of_id) on the day of the cancellation, so closed days stay as they were.
 */
export const cashEntries = core.table(
  "cash_entries",
  {
    id: id(),
    legacyId: text("legacy_id").unique(),
    /** The company the money moves in the name of; one of the account's companies. */
    companyId: uuid("company_id").notNull().references(() => companies.id),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    entryDate: date("entry_date").notNull(),
    kind: text("kind", { enum: CASH_KINDS }).notNull(),
    amount: numeric("amount", MONEY).notNull(),
    /** + for money in, − for money out; a reversal has the opposite sign of the entry it reverses. */
    signedAmount: numeric("signed_amount", MONEY).notNull().generatedAlwaysAs(
      (): ReturnType<typeof sql> => sql`case when kind in (${inList(INCOMING_KINDS)}) then amount else -amount end * case when reversal_of_id is null then 1 else -1 end`,
    ),
    partnerId: uuid("partner_id").references(() => partners.id),
    entryTypeId: uuid("entry_type_id").references(() => cashEntryTypes.id),
    /** Destination: a project, or an internal cost centre. Neither means "shared" (company-wide). */
    projectId: uuid("project_id").references(() => projects.id),
    costCentreId: uuid("cost_centre_id").references(() => costCentres.id),
    /** Transfers: the other account, and one id shared by both sides. */
    counterAccountId: uuid("counter_account_id").references(() => cashAccounts.id),
    transferId: uuid("transfer_id"),
    /** Who was paid or paid in, as written (salary, founder money) until payroll moves over. */
    payee: text("payee"),
    comment: text("comment"),
    status: text("status", { enum: ENTRY_STATUSES }).notNull().default("draft"),
    createdBy: uuid("created_by").references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    reversalOfId: uuid("reversal_of_id").references((): AnyPgColumn => cashEntries.id),
    officialStatus: text("official_status", { enum: OFFICIAL_STATUSES }).notNull().default("no_documents"),
    /** Documents pending: when the document is due and who brings it. */
    docDueDate: date("doc_due_date"),
    docResponsibleId: uuid("doc_responsible_id").references(() => users.id),
    /** Why the record is not for the official books, or how a gap was settled. */
    officialNote: text("official_note"),
    ...stamps,
  },
  (t) => [
    check("cash_entries_amount_ck", sql`${t.amount} > 0`),
    check("cash_entries_kind_ck", sql`${t.kind} in (${inList(CASH_KINDS)})`),
    check("cash_entries_status_ck", sql`${t.status} in (${inList(ENTRY_STATUSES)})`),
    check("cash_entries_official_ck", sql`${t.officialStatus} in (${inList(OFFICIAL_STATUSES)})`),
    check("cash_entries_not_official_ck", sql`${t.officialStatus} <> 'not_official' or coalesce(btrim(${t.officialNote}), '') <> ''`),
    check("cash_entries_pending_ck", sql`${t.officialStatus} <> 'documents_pending' or ${t.docDueDate} is not null`),
    check("cash_entries_cancel_ck", sql`${t.status} <> 'cancelled' or coalesce(btrim(${t.cancelReason}), '') <> ''`),
    check("cash_entries_one_dest_ck", sql`${t.projectId} is null or ${t.costCentreId} is null`),
    check("cash_entries_partner_ck", sql`${t.kind} not in ('customer_in','supplier_out') or ${t.partnerId} is not null`),
    check("cash_entries_type_ck", sql`(${t.kind} in ('expense','other_income')) = (${t.entryTypeId} is not null)`),
    check("cash_entries_expense_dest_ck", sql`${t.kind} <> 'expense' or ${t.projectId} is not null or ${t.costCentreId} is not null`),
    check("cash_entries_transfer_ck", sql`(${t.kind} in ('transfer_in','transfer_out')) = (${t.transferId} is not null and ${t.counterAccountId} is not null)`),
    check("cash_entries_counter_ck", sql`${t.counterAccountId} is null or ${t.counterAccountId} <> ${t.cashAccountId}`),
    index("cash_entries_account_date_ix").on(t.cashAccountId, t.entryDate),
    index("cash_entries_project_ix").on(t.projectId),
    index("cash_entries_official_ix").on(t.officialStatus),
    uniqueIndex("cash_entries_one_reversal_ux").on(t.reversalOfId),
    uniqueIndex("cash_entries_one_opening_ux").on(t.cashAccountId, t.companyId).where(sql`${t.kind} = 'opening' and ${t.status} <> 'cancelled'`),
  ],
);

/**
 * The cashier's count at the end of a day. A close locks every entry of that account dated on or before
 * the day, until it is reopened; the reopening is recorded here, never deleted.
 */
export const cashDayCloses = core.table(
  "cash_day_closes",
  {
    id: id(),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    day: date("day").notNull(),
    expected: numeric("expected", MONEY).notNull(),
    counted: numeric("counted", MONEY).notNull(),
    difference: numeric("difference", MONEY).notNull().generatedAlwaysAs((): ReturnType<typeof sql> => sql`counted - expected`),
    note: text("note"),
    closedBy: uuid("closed_by").references(() => users.id),
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    reopenedBy: uuid("reopened_by").references(() => users.id),
    reopenReason: text("reopen_reason"),
    ...stamps,
  },
  (t) => [
    check("cash_day_closes_diff_note_ck", sql`${t.counted} = ${t.expected} or coalesce(btrim(${t.note}), '') <> ''`),
    check("cash_day_closes_reopen_ck", sql`${t.reopenedAt} is null or coalesce(btrim(${t.reopenReason}), '') <> ''`),
    uniqueIndex("cash_day_closes_active_ux").on(t.cashAccountId, t.day).where(sql`${t.reopenedAt} is null`),
  ],
);

/**
 * Official entries: separate records made by the accountant, with their own amount, date and accounts.
 * linked: made from management records (official_links). official_only: no real event behind it
 * (depreciation, accruals). unmatched: a real event seen first on the official side, waiting for its
 * management record.
 */
export const OFFICIAL_KINDS = ["linked", "official_only", "unmatched"] as const;
export const officialEntries = core.table(
  "official_entries",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    entryDate: date("entry_date").notNull(),
    amount: numeric("amount", MONEY).notNull(),
    /** Account codes from the company's chart of accounts (free text until the charts are loaded). */
    debitAccount: text("debit_account"),
    creditAccount: text("credit_account"),
    documentRef: text("document_ref"),
    description: text("description"),
    kind: text("kind", { enum: OFFICIAL_KINDS }).notNull(),
    reason: text("reason"),
    status: text("status", { enum: ["posted", "cancelled"] }).notNull().default("posted"),
    cancelReason: text("cancel_reason"),
    createdBy: uuid("created_by").references(() => users.id),
    ...stamps,
  },
  (t) => [
    check("official_entries_amount_ck", sql`${t.amount} > 0`),
    check("official_entries_kind_ck", sql`${t.kind} in (${inList(OFFICIAL_KINDS)})`),
    check("official_entries_status_ck", sql`${t.status} in ('posted','cancelled')`),
    check("official_entries_reason_ck", sql`${t.kind} <> 'official_only' or coalesce(btrim(${t.reason}), '') <> ''`),
    check("official_entries_cancel_ck", sql`${t.status} <> 'cancelled' or coalesce(btrim(${t.cancelReason}), '') <> ''`),
    index("official_entries_company_date_ix").on(t.companyId, t.entryDate),
  ],
);

/** Which management records an official entry covers, and how much of each (one to many, many to one). */
export const officialLinks = core.table(
  "official_links",
  {
    id: id(),
    officialEntryId: uuid("official_entry_id").notNull().references(() => officialEntries.id),
    cashEntryId: uuid("cash_entry_id").notNull().references(() => cashEntries.id),
    amount: numeric("amount", MONEY).notNull(),
    ...stamps,
  },
  (t) => [
    check("official_links_amount_ck", sql`${t.amount} > 0`),
    uniqueIndex("official_links_pair_ux").on(t.officialEntryId, t.cashEntryId),
    index("official_links_cash_ix").on(t.cashEntryId),
  ],
);

/**
 * Money between balances: projects, the workshop (a workshop cost centre) and each company's shared money.
 * Nothing moves physically; the record is the loan. A side with neither project nor cost centre is the
 * company's shared money.
 * loan: needs a due date, a head's approval, and the lender's balance to cover it.
 * opening: a balance on the day the new app takes over, moved from (or to) the company's shared money.
 */
export const LOAN_KINDS = ["loan", "opening"] as const;
export const projectLoans = core.table(
  "project_loans",
  {
    id: id(),
    kind: text("kind", { enum: LOAN_KINDS }).notNull().default("loan"),
    loanDate: date("loan_date").notNull(),
    lenderCompanyId: uuid("lender_company_id").notNull().references(() => companies.id),
    lenderProjectId: uuid("lender_project_id").references(() => projects.id),
    lenderCostCentreId: uuid("lender_cost_centre_id").references(() => costCentres.id),
    borrowerCompanyId: uuid("borrower_company_id").notNull().references(() => companies.id),
    borrowerProjectId: uuid("borrower_project_id").references(() => projects.id),
    borrowerCostCentreId: uuid("borrower_cost_centre_id").references(() => costCentres.id),
    amount: numeric("amount", MONEY).notNull(),
    dueDate: date("due_date"),
    reason: text("reason"),
    status: text("status", { enum: ENTRY_STATUSES }).notNull().default("draft"),
    createdBy: uuid("created_by").references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    ...stamps,
  },
  (t) => [
    check("project_loans_amount_ck", sql`${t.amount} > 0`),
    check("project_loans_kind_ck", sql`${t.kind} in (${inList(LOAN_KINDS)})`),
    check("project_loans_status_ck", sql`${t.status} in (${inList(ENTRY_STATUSES)})`),
    check("project_loans_lender_one_ck", sql`${t.lenderProjectId} is null or ${t.lenderCostCentreId} is null`),
    check("project_loans_borrower_one_ck", sql`${t.borrowerProjectId} is null or ${t.borrowerCostCentreId} is null`),
    check("project_loans_sides_ck", sql`(${t.lenderCompanyId}, ${t.lenderProjectId}, ${t.lenderCostCentreId}) is distinct from (${t.borrowerCompanyId}, ${t.borrowerProjectId}, ${t.borrowerCostCentreId})`),
    check("project_loans_due_ck", sql`${t.kind} <> 'loan' or (${t.dueDate} is not null and ${t.dueDate} >= ${t.loanDate})`),
    check("project_loans_cancel_ck", sql`${t.status} <> 'cancelled' or coalesce(btrim(${t.cancelReason}), '') <> ''`),
    index("project_loans_lender_ix").on(t.lenderProjectId),
    index("project_loans_borrower_ix").on(t.borrowerProjectId),
  ],
);

/** Repaying a loan is its own record; a loan is never changed to show it. */
export const projectLoanRepayments = core.table(
  "project_loan_repayments",
  {
    id: id(),
    loanId: uuid("loan_id").notNull().references(() => projectLoans.id),
    repaidOn: date("repaid_on").notNull(),
    amount: numeric("amount", MONEY).notNull(),
    status: text("status", { enum: ["approved", "cancelled"] }).notNull().default("approved"),
    createdBy: uuid("created_by").references(() => users.id),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    ...stamps,
  },
  (t) => [
    check("project_loan_repayments_amount_ck", sql`${t.amount} > 0`),
    check("project_loan_repayments_status_ck", sql`${t.status} in ('approved','cancelled')`),
    check("project_loan_repayments_cancel_ck", sql`${t.status} <> 'cancelled' or coalesce(btrim(${t.cancelReason}), '') <> ''`),
    index("project_loan_repayments_loan_ix").on(t.loanId),
  ],
);
