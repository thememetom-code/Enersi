import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, index, jsonb, numeric, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { core, id, stamps } from "./common";
import { companies } from "./org";
import { users } from "./access";

/** One list of customers and suppliers for the whole group. */
export const partners = core.table(
  "partners",
  {
    id: id(),
    legacyId: text("legacy_id").unique(),
    name: text("name").notNull(),
    taxId: text("tax_id"),
    isCustomer: boolean("is_customer").notNull().default(false),
    isSupplier: boolean("is_supplier").notNull().default(false),
    phone: text("phone"),
    address: text("address"),
    note: text("note"),
    /** Set when a person decided this partner is the same as another; this one is then archived. */
    mergedIntoId: uuid("merged_into_id").references((): AnyPgColumn => partners.id),
    ...stamps,
  },
  (t) => [
    check("partners_tax_id_ck", sql`${t.taxId} is null or ${t.taxId} ~ '^[0-9]{9}$|^[0-9]{14}$'`),
    index("partners_name_ix").on(t.name),
  ],
);

/** Pairs that look like the same partner. Listed for a person to decide; nothing merges by itself. */
export const partnerDuplicates = core.table(
  "partner_duplicates",
  {
    id: id(),
    partnerAId: uuid("partner_a_id").notNull().references(() => partners.id),
    partnerBId: uuid("partner_b_id").notNull().references(() => partners.id),
    reason: text("reason").notNull(),
    status: text("status", { enum: ["open", "not_duplicate", "merged"] }).notNull().default("open"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    ...stamps,
  },
  (t) => [
    check("partner_duplicates_order_ck", sql`${t.partnerAId} < ${t.partnerBId}`),
    check("partner_duplicates_status_ck", sql`${t.status} in ('open','not_duplicate','merged')`),
    uniqueIndex("partner_duplicates_pair_ux").on(t.partnerAId, t.partnerBId),
  ],
);

export const units = core.table(
  "units",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    dimension: text("dimension", { enum: ["mass", "count", "length", "area", "volume", "time"] }).notNull(),
    ...stamps,
  },
  (t) => [check("units_dimension_ck", sql`${t.dimension} in ('mass','count','length','area','volume','time')`)],
);

export const categories = core.table("categories", {
  id: id(),
  legacyId: text("legacy_id").unique(),
  parentId: uuid("parent_id").references((): AnyPgColumn => categories.id),
  name: text("name").notNull(),
  ...stamps,
});

/** A catalog item. Stock is always kept in its base unit. */
export const items = core.table(
  "items",
  {
    id: id(),
    legacyId: text("legacy_id").unique(),
    categoryId: uuid("category_id").references(() => categories.id),
    name: text("name").notNull(),
    sku: text("sku"),
    baseUnit: text("base_unit").notNull().references(() => units.code),
    ...stamps,
  },
  (t) => [index("items_name_ix").on(t.name)],
);

/**
 * Fixed conversions: one `unit` equals `factor` base units.
 * The base unit itself is always present with factor 1 (added by trigger).
 * Later phases reference (item_id, unit) so nobody can buy or count in an unconverted unit.
 */
export const itemUnits = core.table(
  "item_units",
  {
    id: id(),
    itemId: uuid("item_id").notNull().references(() => items.id),
    unit: text("unit").notNull().references(() => units.code),
    factor: numeric("factor", { precision: 24, scale: 8 }).notNull(),
    ...stamps,
  },
  (t) => [
    check("item_units_factor_ck", sql`${t.factor} > 0`),
    uniqueIndex("item_units_item_unit_ux").on(t.itemId, t.unit),
  ],
);

/** Items whose units don't add up, with the evidence. A person decides. */
export const unitIssues = core.table(
  "unit_issues",
  {
    id: id(),
    itemId: uuid("item_id").notNull().references(() => items.id),
    kind: text("kind").notNull(),
    evidence: jsonb("evidence").notNull(),
    status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...stamps,
  },
  (t) => [
    check("unit_issues_status_ck", sql`${t.status} in ('open','resolved')`),
    uniqueIndex("unit_issues_item_kind_ux").on(t.itemId, t.kind),
  ],
);

export const warehouses = core.table("warehouses", {
  id: id(),
  legacyId: text("legacy_id").unique(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  ...stamps,
});

export const regions = core.table("regions", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  ...stamps,
});

export const districts = core.table(
  "districts",
  {
    id: id(),
    regionId: uuid("region_id").notNull().references(() => regions.id),
    name: text("name").notNull(),
    ...stamps,
  },
  (t) => [uniqueIndex("districts_region_name_ux").on(t.regionId, t.name)],
);

/** Projects as names with their company. Money comes in later phases. */
export const projects = core.table("projects", {
  id: id(),
  legacyId: text("legacy_id").unique(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  name: text("name").notNull(),
  regionId: uuid("region_id").references(() => regions.id),
  districtId: uuid("district_id").references(() => districts.id),
  legacyStatus: text("legacy_status"),
  ...stamps,
});

/** Cash and bank accounts as names. Their ledgers come in phase 2. */
export const cashAccounts = core.table(
  "cash_accounts",
  {
    id: id(),
    legacyId: text("legacy_id").unique(),
    companyId: uuid("company_id").references(() => companies.id),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["cash", "bank", "card", "other"] }).notNull().default("other"),
    ownership: text("ownership", { enum: ["company", "shared", "founder"] }).notNull().default("company"),
    ...stamps,
  },
  (t) => [
    check("cash_accounts_kind_ck", sql`${t.kind} in ('cash','bank','card','other')`),
    check("cash_accounts_ownership_ck", sql`${t.ownership} in ('company','shared','founder')`),
    check("cash_accounts_company_ck", sql`${t.ownership} <> 'company' or ${t.companyId} is not null`),
  ],
);
