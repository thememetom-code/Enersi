import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { ListToolbar, SortTh } from "@/components/list";
import { Badge, Card, Empty, Flash, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { PARTNER_LIST, countOpenDuplicates, listPartners } from "@/domain/partners";
import { listHref, readList } from "@/lib/list";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

export default async function PartnersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners");
  const { t } = c;
  const sp = await searchParams;
  const ls = readList(sp, PARTNER_LIST);
  const db = getDb();
  const [res, dups] = await Promise.all([listPartners(db, ls), countOpenDuplicates(db)]);
  const href = (page: number) => listHref("/partners", ls, { page });
  const canCreate = can(c.access, "partners", "create");

  return (
    <Shell c={c} active="/partners">
      <PageHeader title={t("partners.title")} subtitle={t("partners.subtitle")}
        actions={<>
          {dups > 0 && <LinkButton href="/partners/duplicates">{t("partners.duplicates")} <Badge tone="amber">{dups}</Badge></LinkButton>}
          {canCreate && <LinkButton variant="primary" href="/partners/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("partners.new")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, sp)} />
      <ListToolbar base="/partners" state={ls} placeholder={t("partners.search_hint2")} exportBase="/partners/export" importHref={canCreate ? "/partners/import" : undefined}
        labels={{ search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") }}
        filters={<>
          <Select name="kind" defaultValue={ls.f.kind ?? ""} aria-label={t("partners.kind")} className="!w-52">
            <option value="">{t("partners.kind")}: {t("common.all")}</option><option value="customer">{t("partners.customer")}</option><option value="supplier">{t("partners.supplier")}</option>
            <option value="both">{t("list.kind_both")}</option><option value="none">{t("list.kind_none")}</option>
          </Select>
          <Select name="tax" defaultValue={ls.f.tax ?? ""} aria-label={t("common.tax_id")} className="!w-40">
            <option value="">{t("common.tax_id")}: {t("common.all")}</option><option value="with">{t("list.tax_with")}</option><option value="without">{t("list.tax_without")}</option>
          </Select>
          <Select name="status" defaultValue={ls.f.status ?? ""} aria-label={t("common.status")} className="!w-40">
            <option value="">{t("common.active")}</option><option value="archived">{t("common.archived")}</option><option value="all">{t("list.all_statuses")}</option>
          </Select>
        </>} />
      <Card flush>
        {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={760}>
            <thead><tr><SortTh base="/partners" state={ls} col="name">{t("common.name")}</SortTh><SortTh base="/partners" state={ls} col="taxId">{t("common.tax_id")}</SortTh><th scope="col">{t("partners.kind")}</th><th scope="col">{t("common.phone")}</th><th scope="col">{t("common.address")}</th></tr></thead>
            <tbody>
              {res.rows.map((p) => (
                <tr key={p.id}>
                  <th scope="row"><Link href={`/partners/${p.id}`}>{p.name}</Link>{p.archivedAt && <> <Badge tone="gray">{t("common.archived")}</Badge></>}</th>
                  <td className="num">{p.taxId ?? "—"}</td>
                  <td><span className="flex gap-1.5">{p.isCustomer && <Badge tone="green">{t("partners.customer")}</Badge>}{p.isSupplier && <Badge tone="blue">{t("partners.supplier")}</Badge>}</span></td>
                  <td className="num text-ink-2">{p.phone ?? "—"}</td>
                  <td className="text-ink-2">{p.address ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <Pagination page={res.page} total={res.total} pageSize={res.pageSize} href={href}
          labels={{ prev: t("common.prev"), next: t("common.next"), page: t("common.page", { page: res.page }), total: t("common.total", { n: res.total }) }} />
      </Card>
    </Shell>
  );
}
