import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge, Card, Empty, Flash, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { listAccounts, projectBalances } from "@/domain/cash";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

const neg = (v: string) => v.startsWith("-");

export default async function CashPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "cash");
  const [accounts, projects] = await Promise.all([listAccounts(db, ids), projectBalances(db, ids)]);

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={t("cash.title")} subtitle={t("cash.subtitle")} />
      <Flash {...flashFrom(t as never, await searchParams)} />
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
                    {a.shares.length > 0 && (
                      <ul className="m-0 mt-1.5 p-0 list-none text-xs font-medium text-ink-2">
                        {a.shares.map((s) => (
                          <li key={s.companyId} className={neg(s.balance) ? "text-bad" : undefined}>
                            {s.name}: {formatMoney(s.balance)}{neg(s.balance) && <> · {t("cash.share_negative", { company: s.name })}</>}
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

      <Card title={t("cash.projects")} flush>
        <p className="m-0 px-5 pt-4 text-sm text-ink-2">{t("cash.projects_hint")}</p>
        {projects.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={640}>
            <thead><tr>
              <th scope="col">{t("cash.project")}</th><th scope="col">{t("common.company")}</th>
              <th scope="col" className="text-right">{t("cash.received")}</th><th scope="col" className="text-right">{t("cash.paid")}</th><th scope="col" className="text-right">{t("cash.balance")}</th>
            </tr></thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.projectId}>
                  <th scope="row"><Link href={`/projects/${p.projectId}`}>{p.name}</Link></th>
                  <td>{p.companyName}</td>
                  <td className="text-right tabular-nums">{formatMoney(p.received)}</td>
                  <td className="text-right tabular-nums">{formatMoney(p.paid)}</td>
                  <td className={`text-right tabular-nums font-semibold ${neg(p.balance) ? "text-bad" : ""}`}>{formatMoney(p.balance)}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </Shell>
  );
}
