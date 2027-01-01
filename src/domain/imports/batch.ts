import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type Db, type DbOrTx, type Tx, withActor } from "@/db/client";
import { type ImportKind, importBatches, users } from "@/db/schema";
import { readSheet } from "@/lib/sheets";
import { UserError } from "../errors";

/**
 * Importing from a spreadsheet, the same way for every page: the file is read and each row gets a planned
 * action (create, update, unchanged, or error) shown to the person first. Nothing is written until they apply
 * it, and applying plans again against the data as it is then, in one transaction, through the page's rules.
 * An empty cell never erases a value.
 */

export type Msg = { key: string; params?: Record<string, string> };
export type Field = { key: string; heading: string; aliases: string[]; required?: boolean };
export type Values = Record<string, string>;
export type Change = { field: string; old: string | null; new: string | null };
export type Planned = { line: number; values: Values; action: "create" | "update" | "unchanged" | "error"; targetId?: string; changes?: Change[]; errors: Msg[] };

/** What the person may touch: for imports whose rows belong to a company, the companies where they have the right. */
export type ImportCtx = { companyIds?: string[] };

export type ImportSpec = {
  kind: ImportKind;
  fields: Field[];
  /** Plans every row against the data as it is now. */
  plan(db: DbOrTx, rows: { line: number; values: Values }[], ctx: ImportCtx): Promise<Planned[]>;
  /** Writes one planned row (create or update). */
  apply(tx: Tx, actorId: string, row: Planned): Promise<void>;
};

export const MAX_ROWS = 5000;

