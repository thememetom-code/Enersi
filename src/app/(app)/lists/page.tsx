import { Shell } from "@/components/shell";
import { ExportMenu } from "@/components/list";
import { Badge, Button, Card, Checkbox, Empty, Field, Flash, Input, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { COST_CENTRE_KINDS, COST_PLACES } from "@/db/schema";
import { can } from "@/domain/access/access";
import { listCompanies } from "@/domain/companies";
import { listCostCentres, listEntryTypes, listSharedAccounts } from "@/domain/lists";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import {
  archiveCostCentreAction, archiveEntryTypeAction, createCostCentreAction, createEntryTypeAction, setAccountCompaniesAction, updateEntryTypeAction,
} from "./actions";

export default async function ListsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("cash");
  const { t } = c;
  const db = getDb();
  const [centres, types, accounts, comps] = await Promise.all([listCostCentres(db), listEntryTypes(db), listSharedAccounts(db), listCompanies(db)]);
  const companies = comps.filter((x) => !x.archivedAt);
  const edit = can(c.access, "cash", "approve");
  const place = (p: string) => t(`lists.place.${p}` as never);

  return (
    <Shell c={c} active="/lists">
      <PageHeader title={t("lists.title")} subtitle={t("lists.subtitle")}
        actions={<ExportMenu href={() => "/lists/export"} csv={false} labels={{ export: t("list.export"), excel: t("list.excel"), csv: t("list.csv") }} />} />
      <Flash {...flashFrom(t as never, await searchParams)} />

      <Card title={t("lists.cost_centres")} flush>
        <p className="m-0 px-5 pt-4 text-sm text-ink-2">{t("lists.cost_centres_hint")}</p>
        {centres.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={560}>
            <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("projects.company")}</th><th scope="col">{t("lists.kind")}</th><th scope="col"><span className="sr-only">{t("common.archive")}</span></th></tr></thead>
            <tbody>
              {centres.map((x) => (
                <tr key={x.id} className={x.archivedAt ? "opacity-60" : undefined}>
                  <th scope="row">{x.name} {x.archivedAt && <Badge>{t("common.archived")}</Badge>}</th>
                  <td>{x.companyName}</td>
                  <td>{t(`lists.cc.${x.kind}` as never)}</td>
                  <td className="text-right">{edit && (
                    <form action={archiveCostCentreAction}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="archived" value={x.archivedAt ? "0" : "1"} /><Button variant="ghost" className="h-9">{t(x.archivedAt ? "common.restore" : "common.archive")}</Button></form>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        {edit && (
          <form action={createCostCentreAction} className="flex flex-wrap gap-3 items-end px-5 py-4 border-t border-line-soft">
            <Field label={t("projects.company")}><Select name="companyId" required>{companies.map((x) => <option key={x.id} value={x.id}>{x.shortName ?? x.name}</option>)}</Select></Field>
            <Field label={t("common.name")}><Input name="name" required /></Field>
            <Field label={t("lists.code")}><Input name="code" required className="!w-36" /></Field>
            <Field label={t("lists.kind")}><Select name="kind" required>{COST_CENTRE_KINDS.map((k) => <option key={k} value={k}>{t(`lists.cc.${k}` as never)}</option>)}</Select></Field>
            <Button>{t("common.add")}</Button>
          </form>
        )}
      </Card>

      <Card title={t("lists.entry_types")} flush>
        <p className="m-0 px-5 pt-4 text-sm text-ink-2">{t("lists.entry_types_hint")}</p>
        <TableWrap minWidth={760}>
          <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("lists.direction")}</th><th scope="col">{t("lists.places")}</th><th scope="col"><span className="sr-only">{t("common.edit")}</span></th></tr></thead>
          <tbody>
            {types.map((x) => (
              <tr key={x.id} className={x.archivedAt ? "opacity-60" : undefined}>
                <td colSpan={3}>
                  <form action={updateEntryTypeAction} className="flex flex-wrap gap-3 items-center">
                    <input type="hidden" name="id" value={x.id} />
                    <fieldset disabled={!edit || !!x.archivedAt} className="contents">
                      <Input name="name" defaultValue={x.name} aria-label={t("common.name")} className="!w-56" required />
                      <Badge tone={x.direction === "expense" ? "amber" : "green"}>{t(`lists.dir.${x.direction}` as never)}</Badge>
                      {COST_PLACES.map((p) => <Checkbox key={p} name="places" value={p} label={place(p)} defaultChecked={x.places.includes(p)} />)}
                      <Checkbox name="needsComment" label={t("lists.needs_comment")} defaultChecked={x.needsComment} />
                      {edit && !x.archivedAt && <Button variant="ghost" className="h-9">{t("common.save")}</Button>}
                    </fieldset>
                  </form>
                </td>
                <td className="text-right">{edit && (
                  <form action={archiveEntryTypeAction}><input type="hidden" name="id" value={x.id} /><input type="hidden" name="archived" value={x.archivedAt ? "0" : "1"} /><Button variant="ghost" className="h-9">{t(x.archivedAt ? "common.restore" : "common.archive")}</Button></form>
                )}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        {edit && (
          <form action={createEntryTypeAction} className="flex flex-wrap gap-3 items-end px-5 py-4 border-t border-line-soft">
            <Field label={t("common.name")}><Input name="name" required /></Field>
            <Field label={t("lists.code")}><Input name="code" required className="!w-36" /></Field>
            <Field label={t("lists.direction")}><Select name="direction">{(["expense", "income"] as const).map((d) => <option key={d} value={d}>{t(`lists.dir.${d}` as never)}</option>)}</Select></Field>
            <div className="flex flex-wrap gap-4">{COST_PLACES.map((p) => <Checkbox key={p} name="places" value={p} label={place(p)} />)}<Checkbox name="needsComment" label={t("lists.needs_comment")} /></div>
            <Button>{t("common.add")}</Button>
          </form>
        )}
      </Card>

      <Card title={t("lists.shared_kassas")} flush>
        <p className="m-0 px-5 pt-4 text-sm text-ink-2">{t("lists.shared_kassas_hint")}</p>
        {accounts.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={560}>
            <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("lists.shared_by")}</th></tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <th scope="row">{a.name} {a.companyIds.length === 0 && <Badge tone="amber">{t("lists.not_chosen")}</Badge>}</th>
                  <td>
                    <form action={setAccountCompaniesAction} className="flex flex-wrap gap-4 items-center">
                      <input type="hidden" name="id" value={a.id} />
                      <fieldset disabled={!edit} className="contents">
                        {companies.map((x) => <Checkbox key={x.id} name="companyIds" value={x.id} label={x.shortName ?? x.name} defaultChecked={a.companyIds.includes(x.id)} />)}
                        {edit && <Button variant="ghost" className="h-9">{t("common.save")}</Button>}
                      </fieldset>
                    </form>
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
