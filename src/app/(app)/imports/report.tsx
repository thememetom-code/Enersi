import { and, asc, count, eq, ilike, or } from "drizzle-orm";
import { ListToolbar } from "@/components/list";
import { Select } from "@/components/ui";
import { type ListSpec, type ListState, likeText, oneOf } from "@/lib/list";
import { Badge, Card, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { importFindings, type importRuns } from "@/db/schema";
import type { T } from "@/lib/i18n";
import { formatDateTime, formatMoney } from "@/lib/format";

export const STATUS_TONE = { ok: "green", mismatch: "amber", failed: "red", running: "blue" } as const;
const MONEY_KINDS = new Set(["cash_balance", "partner_debt"]);

export const FINDING_LIST: ListSpec<"kind" | "result"> = {
  sorts: ["kind"], defaultSort: "kind",
  filters: { kind: (v) => /^[a-z_]{2,40}$/.test(v), result: oneOf("bad", "ok") },
};

/** One night's checks as filtered on screen (the page and its export read them the same way). */
export async function listFindings(runId: string, s: ListState<"kind" | "result">) {
  return getDb().select().from(importFindings).where(and(
    eq(importFindings.runId, runId),
    s.f.kind ? eq(importFindings.kind, s.f.kind) : undefined,
    s.f.result ? eq(importFindings.ok, s.f.result === "ok") : undefined,
    s.q ? or(ilike(importFindings.subject, likeText(s.q)), ilike(importFindings.actual, likeText(s.q)), ilike(importFindings.expected, likeText(s.q))) : undefined,
  )).orderBy(asc(importFindings.kind), asc(importFindings.subject));
}

export const findingLabel = (t: T, kind: string) => { const k = `imports.kind.${kind}`; const s = t(k as never); return s === k ? kind : s; };

/** One night's report: problems first, then every check that matched. `base` is the page's address, for its filters. */
export async function RunReport({ t, run, base, state }: { t: T; run: typeof importRuns.$inferSelect; base: string; state: ListState<"kind" | "result"> }) {
  const [rows, totals, kinds] = await Promise.all([
    listFindings(run.id, state),
    getDb().select({ ok: importFindings.ok, n: count() }).from(importFindings).where(eq(importFindings.runId, run.id)).groupBy(importFindings.ok),
    getDb().selectDistinct({ kind: importFindings.kind }).from(importFindings).where(eq(importFindings.runId, run.id)).orderBy(asc(importFindings.kind)),
  ]);
  const bad = rows.filter((r) => !r.ok);
  const good = rows.filter((r) => r.ok);
  const okTotal = totals.find((x) => x.ok)?.n ?? 0, badTotal = totals.find((x) => !x.ok)?.n ?? 0;
  const val = (kind: string, v: string | null) => (v === null ? "—" : MONEY_KINDS.has(kind) ? formatMoney(v) : v);
  const label = (kind: string) => findingLabel(t, kind);
  return (
    <>
      <Card title={<span className="flex flex-wrap items-center gap-2">{formatDateTime(run.startedAt)} <Badge tone={STATUS_TONE[run.status]}>{t(`imports.status.${run.status}` as never)}</Badge></span>}
        actions={<span className="flex gap-2 text-sm"><Badge tone="green">{t("imports.matched", { n: okTotal })}</Badge><Badge tone={badTotal ? "red" : "gray"}>{t("imports.mismatched", { n: badTotal })}</Badge></span>}>
        {run.error ? <p className="m-0 text-sm text-bad font-medium">{run.error}</p> : badTotal === 0 ? <p className="m-0 text-sm text-ok font-medium">{t("imports.all_ok")}</p> : null}
      </Card>
      <ListToolbar base={base} state={state} placeholder={t("imports.search_hint")} exportBase={`/imports/${run.id}/export`}
        labels={{ search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") }}
        filters={<>
          <Select name="result" defaultValue={state.f.result ?? ""} aria-label={t("common.status")} className="!w-44">
            <option value="">{t("imports.all_checks")}</option><option value="bad">{t("imports.only_bad")}</option><option value="ok">{t("imports.only_ok")}</option>
          </Select>
          <Select name="kind" defaultValue={state.f.kind ?? ""} aria-label={t("imports.checks")} className="!w-56">
            <option value="">{t("imports.checks")}: {t("common.all")}</option>
            {kinds.map((k) => <option key={k.kind} value={k.kind}>{label(k.kind)}</option>)}
          </Select>
        </>} />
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