const norm = (v: unknown) => String(v ?? "").toLowerCase().replace(/ё/g, "е").replace(/[ʻʼ‘’`']/g, "'").replace(/[^\p{L}\p{N}' ]/gu, " ").replace(/\s+/g, " ").trim();

/** Finds the heading row (within the first 10 rows) and turns each row below it into field values. */
export function readRows(fields: Field[], sheet: unknown[][]) {
  const names = fields.map((f) => ({ f, names: [f.heading, ...f.aliases].map(norm) }));
  for (let r = 0; r < Math.min(sheet.length, 10); r++) {
    const cols = new Map<string, number>();
    (sheet[r] ?? []).forEach((cell, c) => {
      const h = norm(cell);
      const hit = names.find((x) => x.names.includes(h));
      if (hit && !cols.has(hit.f.key)) cols.set(hit.f.key, c);
    });
    if (fields.filter((f) => f.required).every((f) => cols.has(f.key))) {
      const rows: { line: number; values: Values }[] = [];
      sheet.slice(r + 1).forEach((row, i) => {
        const values: Values = {};
        for (const [k, c] of cols) {
          const v = row[c];
          const s = v instanceof Date ? v.toISOString().slice(0, 10) : v === null || v === undefined ? "" : String(v).replace(/\s+/g, " ").trim();
          if (s) values[k] = s;
        }
        if (Object.keys(values).length > 0) rows.push({ line: r + i + 2, values });
      });
      return rows;
    }
  }
  throw new UserError("io.no_headings", { headings: fields.filter((f) => f.required).map((f) => f.heading).join(", ") });
}

export async function createBatch(db: Db, actorId: string, spec: ImportSpec, file: { name: string; bytes: Buffer }, ctx: ImportCtx = {}) {
  const rows = readRows(spec.fields, await readSheet(file.bytes, file.name));
  if (rows.length === 0) throw new UserError("io.no_rows");
  if (rows.length > MAX_ROWS) throw new UserError("io.too_many_rows", { max: String(MAX_ROWS) });
  const planned = await spec.plan(db, rows, ctx);
  const [b] = await withActor(db, { userId: actorId }, (tx) => tx.insert(importBatches).values({
    kind: spec.kind, fileName: file.name.slice(0, 200), rows: planned, createdBy: actorId,
  }).returning({ id: importBatches.id }));
  return b!.id;
}

/** `by`: for imports whose rows belong to companies, only the person who uploaded the file sees it. */
export async function getBatch(db: Db, id: string, kind: ImportKind, by?: string) {
  const who = alias(users, "who");
  const [b] = await db.select({ b: importBatches, by: who.fullName }).from(importBatches).leftJoin(who, eq(who.id, importBatches.createdBy))
    .where(and(eq(importBatches.id, id), eq(importBatches.kind, kind), by ? eq(importBatches.createdBy, by) : undefined));
  if (!b) return null;
  const rows = b.b.rows as Planned[];
  const count = (a: Planned["action"]) => rows.filter((r) => r.action === a).length;
  return { ...b.b, by: b.by, rows, counts: { create: count("create"), update: count("update"), unchanged: count("unchanged"), error: count("error") },
    result: b.b.result as { created: number; updated: number; unchanged: number; skipped: number } | null };
}

export async function listBatches(db: Db, kind: ImportKind, by?: string) {
  const who = alias(users, "who");
  return db.select({ id: importBatches.id, fileName: importBatches.fileName, status: importBatches.status, createdAt: importBatches.createdAt, by: who.fullName, result: importBatches.result })
    .from(importBatches).leftJoin(who, eq(who.id, importBatches.createdBy))
    .where(and(eq(importBatches.kind, kind), by ? eq(importBatches.createdBy, by) : undefined)).orderBy(desc(importBatches.createdAt)).limit(20);
}

/**
 * Plans again against the data as it is now and writes every row that is still fine, all in one transaction.
 * Rows that have become errors since the preview are skipped and counted.
 */
export async function applyBatch(db: Db, actorId: string, spec: ImportSpec, id: string, ctx: ImportCtx = {}) {
  return withActor(db, { userId: actorId }, async (tx) => {
    const [b] = await tx.select().from(importBatches).where(and(eq(importBatches.id, id), eq(importBatches.kind, spec.kind))).for("update");
    if (!b || (ctx.companyIds && b.createdBy !== actorId)) throw new UserError("error.not_found");
    if (b.status !== "preview") throw new UserError("io.batch_done");
    const planned = await spec.plan(tx, (b.rows as Planned[]).map((r) => ({ line: r.line, values: r.values })), ctx);
    const result = { created: 0, updated: 0, unchanged: 0, skipped: 0 };
    for (const r of planned) {
      if (r.action === "error") { result.skipped++; continue; }
      if (r.action === "unchanged") { result.unchanged++; continue; }
      await spec.apply(tx, actorId, r);
      if (r.action === "create") result.created++; else result.updated++;
    }
    await tx.update(importBatches).set({ status: "applied", result, appliedAt: new Date() }).where(eq(importBatches.id, id));
    return result;
  });
}

export async function discardBatch(db: Db, actorId: string, kind: ImportKind, id: string, ctx: ImportCtx = {}) {
  await withActor(db, { userId: actorId }, async (tx) => {
    const [b] = await tx.select().from(importBatches).where(and(eq(importBatches.id, id), eq(importBatches.kind, kind)));
    if (!b || (ctx.companyIds && b.createdBy !== actorId)) throw new UserError("error.not_found");
    if (b.status !== "preview") throw new UserError("io.batch_done");
    await tx.update(importBatches).set({ status: "discarded" }).where(eq(importBatches.id, id));
  });
}

// ---- Small helpers for specs ----

const YES = ["1", "ҳа", "ha", "да", "yes", "y", "true", "x", "+", "✓", "ҳа бор"];
const NO = ["0", "йўқ", "yo'q", "yoq", "нет", "no", "n", "false", "-"];
/** "ҳа", "да", "1", "+" → true; "йўқ", "нет", "0" → false; empty → undefined (leave as is); anything else → null (error). */
export function yesNo(v: string | undefined): boolean | undefined | null {
  if (v === undefined) return undefined;
  const s = v.trim().toLowerCase().replace(/[ʻʼ‘’`]/g, "'");
  if (YES.includes(s)) return true;
  if (NO.includes(s)) return false;
  return null;
}

/** Later rows that repeat an earlier row's key (tax number, name, code) are errors pointing at the first. */
export function markRepeats(rows: Planned[], keyOf: (r: Planned) => (string | null)[]) {
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (r.action === "error") continue;
    for (const k of keyOf(r)) {
      if (!k) continue;
      const first = seen.get(k);
      if (first !== undefined) { r.action = "error"; r.errors.push({ key: "io.repeated", params: { line: String(first) } }); break; }
      seen.set(k, r.line);
    }
  }
  return rows;
}
