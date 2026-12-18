import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, Empty, Flash, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { countOpenDuplicates, listPartners } from "@/domain/partners";
import { can } from "@/domain/access/access";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";

export default async function PartnersPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("partners");
  const { t } = c;
  const sp = await searchParams;
  const kind = sp.kind === "customer" || sp.kind === "supplier" ? sp.kind : undefined;
  const archived = sp.archived === "1";
  const db = getDb();
  const [res, dups] = await Promise.all([listPartners(db, { q: sp.q, kind, archived, page: Number(sp.page) || 1 }), countOpenDuplicates(db)]);
  const href = (page: number) => `/partners?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(kind ? { kind } : {}), ...(archived ? { archived: "1" } : {}), page: String(page) })}`;

  return (
    <Shell c={c} active="/partners">
      <PageHeader title={t("partners.title")} subtitle={t("partners.subtitle")}
        actions={<>
          {dups > 0 && <LinkButton href="/partners/duplicates">{t("partners.duplicates")} <Badge tone="amber">{dups}</Badge></LinkButton>}
          {can(c.access, "partners", "create") && <LinkButton variant="primary" href="/partners/new"><Icon name="plus" size={16} strokeWidth={2.2} />{t("partners.new")}</LinkButton>}
        </>} />
      <Flash {...flashFrom(t as never, sp)} />
      <form className="flex flex-wrap gap-2.5 items-center" role="search">
        <label className="flex items-center gap-2 h-10 px-3 bg-white border border-field rounded-[10px] w-[320px] max-w-full box-border">
          <Icon name="search" size={16} className="text-muted" />
          <input name="q" defaultValue={sp.q ?? ""} aria-label={t("common.search")} placeholder={t("partners.search_hint")} className="border-0 outline-0 text-sm flex-1 min-w-0 bg-transparent" />
        </label>
        <Select name="kind" defaultValue={kind ?? ""} aria-label={t("partners.kind")} className="!w-44">
          <option value="">{t("common.all")}</option><option value="customer">{t("partners.customer")}</option><option value="supplier">{t("partners.supplier")}</option>
        </Select>
        <Select name="archived" defaultValue={archived ? "1" : ""} aria-label={t("common.status")} className="!w-36">
          <option value="">{t("common.active")}</option><option value="1">{t("common.archived")}</option>
        </Select>
        <Button>{t("common.search")}</Button>
      </form>
      <Card flush>
        {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={760}>
            <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("common.tax_id")}</th><th scope="col">{t("partners.kind")}</th><th scope="col">{t("common.phone")}</th><th scope="col">{t("common.address")}</th></tr></thead>
            <tbody>
              {res.rows.map((p) => (
                <tr key={p.id}>
                  <th scope="row"><Link href={`/partners/${p.id}`}>{p.name}</Link></th>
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
