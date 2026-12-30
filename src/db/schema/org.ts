import { sql } from "drizzle-orm";
import { check, date, index, jsonb, numeric, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { core, id, stamps } from "./common";

export const groups = core.table("groups", {
  id: id(),
  name: text("name").notNull(),
  ...stamps,
});

/** A set of books: a legal entity, or the owner's own work. */
export const companies = core.table(
  "companies",
  {
    id: id(),
    groupId: uuid("group_id").notNull().references(() => groups.id),
    legacyId: text("legacy_id").unique(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    /** Short name for lists and badges (e.g. "NRC"); the full name is used where it is empty. */
    shortName: text("short_name"),
    kind: text("kind", { enum: ["company", "owner"] }).notNull().default("company"),
    ...stamps,
  },
  (t) => [check("companies_kind_ck", sql`${t.kind} in ('company','owner')`)],
);

/** Legal details over time. The current row has valid_to null; a change closes it and adds a new one. */
export const companyDetails = core.table(
  "company_details",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    legalForm: text("legal_form"),
    taxId: text("tax_id"),
    address: text("address"),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    ...stamps,
  },
  (t) => [
    check("company_details_dates_ck", sql`${t.validTo} is null or ${t.validTo} > ${t.validFrom}`),
    check("company_details_tax_id_ck", sql`${t.taxId} is null or ${t.taxId} ~ '^[0-9]{9}$'`),
    uniqueIndex("company_details_one_current_ux").on(t.companyId).where(sql`${t.validTo} is null`),
  ],
);

export const companyBankAccounts = core.table(
  "company_bank_accounts",
  {
    id: id(),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    bankName: text("bank_name").notNull(),
    bankCode: text("bank_code"),
    accountNumber: text("account_number").notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    ...stamps,
  },
  (t) => [
    check("company_bank_accounts_dates_ck", sql`${t.validTo} is null or ${t.validTo} > ${t.validFrom}`),
    check("company_bank_accounts_number_ck", sql`${t.accountNumber} ~ '^[0-9]{20}$'`),
    check("company_bank_accounts_code_ck", sql`${t.bankCode} is null or ${t.bankCode} ~ '^[0-9]{5}$'`),
  ],
);

export const investors = core.table("investors", {
  id: id(),
  fullName: text("full_name").notNull(),
  phone: text("phone"),
  note: text("note"),
  userId: uuid("user_id"),
  ...stamps,
});

/** An investor's share of one company for a period. Periods for one investor and company never overlap. */
export const investorShares = core.table(
  "investor_shares",
  {
    id: id(),
    investorId: uuid("investor_id").notNull().references(() => investors.id),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    sharePercent: numeric("share_percent", { precision: 7, scale: 4 }).notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    ...stamps,
  },
  (t) => [
    check("investor_shares_pct_ck", sql`${t.sharePercent} > 0 and ${t.sharePercent} <= 100`),
    check("investor_shares_dates_ck", sql`${t.validTo} is null or ${t.validTo} > ${t.validFrom}`),
    index("investor_shares_company_ix").on(t.companyId),
  ],
);

/** Rules that change over time, e.g. the price the workshop charges projects. */
export const settings = core.table(
  "settings",
  {
    id: id(),
    key: text("key").notNull(),
    scopeType: text("scope_type", { enum: ["global", "company", "product_group", "project"] }).notNull().default("global"),
    scopeId: uuid("scope_id"),
    value: jsonb("value").notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    ...stamps,
  },
  (t) => [
    check("settings_scope_ck", sql`${t.scopeType} in ('global','company','product_group','project')`),
    check("settings_scope_id_ck", sql`(${t.scopeType} = 'global') = (${t.scopeId} is null)`),
    check("settings_dates_ck", sql`${t.validTo} is null or ${t.validTo} > ${t.validFrom}`),
  ],
);
