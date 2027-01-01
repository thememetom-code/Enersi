import Link from "next/link";
import { ExportMenu } from "@/components/list";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { today } from "@/domain/cash";
import { monthBounds, monthStatement, pendingSettlements, settlementAccounts, shareDebts } from "@/domain/intercompany";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { moveShareAction, settlePaymentAction } from "./actions";

export default async function IntercompanyPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const sp = await searchParams;
  const now = today();
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : now.slice(0, 7);
  const { last } = monthBounds(month);
  const end = last < now ? last : now;
  const ids = visibleCompanyIds(c.access, "cash");
  const [pairs, shares, pending] = await Promise.all([monthStatement(db, ids, month), shareDebts(db, end), pendingSettlements(db)]);
  const accounts = new Map(await Promise.all(pairs.filter((p) => !p.settled).map(async (p) => [`${p.debtorId}:${p.creditorId}`, await settlementAccounts(db, p.debtorId, p.creditorId)] as const)));
  const flip = (v: string) => (v === "0.00" ? v : v.startsWith("-") ? v.slice(1) : `-${v}`);
  /** Every figure on a card is shown from the debtor's side: positive means the debtor owes. */
  const owed = (p: { debtorId: string }, debtorId: string, amount: string) => (p.debtorId === debtorId ? amount : flip(amount));
  const pairOwed = (p: { a: string; debtorId: string }, aToB: string) => (p.a === p.debtorId ? aToB : flip(aToB));
  const line = (i: (typeof pairs)[number]["items"][number]) => {
    switch (i.source) {
      case "paid_for": return t("ic.paid_for_line", { creditor: i.creditorName, place: i.place ?? "—" });
      case "transfer": return i.accountName === i.counterAccountName
        ? t("ic.share_move_line", { account: i.accountName ?? "", from: i.creditorName, to: i.debtorName })
        : t("ic.transfer_line", { from: i.accountName ?? "", to: i.counterAccountName ?? "" });
      default: return t("ic.loan_line", { place: i.place ?? "", debtor: i.debtorName });
    }
  };

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={t("ic.title")} subtitle={t("ic.subtitle")} actions={<><ExportMenu href={() => `/cash/intercompany/export?month=${month}`} csv={false} labels={{ export: t("list.export"), excel: t("list.excel"), csv: t("list.csv") }} /><Link href="/cash" className="text-sm font-semibold">{t("common.back")}</Link></>} />
      <Flash {...flashFrom(t as never, sp)} />
      <form className="flex gap-3 items-end mb-5">
        <Field label={t("ic.month")}><Input type="month" name="month" defaultValue={month} max={now.slice(0, 7)} /></Field>
        <Button>{t("ic.show")}</Button>
      </form>

      {pairs.length === 0 && <Card><Empty>{t("ic.empty")}</Empty></Card>}
      {pairs.map((p) => {
        const accs = accounts.get(`${p.debtorId}:${p.creditorId}`);
        const mayEnter = can(c.access, "cash", "create", p.debtorId) && can(c.access, "cash", "create", p.creditorId);
        const myShares = shares.filter((s) => s.debtorId === p.debtorId && s.creditorId === p.creditorId);
        const myPending = pending.filter((x) => [x.fromCompanyId, x.toCompanyId].sort().join() === [p.a, p.b].sort().join());
        const dir = `${p.debtorName} → ${p.creditorName}`;
        return (
          <Card key={`${p.a}:${p.b}`} title={p.settled ? t("ic.settled", { a: p.aName, b: p.bName }) : t("ic.owes", { debtor: p.debtorName, creditor: p.creditorName })} flush>
            <div className="grid gap-4 sm:grid-cols-3 px-5 pt-4">
              <div><div className="text-xs text-muted">{t("ic.opening")} ({dir})</div><div className="tabular-nums text-lg">{formatMoney(pairOwed(p, p.opening))}</div></div>
              <div><div className="text-xs text-muted">{end === last ? t("ic.closing") : t("ic.closing_today")} ({dir})</div><div className="tabular-nums text-lg font-semibold">{formatMoney(p.toSettle)}</div></div>
              <div className="text-xs text-ink-2">
                <div className="text-muted mb-1">{t("ic.by_source")}</div>
                {Object.entries(p.bySource).filter(([, v]) => v !== "0.00").map(([k, v]) => <div key={k}>{t(`ic.src.${k}` as never)}: <span className="tabular-nums">{formatMoney(pairOwed(p, v))}</span></div>)}
              </div>
            </div>
            <h3 className="px-5 pt-4 m-0 text-sm font-semibold">{t("ic.records")}</h3>
            {p.items.length === 0 && myShares.length === 0 ? <p className="px-5 text-sm text-muted">{t("ic.no_records")}</p> : (
              <TableWrap minWidth={760}>
                <thead><tr>
                  <th scope="col">{t("common.date")}</th><th scope="col">{t("cash.entry_kind")}</th><th scope="col">{t("cash.comment")}</th>
                  <th scope="col" className="text-right">{dir}</th>
                </tr></thead>
                <tbody>
                  {p.items.map((i) => (
                    <tr key={`${i.source}:${i.refId}`}>
                      <td className="whitespace-nowrap">{formatDate(i.date)}</td>
                      <td><Badge tone={i.source === "transfer" || i.source === "repayment" ? "green" : "amber"}>{t(`ic.src.${i.source}` as never)}</Badge></td>
                      <td>{line(i)}{i.about && <div className="text-xs text-muted">{i.about}</div>}</td>
                      <td className="text-right tabular-nums">{formatMoney(owed(p, i.debtorId, i.amount))}</td>
                    </tr>
                  ))}
                  {myShares.map((s) => (
                    <tr key={`share:${s.accountId}`}>
                      <td className="whitespace-nowrap">{formatDate(end)}</td>
                      <td><Badge tone="red">{t("ic.src.share")}</Badge></td>
                      <td>{s.accountName}: {t("ic.share_now", { debtor: p.debtorName, creditor: p.creditorName })}</td>
                      <td className="text-right tabular-nums">{formatMoney(owed(p, s.debtorId, s.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
            {myPending.length > 0 && (
              <div className="mx-5 mt-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm">
                <div className="font-semibold">{t("ic.pending")}</div>
                <ul className="m-0 mt-1 p-0 list-none">
                  {myPending.map((x) => (
                    <li key={x.id}>{formatDate(x.date)} · {x.fromAccount} → {x.toAccount} · <span className="tabular-nums">{formatMoney(x.amount)}</span> · <Link href={`/cash/${x.toAccountId}`}>{t("ic.approve_there")}</Link></li>
                  ))}
                </ul>
              </div>
            )}
            {!p.settled && mayEnter && accs && (
              <div className="px-5 pb-5 pt-2 grid gap-4">
                <details>
                  <summary className="cursor-pointer text-sm font-semibold">{t("ic.settle")}</summary>
                  <p className="text-sm text-ink-2">{t("ic.settle_hint")}</p>
                  <form action={settlePaymentAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 items-end">
                    <input type="hidden" name="month" value={month} /><input type="hidden" name="debtorId" value={p.debtorId} /><input type="hidden" name="creditorId" value={p.creditorId} />
                    <input type="hidden" name="comment" value={t("ic.comment", { month })} />
                    <Field label={t("ic.from", { company: p.debtorName })}><Select name="fromAccountId" required>{accs.from.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
                    <Field label={t("ic.to", { company: p.creditorName })}><Select name="toAccountId" required>{accs.to.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
                    <Field label={t("cash.amount")}><Input name="amount" inputMode="decimal" defaultValue={p.toSettle} required /></Field>
                    <Field label={t("common.date")}><Input type="date" name="date" defaultValue={end} max={now} required /></Field>
                    <Button variant="primary">{t("ic.settle")}</Button>
                  </form>
                  {myShares.map((s) => (
                    <form key={s.accountId} action={moveShareAction} className="mt-3 flex flex-wrap gap-3 items-end">
                      <input type="hidden" name="month" value={month} /><input type="hidden" name="debtorId" value={p.debtorId} /><input type="hidden" name="creditorId" value={p.creditorId} />
                      <input type="hidden" name="accountId" value={s.accountId} /><input type="hidden" name="comment" value={t("ic.comment", { month })} />
                      <input type="hidden" name="date" value={end} /><input type="hidden" name="amount" value={s.amount} />
                      <Button>{t("ic.move_share", { account: s.accountName, amount: formatMoney(s.amount) })}</Button>
                    </form>
                  ))}
                </details>
              </div>
            )}
          </Card>
        );
      })}
    </Shell>
  );
}
