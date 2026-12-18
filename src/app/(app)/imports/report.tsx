import { eq } from "drizzle-orm";
import { Badge, Card, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { importFindings, type importRuns } from "@/db/schema";
import type { T } from "@/lib/i18n";
import { formatDateTime, formatMoney } from "@/lib/format";

export const STATUS_TONE = { ok: "green", mismatch: "amber", failed: "red", running: "blue" } as const;
const MONEY_KINDS = new Set(["cash_balance", "partner_debt"]);

/** One night's report: problems first, then every check that matched. */
export async function RunReport({ t, run }: { t: T; run: typeof importRuns.$inferSelect }) {
  const rows = await getDb().select().from(importFindings).where(eq(importFindings.runId, run.id));
  const bad = rows.filter((r) => !r.ok);
  const good = rows.filter((r) => r.ok);
  const val = (kind: string, v: string | null) => (v === null ? "—" : MONEY_KINDS.has(kind) ? formatMoney(v) : v);
  const label = (kind: string) => { const k = `imports.kind.${kind}`; const s = t(k as never); return s === k ? kind : s; };
  return (
    <>
      <Card title={<span className="flex flex-wrap items-center gap-2">{formatDateTime(run.startedAt)} <Badge tone={STATUS_TONE[run.status]}>{t(`imports.status.${run.status}` as never)}</Badge></span>}
        actions={<span className="flex gap-2 text-sm"><Badge tone="green">{t("imports.matched", { n: good.length })}</Badge><Badge tone={bad.length ? "red" : "gray"}>{t("imports.mismatched", { n: bad.length })}</Badge></span>}>
        {run.error ? <p className="m-0 text-sm text-bad font-medium">{run.error}</p> : bad.length === 0 ? <p className="m-0 text-sm text-ok font-medium">{t("imports.all_ok")}</p> : null}
      </Card>
      {bad.length > 0 && (
        <Card title={t("imports.findings")} flush>
          <TableWrap minWidth={720}>
            <thead><tr><th scope="col">{t("imports.checks")}</th><th scope="col">{t("history.record")}</th><th scope="col" className="!text-right">{t("imports.expected")}</th><th scope="col" className="!text-right">{t("imports.actual")}</th></tr></thead>
            <tbody>
              {bad.map((f) => (
                <tr key={f.id}>
                  <td><Badge tone="red">{label(f.kind)}</Badge></td>
                  <th scope="row">{f.subject}{f.detail ? <details className="font-normal text-xs text-muted mt-1"><summary className="cursor-pointer">…</summary><pre className="whitespace-pre-wrap break-all m-0">{JSON.stringify(f.detail, null, 1)}</pre></details> : null}</th>
                  <td className="num !text-right">{val(f.kind, f.expected)}</td>
                  <td className="num !text-right font-semibold text-bad">{val(f.kind, f.actual)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      )}
      {good.length > 0 && (
        <Card title={t("imports.checks")} flush>
          <TableWrap minWidth={640}>
            <thead><tr><th scope="col">{t("imports.checks")}</th><th scope="col">{t("history.record")}</th><th scope="col" className="!text-right">{t("imports.expected")}</th><th scope="col" className="!text-right">{t("imports.actual")}</th></tr></thead>
            <tbody>
              {good.map((f) => (
                <tr key={f.id}>
                  <td><Badge tone="green">{label(f.kind)}</Badge></td>
                  <th scope="row">{f.subject}</th>
                  <td className="num !text-right">{val(f.kind, f.expected)}</td>
                  <td className="num !text-right">{val(f.kind, f.actual)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      )}
    </>
  );
}
