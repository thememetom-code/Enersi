import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./access";
import { core, id, stamps } from "./common";

/** Every export a person makes: what, with which filters, how many rows. Never changed. */
export const dataExports = core.table(
  "data_exports",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id),
    page: text("page").notNull(),
    filters: jsonb("filters").notNull(),
    format: text("format", { enum: ["xlsx", "csv"] }).notNull(),
    rowCount: integer("row_count").notNull(),
    ...stamps,
  },
  (t) => [
    check("data_exports_format_ck", sql`${t.format} in ('xlsx','csv')`),
    index("data_exports_user_ix").on(t.userId, t.createdAt),
  ],
);

export const IMPORT_KINDS = ["partners", "items", "projects"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

/**
 * An uploaded file waiting for a person to check it. `rows` holds each row as read, with its planned action
 * (create, update, unchanged or error) and messages. Applying it writes through the same rules as the forms.
 */
export const importBatches = core.table(
  "import_batches",
  {
    id: id(),
    kind: text("kind", { enum: IMPORT_KINDS }).notNull(),
    fileName: text("file_name").notNull(),
    rows: jsonb("rows").notNull(),
    status: text("status", { enum: ["preview", "applied", "discarded"] }).notNull().default("preview"),
    result: jsonb("result"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    ...stamps,
  },
  (t) => [
    check("import_batches_kind_ck", sql`${t.kind} in ('partners','items','projects')`),
    check("import_batches_status_ck", sql`${t.status} in ('preview','applied','discarded')`),
    index("import_batches_kind_ix").on(t.kind, t.createdAt),
  ],
);
