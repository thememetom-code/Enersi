import { pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

export const core = pgSchema("core");
export const legacy = pgSchema("legacy");
export const audit = pgSchema("audit");

/** Primary key used by every core table. */
export const id = () => uuid("id").primaryKey().defaultRandom();

/** created/updated/archived stamps. Records are archived, never deleted. */
export const stamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
};

/** Exact money in so'm. */
export const MONEY = { precision: 20, scale: 2 } as const;
/** Exact quantity, 4 decimal places (6.3 t stays 6.3). */
export const QTY = { precision: 20, scale: 4 } as const;
