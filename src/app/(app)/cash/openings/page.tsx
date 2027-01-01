import Link from "next/link";
import { Shell } from "@/components/shell";
import { Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { holderOptions, legacyBalances, listOpenings } from "@/domain/balances";
import { listAccounts, sumMoney, today } from "@/domain/cash";
import { formatDate, formatMoney } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { setAccountOpeningAction, setHolderOpeningAction } from "./actions";

export default async function OpeningsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "cash");
  const [accounts, openings, options, old] = await Promise.all([listAccounts(db, ids), listOpenings(db, ids), holderOptions(db, ids), legacyBalances(db)]);
  const now = today();
  const companyName = new Map(options.filter((o) => o.kind === "shared").map((o) => [o.companyId, o.label]));
  // One row per account and company: a shared kassa is opened once for each company's share.
  const rows = accounts.flatMap((a) => a.companyIds.filter((cid) => ids.includes(cid)).map((cid) => ({
    a, companyId: cid, entered: openings.accounts.find((o) => o.cashAccountId === a.id && o.companyId === cid && o.status !== "cancelled"),
  })));
  const holdersLeft = options.filter((o) => o.kind !== "shared" && can(c.access, "cash", "approve", o.companyId)
    && !openings.holders.some((h) => h.status === "approved" && h.key === o.key));
  const summary = [...companyName.entries()].map(([cid, name]) => {
    const inAccounts = sumMoney(openings.accounts.filter((o) => o.companyId === cid && o.status !== "cancelled").map((o) => o.amount));
    const toHolders = sumMoney(openings.holders.filter((h) => h.status === "approved" && (h.lenderCompanyId === cid || h.borrowerCompanyId === cid)).map((h) => h.signed));
    return { cid, name, inAccounts, toHolders, left: sumMoney([inAccounts, `-${toHolders}`]) };
  });

  return (
    <Shell c={c} active="/cash">
      <PageHeader title={t("opening.title")} subtitle={t("opening.subtitle")} actions={<Link href="/cash" className="text-sm font-semibold">{t("common.back")}</Link>} />
      <Flash {...flashFrom(t as never, await searchParams)} />

      <Card title={t("opening.accounts")} flush>
        {rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={900}>
            <thead><tr>
              <th scope="col">{t("common.name")}</th><th scope="col">{t("common.company")}</th>
              <th scope="col" className="text-right">{t("opening.old_app")}</th><th scope="col">{t("opening.entered")}</th>
            </tr></thead>
            <tbody>
              {rows.map(({ a, companyId, entered }) => (
                <tr key={`${a.id}:${companyId}`}>
                  <th scope="row">{a.name}</th>
                  <td>{companyName.get(companyId) ?? "—"}</td>
                  <td className="text-right tabular-nums text-muted">{old.has(a.name) ? formatMoney(old.get(a.name)!) : "—"}</td>
                  <td>
                    {entered ? <span className="tabular-nums font-semibold">{formatMoney(entered.amount)} · {formatDate(entered.entryDate)}</span>
                      : can(c.access, "cash", "approve", companyId) ? (
                        <form action={setAccountOpeningAction} className="flex flex-wrap gap-2 items-center">
                          <input type="hidden" name="accountId" value={a.id} /><input type="hidden" name="companyId" value={companyId} />
                          <Input name="amount" inputMode="decimal" required aria-label={t("cash.amount")} placeholder={t("cash.amount")} className="!w-40"
                            defaultValue={a.companyIds.length === 1 && old.has(a.name) ? old.get(a.name) : undefined} />
                          <Input type="date" name="date" defaultValue={now} max={now} required aria-label={t("common.date")} className="!w-40" />
                          <Button variant="primary" className="h-9">{t("opening.set")}</Button>
                        </form>
                      ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Card title={t("opening.holders")}>
        <p className="m-0 mb-4 text-sm text-ink-2">{t("opening.holders_hint")}</p>
        {openings.holders.length > 0 && (
          <ul className="m-0 mb-4 p-0 list-none grid gap-1 text-sm">
            {openings.holders.map((h) => (
              <li key={h.id}><b>{h.name}</b> ({h.companyName}): <span className={`tabular-nums ${h.signed.startsWith("-") ? "text-bad" : ""}`}>{formatMoney(h.signed)}</span> · {formatDate(h.loanDate)}</li>
            ))}
          </ul>
        )}
        {holdersLeft.length > 0 && (
          <form action={setHolderOpeningAction} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t("cash.holder.project")}>
              <Select name="holder" required>{holdersLeft.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</Select>
            </Field>
            <Field label={t("opening.signed_amount")}><Input name="amount" inputMode="decimal" required /></Field>
            <Field label={t("common.date")}><Input type="date" name="date" defaultValue={now} max={now} required /></Field>
            <div className="flex items-end"><Button variant="primary">{t("opening.set")}</Button></div>
          </form>
        )}
      </Card>

      <Card title={t("opening.summary")} flush>
        <TableWrap minWidth={600}>
          <thead><tr>
            <th scope="col">{t("common.company")}</th><th scope="col" className="text-right">{t("opening.accounts_total")}</th>
            <th scope="col" className="text-right">{t("opening.holders_total")}</th><th scope="col" className="text-right">{t("opening.shared_left")}</th>
          </tr></thead>
          <tbody>
            {summary.map((s) => (
              <tr key={s.cid}>
                <th scope="row">{s.name}</th>
                <td className="text-right tabular-nums">{formatMoney(s.inAccounts)}</td>
                <td className="text-right tabular-nums">{formatMoney(s.toHolders)}</td>
                <td className={`text-right tabular-nums font-semibold ${s.left.startsWith("-") ? "text-bad" : ""}`}>{formatMoney(s.left)}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>
    </Shell>
  );
}
