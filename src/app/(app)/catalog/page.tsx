import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, Empty, Field, Flash, Input, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { ITEM_LIST, listCategories, listItems, listUnitIssues, listUnits } from "@/domain/catalog";
import { listHref, readList } from "@/lib/list";
import { ListToolbar, SortTh } from "@/components/list";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createCategoryAction } from "./actions";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog");
  const { t } = c;
  const sp = await searchParams;
  const db = getDb();
  const ls = readList(sp, ITEM_LIST);
  const categoryId = ls.f.category;
  const [res, cats, issues, us] = await Promise.all([listItems(db, ls), listCategories(db), listUnitIssues(db), listUnits(db)]);
  const editable = can(c.access, "catalog", "create");
  const href = (page: number) => listHref("/catalog", ls, { page });

  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={t("catalog.title")} subtitle={t("catalog.subtitle")}
        actions={<>
          {issues.length > 0 && <LinkButton href="/catalog/issues">{t("catalog.issues")} <Badge tone="amber">{issues.length}</Badge></LinkButton>}
          {editable && <LinkButton variant="primary" href="/catalog/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("catalog.new_item")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, sp)} />
      <ListToolbar base="/catalog" state={ls} placeholder={t("catalog.search_hint")} exportBase="/catalog/export" importHref={editable ? "/catalog/import" : undefined}
        labels={{ search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") }}
        filters={<>
          <Select name="category" defaultValue={categoryId ?? ""} aria-label={t("catalog.category")} className="!w-52">
            <option value="">{t("catalog.category")}: {t("common.all")}</option>
            <option value="none">{t("catalog.no_category")}</option>
            {cats.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.itemCount})</option>)}
          </Select>
          <Select name="unit" defaultValue={ls.f.unit ?? ""} aria-label={t("catalog.base_unit")} className="!w-40">
            <option value="">{t("list.all_units")}</option>
            {us.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}
          </Select>
          <Select name="ikpu" defaultValue={ls.f.ikpu ?? ""} aria-label={t("catalog.ikpu")} className="!w-40">
            <option value="">{t("catalog.ikpu")}: {t("common.all")}</option><option value="with">{t("list.ikpu_with")}</option><option value="without">{t("list.ikpu_without")}</option>
          </Select>
          <Select name="status" defaultValue={ls.f.status ?? ""} aria-label={t("common.status")} className="!w-40">
            <option value="">{t("common.active")}</option><option value="archived">{t("common.archived")}</option><option value="all">{t("list.all_statuses")}</option>
          </Select>
        </>} />
      <div className="flex flex-wrap gap-4 items-start">
        <Card flush className="flex-[3_1_560px]">
          {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
            <TableWrap minWidth={720}>
              <thead><tr><SortTh base="/catalog" state={ls} col="name">{t("common.name")}</SortTh><SortTh base="/catalog" state={ls} col="sku">{t("catalog.sku")}</SortTh><SortTh base="/catalog" state={ls} col="category">{t("catalog.category")}</SortTh><th scope="col">{t("catalog.ikpu")}</th><th scope="col">{t("catalog.base_unit")}</th></tr></thead>
              <tbody>
                {res.rows.map(({ item, categoryName, unitName }) => (
                  <tr key={item.id}>
                    <th scope="row"><Link href={`/catalog/${item.id}`}>{item.name}</Link>{item.archivedAt && <> <Badge tone="gray">{t("common.archived")}</Badge></>}</th>
                    <td className="num text-ink-2">{item.sku ?? "—"}</td>
                    <td className="text-ink-2">{categoryName ?? t("catalog.no_category")}</td>
                    <td className="num text-ink-2">{item.ikpu ?? "—"}</td>
                    <td><Badge>{unitName}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <Pagination page={res.page} total={res.total} pageSize={res.pageSize} href={href}
            labels={{ prev: t("common.prev"), next: t("common.next"), page: t("common.page", { page: res.page }), total: t("common.total", { n: res.total }) }} />
        </Card>
        <Card title={t("catalog.categories")} className="flex-[1_1_260px]">
          <ul className="m-0 p-0 list-none flex flex-col gap-1 text-sm">
            {cats.map((x) => (
              <li key={x.id} className="flex justify-between gap-2">
                <Link href={listHref("/catalog", ls, { category: x.id })} className={x.id === categoryId ? "font-semibold" : ""}>{x.name}</Link>
                <span className="num text-muted">{x.itemCount}</span>
              </li>
            ))}
          </ul>
          {editable && (
            <form action={createCategoryAction} className="flex gap-2 items-end mt-4">
              <Field label={t("catalog.new_category")} className="flex-1"><Input name="name" required /></Field>
              <Button>{t("common.add")}</Button>
            </form>
          )}
        </Card>
      </div>
    </Shell>
  );
}
