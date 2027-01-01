import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, LinkButton, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { SINGLE_KINDS, balanceOf, entryFormLists, getAccount, ledger, listAccounts, listCloses, today } from "@/domain/cash";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { approveEntryAction, cancelEntryAction, closeDayAction, createEntryAction, createTransferAction, reopenDayAction } from "../actions";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const minus = (d: string, days: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() - days);
  return x.toISOString().slice(0, 10);
};
const OFFICIAL_TONE = { posted: "green", documents_pending: "amber", no_documents: "red", not_official: "gray" } as const;

export default async function AccountPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const { id } = await params;
  const sp = await searchParams;
  const db = getDb();
  const visible = visibleCompanyIds(c.access, "cash");
  const account = /^[0-9a-f-]{36}$/.test(id) ? await getAccount(db, id) : null;
  if (!account || !(account.companyIds.some((x) => visible.includes(x)) || account.companyIds.length === 0)) notFound();

  const now = today();
  const to = DATE.test(sp.to ?? "") ? sp.to! : now;
  const from = DATE.test(sp.from ?? "") ? sp.from! : minus(to, 30);
  const accounts = await listAccounts(db, visible);
  const me = accounts.find((a) => a.id === id);
  if (!me) notFound();
  const [book, closes, balance, lists] = await Promise.all([ledger(db, id, from, to), listCloses(db, id), balanceOf(db, id), entryFormLists(db, me.companyIds)]);

  const creatable = me.companyIds.filter((x) => can(c.access, "cash", "create", x));
  const approvable = (companyId: string) => can(c.access, "cash", "approve", companyId);
  const canClose = creatable.length > 0;
  const canReopen = me.companyIds.some(approvable);
  const names = new Map(accounts.flatMap((a) => a.companyIds.map((x, i) => [x, a.companyNames[i]!] as const)));
  const companyName = (x: string) => names.get(x) ?? "?";
  const toCompanies = [...new Set(accounts.filter((a) => a.id !== id).flatMap((a) => a.companyIds))].filter((x) => can(c.access, "cash", "create", x));
  const keep = <><input type="hidden" name="accountId" value={id} /><input type="hidden" name="from" value={from} /><input type="hidden" name="to" value={to} /></>;
  const neg = (v: string | null) => !!v && v.startsWith("-");

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={me.name} subtitle={<>{t(`cash.kind.${me.kind}` as never)} · {me.companyNames.join(", ")} · {t("cash.balance")}: <b className={neg(balance) ? "text-bad" : "text-ink"}>{formatMoney(balance)}</b></>}
        actions={<>{(me.kind === "bank" || me.kind === "card") && <LinkButton href={`/cash/${id}/bank`}>{t("bank.open")}</LinkButton>}<Link href="/cash" className="text-sm font-semibold">{t("common.back")}</Link></>} />
      <Flash {...flashFrom(t as never, sp)} />

      <Card title={t("cash.ledger")} flush>
        <form className="flex flex-wrap gap-3 items-end px-5 pt-4">
          <Field label={t("common.from")}><Input type="date" name="from" defaultValue={from} /></Field>
          <Field label={t("common.to")}><Input type="date" name="to" defaultValue={to} max={now} /></Field>
          <Button>{t("cash.show")}</Button>
        </form>
        <p className="m-0 px-5 pt-3 text-sm text-ink-2">{t("cash.opening")}: <b>{formatMoney(book.opening)}</b></p>
        {book.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={1080}>
            <thead><tr>
              <th scope="col">{t("common.date")}</th><th scope="col">{t("cash.entry_kind")}</th><th scope="col">{t("cash.destination")}</th>
              <th scope="col" className="text-right">{t("cash.in")}</th><th scope="col" className="text-right">{t("cash.out")}</th><th scope="col" className="text-right">{t("cash.balance")}</th>
              <th scope="col">{t("common.status")}</th><th scope="col"><span className="sr-only">{t("common.edit")}</span></th>
            </tr></thead>
            <tbody>
              {book.rows.map((e) => { const open = !me.closedUpTo || e.entryDate > me.closedUpTo; return (
                <tr key={e.id} className={e.status === "cancelled" ? "opacity-60" : undefined}>
                  <td className="whitespace-nowrap">{formatDate(e.entryDate)}</td>
                  <td>
                    <span className="font-semibold">{t(`cash.k.${e.kind}` as never)}</span>{e.reversalOfId && <> <Badge tone="gray">{t("cash.reversal")}</Badge></>}
                    {me.companyIds.length > 1 && <div className="text-xs text-muted">{e.companyName}</div>}
                  </td>
                  <td className="text-sm">
                    {[e.partnerName, e.typeName, e.projectName ?? e.costCentreName, e.counterName && `→ ${e.counterName}`, e.payee].filter(Boolean).join(" · ") || <span className="text-muted">{t("cash.shared")}</span>}
                    {e.comment && <div className="text-xs text-muted">{e.comment}</div>}
                    <div className="text-xs text-muted">{t("cash.by")}: {e.creatorName ?? "—"} · {formatDateTime(e.createdAt)}</div>
                  </td>
                  <td className="text-right tabular-nums">{neg(e.signedAmount) ? "" : formatMoney(e.amount)}</td>
                  <td className="text-right tabular-nums">{neg(e.signedAmount) ? formatMoney(e.amount) : ""}</td>
                  <td className={`text-right tabular-nums ${neg(e.balanceAfter) ? "text-bad" : ""}`}>{e.balanceAfter === null ? "—" : formatMoney(e.balanceAfter)}</td>
                  <td>
                    <Badge tone={e.status === "approved" ? "green" : e.status === "draft" ? "amber" : "gray"}>{t(`cash.s.${e.status}` as never)}</Badge>
                    {e.status !== "draft" && <div className="mt-1"><Badge tone={OFFICIAL_TONE[e.officialStatus]}>{t(`rec.o.${e.officialStatus}` as never)}</Badge></div>}
                    {e.cancelReason && <div className="text-xs text-muted">{e.cancelReason}</div>}
                  </td>
                  <td className="text-right">
                    <div className="flex flex-col gap-1.5 items-end">
                      {open && e.status === "draft" && approvable(e.companyId) && (
                        <form action={approveEntryAction}>{keep}<input type="hidden" name="id" value={e.id} /><Button variant="primary" className="h-9">{t("cash.approve")}</Button></form>
                      )}
                      {open && !e.reversalOfId && e.status !== "cancelled" && (e.status === "draft" ? can(c.access, "cash", "create", e.companyId) : approvable(e.companyId)) && (
                        <details className="text-left">
                          <summary className="cursor-pointer text-sm font-semibold text-bad">{t("cash.cancel")}</summary>
                          <form action={cancelEntryAction} className="flex flex-col gap-2 pt-2 w-64">
                            {keep}<input type="hidden" name="id" value={e.id} />
                            <Field label={t("cash.cancel_reason")} hint={e.status === "approved" ? t("cash.cancel_hint") : undefined}><Input name="reason" required /></Field>
                            <Button className="h-9">{t("cash.cancel")}</Button>
                          </form>
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              ); })}
            </tbody>
          </TableWrap>
        )}
        <p className="m-0 px-5 py-3 text-sm text-ink-2 border-t border-line-soft">{t("cash.closing")}: <b>{formatMoney(book.closing)}</b></p>
      </Card>

      {creatable.length > 0 && (
        <Card title={t("cash.new_entry")}>
          <p className="m-0 mb-4 text-sm text-ink-2">{t("cash.entry_hint")}</p>
          <form action={createEntryAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {keep}
            {creatable.length > 1
              ? <Field label={t("common.company")}><Select name="companyId" required>{creatable.map((x) => <option key={x} value={x}>{companyName(x)}</option>)}</Select></Field>
              : <input type="hidden" name="companyId" value={creatable[0]} />}
            <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} max={now} required /></Field>
            <Field label={t("cash.entry_kind")}><Select name="kind" required>{SINGLE_KINDS.map((k) => <option key={k} value={k}>{t(`cash.k.${k}` as never)}</option>)}</Select></Field>
            <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" required placeholder="1 250 000" /></Field>
            <Field label={t("cash.partner")}>
              <Select name="partnerId" defaultValue=""><option value="">—</option>{lists.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label={t("cash.entry_type")}>
              <Select name="entryTypeId" defaultValue="">
                <option value="">—</option>
                {(["expense", "income"] as const).map((d) => (
                  <optgroup key={d} label={t(`lists.dir.${d}` as never)}>
                    {lists.types.filter((x) => x.direction === d).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>
            <Field label={t("cash.project")}>
              <Select name="projectId" defaultValue=""><option value="">{t("cash.shared")}</option>{lists.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
            </Field>
            <Field label={t("cash.cost_centre")}>
              <Select name="costCentreId" defaultValue=""><option value="">—</option>{lists.costCentres.map((x) => <option key={x.id} value={x.id}>{x.name} ({companyName(x.companyId)})</option>)}</Select>
            </Field>
            <Field label={t("cash.payee")}><Input name="payee" /></Field>
            <Field label={t("cash.comment")} className="sm:col-span-2"><Input name="comment" /></Field>
            <div className="flex items-end"><Button variant="primary">{t("common.save")}</Button></div>
          </form>
        </Card>
      )}

      {creatable.length > 0 && accounts.length > 1 && toCompanies.length > 0 && (
        <Card title={t("cash.new_transfer")}>
          <form action={createTransferAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {keep}
            <Field label={`${t("cash.from_account")}: ${me.name}`}><Select name="fromCompanyId" required>{creatable.map((x) => <option key={x} value={x}>{companyName(x)}</option>)}</Select></Field>
            <Field label={t("cash.to_account")}>
              <Select name="toAccountId" required>{accounts.filter((a) => a.id !== id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
            </Field>
            <Field label={`${t("cash.to_account")}: ${t("common.company")}`}>
              <Select name="toCompanyId" required>{toCompanies.map((x) => <option key={x} value={x}>{companyName(x)}</option>)}</Select>
            </Field>
            <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} max={now} required /></Field>
            <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" required /></Field>
            <Field label={t("cash.comment")}><Input name="comment" /></Field>
            <div className="flex items-end"><Button variant="primary">{t("common.save")}</Button></div>
          </form>
        </Card>
      )}

      <Card title={t("cash.close_day")} flush>
        {canClose && (
          <form action={closeDayAction} className="flex flex-wrap gap-3 items-end px-5 pt-4">
            {keep}
            <p className="m-0 w-full text-sm text-ink-2">{t("cash.close_hint")}</p>
            <Field label={t("cash.day")}><Input type="date" name="day" defaultValue={now} max={now} required /></Field>
            <Field label={t("cash.counted")}><Input name="counted" inputMode="decimal" required /></Field>
            <Field label={t("common.note")}><Input name="note" /></Field>
            <Button variant="primary">{t("cash.close_day")}</Button>
          </form>
        )}
        {closes.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={760}>
            <thead><tr>
              <th scope="col">{t("cash.day")}</th><th scope="col" className="text-right">{t("cash.expected")}</th><th scope="col" className="text-right">{t("cash.counted")}</th>
              <th scope="col" className="text-right">{t("cash.difference")}</th><th scope="col">{t("common.note")}</th><th scope="col"><span className="sr-only">{t("cash.reopen")}</span></th>
            </tr></thead>
            <tbody>
              {closes.map((x, i) => (
                <tr key={x.id} className={x.reopenedAt ? "opacity-60" : undefined}>
                  <th scope="row">{formatDate(x.day)} <span className="block text-xs font-normal text-muted">{x.closedByName ?? "—"} · {formatDateTime(x.createdAt)}</span></th>
                  <td className="text-right tabular-nums">{formatMoney(x.expected)}</td>
                  <td className="text-right tabular-nums">{formatMoney(x.counted)}</td>
                  <td className={`text-right tabular-nums ${x.difference !== "0.00" ? "text-bad font-semibold" : ""}`}>{formatMoney(x.difference)}</td>
                  <td className="text-sm">{x.note ?? "—"}{x.reopenedAt && <div className="text-xs text-muted">{t("cash.reopened")}: {x.reopenReason} · {x.reopenedByName} · {formatDateTime(x.reopenedAt)}</div>}</td>
                  <td className="text-right">
                    {canReopen && !x.reopenedAt && closes.slice(0, i).every((y) => y.reopenedAt) && (
                      <details className="text-left">
                        <summary className="cursor-pointer text-sm font-semibold">{t("cash.reopen")}</summary>
                        <form action={reopenDayAction} className="flex flex-col gap-2 pt-2 w-56">
                          {keep}<input type="hidden" name="id" value={x.id} />
                          <Field label={t("cash.cancel_reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("cash.reopen")}</Button>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
