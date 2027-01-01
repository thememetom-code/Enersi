import Link from "next/link";
import { and, asc, isNull } from "drizzle-orm";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { today } from "@/domain/cash";
import { gapTotals, gaps, listOfficial } from "@/domain/reconciliation";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import {
  addOfficialAction, cancelOfficialAction, linkUnmatchedAction, markNotOfficialAction, markOfficialOnlyAction, postAction, setDocumentsAction,
} from "./actions";

const GAP_TONE = { documents_pending: "amber", no_documents: "red", difference: "amber", management_missing: "red" } as const;

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("reconciliation");
  const { t } = c;
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "reconciliation");
  const officialIds = visibleCompanyIds(c.access, "official");
  const [list, official, people] = await Promise.all([
    gaps(db, ids),
    listOfficial(db, officialIds),
    db.select({ id: users.id, name: users.fullName }).from(users).where(and(isNull(users.archivedAt))).orderBy(asc(users.fullName)),
  ]);
  const totals = gapTotals(list);
  const now = today();
  const may = (area: "reconciliation" | "official", action: "create" | "approve", companyId: string) => can(c.access, area, action, companyId);
  const addable = c.access.companies.filter((x) => x.rights.get("official")?.approve);
  const details = (label: string, children: React.ReactNode, tone?: string) => (
    <details className="text-left">
      <summary className={`cursor-pointer text-sm font-semibold ${tone ?? ""}`}>{label}</summary>
      <div className="pt-2 w-72">{children}</div>
    </details>
  );

  return (
    <Shell c={c} active="/reconciliation">
      <PageHeader title={t("rec.title")} subtitle={t("rec.subtitle")} />
      <Flash {...flashFrom(t as never, await searchParams)} />

      {totals.length > 0 && (
        <Card title={t("rec.totals")} flush>
          <TableWrap minWidth={480}>
            <thead><tr><th scope="col">{t("common.company")}</th><th scope="col">{t("cash.period")}</th><th scope="col" className="text-right">{t("rec.count")}</th><th scope="col" className="text-right">{t("cash.amount")}</th></tr></thead>
            <tbody>
              {totals.map((x) => (
                <tr key={`${x.companyName}-${x.month}`}>
                  <th scope="row">{x.companyName}</th><td>{x.month.split("-").reverse().join(".")}</td>
                  <td className="text-right tabular-nums">{x.count}</td><td className="text-right tabular-nums font-semibold">{formatMoney(x.amount)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      )}

      <Card title={t("rec.gaps")} flush>
        {list.length === 0 ? <Empty>{t("rec.empty")}</Empty> : (
          <TableWrap minWidth={1100}>
            <thead><tr>
              <th scope="col">{t("common.date")}</th><th scope="col">{t("common.company")}</th><th scope="col">{t("rec.gap")}</th><th scope="col">{t("cash.destination")}</th>
              <th scope="col" className="text-right">{t("cash.amount")}</th><th scope="col" className="text-right">{t("rec.age")}</th><th scope="col">{t("rec.due")}</th>
              <th scope="col"><span className="sr-only">{t("common.edit")}</span></th>
            </tr></thead>
            <tbody>
              {list.map((g) => (
                <tr key={g.id}>
                  <td className="whitespace-nowrap">{formatDate(g.date)}</td>
                  <td>{g.companyName}</td>
                  <td>
                    <Badge tone={GAP_TONE[g.gap]}>{t(`rec.g.${g.gap}` as never)}</Badge>
                    {g.source === "cash" && <div className="text-xs text-muted mt-1">{t(`cash.k.${g.kind}` as never)}</div>}
                    {g.source === "bank" && <div className="text-xs mt-1"><Link href={`/cash/${g.accountId}/bank`}>{t(`rec.${g.kind}` as never)}</Link></div>}
                  </td>
                  <td className="text-sm">
                    {[g.accountName, g.projectName].filter(Boolean).join(" · ") || "—"}
                    {g.partnerOrNote && <div className="text-xs text-muted">{g.partnerOrNote}</div>}
                  </td>
                  <td className="text-right tabular-nums">
                    {formatMoney(g.amount)}
                    {g.difference && <div className="text-xs text-muted">{t("rec.posted")}: {formatMoney(g.posted)} · {t("cash.difference")}: <b className="text-bad">{formatMoney(g.difference)}</b></div>}
                  </td>
                  <td className="text-right tabular-nums">{g.ageDays}</td>
                  <td className="text-sm">
                    {g.dueDate ? <span className={g.overdue ? "text-bad font-semibold" : undefined}>{formatDate(g.dueDate)}{g.overdue && ` · ${t("rec.overdue")}`}</span> : "—"}
                    {g.responsibleName && <div className="text-xs text-muted">{g.responsibleName}</div>}
                  </td>
                  <td className="text-right">
                    <div className="flex flex-col gap-1.5 items-end">
                      {g.source === "cash" && g.gap !== "difference" && may("reconciliation", "create", g.companyId) && details(t("rec.set_pending"), (
                        <form action={setDocumentsAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={g.id} />
                          <Field label={t("common.status")}><Select name="status" defaultValue={g.gap}>
                            <option value="documents_pending">{t("rec.o.documents_pending")}</option><option value="no_documents">{t("rec.o.no_documents")}</option>
                          </Select></Field>
                          <Field label={t("rec.due")}><Input type="date" name="dueDate" defaultValue={g.dueDate ?? ""} /></Field>
                          <Field label={t("rec.responsible")}><Select name="responsibleId" defaultValue=""><option value="">—</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
                          <Button className="h-9">{t("common.save")}</Button>
                        </form>
                      ))}
                      {g.source === "cash" && may("official", "create", g.companyId) && details(t("rec.post"), (
                        <form action={postAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={g.id} />
                          <Field label={t("rec.official_amount")}><Input name="amount" inputMode="decimal" defaultValue={g.difference ?? g.amount} required /></Field>
                          <Field label={t("common.date")}><Input type="date" name="date" defaultValue={g.date} required /></Field>
                          <div className="flex gap-2"><Field label={t("rec.debit")}><Input name="debit" /></Field><Field label={t("rec.credit")}><Input name="credit" /></Field></div>
                          <Field label={t("rec.document")}><Input name="documentRef" /></Field>
                          <Button variant="primary" className="h-9">{t("rec.post")}</Button>
                        </form>
                      ))}
                      {g.source === "cash" && g.gap !== "difference" && may("reconciliation", "approve", g.companyId) && details(t("rec.mark_not_official"), (
                        <form action={markNotOfficialAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={g.id} />
                          <Field label={t("rec.reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("common.save")}</Button>
                        </form>
                      ))}
                      {g.source === "official" && may("official", "create", g.companyId) && details(t("rec.link"), (() => {
                        const candidates = list.filter((x) => x.source === "cash" && x.companyId === g.companyId && x.gap !== "difference");
                        return candidates.length === 0 ? <p className="m-0 text-sm text-muted">{t("common.empty")}</p> : (
                          <form action={linkUnmatchedAction} className="flex flex-col gap-2">
                            <input type="hidden" name="id" value={g.id} />
                            <Field label={t("rec.cash_entry_id")}><Select name="cashEntryId" required>
                              {candidates.map((x) => <option key={x.id} value={x.id}>{formatDate(x.date)} · {formatMoney(x.amount)} · {x.accountName}</option>)}
                            </Select></Field>
                            <Button className="h-9">{t("common.save")}</Button>
                          </form>
                        );
                      })())}
                      {g.source === "official" && may("official", "approve", g.companyId) && details(t("rec.official_only"), (
                        <form action={markOfficialOnlyAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={g.id} />
                          <Field label={t("rec.reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("common.save")}</Button>
                        </form>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {officialIds.length > 0 && (
        <Card title={t("rec.official")} flush>
          {official.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
            <TableWrap minWidth={900}>
              <thead><tr>
                <th scope="col">{t("common.date")}</th><th scope="col">{t("common.company")}</th><th scope="col">{t("rec.kind")}</th>
                <th scope="col">{t("rec.debit")} / {t("rec.credit")}</th><th scope="col">{t("rec.document")}</th><th scope="col" className="text-right">{t("cash.amount")}</th>
                <th scope="col"><span className="sr-only">{t("cash.cancel")}</span></th>
              </tr></thead>
              <tbody>
                {official.map((o) => (
                  <tr key={o.id} className={o.status === "cancelled" ? "opacity-60" : undefined}>
                    <td className="whitespace-nowrap">{formatDate(o.entryDate)}</td>
                    <td>{o.companyName}</td>
                    <td>
                      <Badge tone={o.kind === "unmatched" && o.covers === 0 ? "red" : "gray"}>{t(`rec.k.${o.kind}` as never)}</Badge>
                      {o.kind === "linked" && <span className="text-xs text-muted"> · {t("rec.covers")}: {o.covers}</span>}
                      {o.status === "cancelled" && <div className="text-xs text-muted">{t("rec.cancelled")}: {o.cancelReason}</div>}
                      {o.reason && <div className="text-xs text-muted">{o.reason}</div>}
                    </td>
                    <td className="tabular-nums">{o.debitAccount ?? "—"} / {o.creditAccount ?? "—"}</td>
                    <td className="text-sm">{o.documentRef ?? "—"}{o.description && <div className="text-xs text-muted">{o.description}</div>}</td>
                    <td className="text-right tabular-nums">{formatMoney(o.amount)}</td>
                    <td className="text-right">
                      {o.status === "posted" && may("official", "approve", o.companyId) && details(t("cash.cancel"), (
                        <form action={cancelOfficialAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={o.id} />
                          <Field label={t("rec.reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("cash.cancel")}</Button>
                        </form>
                      ), "text-bad")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          {addable.length > 0 && (
            <form action={addOfficialAction} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end px-5 py-4 border-t border-line-soft">
              <p className="m-0 text-sm text-ink-2 sm:col-span-2 lg:col-span-4"><b>{t("rec.new_official")}.</b> {t("rec.new_official_hint")}</p>
              <Field label={t("common.company")}><Select name="companyId" required>{addable.map((x) => <option key={x.companyId} value={x.companyId}>{x.companyName}</option>)}</Select></Field>
              <Field label={t("rec.kind")}><Select name="kind"><option value="official_only">{t("rec.k.official_only")}</option><option value="unmatched">{t("rec.k.unmatched")}</option></Select></Field>
              <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} required /></Field>
              <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" required /></Field>
              <Field label={t("rec.debit")}><Input name="debit" /></Field>
              <Field label={t("rec.credit")}><Input name="credit" /></Field>
              <Field label={t("rec.document")}><Input name="documentRef" /></Field>
              <Field label={t("rec.reason")}><Input name="reason" /></Field>
              <Field label={t("common.note")} className="sm:col-span-2 lg:col-span-3"><Input name="description" /></Field>
              <Button variant="primary">{t("common.add")}</Button>
            </form>
          )}
        </Card>
      )}
    </Shell>
  );
}
