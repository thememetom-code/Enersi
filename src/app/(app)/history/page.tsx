import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Input, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { HISTORY_ACTIONS, historyFilter, queryHistory } from "@/domain/history";
import { ExportMenu } from "@/components/list";
import { formatDateTime } from "@/lib/format";
import { requirePage } from "@/server/auth";

const ACTION_TONE = { create: "green", update: "blue", archive: "red", restore: "amber" } as const;

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v.length > 80 ? v.slice(0, 80) + "…" : v;
  return JSON.stringify(v);
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("history");
  const { t } = c;
  const sp = await searchParams;
  const f = historyFilter(sp);
  const origin = f.origin;
  const res = await queryHistory(getDb(), f);
  const keep = Object.fromEntries(Object.entries({ table: f.table, record: f.recordId, actor: f.actor, from: f.from, to: f.to, origin, action: f.action }).filter(([, v]) => v)) as Record<string, string>;
  const href = (page: number) => `/history?${new URLSearchParams({ ...keep, page: String(page) })}`;
  const exportHref = (format: string) => `/history/export?${new URLSearchParams({ ...keep, format })}`;
  const who = (r: (typeof res.rows)[number]) => r.actorName ?? (r.source === "import" ? t("history.source.import") : r.source === "migration" ? t("history.source.migration") : t("history.source.system"));

  return (
    <Shell c={c} active="/history">
      <PageHeader title={t("history.title")} subtitle={t("history.subtitle")}
        actions={<ExportMenu href={exportHref} labels={{ export: t("list.export"), excel: t("list.excel"), csv: t("list.csv") }} />} />
      <Card>
        <form className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(170px,1fr))] items-end">
          <Field label={t("history.who")}><Input name="actor" defaultValue={sp.actor ?? ""} /></Field>
          <Field label={t("history.table")}><Input name="table" defaultValue={sp.table ?? ""} placeholder="partners" /></Field>
          <Field label={t("history.record_id")}><Input name="record" defaultValue={sp.record ?? ""} className="num" /></Field>
          <Field label={t("common.from")}><Input name="from" type="date" defaultValue={sp.from ?? ""} /></Field>
          <Field label={t("common.to")}><Input name="to" type="date" defaultValue={sp.to ?? ""} /></Field>
          <Field label={t("history.origin")}>
            <Select name="origin" defaultValue={origin ?? ""}><option value="">{t("common.all")}</option><option value="new">{t("history.origin_new")}</option><option value="old">{t("history.origin_old")}</option></Select>
          </Field>
          <Field label={t("history.what")}>
            <Select name="action" defaultValue={f.action ?? ""}><option value="">{t("common.all")}</option>{HISTORY_ACTIONS.map((a) => <option key={a} value={a}>{t(`history.action.${a}` as never)}</option>)}</Select>
          </Field>
          <div className="flex gap-2"><Button variant="primary">{t("history.filter")}</Button><LinkButton href="/history" variant="ghost">{t("history.reset")}</LinkButton></div>
        </form>
      </Card>
      <Card flush>
        {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={900}>
            <thead><tr><th scope="col">{t("history.when")}</th><th scope="col">{t("history.who")}</th><th scope="col">{t("history.record")}</th><th scope="col">{t("history.what")}</th><th scope="col">{t("history.changes")}</th></tr></thead>
            <tbody>
              {res.rows.map((r) => (
                <tr key={`${r.origin}${r.entryId}`} className="align-top">
                  <td className="num whitespace-nowrap">{formatDateTime(r.at)}{r.origin === "old" && <div className="mt-1"><Badge>{t("history.origin_old")}</Badge></div>}</td>
                  <td className="font-semibold">{who(r)}</td>
                  <td><a href={`/history?table=${encodeURIComponent(r.tableName ?? "")}&record=${encodeURIComponent(r.recordId ?? "")}`} className="text-[13px]">{r.tableName ?? "—"}</a><div className="num text-xs text-muted break-all">{r.recordId}</div></td>
                  <td>{r.action && r.action in ACTION_TONE ? <Badge tone={ACTION_TONE[r.action as keyof typeof ACTION_TONE]}>{t(`history.action.${r.action}` as never)}</Badge> : <Badge>{r.action ?? "—"}</Badge>}</td>
                  <td className="text-[13px]">
                    {r.changes ? (
                      <ul className="m-0 p-0 list-none flex flex-col gap-0.5">
                        {Object.entries(r.changes).filter(([k]) => k !== "id").slice(0, 12).map(([k, v]) => (
                          <li key={k}><span className="text-muted">{k}:</span> {r.action !== "create" && <><span className="line-through text-bad">{show(v.old)}</span> → </>}<span className="text-ok font-medium">{show(v.new)}</span></li>
                        ))}
                      </ul>
                    ) : <span className="text-ink-2">{r.summary ?? "—"}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <Pagination page={res.page} pageSize={50} hasMore={res.hasMore} href={href} labels={{ prev: t("common.prev"), next: t("common.next"), page: t("common.page", { page: res.page }) }} />
      </Card>
    </Shell>
  );
}
