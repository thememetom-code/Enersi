import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { holderOptions, listLoans } from "@/domain/balances";
import { today } from "@/domain/cash";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { approveLoanAction, cancelLoanAction, cancelRepaymentAction, createLoanAction, repayLoanAction } from "./actions";

const add = (d: string, days: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
};

export default async function LoansPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "cash");
  const [loans, options] = await Promise.all([listLoans(db, ids), holderOptions(db, ids)]);
  const now = today();
  const approve = (l: { lenderCompanyId: string; borrowerCompanyId: string }) =>
    can(c.access, "cash", "approve", l.lenderCompanyId) && can(c.access, "cash", "approve", l.borrowerCompanyId);
  const lenders = options.filter((o) => can(c.access, "cash", "create", o.companyId));
  const groups = (list: typeof options) => (["project", "workshop", "shared"] as const).map((k) => (
    <optgroup key={k} label={t(`cash.holder.${k}` as never)}>{list.filter((o) => o.kind === k).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</optgroup>
  ));
  const details = (label: string, children: React.ReactNode, tone = "") => (
    <details className="text-left"><summary className={`cursor-pointer text-sm font-semibold ${tone}`}>{label}</summary><div className="pt-2 w-64">{children}</div></details>
  );

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={t("loan.title")} subtitle={t("loan.subtitle")} actions={<Link href="/cash" className="text-sm font-semibold">{t("common.back")}</Link>} />
      <Flash {...flashFrom(t as never, await searchParams)} />

      <Card flush>
        {loans.length === 0 ? <Empty>{t("loan.empty")}</Empty> : (
          <TableWrap minWidth={960}>
            <thead><tr>
              <th scope="col">{t("common.date")}</th><th scope="col">{t("loan.lender")}</th><th scope="col">{t("loan.borrower")}</th>
              <th scope="col" className="text-right">{t("loan.lent")}</th><th scope="col" className="text-right">{t("loan.repaid")}</th><th scope="col" className="text-right">{t("loan.left")}</th>
              <th scope="col">{t("loan.due")}</th><th scope="col">{t("common.status")}</th>
            </tr></thead>
            <tbody>
              {loans.map((l) => (
                <tr key={l.id} className={l.status === "cancelled" ? "opacity-60" : undefined}>
                  <td className="whitespace-nowrap">{formatDate(l.loanDate)}</td>
                  <td>{l.lenderName}<div className="text-xs text-muted">{l.lenderCompany}</div></td>
                  <td>
                    {l.borrowerName}<div className="text-xs text-muted">{l.borrowerCompany}</div>
                    {l.betweenCompanies && <Badge tone="amber">{t("loan.between_companies")}</Badge>}
                    {l.reason && <div className="text-xs text-muted">{l.reason}</div>}
                  </td>
                  <td className="text-right tabular-nums">{formatMoney(l.amount)}</td>
                  <td className="text-right tabular-nums">
                    {formatMoney(l.repaid)}
                    {l.repayments.length > 0 && (
                      <ul className="m-0 mt-1 p-0 list-none text-xs text-muted">
                        {l.repayments.map((r) => (
                          <li key={r.id} className={r.status === "cancelled" ? "line-through" : undefined}>
                            {formatDate(r.repaidOn)} · {formatMoney(r.amount)}
                            {r.status === "approved" && approve(l) && (
                              <form action={cancelRepaymentAction} className="inline-flex gap-1 ml-2">
                                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="loanId" value={l.id} />
                                <Input name="reason" required aria-label={t("cash.cancel_reason")} placeholder={t("cash.cancel_reason")} className="!h-7 !w-28 !text-xs" />
                                <Button className="!h-7 !px-2 !text-xs">{t("cash.cancel")}</Button>
                              </form>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="text-right tabular-nums font-semibold">{l.status === "approved" ? formatMoney(l.left) : "—"}</td>
                  <td className={l.overdue ? "text-bad font-semibold" : undefined}>{formatDate(l.dueDate)}{l.overdue && <div className="text-xs">{t("loan.overdue")}</div>}</td>
                  <td>
                    <Badge tone={l.status === "approved" ? "green" : l.status === "draft" ? "amber" : "gray"}>{t(`cash.s.${l.status}` as never)}</Badge>
                    {l.cancelReason && <div className="text-xs text-muted">{l.cancelReason}</div>}
                    {l.canRepay && <div className="text-xs text-ok mt-1 max-w-52">{t("loan.can_repay", { borrower: l.borrowerName, amount: formatMoney(l.canRepay) })}</div>}
                    <div className="flex flex-col gap-1.5 items-start mt-2">
                      {l.status === "draft" && approve(l) && (
                        <form action={approveLoanAction}><input type="hidden" name="id" value={l.id} /><Button variant="primary" className="h-9">{t("cash.approve")}</Button></form>
                      )}
                      {l.status === "approved" && l.left !== "0.00" && approve(l) && details(t("loan.repay"), (
                        <form action={repayLoanAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={l.id} />
                          <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" defaultValue={l.canRepay ?? l.left} required /></Field>
                          <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} max={now} required /></Field>
                          <Button variant="primary" className="h-9">{t("loan.repay")}</Button>
                        </form>
                      ))}
                      {l.status !== "cancelled" && l.repaid === "0.00" && (l.status === "draft" ? can(c.access, "cash", "create", l.lenderCompanyId) : approve(l)) && details(t("cash.cancel"), (
                        <form action={cancelLoanAction} className="flex flex-col gap-2">
                          <input type="hidden" name="id" value={l.id} />
                          <Field label={t("cash.cancel_reason")}><Input name="reason" required /></Field>
                          <Button className="h-9">{t("cash.cancel")}</Button>
                        </form>
                      ), "text-bad")}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {lenders.length > 0 && (
        <Card title={t("loan.new")}>
          <form action={createLoanAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={t("loan.lender")}><Select name="lender" required>{groups(lenders)}</Select></Field>
            <Field label={t("loan.borrower")}><Select name="borrower" required>{groups(options)}</Select></Field>
            <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" required /></Field>
            <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} max={now} required /></Field>
            <Field label={t("loan.due")}><Input type="date" name="dueDate" defaultValue={add(now, 30)} required /></Field>
            <Field label={t("loan.reason")}><Input name="reason" /></Field>
            <div className="flex items-end"><Button variant="primary">{t("common.save")}</Button></div>
          </form>
        </Card>
      )}
    </Shell>
  );
}
