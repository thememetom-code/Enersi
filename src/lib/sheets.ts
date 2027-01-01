import ExcelJS from "exceljs";
import { UserError } from "@/domain/errors";

/** Reading and writing spreadsheets: .xlsx and .csv (semicolon or comma, UTF-8 or Windows-1251). */

export type Column<R> = { heading: string; value: (r: R) => string | number | boolean | Date | null | undefined; width?: number; kind?: "text" | "number" | "money" | "date" };

export const MAX_UPLOAD = 10 * 1024 * 1024;

export function decodeText(buf: Buffer) {
  const body = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    return new TextDecoder("windows-1251").decode(body);
  }
}

/** CSV with ; , or tab, quotes allowed. */
export function csvRows(text: string): string[][] {
  const first = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const sep = [";", "\t", ","].map((s) => [s, first.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function xlsxRows(buf: Buffer): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new UserError("io.bad_file");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new UserError("io.bad_file");
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => {
    const vals: unknown[] = [];
    r.eachCell({ includeEmpty: true }, (c, col) => {
      const v = c.value;
      vals[col - 1] = v && typeof v === "object" && !(v instanceof Date)
        ? ("result" in v ? v.result : "richText" in v ? v.richText.map((t) => t.text).join("") : "text" in v ? v.text : null)
        : v;
    });
    rows[n - 1] = vals;
  });
  return Array.from(rows, (r) => r ?? []);
}

/** The first sheet of an .xlsx, or a .csv, as rows of cells. */
export async function readSheet(buf: Buffer, fileName: string): Promise<unknown[][]> {
  if (buf.length === 0) throw new UserError("io.bad_file");
  if (buf.length > MAX_UPLOAD) throw new UserError("io.too_big");
  const name = fileName.toLowerCase();
  if (name.endsWith(".xls")) throw new UserError("io.old_excel");
  if (buf[0] === 0x50 && buf[1] === 0x4b) return xlsxRows(buf);
  if (name.endsWith(".csv") || name.endsWith(".txt")) return csvRows(decodeText(buf));
  throw new UserError("io.bad_file");
}

export type Sheet<R = never> = { name: string; columns: Column<R>[]; rows: R[] };

export async function writeXlsx<R>(sheet: string, columns: Column<R>[], rows: R[]): Promise<Buffer> {
  return writeWorkbook([{ name: sheet, columns, rows }] as unknown as Sheet<never>[]);
}

/** One workbook with a sheet for each list: bold frozen headings, filters on, money and dates formatted. */
export async function writeWorkbook(sheets: Sheet<never>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "ENERSI";
  const used = new Set<string>();
  for (const sh of sheets as unknown as Sheet<unknown>[]) {
    let name = sh.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet";
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${sh.name.slice(0, 28)} ${i}`;
    used.add(name.toLowerCase());
    const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = sh.columns.map((c) => ({ header: c.heading, width: c.width ?? Math.max(12, Math.min(48, c.heading.length + 4)) }));
    ws.getRow(1).font = { bold: true };
    for (const r of sh.rows) {
      ws.addRow(sh.columns.map((c) => {
        const v = c.value(r);
        if (v === null || v === undefined) return null;
        if (c.kind === "money" || c.kind === "number") return typeof v === "number" ? v : Number(v);
        if (c.kind === "date" && typeof v === "string") return new Date(`${v}T00:00:00Z`);
        return v;
      }));
    }
    sh.columns.forEach((c, i) => {
      if (c.kind === "money") ws.getColumn(i + 1).numFmt = "#,##0.00";
      if (c.kind === "date") ws.getColumn(i + 1).numFmt = "dd.mm.yyyy";
    });
    if (sh.rows.length > 0) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sh.columns.length } };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Semicolon-separated UTF-8 with a BOM, so Excel in Russian or Uzbek settings opens it correctly. */
export function writeCsv<R>(columns: Column<R>[], rows: R[]): Buffer {
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "boolean" ? (v ? "1" : "") : String(v);
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => cell(c.heading)).join(";"), ...rows.map((r) => columns.map((c) => cell(c.value(r))).join(";"))];
  return Buffer.from(`\ufeff${lines.join("\r\n")}\r\n`, "utf8");
}
