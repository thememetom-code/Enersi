import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge, Card, Empty, Flash, LinkButton, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { BALANCE_LIST, filterBalances, listBalances } from "@/domain/balances";
import { ListToolbar, SortTh } from "@/components/list";
import { readList } from "@/lib/list";
import { lineCounts } from "@/domain/bank/statements";
import { listAccounts } from "@/domain/cash";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

const neg = (v: string) => v.startsWith("-");

export default async function CashPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "cash");
  const sp = await searchParams;
  const ls = readList(sp, BALANCE_LIST);
  const [accounts, all, bank] = await Promise.all([listAccounts(db, ids), listBalances(db, ids), lineCounts(db)]);
  const balances = filterBalances(all, ls);
  const companies = c.access.companies.filter((x) => ids.includes(x.companyId));
  const labels = { search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") };

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={t("cash.title")} subtitle={t("cash.subtitle")}
        actions={<><LinkButton href="/cash/loans">{t("nav.loans")}</LinkButton><LinkButton href="/cash/intercompany">{t("nav.intercompany")}</LinkButton><LinkButton href="/cash/openings">{t("nav.openings")}</LinkButton></>} />
      <Flash {...flashFrom(t as never, sp)} />
      <p role="note" className="m-0 px-4 py-3 rounded-xl bg-warn-soft border border-warn-line text-sm text-warn font-medium">{t("cash.not_live")}</p>

      <Card title={t("cash.accounts")} flush>
        {accounts.length === 0 ? <Empty>{t("cash.no_accounts")}</Empty> : (
          <TableWrap minWidth={760}>
            <thead><tr>
              <th scope="col">{t("common.name")}</th><th scope="col">{t("common.company")}</th>
              <th scope="col" className="text-right">{t("cash.balance")}</th><th scope="col">{t("cash.closed_up_to")}</th><th scope="col">{t("cash.drafts")}</th>
            </tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <th scope="row">
                    <Link href={`/cash/${a.id}`}>{a.name}</Link> <Badge>{t(`cash.kind.${a.kind}` as never)}</Badge>
                    {(bank.get(a.id)?.unmatched ?? 0) > 0 && (
                      <div className="text-xs mt-1"><Link href={`/cash/${a.id}/bank`} className="text-bad">{t("bank.unmatched_count", { n: String(bank.get(a.id)!.unmatched) })}</Link></div>
                    )}
                    {a.shares.length > 0 && (
                      <ul className="m-0 mt-1.5 p-0 list-none text-xs font-medium text-ink-2">
                        {a.shares.map((s) => (
                          <li key={s.companyId} className={neg(s.balance) ? "text-bad" : undefined}>
                            {s.name}: {formatMoney(s.balance)}{neg(s.balance) && <> · {t("cash.share_negative", { company: s.name })} <Link href="/cash/intercompany">{t("cash.share_negative_link")}</Link></>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </th>
                  <td>{a.companyNames.join(", ") || "—"}</td>
                  <td className={`text-right tabular-nums font-semibold ${neg(a.balance) ? "text-bad" : ""}`}>{formatMoney(a.balance)}</td>
                  <td>{a.closedUpTo ? formatDate(a.closedUpTo) : <span className="text-muted">{t("cash.not_closed")}</span>}</td>
                  <td>{a.drafts > 0 ? <Badge tone="amber">{a.drafts}</Badge> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Card title={t("cash.balances")} flush>
        <p className="m-0 px-5 pt-4 text-sm text-ink-2">{t("cash.balances_hint")}</p>
        <div className="px-5 pt-4">
          <ListToolbar base="/cash" state={ls} placeholder={t("cash.balance_search")} exportBase="/cash/export" labels={labels}
            filters={<>
              <Select name="kind" defaultValue={ls.f.kind ?? ""} aria-label={t("lists.kind")} className="!w-44">
                <option value="">{t("lists.kind")}: {t("common.all")}</option>
                {(["project", "workshop", "shared"] as const).map((k) => <option key={k} value={k}>{t(`cash.holder.${k}` as never)}</option>)}
              </Select>
              {companies.length > 1 && (
                <Select name="company" defaultValue={ls.f.company ?? ""} aria-label={t("common.company")} className="!w-44">
                  <option value="">{t("common.company")}: {t("common.all")}</option>
                  {companies.map((x) => <option key={x.companyId} value={x.companyId}>{x.companyName}</option>)}
                </Select>
              )}
              <Select name="sign" defaultValue={ls.f.sign ?? ""} aria-label={t("cash.balance")} className="!w-44">
                <option value="">{t("cash.balance")}: {t("common.all")}</option>
                <option value="negative">{t("cash.below_zero")}</option><option value="positive">{t("cash.above_zero")}</option><option value="nonzero">{t("cash.not_zero")}</option>
              </Select>
            </>} />
        </div>
        {balances.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={900}>
            <thead><tr>
              <SortTh base="/cash" state={ls} col="name">{t("common.name")}</SortTh><SortTh base="/cash" state={ls} col="company">{t("common.company")}</SortTh>
              <th scope="col" className="text-right">{t("cash.opening_col")}</th><SortTh base="/cash" state={ls} col="received" className="text-right">{t("cash.received")}</SortTh>
              <SortTh base="/cash" state={ls} col="paid" className="text-right">{t("cash.paid")}</SortTh><th scope="col" className="text-right">{t("cash.loans_col")}</th>
              <SortTh base="/cash" state={ls} col="balance" className="text-right">{t("cash.balance")}</SortTh>
            </tr></thead>
            <tbody>
              {balances.map((b) => (
                <tr key={b.key}>
                  <th scope="row">
                    {b.kind === "project" ? <Link href={`/projects/${b.holder.projectId}`}>{b.name}</Link> : b.name}{" "}
                    <Badge tone={b.kind === "shared" ? "gray" : b.kind === "workshop" ? "amber" : "green"}>{t(`cash.holder.${b.kind}` as never)}</Badge>
                  </th>
                  <td>{b.companyName}</td>
                  <td className="text-right tabular-nums">{formatMoney(b.opening)}</td>
                  <td className="text-right tabular-nums">{formatMoney(b.received)}</td>
                  <td className="text-right tabular-nums">{formatMoney(b.paid)}</td>
                  <td className="text-right tabular-nums">{formatMoney(b.loans)}</td>
                  <td className={`text-right tabular-nums font-semibold ${neg(b.balance) ? "text-bad" : ""}`}>{formatMoney(b.balance)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
