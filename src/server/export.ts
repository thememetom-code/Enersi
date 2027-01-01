import "server-only";
import { NextResponse } from "next/server";
import { getDb, withActor } from "@/db/client";
import { dataExports } from "@/db/schema";
import type { Action, Area } from "@/domain/access/areas";
import { can } from "@/domain/access/access";
import { type Column, writeCsv, writeXlsx } from "@/lib/sheets";
import { current } from "./auth";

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
}) {
  const format = opts.format === "csv" ? "csv" : "xlsx";
  const rows = opts.rows.slice(0, MAX_EXPORT);
  const body = format === "csv" ? writeCsv(opts.columns, rows) : await writeXlsx(opts.sheet, opts.columns, rows);
  await withActor(getDb(), { userId }, (tx) => tx.insert(dataExports).values({ userId, page: opts.page, filters: opts.filters, format, rowCount: rows.length }));
  const day = new Date().toISOString().slice(0, 10);
  const name = `${opts.fileName}-${day}.${format}`;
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
