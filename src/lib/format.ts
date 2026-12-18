export const TZ = "Asia/Tashkent";

/** 1204500000.5 → "1 204 500 000,50"; whole so'm shown without decimals. Works on exact decimal strings. */
export function formatMoney(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const s = typeof value === "number" ? value.toFixed(2) : value;
  const neg = s.startsWith("-");
  const [int, frac = ""] = (neg ? s.slice(1) : s).split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const f = frac.replace(/0+$/, "");
  return (neg ? "−" : "") + grouped + (f ? "," + f.padEnd(2, "0") : "");
}

export function formatQty(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const s = typeof value === "number" ? String(value) : value;
  const [int, frac = ""] = s.split(".");
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const f = frac.replace(/0+$/, "");
  return grouped + (f ? "," + f : "");
}

/** Business date "2026-12-17" → "17.12.2026" (no time zone involved). */
export function formatDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y}`;
}

/** A moment, shown in Tashkent time: "17.12.2026 09:05". */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(date);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return `${p("day")}.${p("month")}.${p("year")} ${p("hour")}:${p("minute")}`;
}

/** Today's date in Tashkent, "YYYY-MM-DD". */
export function todayTashkent(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
