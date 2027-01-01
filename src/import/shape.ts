/**
 * EVERY ASSUMPTION ABOUT THE OLD APP'S DATA LIVES HERE.
 *
 * Since Sep 2026 the old app keeps its data in PostgreSQL (database "enersi", 38 tables in "public").
 * ops/fetch-legacy.sh turns it into one JSON file, {"<table>": [rows]}, read through a read-only login;
 * so each table is one data type and each column one field (snake_case). Table and column names were
 * read from the live database on Dec 29 2026; the older storage.json names stay as fallbacks.
 * Each list gives candidates in order; the first one present wins. Anything not found is reported, never guessed.
 */

export const TYPE_KEYS = {
  organisations: ["organizations", "organisations", "orgs", "companies"],
  users: ["users"],
  partners: ["partners", "counterparties", "contragents", "kontragents"],
  categories: ["catalog_categories", "categories", "productCategories", "catalogCategories", "materialCategories"],
  items: ["catalog_items", "products", "items", "catalog", "materials", "nomenclature"],
  warehouses: ["warehouses", "stores"],
  projects: ["projects"],
  accounts: ["accounts", "cashAccounts", "cashboxes", "kassas"],
  transactions: ["transactions", "cashTransactions"],
  purchases: ["purchases"],
  audit: ["audit_log", "auditLog", "audit", "auditLogs", "history", "changeLog"],
} as const;

export const FIELDS = {
  id: ["id", "_id", "uuid"],
  name: ["name", "title", "fullName", "full_name", "nomi"],
  org: ["organization_id", "organizationId", "orgId", "organisationId", "organization", "org", "companyId"],
  taxId: ["inn", "stir", "tin", "taxId", "tax_id"],
  phone: ["phone", "phoneNumber", "tel"],
  address: ["address", "manzil"],
  partnerKind: ["type", "kind", "partnerType"],
  login: ["login", "username", "email"],
  role: ["role", "roles"],
  unit: ["unit", "unitName", "measure", "uom"],
  sku: ["code", "sku", "article"],
  categoryRef: ["category_id", "categoryId", "category"],
  itemRef: ["material_id", "productId", "itemId", "materialId"],
  warehouseRef: ["warehouse_id", "warehouseId", "storeId"],
  accountRef: ["account_id", "accountId", "cashAccountId", "kassaId"],
  partnerRef: ["partner_id", "supplier_id", "partnerId", "supplierId", "customerId", "counterpartyId"],
  amount: ["amount", "sum", "total"],
  direction: ["type", "direction", "kind"],
  accountBalance: ["balance", "currentBalance"],
  openingBalance: ["opening_balance", "openingBalance", "initialBalance"],
  accountKind: ["type", "kind", "accountType"],
  ownership: ["ownership", "owner", "scope"],
  stockQty: ["opening_quantity", "quantity", "openingQuantity", "stock", "qty"],
  status: ["status"],
  projectKind: ["kind", "projectType", "project_type"],
  includesInstallation: ["includes_installation", "includesInstallation"],
  manager: ["manager", "managerName", "manager_name"],
  ikpu: ["standard_code", "ikpu", "mxik", "standardCode"],
  at: ["created_at", "createdAt", "timestamp", "date", "at", "time"],
  userRef: ["created_by_id", "user_id", "user_name", "userId", "user", "createdBy", "by"],
  entity: ["entity", "collection", "type", "model"],
  recordRef: ["entityId", "recordId", "targetId", "docId"],
  action: ["action", "operation", "op"],
  summary: ["description", "message", "details", "changes"],
} as const;

/** Old organisation key → new company code. "nfs" (named "Enersi" in the old app) is ENERSI (NRC): owner's answer, 29 Dec 2026. */
export const ORG_TO_COMPANY: Record<string, string> = { enersi: "enersi", "metal-pro": "metal-flow", personal: "owner", nfs: "enersi" };

/**
 * The old app gives warehouses no company. Owner's answer (29 Dec 2026), by warehouse name
 * (compared ignoring case and spaces); a warehouse not listed here is reported.
 */
export const WAREHOUSE_TO_COMPANY: Record<string, string> = {
  enersi: "enersi", kogon: "enersi", ohangaron: "enersi", "metal flow - tsex": "metal-flow",
};

