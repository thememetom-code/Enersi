import type { T } from "@/lib/i18n";

type Evidence = { base_unit?: string; seen?: Record<string, { n: number; examples: string[] }> };

export function IssueEvidence({ t, evidence }: { t: T; evidence: unknown }) {
  const e = (evidence ?? {}) as Evidence;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-muted text-xs">{t("catalog.base_unit")}: <strong className="text-ink">{e.base_unit ?? "—"}</strong></span>
      <ul className="m-0 pl-4">
        {Object.entries(e.seen ?? {}).map(([unit, v]) => (
          <li key={unit}><span className="font-semibold">{unit}</span> × <span className="num">{v.n}</span> <span className="text-xs text-muted">({v.examples.join(", ")})</span></li>
        ))}
      </ul>
    </div>
  );
}
