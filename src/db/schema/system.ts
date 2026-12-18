import { sql } from "drizzle-orm";
import { bigserial, boolean, check, index, integer, jsonb, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { audit, core, id, legacy } from "./common";

/**
 * Change history. Written only by database triggers; nobody can update or delete it.
 * `changes` holds {field: {old, new}}.
 */
export const changeLog = audit.table(
  "change_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorUserId: uuid("actor_user_id"),
    source: text("source").notNull(),
    tableName: text("table_name").notNull(),
    recordId: text("record_id").notNull(),
    action: text("action").notNull(),
    changes: jsonb("changes").notNull(),
    txId: text("tx_id").notNull(),
  },
  (t) => [
    check("change_log_action_ck", sql`${t.action} in ('create','update','archive','restore')`),
    index("change_log_record_ix").on(t.tableName, t.recordId),
    index("change_log_actor_ix").on(t.actorUserId),
    index("change_log_at_ix").on(t.at),
  ],
);

/** The old data types seen in the old app's file; each has its own legacy.t_<type> table. */
export const legacyRegistry = legacy.table("registry", {
  type: text("type").primaryKey(),
  tableName: text("table_name").notNull().unique(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  lastRunId: uuid("last_run_id"),
  rowCount: integer("row_count").notNull().default(0),
});

export const importRuns = core.table(
  "import_runs",
  {
    id: id(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: text("status", { enum: ["running", "ok", "mismatch", "failed"] }).notNull().default("running"),
    sourceFile: text("source_file").notNull(),
    sourceSha256: text("source_sha256"),
    sourceBytes: integer("source_bytes"),
    rawPath: text("raw_path"),
    stats: jsonb("stats"),
    error: text("error"),
    alertSent: boolean("alert_sent").notNull().default(false),
  },
  (t) => [
    check("import_runs_status_ck", sql`${t.status} in ('running','ok','mismatch','failed')`),
    index("import_runs_started_ix").on(t.startedAt),
  ],
);

/** One line of the morning report: a count or total compared with the old app, or a finding to check. */
export const importFindings = core.table(
  "import_findings",
  {
    id: id(),
    runId: uuid("run_id").notNull().references(() => importRuns.id),
    kind: text("kind").notNull(),
    subject: text("subject").notNull(),
    ok: boolean("ok").notNull(),
    expected: text("expected"),
    actual: text("actual"),
    detail: jsonb("detail"),
  },
  (t) => [index("import_findings_run_ix").on(t.runId, t.ok)],
);

/** The old app's change records, copied read-only so the history screen shows them too. */
export const legacyChanges = audit.table(
  "legacy_changes",
  {
    legacyId: text("legacy_id").primaryKey(),
    at: timestamp("at", { withTimezone: true }),
    userLegacyId: text("user_legacy_id"),
    userName: text("user_name"),
    entity: text("entity"),
    recordRef: text("record_ref"),
    action: text("action"),
    summary: text("summary"),
    raw: jsonb("raw").notNull(),
  },
  (t) => [index("legacy_changes_at_ix").on(t.at), index("legacy_changes_record_ix").on(t.entity, t.recordRef)],
);