/** Words the old app keeps in the tax number field to mean "none" (private people). */
export const NO_TAX_ID = ["personal", "personal_", "jismoniy", "жисмоний", "-", "yo'q", "йўқ"];

/** Words for incoming / outgoing money in transaction `direction` fields. */
export const INCOMING = ["income", "in", "kirim", "кирим", "receipt", "deposit"];
/** Statuses of records the old app cancelled: left out of balances and debts. */
export const CANCELLED = ["cancelled", "canceled", "deleted", "bekor", "бекор"];
export const OUTGOING = ["expense", "out", "chiqim", "чиқим", "payment", "withdrawal"];

/** Unit spellings seen in Uzbek/Russian data → unit codes in core.units. */
export const UNIT_WORDS: Record<string, string> = {
  kg: "kg", кг: "kg", kilogramm: "kg", килограмм: "kg",
  t: "t", т: "t", tn: "t", тн: "t", tonna: "t", тонна: "t", ton: "t",
  g: "g", г: "g", gramm: "g", грамм: "g",
  dona: "pcs", дона: "pcs", шт: "pcs", "шт.": "pcs", pcs: "pcs", ta: "pcs", та: "pcs", штук: "pcs",
  list: "sheet", лист: "sheet", varaq: "sheet", варақ: "sheet", sheet: "sheet",
  komplekt: "set", комплект: "set", компл: "set", set: "set",
  pachka: "pack", пачка: "pack", pack: "pack",
  rulon: "roll", рулон: "roll", roll: "roll",
  m: "m", м: "m", metr: "m", метр: "m", "п.м": "m", пм: "m",
  km: "km", км: "km",
  m2: "m2", "м2": "m2", "м²": "m2", "кв.м": "m2", kvm: "m2",
  m3: "m3", "м3": "m3", "м³": "m3", "куб.м": "m3", kub: "m3", куб: "m3",
  l: "l", л: "l", litr: "l", литр: "l",
  soat: "h", соат: "h", час: "h", h: "h",
  kun: "day", кун: "day", день: "day", сутки: "day", day: "day",
  xizmat: "service", хизмат: "service", услуга: "service", service: "service",
  упак: "pack", "упак.": "pack", упаковка: "pack", qadoq: "pack", қадоқ: "pack",
};

export function pick(row: Record<string, unknown>, names: readonly string[]): unknown {
  for (const n of names) if (row[n] !== undefined && row[n] !== null && row[n] !== "") return row[n];
  return undefined;
}

export function pickText(row: Record<string, unknown>, names: readonly string[]): string | null {
  const v = pick(row, names);
  if (v === undefined) return null;
  if (typeof v === "object") {
    const inner = v as Record<string, unknown>;
    const n = pick(inner, FIELDS.id) ?? pick(inner, FIELDS.name);
    return n === undefined ? null : String(n);
  }
  return String(v).trim() || null;
}

export function unitCode(word: unknown): string | null {
  if (typeof word !== "string") return null;
  const w = word.trim().toLowerCase().replace(/\s+/g, "");
  return UNIT_WORDS[w] ?? UNIT_WORDS[w.replace(/\.$/, "")] ?? null;
}

/** Exact decimal string from a JSON number or text like "1 204 500,50"; null if not a number. */
export function decimal(v: unknown): string | null {
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "string") {
    const s = v.replace(/[\s\u00a0]/g, "").replace(",", ".");
    return /^-?\d+(\.\d+)?$/.test(s) ? s : null;
  }
  return null;
}

/**
 * The old app's project kind → installation, production or both. An unknown word gives null
 * (reported, and the kind is left for a person to set).
 */
export function projectKind(kind: string | null | undefined, includesInstallation?: string | null): "installation" | "production" | "both" | null {
  const k = (kind ?? "").toLowerCase();
  const withInstall = /^(true|1|yes|ha|ҳа|да)$/i.test((includesInstallation ?? "").trim());
  const prod = /prod|ishlab|ишлаб|производ|workshop|tsex|цех/.test(k);
  const inst = /install|montaj|монтаж|o'rnat|ўрнат/.test(k);
  if (/both|ikkala|иккала/.test(k) || (prod && inst)) return "both";
  if (prod) return withInstall ? "both" : "production";
  if (inst) return "installation";
  return null;
}
