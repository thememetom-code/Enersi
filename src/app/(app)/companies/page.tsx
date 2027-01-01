import Link from "next/link";
import { Shell } from "@/components/shell";
import { ExportMenu } from "@/components/list";
import { Badge, Button, Card, Empty, Field, Flash, Input, PageHeader, Select, TableWrap, Textarea } from "@/components/ui";
import { getDb } from "@/db/client";
import { listCompanies, listInvestors } from "@/domain/companies";
import { can } from "@/domain/access/access";
import { formatDate, todayTashkent } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createCompanyAction, createInvestorAction, setShareAction } from "./actions";

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("companies");
  const { t } = c;
  const db = getDb();
  const visible = new Set(c.access.companies.filter((x) => x.rights.get("companies")?.view).map((x) => x.companyId));
  const editable = can(c.access, "companies", "create");
  const companies = (await listCompanies(db)).filter((x) => visible.has(x.id) || editable);
  const investors = await listInvestors(db);
  const flash = flashFrom(t as never, await searchParams);
  const today = todayTashkent();

  return (
    <Shell c={c} active="/companies">
      <PageHeader title={t("companies.title")} subtitle={t("companies.subtitle")}
        actions={<ExportMenu href={() => "/companies/export"} csv={false} labels={{ export: t("list.export"), excel: t("list.excel"), csv: t("list.csv") }} />} />
      <Flash {...flash} />
      <Card title={t("companies.list")} flush>
        <TableWrap minWidth={760}>
          <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("companies.kind")}</th><th scope="col">{t("companies.legal_form")}</th><th scope="col">{t("common.tax_id")}</th><th scope="col">{t("companies.banks")}</th><th scope="col">{t("common.status")}</th></tr></thead>
          <tbody>
            {companies.map((co) => (
              <tr key={co.id}>
                <th scope="row"><Link href={`/companies/${co.id}`}>{co.shortName ?? co.name}</Link>{co.shortName && <span className="block text-xs text-muted font-normal">{co.name}</span>}</th>
                <td><Badge tone={co.kind === "owner" ? "amber" : "blue"}>{t(co.kind === "owner" ? "companies.kind_owner" : "companies.kind_company")}</Badge></td>
                <td className="text-ink-2">{co.details?.legalForm ?? "—"}</td>
                <td className="num">{co.details?.taxId ?? <span className="text-muted">{t("companies.no_details")}</span>}</td>
                <td className="num">{co.banks.length}</td>
                <td>{co.archivedAt ? <Badge>{t("common.archived")}</Badge> : <Badge tone="green">{t("common.active")}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      </Card>

      {editable && (
        <Card title={t("companies.new")}>
          <form action={createCompanyAction} className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(200px,1fr))] items-end">
            <Field label={t("common.name")}><Input name="name" required /></Field>
            <Field label={t("companies.code")}><Input name="code" required pattern="[a-z0-9-]{2,40}" placeholder="metal-flow" /></Field>
            <Field label={t("companies.kind")}>
              <Select name="kind"><option value="company">{t("companies.kind_company")}</option><option value="owner">{t("companies.kind_owner")}</option></Select>
            </Field>
            <Button variant="primary">{t("common.add")}</Button>
          </form>
        </Card>
      )}

      <div id="investors" className="flex flex-col gap-4">
        <Card title={t("investors.title")} flush>
          {investors.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
            <TableWrap minWidth={640}>
              <thead><tr><th scope="col">{t("users.full_name")}</th><th scope="col">{t("investors.shares")}</th><th scope="col">{t("common.phone")}</th></tr></thead>
              <tbody>
                {investors.map((i) => (
                  <tr key={i.id}>
                    <th scope="row">{i.fullName}{i.note && <div className="text-xs text-muted font-normal">{i.note}</div>}</th>
                    <td>
                      {i.shares.length === 0 ? <span className="text-muted">{t("investors.no_shares")}</span> : (
                        <ul className="m-0 p-0 list-none flex flex-col gap-1">
                          {i.shares.map((s) => (
                            <li key={s.id} className={s.validTo ? "text-muted" : ""}>
                              <span className="font-semibold">{s.companyName}</span> · <span className="num">{Number(s.sharePercent).toString().replace(".", ",")}%</span>
                              <span className="text-xs"> · {formatDate(s.validFrom)} – {s.validTo ? formatDate(s.validTo) : t("common.now")}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="num text-ink-2">{i.phone ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
        {editable && (
          <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(320px,1fr))]">
            <Card title={t("investors.new")}>
              <form action={createInvestorAction} className="flex flex-col gap-4">
                <Field label={t("users.full_name")}><Input name="fullName" required /></Field>
                <Field label={t("common.phone")}><Input name="phone" inputMode="tel" /></Field>
                <Field label={t("common.note")}><Textarea name="note" rows={2} /></Field>
                <Button variant="primary" className="self-start">{t("common.add")}</Button>
              </form>
            </Card>
            <Card title={t("investors.set_share")}>
              <form action={setShareAction} className="flex flex-col gap-4">
                <Field label={t("investors.title")}>
                  <Select name="investorId" required>{investors.map((i) => <option key={i.id} value={i.id}>{i.fullName}</option>)}</Select>
                </Field>
                <Field label={t("common.company")}>
                  <Select name="companyId" required>{companies.filter((x) => x.kind === "company").map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
                </Field>
                <div className="grid grid-cols-2 gap-4">
                  <Field label={`${t("investors.share")}, %`}><Input name="percent" inputMode="decimal" required className="num" /></Field>
                  <Field label={t("common.from")}><Input name="validFrom" type="date" defaultValue={today} required /></Field>
                </div>
                <p className="m-0 text-xs text-muted">{t("investors.share_hint")}</p>
                <Button variant="primary" className="self-start" disabled={!investors.length}>{t("common.save")}</Button>
              </form>
            </Card>
          </div>
        )}
      </div>
    </Shell>
  );
}
