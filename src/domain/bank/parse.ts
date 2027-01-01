import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import { UserError } from "../errors";

/**
 * Reads a bank statement file: the 1C exchange format (1CClientBankExchange, a text file most bank-client
 * systems export), or a table (.xlsx or .csv) whose columns are found by their Russian, Uzbek or English headings.
 */

export type StatementLine = {
  date: string; direction: "in" | "out"; amount: string; docNumber: string | null;
  counterpartyName: string | null; counterpartyTaxId: string | null; counterpartyAccount: string | null; purpose: string | null;
  /** The same line in an overlapping statement gets the same hash. */
  hash: string;
};
export type Statement = {
  format: "1c" | "table"; accountNumber: string | null; periodFrom: string | null; periodTo: string | null;
  openingBalance: string | null; closingBalance: string | null; lines: StatementLine[]; skipped: number;
};

// ---- Small readers ----

/** "1 234 567,89", "1,234,567.89", "1234567.89" or a number → "1234567.89"; anything else → null. */
export function parseAmount(v: unknown): string | null {
  if (typeof v === "number") return Number.isFinite(v) ? Math.abs(v).toFixed(2) : null;
  if (typeof v !== "string") return null;
  let s = v.replace(/[\s\u00a0\u202f']/g, "").replace(/^[-−]/, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const lastComma = s.lastIndexOf(","), lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    const dec = lastComma > lastDot ? "," : ".";
    s = s.split(dec === "," ? "." : ",").join("");
    s = s.replace(",", ".");
  } else if (lastComma >= 0) {
    s = /,\d{1,2}$/.test(s) && s.split(",").length === 2 ? s.replace(",", ".") : s.split(",").join("");
  } else if (s.split(".").length > 2) {
    s = s.split(".").join("");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n.toFixed(2) : null;
}

const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 1990 && y < 2100
    ? t.toISOString().slice(0, 10) : null;
};
/** "31.12.2026", "31/12/2026", "2026-12-31", an Excel date or an Excel day number → "2026-12-31". */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "number") return v > 30000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10) : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(\s|$|T)/.exec(s);
  if (m) return iso(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

const clean = (v: unknown) => {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
};
const digits = (v: unknown) => clean(v)?.replace(/\D/g, "") || null;

function decode(buf: Buffer) {
  const body = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(body);
  } catch {
    return new TextDecoder("windows-1251").decode(body);
  }
}

/** Identical lines in one file (two equal fees on one day) are told apart by their order. */
function withHashes(lines: Omit<StatementLine, "hash">[]): StatementLine[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const key = [l.date, l.direction, l.amount, l.docNumber, l.counterpartyAccount, l.counterpartyTaxId, l.purpose].join("|");
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return { ...l, hash: createHash("sha256").update(`${key}#${n}`).digest("hex") };
  });
}

// ---- 1C exchange format ----

