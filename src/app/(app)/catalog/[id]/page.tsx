import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Field, Flash, Input, LinkButton, PageHeader, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { getItem, listCategories, listUnits } from "@/domain/catalog";
import { can } from "@/domain/access/access";
import { formatQty } from "@/lib/format";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { addConversionAction, archiveConversionAction, archiveItemAction, resolveIssueAction, updateItemAction } from "../actions";
import { IssueEvidence } from "../issue-evidence";

export default async function ItemPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog");
  const { t } = c;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const [it, cats, units] = await Promise.all([getItem(db, id), listCategories(db), listUnits(db)]);
  if (!it) notFound();
  const editable = can(c.access, "catalog", "create") && !it.item.archivedAt;
  const base = units.find((u) => u.code === it.item.baseUnit);
  const unused = units.filter((u) => !it.conversions.some((x) => x.unit === u.code));
  const openIssues = it.issues.filter((i) => i.status === "open");

  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={it.item.name}
        subtitle={<span className="flex flex-wrap gap-2">{it.item.archivedAt && <Badge>{t("common.archived")}</Badge>}<Badge tone="blue">{t("catalog.base_unit")}: {base?.name}</Badge>{it.item.legacyId && <Badge>ID {it.item.legacyId}</Badge>}</span>}
        actions={<><LinkButton href="/catalog">{t("common.back")}</LinkButton><LinkButton variant="ghost" href={`/history?table=items&record=${it.item.id}`}>{t("common.history")}</LinkButton></>} />
      <Flash {...flashFrom(t as never, await searchParams)} />

      {openIssues.map((i) => (
        <Card key={i.id} title={<span className="flex items-center gap-2"><Badge tone="amber">{t("catalog.issues")}</Badge>{t(`catalog.issue.${i.kind}` as never)}</span>}
          actions={editable && <form action={resolveIssueAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="itemId" value={it.item.id} /><input type="hidden" name="back" value="item" /><Button className="h-9">{t("catalog.resolve")}</Button></form>}>
          <IssueEvidence t={t} evidence={i.evidence} />
        </Card>
      ))}

      <Card title={t("catalog.units")} flush>
        <TableWrap minWidth={480}>
          <thead><tr><th scope="col">{t("catalog.units")}</th><th scope="col">{t("catalog.factor")}</th><th scope="col"><span className="sr-only">{t("common.archive")}</span></th></tr></thead>
          <tbody>
            {it.conversions.map((cv) => (
              <tr key={cv.id}>
                <th scope="row">{cv.unitName}</th>
                <td className="num">{t("catalog.conversion", { unit: cv.unitName, factor: formatQty(cv.factor), base: base?.name ?? "" })}</td>
                <td className="text-right">
                  {editable && cv.unit !== it.item.baseUnit && (
                    <form action={archiveConversionAction}><input type="hidden" name="id" value={cv.id} /><input type="hidden" name="itemId" value={it.item.id} /><Button variant="ghost" className="h-9">{t("common.archive")}</Button></form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
        {editable && (
          <form action={addConversionAction} className="flex flex-wrap gap-3 items-end px-5 py-4 border-t border-line-soft">
            <input type="hidden" name="itemId" value={it.item.id} />
            <Field label={t("catalog.add_conversion")}><Select name="unit" required>{unused.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</Select></Field>
            <Field label={`${t("catalog.factor")} (${base?.name})`}><Input name="factor" inputMode="decimal" required className="num !w-40" /></Field>
            <Button>{t("common.add")}</Button>
            <p className="m-0 basis-full text-xs text-muted">{t("catalog.conversion_hint")}</p>
          </form>
        )}
      </Card>

      <Card title={t("common.edit")}>
        <form action={updateItemAction} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={it.item.id} />
          <fieldset disabled={!editable} className="contents">
            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
              <Field label={t("common.name")}><Input name="name" defaultValue={it.item.name} required /></Field>
              <Field label={t("catalog.sku")}><Input name="sku" defaultValue={it.item.sku ?? ""} /></Field>
              <Field label={t("catalog.ikpu")} hint={t("catalog.ikpu_hint")}><Input name="ikpu" defaultValue={it.item.ikpu ?? ""} inputMode="numeric" className="num" /></Field>
              <Field label={t("catalog.category")}>
                <Select name="categoryId" defaultValue={it.item.categoryId ?? ""}><option value="">{t("catalog.no_category")}</option>{cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
              </Field>
            </div>
            {editable && <Button variant="primary" className="self-start">{t("common.save")}</Button>}
          </fieldset>
        </form>
      </Card>
      {can(c.access, "catalog", "create") && (
        <form action={archiveItemAction}>
          <input type="hidden" name="id" value={it.item.id} /><input type="hidden" name="archived" value={it.item.archivedAt ? "0" : "1"} />
          <Button variant={it.item.archivedAt ? "secondary" : "danger"}>{t(it.item.archivedAt ? "common.restore" : "common.archive")}</Button>
        </form>
      )}
    </Shell>
  );
}
