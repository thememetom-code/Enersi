import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { BANK_LINE_LIST, lineStatus, listImports, listLines } from "@/domain/bank/statements";
import { ListToolbar, SortTh } from "@/components/list";
import { listHref, readList } from "@/lib/list";
import { SINGLE_KINDS, entryFormLists, listAccounts } from "@/domain/cash";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { entryForLineAction, ignoreLineAction, linkLineAction, unignoreLineAction, unlinkLineAction, uploadStatementAction } from "./actions";

const IN_KINDS = ["customer_in", "founder_in", "other_income"];

export default async function BankStatementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const { id } = await params;
  const sp = await searchParams;
  const me = (await listAccounts(db, visibleCompanyIds(c.access, "cash"))).find((a) => a.id === id);
  if (!me || (me.kind !== "bank" && me.kind !== "card")) notFound();
  const companyId = me.companyIds[0]!;
  const base = `/cash/${id}/bank`;
  // Old links said ?show=all.
  const ls = readList(sp.show === "all" && !sp.status ? { ...sp, status: "all" } : sp, BANK_LINE_LIST);
  const status = lineStatus(ls);
  const [imports, lines, lists] = await Promise.all([listImports(db, id), listLines(db, id, ls), entryFormLists(db, [companyId])]);
  const labels = { search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") };
  const mayCreate = can(c.access, "cash", "create", companyId);
  const mayIgnore = can(c.access, "cash", "approve", companyId);
  const keep = (lineId: string) => <><input type="hidden" name="accountId" value={id} /><input type="hidden" name="lineId" value={lineId} /><input type="hidden" name="view" value={listHref(base, ls, { page: ls.page })} /></>;
  const details = (label: string, children: React.ReactNode, tone = "") => (
    <details><summary className={`cursor-pointer text-sm font-semibold ${tone}`}>{label}</summary><div className="pt-2">{children}</div></details>
  );
  const diff = (d: string | null) => d === null ? null : d === "0.00"
    ? <Badge tone="green">{t("bank.balance_ok")}</Badge> : <Badge tone="red">{t("bank.balance_diff", { diff: formatMoney(d) })}</Badge>;

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={`${t("bank.title")}: ${me.name}`} subtitle={t("bank.subtitle")} actions={<Link href={`/cash/${id}`} className="text-sm font-semibold">{t("common.back")}</Link>} />
      <Flash {...flashFrom(t as never, sp.lines ? {} : sp)} />
      {sp.lines && (
        <div role="status" className="mb-5 rounded-lg border border-green-300 bg-green-50 px-4 py-3 text-sm">
          {t("bank.loaded", { lines: sp.lines, fresh: sp.fresh ?? "0", matched: sp.matched ?? "0", drafts: sp.drafts ?? "0", unmatched: sp.unmatched ?? "0" })}
        </div>
      )}

      {mayCreate && (
        <Card title={t("bank.upload")}>
          <p className="m-0 mb-3 text-sm text-ink-2">{t("bank.upload_hint")}</p>
          <form action={uploadStatementAction} className="flex flex-wrap gap-3 items-end">
            <input type="hidden" name="accountId" value={id} />
            <Field label={t("bank.file")}><Input type="file" name="file" accept=".txt,.xlsx,.csv" required /></Field>
            <Button variant="primary">{t("bank.upload")}</Button>
          </form>
        </Card>
      )}

      <Card title={t("bank.lines")} flush>
        <div className="px-5 pt-4">
          <ListToolbar base={base} state={ls} placeholder={t("bank.search_hint")} exportBase={`${base}/export`} labels={labels}
            filters={<>
              <Select name="status" defaultValue={status} aria-label={t("common.status")} className="!w-48">
                <option value="unmatched">{t("bank.filter_unmatched")}</option>
                <option value="matched">{t("bank.st.matched")}</option><option value="ignored">{t("bank.st.ignored")}</option>
                <option value="all">{t("bank.filter_all")}</option>
              </Select>
              <Select name="direction" defaultValue={ls.f.direction ?? ""} aria-label={t("bank.direction")} className="!w-40">
                <option value="">{t("bank.direction")}: {t("common.all")}</option><option value="in">{t("cash.in")}</option><option value="out">{t("cash.out")}</option>
              </Select>
              <Input type="date" name="from" defaultValue={ls.f.from ?? ""} aria-label={t("common.from")} className="!w-40" />
              <Input type="date" name="to" defaultValue={ls.f.to ?? ""} aria-label={t("common.to")} className="!w-40" />
            </>} />
        </div>
        {lines.length === 0 ? <Empty>{imports.length === 0 ? t("bank.empty") : status === "unmatched" && !ls.q && !ls.f.direction && !ls.f.from && !ls.f.to ? t("bank.none_left") : t("common.empty")}</Empty> : (
          <TableWrap minWidth={1000}>
            <thead><tr>
              <SortTh base={base} state={ls} col="date">{t("common.date")}</SortTh><th scope="col">{t("bank.counterparty")}</th><th scope="col">{t("bank.purpose")}</th>
              <SortTh base={base} state={ls} col="amount" className="text-right">{t("cash.amount")}</SortTh><th scope="col">{t("common.status")}</th>
            </tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{formatDate(l.lineDate)}{l.docNumber && <div className="text-xs text-muted">№ {l.docNumber}</div>}</td>
                  <td>{l.partnerName ?? l.counterpartyName ?? "—"}{l.counterpartyTaxId && <div className="text-xs text-muted">{l.counterpartyTaxId}</div>}</td>
                  <td className="max-w-80 text-sm">{l.purpose ?? "—"}</td>
                  <td className={`text-right tabular-nums font-semibold ${l.direction === "out" ? "text-bad" : "text-ok"}`}>{l.direction === "out" ? "−" : "+"}{formatMoney(l.amount)}</td>
                  <td className="min-w-72">
                    <Badge tone={l.status === "matched" ? "green" : l.status === "ignored" ? "gray" : "red"}>{t(`bank.st.${l.status}` as never)}</Badge>
                    {l.entry && (
                      <div className="text-xs mt-1">
                        {t(`cash.k.${l.entry.kind}` as never)} · {formatDate(l.entry.entryDate)}
                        {l.entry.status === "draft" && <span className="text-bad"> · {t("bank.draft_note")}</span>}
                      </div>
                    )}
                    {l.ignoreReason && <div className="text-xs text-muted mt-1">{l.ignoreReason}</div>}
                    <div className="flex flex-col gap-1.5 mt-2">
                      {l.status === "unmatched" && mayCreate && details(t("bank.link"), l.suggestions.length === 0 ? <p className="m-0 text-xs text-muted">{t("bank.no_suggestions")}</p> : (
                        <form action={linkLineAction} className="flex flex-col gap-2">
                          {keep(l.id)}
                          <Select name="entryId" required aria-label={t("bank.entry")}>
                            {l.suggestions.map((e) => <option key={e.id} value={e.id}>{formatDate(e.entryDate)} · {t(`cash.k.${e.kind}` as never)} · {e.comment ?? e.payee ?? ""}</option>)}
                          </Select>
                          <Button className="h-9">{t("bank.link")}</Button>
                        </form>
                      ))}
                      {l.status === "unmatched" && mayCreate && details(t("bank.create"), (
                        <form action={entryForLineAction} className="grid gap-2 w-72">
                          {keep(l.id)}
                          <Field label={t("cash.entry_kind")}>
                            <Select name="kind" required>
                              {SINGLE_KINDS.filter((k) => IN_KINDS.includes(k) === (l.direction === "in")).map((k) => <option key={k} value={k}>{t(`cash.k.${k}` as never)}</option>)}
                            </Select>
                          </Field>
                          <Field label={t("cash.partner")}>
                            <Select name="partnerId" defaultValue={l.partnerId ?? ""}><option value="">—</option>{lists.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                          </Field>
                          <Field label={t("cash.entry_type")}>
                            <Select name="entryTypeId" defaultValue="">
                              <option value="">—</option>
                              {lists.types.filter((x) => x.direction === (l.direction === "in" ? "income" : "expense")).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </Select>
                          </Field>
                          <Field label={t("cash.project")}>
                            <Select name="projectId" defaultValue=""><option value="">{t("cash.shared")}</option>{lists.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                          </Field>
                          <Field label={t("cash.cost_centre")}>
                            <Select name="costCentreId" defaultValue=""><option value="">—</option>{lists.costCentres.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
                          </Field>
                          <Field label={t("cash.payee")}><Input name="payee" defaultValue={l.direction === "out" ? l.counterpartyName ?? "" : ""} /></Field>
                          <Field label={t("cash.comment")}><Input name="comment" defaultValue={l.purpose ?? ""} /></Field>
                          <Button variant="primary" className="h-9">{t("common.save")}</Button>
                        </form>
                      ))}
                      {l.status === "unmatched" && mayIgnore && details(t("bank.ignore"), (
                        <form action={ignoreLineAction} className="flex flex-col gap-2 w-72">
                          {keep(l.id)}
                          <p className="m-0 text-xs text-muted">{t("bank.ignore_hint")}</p>
                          <Field label={t("cash.cancel_reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("bank.ignore")}</Button>
                        </form>
                      ), "text-bad")}
                      {l.status === "matched" && mayCreate && (
                        <form action={unlinkLineAction}>{keep(l.id)}<button className="text-xs font-semibold text-muted underline">{t("bank.unlink")}</button></form>
                      )}
                      {l.status === "ignored" && mayIgnore && (
                        <form action={unignoreLineAction}>{keep(l.id)}<button className="text-xs font-semibold text-muted underline">{t("bank.unignore")}</button></form>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Card title={t("bank.imports")} flush>
        {imports.length === 0 ? <Empty>{t("bank.empty")}</Empty> : (
          <TableWrap minWidth={900}>
            <thead><tr>
              <th scope="col">{t("common.name")}</th><th scope="col">{t("bank.period")}</th><th scope="col" className="text-right">{t("bank.lines_col")}</th>
              <th scope="col">{t("bank.opening")}: {t("bank.bank_balance")} / {t("bank.app_balance")}</th>
              <th scope="col">{t("bank.closing")}: {t("bank.bank_balance")} / {t("bank.app_balance")}</th>
            </tr></thead>
            <tbody>
              {imports.map((i) => (
                <tr key={i.id}>
                  <th scope="row">{i.fileName}<div className="text-xs text-muted font-normal">{formatDate(i.createdAt.toISOString().slice(0, 10))} · {i.by ?? "—"}</div></th>
                  <td className="whitespace-nowrap">{formatDate(i.periodFrom)} – {formatDate(i.periodTo)}</td>
                  <td className="text-right tabular-nums">{i.newLines} / {i.lineCount}</td>
                  <td className="tabular-nums">{i.openingBalance === null ? "—" : <>{formatMoney(i.openingBalance)} / {formatMoney(i.appOpening)} {diff(i.openingDiff)}</>}</td>
                  <td className="tabular-nums">{i.closingBalance === null ? "—" : <>{formatMoney(i.closingBalance)} / {formatMoney(i.appClosing)} {diff(i.closingDiff)}</>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