export function parse1C(text: string): Statement {
  const rows = text.split(/\r?\n/);
  if (!rows[0]?.trim().startsWith("1CClientBankExchange")) throw new UserError("bank.not_1c");
  const top: Record<string, string> = {};
  const account: Record<string, string> = {};
  const docs: Record<string, string>[] = [];
  let cur: Record<string, string> | null = null;
  let inAccount = false;
  for (const raw of rows.slice(1)) {
    const line = raw.trim();
    if (!line) continue;
    const eq = line.indexOf("=");
    const key = eq < 0 ? line : line.slice(0, eq);
    const val = eq < 0 ? "" : line.slice(eq + 1).trim();
    if (key === "СекцияРасчСчет") { inAccount = true; continue; }
    if (key === "КонецРасчСчет") { inAccount = false; continue; }
    if (key === "СекцияДокумент") { cur = {}; continue; }
    if (key === "КонецДокумента") { if (cur) docs.push(cur); cur = null; continue; }
    const target = cur ?? (inAccount ? account : top);
    target[key] = target[key] ? `${target[key]} ${val}` : val;
  }
  const ours = digits(account.РасчСчет ?? top.РасчСчет);
  let skipped = 0;
  const lines: Omit<StatementLine, "hash">[] = [];
  for (const d of docs) {
    const payer = digits(d.ПлательщикСчет ?? d.ПлательщикРасчСчет);
    const payee = digits(d.ПолучательСчет ?? d.ПолучательРасчСчет);
    const direction = ours && payer === ours ? "out" : ours && payee === ours ? "in" : d.ДатаСписано ? "out" : d.ДатаПоступило ? "in" : null;
    const amount = parseAmount(d.Сумма);
    const date = parseDate(d.ДатаСписано || d.ДатаПоступило || d.Дата);
    if (!direction || !amount || Number(amount) === 0 || !date) { skipped++; continue; }
    const side = direction === "out" ? "Получатель" : "Плательщик";
    const purpose = [d.НазначениеПлатежа, ...[1, 2, 3, 4, 5, 6].map((i) => d[`НазначениеПлатежа${i}`])].filter(Boolean).join(" ");
    lines.push({
      date, direction, amount, docNumber: clean(d.Номер),
      counterpartyName: clean(d[`${side}1`] || d[side]), counterpartyTaxId: digits(d[`${side}ИНН`]),
      counterpartyAccount: digits(d[`${side}Счет`] ?? d[`${side}РасчСчет`]), purpose: clean(purpose),
    });
  }
  return {
    format: "1c", accountNumber: ours,
    periodFrom: parseDate(account.ДатаНачала ?? top.ДатаНачала), periodTo: parseDate(account.ДатаКонца ?? top.ДатаКонца),
    openingBalance: account.НачальныйОстаток ? signedAmount(account.НачальныйОстаток) : null,
    closingBalance: account.КонечныйОстаток ? signedAmount(account.КонечныйОстаток) : null,
    lines: withHashes(lines), skipped,
  };
}

function signedAmount(v: unknown) {
  const a = parseAmount(v);
  if (a === null) return null;
  return typeof v === "string" && /^\s*[-−]/.test(v) && a !== "0.00" ? `-${a}` : typeof v === "number" && v < 0 ? `-${a}` : a;
}

// ---- Tables (.xlsx, .csv) ----

