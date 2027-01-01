import { sql } from "drizzle-orm";
import { check, date, index, integer, numeric, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./access";
import { cashEntries } from "./cash";
import { cashAccounts, partners } from "./catalog";
import { MONEY, core, id, stamps } from "./common";

/** One bank statement file loaded for one bank account. The same file can't be loaded twice. */
export const bankImports = core.table(
  "bank_imports",
  {
    id: id(),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    fileName: text("file_name").notNull(),
    fileHash: text("file_hash").notNull(),
    format: text("format", { enum: ["1c", "table"] }).notNull(),
    periodFrom: date("period_from"),
    periodTo: date("period_to"),
    /** The balances the statement states, when it states them. */
    openingBalance: numeric("opening_balance", MONEY),
    closingBalance: numeric("closing_balance", MONEY),
    lineCount: integer("line_count").notNull(),
    newLines: integer("new_lines").notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    ...stamps,
  },
  (t) => [
    uniqueIndex("bank_imports_file_ux").on(t.cashAccountId, t.fileHash),
    check("bank_imports_format_ck", sql`${t.format} in ('1c','table')`),
  ],
);

export const BANK_LINE_STATUSES = ["unmatched", "matched", "ignored"] as const;

/**
 * A line of a statement: a real movement on the bank account. Its figures never change. A line is stored once
 * even when statements overlap. It is matched to a cash entry, or ignored with a reason (accountant only).
 */
export const bankLines = core.table(
  "bank_lines",
  {
    id: id(),
    importId: uuid("import_id").notNull().references(() => bankImports.id),
    cashAccountId: uuid("cash_account_id").notNull().references(() => cashAccounts.id),
    lineDate: date("line_date").notNull(),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    amount: numeric("amount", MONEY).notNull(),
    signedAmount: numeric("signed_amount", MONEY).notNull().generatedAlwaysAs((): ReturnType<typeof sql> => sql`case when direction = 'in' then amount else -amount end`),
    docNumber: text("doc_number"),
    counterpartyName: text("counterparty_name"),
    counterpartyTaxId: text("counterparty_tax_id"),
    counterpartyAccount: text("counterparty_account"),
    purpose: text("purpose"),
    lineHash: text("line_hash").notNull(),
    partnerId: uuid("partner_id").references(() => partners.id),
    status: text("status", { enum: BANK_LINE_STATUSES }).notNull().default("unmatched"),
    cashEntryId: uuid("cash_entry_id").references(() => cashEntries.id),
    matchedBy: uuid("matched_by").references(() => users.id),
    ignoreReason: text("ignore_reason"),
    ...stamps,
  },
  (t) => [
    uniqueIndex("bank_lines_once_ux").on(t.cashAccountId, t.lineHash),
    uniqueIndex("bank_lines_entry_ux").on(t.cashEntryId),
    index("bank_lines_status_ix").on(t.cashAccountId, t.status),
    check("bank_lines_amount_ck", sql`${t.amount} > 0`),
    check("bank_lines_direction_ck", sql`${t.direction} in ('in','out')`),
    check("bank_lines_status_ck", sql`${t.status} in ('unmatched','matched','ignored')`),
    check("bank_lines_matched_ck", sql`(${t.status} = 'matched') = (${t.cashEntryId} is not null)`),
    check("bank_lines_ignored_ck", sql`${t.status} <> 'ignored' or coalesce(btrim(${t.ignoreReason}), '') <> ''`),
  ],
);
