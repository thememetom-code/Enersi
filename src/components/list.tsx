import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Button, LinkButton } from "@/components/ui";
import { type ListState, listHref } from "@/lib/list";

/**
 * The bar above every list: search, the page's filters, and links to export what is shown (Excel or CSV)
 * and to import. It is a plain GET form, so the view lives in the address.
 */
export function ListToolbar({ base, state, placeholder, filters, exportBase, importHref, labels }: {
  base: string; state: ListState; placeholder: string; filters?: ReactNode;
  /** Where the export route is; the current search, filters and sort are passed on. */
  exportBase?: string; importHref?: string;
  labels: { search: string; clear: string; export: string; excel: string; csv: string; import: string };
}) {
  const active = state.q !== "" || Object.keys(state.f).length > 0;
  const exportHref = (format: string) => listHref(exportBase!, state, { format });
  return (
    <div className="flex flex-wrap gap-2.5 items-center justify-between">
      <form className="flex flex-wrap gap-2.5 items-center" role="search" action={base}>
        <input type="hidden" name="sort" value={state.sort} />
        <input type="hidden" name="dir" value={state.dir} />
        <label className="flex items-center gap-2 h-10 px-3 bg-white border border-field rounded-[10px] w-[300px] max-w-full box-border">
          <Icon name="search" size={16} className="text-muted" />
          <input name="q" defaultValue={state.q} aria-label={labels.search} placeholder={placeholder} className="border-0 outline-0 text-sm flex-1 min-w-0 bg-transparent" />
        </label>
        {filters}
        <Button>{labels.search}</Button>
        {active && <Link href={listHref(base, { ...state, q: "", f: {} })} className="text-sm font-semibold">{labels.clear}</Link>}
      </form>
      {(exportBase || importHref) && (
        <div className="flex flex-wrap gap-2 items-center ml-auto">
          {exportBase && <ExportMenu href={exportHref} labels={labels} />}
          {importHref && <LinkButton href={importHref}><Icon name="upload" size={16} />{labels.import}</LinkButton>}
        </div>
      )}
    </div>
  );
}

/** The "Export" button with its Excel and CSV choices. `href(format)` gives each file's address. */
export function ExportMenu({ href, labels, csv = true }: { href: (format: string) => string; labels: { export: string; excel: string; csv: string }; csv?: boolean }) {
  return (
    <details className="relative">
      <summary className="list-none cursor-pointer inline-flex items-center gap-2 h-10 px-4 rounded-[10px] border border-field bg-white text-sm font-semibold">
        <Icon name="download" size={16} />{labels.export}
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex flex-col min-w-44 rounded-[10px] border border-line bg-white shadow-lg p-1.5 text-sm">
        <a href={href("xlsx")} className="px-3 py-2 rounded-md hover:bg-canvas" download>{labels.excel}</a>
        {csv && <a href={href("csv")} className="px-3 py-2 rounded-md hover:bg-canvas" download>{labels.csv}</a>}
      </div>
    </details>
  );
}

/** A column heading that sorts the list; a second click reverses the order. */
export function SortTh({ base, state, col, children, className }: { base: string; state: ListState; col: string; children: ReactNode; className?: string }) {
  const on = state.sort === col;
  const next = on && state.dir === "asc" ? "desc" : "asc";
  return (
    <th scope="col" className={className} aria-sort={on ? (state.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={listHref(base, state, { sort: col, dir: next })} className="inline-flex items-center gap-1 text-inherit no-underline hover:underline">
        {children}{on && <span aria-hidden="true">{state.dir === "asc" ? "↑" : "↓"}</span>}
      </Link>
    </th>
  );
}