type Field = "date" | "docNumber" | "debit" | "credit" | "amount" | "name" | "taxId" | "account" | "purpose";
const norm = (v: unknown) => (clean(v) ?? "").toLowerCase().replace(/ё/g, "е").replace(/[ʻʼ‘’`']/g, "'").replace(/[^\p{L}\p{N}№/ ']/gu, " ").replace(/\s+/g, " ").trim();
const has = (s: string, ...words: string[]) => words.some((w) => s.includes(w));

/** What a heading means. The order matters: "ИНН получателя" is a tax id, "Счет получателя" an account. */
function fieldOf(heading: unknown): Field | null {
  const s = norm(heading);
  if (!s) return null;
  if (has(s, "назнач", "maqsad", "мақсад", "purpose", "детали", "описание", "izoh", "изоҳ")) return "purpose";
  if (has(s, "инн", "стир", "stir", "inn", "tin")) return "taxId";
  if (has(s, "мфо", "mfo", "код банка")) return null;
  if (/(^|\s)(дата|sana|сана|date)/.test(s)) return "date";
  if (has(s, "счет", "hisob", "ҳисоб", "р/с", "account")) return "account";
  if (has(s, "№", "номер", "raqam", "рақам", "doc no", "ном док")) return "docNumber";
  if (has(s, "дебет", "debet", "debit", "расход", "списан", "chiqim", "чиқим")) return "debit";
  if (has(s, "кредит", "kredit", "credit", "приход", "поступ", "kirim", "кирим")) return "credit";
  if (has(s, "наимен", "контрагент", "корреспондент", "получател", "плательщ", "nomi", "номи", "name", "мижоз", "mijoz")) return "name";
  if (has(s, "сумма", "summa", "amount")) return "amount";
  return null;
}

function headerMap(row: unknown[], next?: unknown[]) {
  const map = new Map<Field, number>();
  const width = Math.max(row.length, next?.length ?? 0);
  for (let c = 0; c < width; c++) {
    // A two-row heading: "Сумма" over "Дебет" and "Кредит".
    const f = (next && fieldOf(next[c]) && ["debit", "credit"].includes(fieldOf(next[c])!) ? fieldOf(next[c]) : null) ?? fieldOf(row[c]);
    if (f && !map.has(f)) map.set(f, c);
  }
  return map;
}

const OPENING = ["входящ", "остаток на начало", "начальн", "kirish qoldi", "кириш қолдиғи", "бошланғич қолдиқ", "opening"];
const CLOSING = ["исходящ", "остаток на конец", "конечн", "chiqish qoldi", "чиқиш қолдиғи", "охирги қолдиқ", "closing"];

export function parseTable(rows: unknown[][]): Statement {
  let headerAt = -1;
  let map = new Map<Field, number>();
  for (let r = 0; r < Math.min(rows.length, 60); r++) {
    const m = headerMap(rows[r]!, rows[r + 1]);
    if (m.has("date") && ((m.has("debit") && m.has("credit")) || m.has("amount"))) {
      headerAt = r;
      map = m;
      if (rows[r + 1] && [...m.values()].some((c) => ["debit", "credit"].includes(fieldOf(rows[r + 1]![c]) ?? ""))) headerAt = r + 1;
      break;
    }
  }
  if (headerAt < 0) throw new UserError("bank.no_columns");
  const at = (row: unknown[], f: Field) => (map.has(f) ? row[map.get(f)!] : undefined);

  let opening: string | null = null, closing: string | null = null, accountNumber: string | null = null;
  const valueRight = (row: unknown[], from: number) => {
    for (let c = from + 1; c < row.length; c++) { const a = signedAmount(row[c]); if (a !== null) return a; }
    return null;
  };
  rows.forEach((row, r) => row.forEach((cell, c) => {
    const s = norm(cell);
    if (!s) return;
    if (opening === null && has(s, ...OPENING)) opening = valueRight(row, c);
    if (closing === null && has(s, ...CLOSING)) closing = valueRight(row, c);
    if (r < headerAt && accountNumber === null) { const d = /(^|\D)(\d{20})(\D|$)/.exec(String(cell)); if (d) accountNumber = d[2]!; }
  }));

  let skipped = 0;
  const lines: Omit<StatementLine, "hash">[] = [];
  for (const row of rows.slice(headerAt + 1)) {
    const date = parseDate(at(row, "date"));
    if (!date) { if (row.some((c) => clean(c))) skipped++; continue; }
    let direction: "in" | "out" | null = null, amount: string | null = null;
    if (map.has("debit") || map.has("credit")) {
      const d = parseAmount(at(row, "debit")), k = parseAmount(at(row, "credit"));
      const dn = d ? Number(d) : 0, kn = k ? Number(k) : 0;
      if (dn > 0 && kn === 0) { direction = "out"; amount = d; } else if (kn > 0 && dn === 0) { direction = "in"; amount = k; }
    } else {
      const raw = at(row, "amount");
      const a = signedAmount(raw);
      if (a && a !== "0.00") { direction = a.startsWith("-") ? "out" : "in"; amount = a.replace("-", ""); }
    }
    if (!direction || !amount) { skipped++; continue; }
    lines.push({
      date, direction, amount, docNumber: clean(at(row, "docNumber")), counterpartyName: clean(at(row, "name")),
      counterpartyTaxId: digits(at(row, "taxId")), counterpartyAccount: digits(at(row, "account")), purpose: clean(at(row, "purpose")),
    });
  }
  const dates = lines.map((l) => l.date).sort();
  return {
    format: "table", accountNumber, periodFrom: dates[0] ?? null, periodTo: dates.at(-1) ?? null,
    openingBalance: opening, closingBalance: closing, lines: withHashes(lines), skipped,
  };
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

async function xlsxRows(buf: Buffer): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw new UserError("bank.bad_file");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw new UserError("bank.bad_file");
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

export async function parseStatement(buf: Buffer, fileName: string): Promise<Statement> {
  const name = fileName.toLowerCase();
  if (buf.length === 0) throw new UserError("bank.bad_file");
  if (name.endsWith(".xls")) throw new UserError("bank.old_excel");
  if (buf[0] === 0x50 && buf[1] === 0x4b) return parseTable(await xlsxRows(buf));
  const text = decode(buf);
  if (text.trimStart().startsWith("1CClientBankExchange")) return parse1C(text.trimStart());
  if (name.endsWith(".csv") || name.endsWith(".txt")) return parseTable(csvRows(text));
  throw new UserError("bank.bad_file");
}

export const fileHash = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");
