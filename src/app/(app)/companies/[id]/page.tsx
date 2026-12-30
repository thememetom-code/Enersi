import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Empty, Field, Flash, Input, LinkButton, PageHeader, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { getCompany } from "@/domain/companies";
import { can } from "@/domain/access/access";
import { formatDate, todayTashkent } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { addBankAction, closeBankAction, renameCompanyAction, setDetailsAction } from "../actions";

export default async function CompanyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("companies");
  const { t } = c;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const co = await getCompany(getDb(), id);
  const editable = can(c.access, "companies", "create");
  if (!co || (!editable && !can(c.access, "companies", "view", id))) notFound();
  const flash = flashFrom(t as never, await searchParams);
  const cur = co.details.find((d) => !d.validTo);
  const today = todayTashkent();

  return (
    <Shell c={c} active="/companies">
      <PageHeader
        title={co.name}
        subtitle={<Badge tone={co.kind === "owner" ? "amber" : "blue"}>{t(co.kind === "owner" ? "companies.kind_owner" : "companies.kind_company")}</Badge>}
        actions={<><LinkButton href="/companies">{t("common.back")}</LinkButton><LinkButton variant="ghost" href={`/history?table=companies&record=${co.id}`}>{t("common.history")}</LinkButton></>}
      />
      <Flash {...flash} />
      {editable && (
        <Card>
          <form action={renameCompanyAction} className="flex flex-wrap gap-4 items-end">
            <input type="hidden" name="id" value={co.id} />
            <Field label={t("companies.full_name")} className="flex-1 min-w-[240px]"><Input name="name" defaultValue={co.name} required /></Field>
            <Field label={t("companies.short_name")} hint={t("companies.short_name_hint")} className="w-48"><Input name="shortName" defaultValue={co.shortName ?? ""} maxLength={40} /></Field>
            <Button>{t("common.save")}</Button>
          </form>
        </Card>
      )}

      <Card title={t("companies.details_history")} flush>
        {co.details.length === 0 ? <Empty>{t("companies.no_details")}</Empty> : (
          <TableWrap minWidth={720}>
            <thead><tr><th scope="col">{t("companies.legal_form")}</th><th scope="col">{t("common.tax_id")}</th><th scope="col">{t("common.address")}</th><th scope="col">{t("common.from")}</th><th scope="col">{t("common.to")}</th></tr></thead>
            <tbody>
              {[...co.details].reverse().map((d) => (
                <tr key={d.id} className={d.validTo ? "text-muted" : ""}>
                  <td>{d.legalForm ?? "—"}</td><td className="num">{d.taxId ?? "—"}</td><td>{d.address ?? "—"}</td>
                  <td className="num">{formatDate(d.validFrom)}</td>
                  <td>{d.validTo ? <span className="num">{formatDate(d.validTo)}</span> : <Badge tone="green">{t("companies.current")}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {editable && (
        <Card title={t("companies.details_new")}>
          <form action={setDetailsAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={co.id} />
            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
              <Field label={t("companies.legal_form")} hint="МЧЖ, ХК, ЯТТ"><Input name="legalForm" defaultValue={cur?.legalForm ?? ""} /></Field>
              <Field label={t("common.tax_id")}><Input name="taxId" inputMode="numeric" pattern="[0-9 ]{9,11}" defaultValue={cur?.taxId ?? ""} className="num" /></Field>
              <Field label={t("common.from")}><Input name="validFrom" type="date" defaultValue={today} required /></Field>
            </div>
            <Field label={t("common.address")}><Input name="address" defaultValue={cur?.address ?? ""} /></Field>
            <p className="m-0 text-xs text-muted">{t("companies.details_hint")}</p>
            <Button variant="primary" className="self-start">{t("common.save")}</Button>
          </form>
        </Card>
      )}

      <Card title={t("companies.banks")} flush>
        {co.banks.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={720}>
            <thead><tr><th scope="col">{t("companies.bank_name")}</th><th scope="col">{t("companies.bank_code")}</th><th scope="col">{t("companies.account_number")}</th><th scope="col">{t("common.from")}</th><th scope="col">{t("common.to")}</th></tr></thead>
            <tbody>
              {co.banks.map((b) => (
                <tr key={b.id} className={b.validTo ? "text-muted" : ""}>
                  <td>{b.bankName}</td><td className="num">{b.bankCode ?? "—"}</td><td className="num">{b.accountNumber.replace(/(\d{4})(?=\d)/g, "$1 ")}</td>
                  <td className="num">{formatDate(b.validFrom)}</td>
                  <td>
                    {b.validTo ? <span className="num">{formatDate(b.validTo)}</span> : editable ? (
                      <form action={closeBankAction} className="flex gap-2 items-center">
                        <input type="hidden" name="companyId" value={co.id} /><input type="hidden" name="bankId" value={b.id} />
                        <Input name="validTo" type="date" defaultValue={today} aria-label={t("common.to")} required className="!w-40" />
                        <Button variant="danger">{t("companies.bank_close")}</Button>
                      </form>
                    ) : <Badge tone="green">{t("companies.current")}</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>
      {editable && (
        <Card title={t("companies.bank_new")}>
          <form action={addBankAction} className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))] items-end">
            <input type="hidden" name="id" value={co.id} />
            <Field label={t("companies.bank_name")}><Input name="bankName" required /></Field>
            <Field label={t("companies.bank_code")}><Input name="bankCode" inputMode="numeric" pattern="[0-9]{5}" className="num" /></Field>
            <Field label={t("companies.account_number")}><Input name="accountNumber" inputMode="numeric" required pattern="[0-9 ]{20,25}" className="num" /></Field>
            <Field label={t("common.from")}><Input name="validFrom" type="date" defaultValue={today} required /></Field>
            <Button variant="primary">{t("common.add")}</Button>
          </form>
        </Card>
      )}
      <p className="m-0 text-xs text-muted"><Link href={`/history?table=company_details`}>{t("common.history")}</Link></p>
    </Shell>
  );
}
