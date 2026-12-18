import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, Empty, Field, Flash, Input, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { listCategories, listItems, listUnitIssues } from "@/domain/catalog";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { createCategoryAction } from "./actions";

export default async function CatalogPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("catalog");
  const { t } = c;
  const sp = await searchParams;
  const db = getDb();
  const categoryId = sp.category && /^[0-9a-f-]{36}$/.test(sp.category) ? sp.category : undefined;
  const [res, cats, issues] = await Promise.all([listItems(db, { q: sp.q, categoryId, page: Number(sp.page) || 1 }), listCategories(db), listUnitIssues(db)]);
  const editable = can(c.access, "catalog", "create");
  const href = (page: number) => `/catalog?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(categoryId ? { category: categoryId } : {}), page: String(page) })}`;

  return (
    <Shell c={c} active="/catalog">
      <PageHeader title={t("catalog.title")} subtitle={t("catalog.subtitle")}
        actions={<>
          {issues.length > 0 && <LinkButton href="/catalog/issues">{t("catalog.issues")} <Badge tone="amber">{issues.length}</Badge></LinkButton>}
          {editable && <LinkButton variant="primary" href="/catalog/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("catalog.new_item")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, sp)} />
      <form className="flex flex-wrap gap-2.5 items-center" role="search">
        <label className="flex items-center gap-2 h-10 px-3 bg-white border border-field rounded-[10px] w-[320px] max-w-full box-border">
          <Icon name="search" size={16} className="text-muted" />
          <input name="q" defaultValue={sp.q ?? ""} aria-label={t("common.search")} placeholder={`${t("common.name")}, ${t("catalog.sku")}`} className="border-0 outline-0 text-sm flex-1 min-w-0 bg-transparent" />
        </label>
        <Select name="category" defaultValue={categoryId ?? ""} aria-label={t("catalog.category")} className="!w-56">
          <option value="">{t("common.all")}</option>
          {cats.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.itemCount})</option>)}
        </Select>
        <Button>{t("common.search")}</Button>
      </form>
      <div className="flex flex-wrap gap-4 items-start">
        <Card flush className="flex-[3_1_560px]">
          {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
            <TableWrap minWidth={560}>
              <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("catalog.sku")}</th><th scope="col">{t("catalog.category")}</th><th scope="col">{t("catalog.base_unit")}</th></tr></thead>
              <tbody>
                {res.rows.map(({ item, categoryName, unitName }) => (
                  <tr key={item.id}>
                    <th scope="row"><Link href={`/catalog/${item.id}`}>{item.name}</Link></th>
                    <td className="num text-ink-2">{item.sku ?? "—"}</td>
                    <td className="text-ink-2">{categoryName ?? t("catalog.no_category")}</td>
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
                <Link href={`/catalog?category=${x.id}`} className={x.id === categoryId ? "font-semibold" : ""}>{x.name}</Link>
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
