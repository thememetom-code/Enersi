import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
const VARIANT: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover border-0",
  secondary: "bg-white text-ink border border-field hover:bg-head",
  ghost: "bg-transparent text-primary border-0 hover:bg-primary-soft",
  danger: "bg-white text-bad border border-bad-line hover:bg-bad-soft",
  success: "bg-ok-soft text-ok border border-ok-line",
};
const BTN = "inline-flex items-center justify-center gap-2 h-10 px-4 rounded-[10px] text-sm font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed";

export function Button({ variant = "secondary", className, ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="submit" {...p} className={cx(BTN, VARIANT[variant], className)} />;
}

export function LinkButton({ variant = "secondary", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...p} className={cx(BTN, VARIANT[variant], variant === "primary" && "!text-white", className)} />;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="m-0 text-[26px] font-bold tracking-[-0.01em]">{title}</h1>
        {subtitle && <p className="mt-1 mb-0 text-sm text-ink-2 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("bg-white border border-line rounded-[14px] min-w-0", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          {title && <h2 className="m-0 text-base font-semibold">{title}</h2>}
          {actions}
        </div>
      )}
      <div className={flush ? "" : cx("px-5 pb-5", !(title || actions) && "pt-5")}>{children}</div>
    </section>
  );
}

export type Tone = "gray" | "amber" | "blue" | "green" | "red";
const TONE: Record<Tone, string> = {
  gray: "bg-neutral-soft text-ink-2",
  amber: "bg-warn-soft text-warn",
  blue: "bg-primary-soft text-primary",
  green: "bg-ok-soft text-ok",
  red: "bg-bad-soft text-bad",
};
export function Badge({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex items-center gap-1.5 px-2.5 py-[3px] rounded-full text-xs font-semibold whitespace-nowrap", TONE[tone])}>{children}</span>;
}

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5 text-[13px] font-semibold text-label min-w-0", className)}>
      {label}
      {children}
      {error ? <span className="text-xs font-medium text-bad">{error}</span> : hint ? <span className="text-xs font-medium text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input(p: ComponentProps<"input">) {
  return <input {...p} className={cx("field font-normal", p.className)} />;
}
export function Select(p: ComponentProps<"select">) {
  return <select {...p} className={cx("field font-normal", p.className)} />;
}
export function Textarea(p: ComponentProps<"textarea">) {
  return <textarea {...p} className={cx("field font-normal", p.className)} />;
}

export function Checkbox({ label, ...p }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-ink min-h-10 cursor-pointer">
      <input type="checkbox" {...p} className="size-4 accent-[var(--primary)]" />
      {label}
    </label>
  );
}

/** Message after a form: ?error=… (red) or ?ok=1 (green). */
export function Flash({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <div role="alert" className="px-4 py-3 rounded-xl bg-bad-soft border border-bad-line text-sm text-bad font-medium">{error}</div>;
  if (ok) return <div role="status" className="px-4 py-3 rounded-xl bg-ok-soft border border-ok-line text-sm text-ok font-medium">{ok}</div>;
  return null;
}

export function TableWrap({ children, minWidth = 640 }: { children: ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="t" style={{ minWidth }}>{children}</table>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="m-0 px-5 py-8 text-center text-sm text-muted">{children}</p>;
}

export function Pagination({ page, total, pageSize, hasMore, href, labels }: {
  page: number; total?: number; pageSize: number; hasMore?: boolean; href: (page: number) => string; labels: { prev: string; next: string; page: string; total?: string };
}) {
  const more = hasMore ?? (total !== undefined && page * pageSize < total);
  if (page === 1 && !more) return labels.total ? <p className="m-0 px-5 py-3 text-xs text-muted">{labels.total}</p> : null;
  return (
    <nav className="flex items-center justify-between gap-3 px-5 py-3 border-t border-line-soft text-sm" aria-label={labels.page}>
      <span className="text-muted text-xs">{labels.total ?? labels.page}</span>
      <span className="flex gap-2">
        {page > 1 ? <LinkButton href={href(page - 1)}>{labels.prev}</LinkButton> : <span />}
        {more && <LinkButton href={href(page + 1)}>{labels.next}</LinkButton>}
      </span>
    </nav>
  );
}

/** Small key/value list, e.g. item details. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(120px,max-content)_1fr] gap-x-6 gap-y-2 m-0 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="m-0 font-medium min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
