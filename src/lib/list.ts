/**
 * The state of a list page, kept in the address so a filtered view can be bookmarked or sent:
 * q (search), sort, dir, page, and the page's own filters.
 */
export type ListState<F extends string = string> = { q: string; sort: string; dir: "asc" | "desc"; page: number; f: Partial<Record<F, string>> };

export type ListSpec<F extends string> = {
  sorts: readonly string[];
  defaultSort: string;
  defaultDir?: "asc" | "desc";
  /** Each filter with the values it accepts; anything else is dropped. */
  filters: Record<F, (v: string) => boolean>;
};

export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export const oneOf = (...xs: string[]) => (v: string) => xs.includes(v);
export const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function readList<F extends string>(sp: Record<string, string | undefined>, spec: ListSpec<F>): ListState<F> {
  const sort = spec.sorts.includes(sp.sort ?? "") ? sp.sort! : spec.defaultSort;
  const dir = sp.dir === "asc" || sp.dir === "desc" ? sp.dir : spec.defaultDir ?? "asc";
  const f: Partial<Record<F, string>> = {};
  for (const [k, ok] of Object.entries(spec.filters) as [F, (v: string) => boolean][]) {
    const v = sp[k]?.trim();
    if (v && ok(v)) f[k] = v;
  }
  return { q: (sp.q ?? "").trim().slice(0, 100), sort, dir, page: Math.max(1, Math.min(10_000, Number(sp.page) || 1)), f };
}

/** The address of the list with some values changed; a changed filter or sort starts again at page 1. */
export function listHref(base: string, s: ListState, patch: Partial<{ q: string; sort: string; dir: string; page: number }> & Record<string, string | number | undefined> = {}) {
  const p: Record<string, string> = {};
  const all = { q: s.q, sort: s.sort, dir: s.dir, ...s.f, page: s.page, ...patch } as Record<string, string | number | undefined>;
  if (!("page" in patch)) all.page = 1;
  for (const [k, v] of Object.entries(all)) if (v !== undefined && v !== "" && !(k === "page" && v === 1)) p[k] = String(v);
  const qs = new URLSearchParams(p).toString();
  return qs ? `${base}?${qs}` : base;
}

/** Escapes % and _ for a LIKE search. */
export const likeText = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/**
 * A search that looks like an amount ("1 250 000", "1250000,5") as the start of a money value ("1250000.50"),
 * or null when it doesn't look like one. "1000" finds 1000.00 and 10000.00, not 100.00.
 */
export function amountQuery(q: string): string | null {
  const v = q.replace(/[\s\u00a0']/g, "").replace(",", ".");
  return /^\d+(\.\d{0,2})?$/.test(v) ? v : null;
}
export const amountMatches = (q: string | null, amount: string | null | undefined) => !!q && !!amount && amount.replace("-", "").startsWith(q);

