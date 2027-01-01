import "server-only";
import { NextResponse } from "next/server";
import { getDb, withActor } from "@/db/client";
import { dataExports } from "@/db/schema";
import type { Action, Area } from "@/domain/access/areas";
import { can } from "@/domain/access/access";
import { type Column, type Sheet, writeCsv, writeWorkbook, writeXlsx } from "@/lib/sheets";
import { current } from "./auth";

/**
 * For short pages with several tables (companies, destinations and types): one Excel file with a sheet for each.
 * Excel only; CSV holds one table.
 */
export async function workbookResponse(userId: string, opts: { page: string; fileName: string; sheets: Sheet<never>[]; filters?: Record<string, unknown>; dated?: boolean }) {
  const body = await writeWorkbook(opts.sheets);
  await withActor(getDb(), { userId }, (tx) => tx.insert(dataExports).values({
    userId, page: opts.page, filters: opts.filters ?? {}, format: "xlsx", rowCount: (opts.sheets as unknown as Sheet<unknown>[]).reduce((n, s) => n + s.rows.length, 0),
  }));
  const name = opts.dated === false ? `${opts.fileName}.xlsx` : `${opts.fileName}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

/** A typed sheet for workbookResponse. */
export const sheet = <R,>(name: string, columns: Column<R>[], rows: R[]) => ({ name, columns, rows }) as unknown as Sheet<never>;

/** The most rows one export gives; a bigger list should be filtered first. */
export const MAX_EXPORT = 50_000;

/** For export routes: signed in and allowed to see the page, or nothing. */
export async function exportUser(area: Area, action: Action = "view") {
  const c = await current();
  if (!c || !can(c.access, area, action)) return null;
  return c;
}

/**
 * Sends a list as .xlsx or .csv, exactly as filtered on screen, and records who exported what.
 * File names are ASCII-safe with the real name in filename*.
 */
export async function exportResponse<R>(userId: string, opts: {
  page: string; filters: Record<string, unknown>; format: string | null; fileName: string; sheet: string; columns: Column<R>[]; rows: R[];
  /** Leave out today's date when the name already carries one. */
  dated?: boolean;
}) {
  const format = opts.format === "csv" ? "csv" : "xlsx";
  const rows = opts.rows.slice(0, MAX_EXPORT);
  const body = format === "csv" ? writeCsv(opts.columns, rows) : await writeXlsx(opts.sheet, opts.columns, rows);
  await withActor(getDb(), { userId }, (tx) => tx.insert(dataExports).values({ userId, page: opts.page, filters: opts.filters, format, rowCount: rows.length }));
  const day = new Date().toISOString().slice(0, 10);
  const name = opts.dated === false ? `${opts.fileName}.${format}` : `${opts.fileName}-${day}.${format}`;
  const ascii = name.normalize("NFKD").replace(/[^\x20-\x7e]/g, "_");
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    },
  });
}

export const notAllowed = () => new NextResponse("Not found", { status: 404 });
