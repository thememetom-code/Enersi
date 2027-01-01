import Link from "next/link";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { Badge, Button, Card, Empty, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { countProjectsWithoutHead, listProjects } from "@/domain/projects";
import { requirePage } from "@/server/auth";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("projects");
  const { t } = c;
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const noHead = sp.nohead === "1";
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "projects");
  const [res, missing] = await Promise.all([listProjects(db, ids, { q: sp.q, archived, noHead, page: Number(sp.page) || 1 }), countProjectsWithoutHead(db, ids)]);
  const href = (page: number) => `/projects?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(archived ? { archived: "1" } : {}), ...(noHead ? { nohead: "1" } : {}), page: String(page) })}`;

  return (
    <Shell c={c} active="/projects">
      <PageHeader title={t("projects.title")} subtitle={t("projects.subtitle")}
        actions={missing > 0 && !noHead ? <LinkButton href="/projects?nohead=1">{t("projects.no_head")} <Badge tone="amber">{missing}</Badge></LinkButton> : undefined} />
      <form className="flex flex-wrap gap-2.5 items-center" role="search">
        <label className="flex items-center gap-2 h-10 px-3 bg-white border border-field rounded-[10px] w-[320px] max-w-full box-border">
          <Icon name="search" size={16} className="text-muted" />
          <input name="q" defaultValue={sp.q ?? ""} aria-label={t("common.search")} placeholder={t("common.name")} className="border-0 outline-0 text-sm flex-1 min-w-0 bg-transparent" />
        </label>
        <Select name="archived" defaultValue={archived ? "1" : ""} aria-label={t("common.status")} className="!w-36">
          <option value="">{t("common.active")}</option><option value="1">{t("common.archived")}</option>
        </Select>
        {noHead && <input type="hidden" name="nohead" value="1" />}
        <Button>{t("common.search")}</Button>
        {noHead && <LinkButton variant="ghost" href="/projects">{t("common.all")}</LinkButton>}
      </form>
      <Card flush>
        {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={820}>
            <thead><tr><th scope="col">{t("common.name")}</th><th scope="col">{t("projects.company")}</th><th scope="col">{t("projects.kind")}</th><th scope="col">{t("projects.head")}</th><th scope="col">{t("projects.manager")}</th><th scope="col">{t("common.status")}</th></tr></thead>
            <tbody>
              {res.rows.map((p) => (
                <tr key={p.id}>
                  <th scope="row"><Link href={`/projects/${p.id}`}>{p.name}</Link></th>
                  <td>{p.companyName}</td>
                  <td>{p.kind ? t(`projects.kind.${p.kind}` as never) : <span className="text-muted">—</span>}</td>
                  <td>{p.headName ?? (p.active ? <Badge tone="amber">{t("projects.no_head_short")}</Badge> : "—")}</td>
                  <td className="text-ink-2">{p.managerName ?? "—"}</td>
                  <td className="text-ink-2">{p.legacyStatus ?? "—"}</td>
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
