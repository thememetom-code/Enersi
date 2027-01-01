import Link from "next/link";
import { Shell } from "@/components/shell";
import { Badge, Card, Empty, Flash, LinkButton, PageHeader, Pagination, Select, TableWrap } from "@/components/ui";
import { ListToolbar, SortTh } from "@/components/list";
import { PROJECT_KINDS } from "@/db/schema";
import { listHref, readList } from "@/lib/list";
import { flashFrom } from "@/server/forms";
import { getDb } from "@/db/client";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { PROJECT_LIST, countProjectsWithoutHead, listProjectHeads, listProjects, listRegions } from "@/domain/projects";
import { requirePage } from "@/server/auth";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("projects");
  const { t } = c;
  const sp = await searchParams;
  const ls = readList(sp, PROJECT_LIST);
  const db = getDb();
  const ids = visibleCompanyIds(c.access, "projects");
  const [res, missing, heads, regions] = await Promise.all([listProjects(db, ids, ls), countProjectsWithoutHead(db, ids), listProjectHeads(db, ids), listRegions(db)]);
  const href = (page: number) => listHref("/projects", ls, { page });
  const companies = c.access.companies.filter((x) => ids.includes(x.companyId));
  const canImport = companies.some((x) => can(c.access, "projects", "create", x.companyId));
  const labels = { search: t("common.search"), clear: t("list.clear"), export: t("list.export"), excel: t("list.excel"), csv: t("list.csv"), import: t("list.import") };

  return (
    <Shell c={c} active="/projects">
      <PageHeader title={t("projects.title")} subtitle={t("projects.subtitle")}
        actions={missing > 0 && ls.f.head !== "none" ? <LinkButton href="/projects?status=active&head=none">{t("projects.no_head")} <Badge tone="amber">{missing}</Badge></LinkButton> : undefined} />
      <Flash {...flashFrom(t as never, sp)} />
      <ListToolbar base="/projects" state={ls} placeholder={t("projects.search_hint")} exportBase="/projects/export" importHref={canImport ? "/projects/import" : undefined} labels={labels}
        filters={<>
          <Select name="status" defaultValue={ls.f.status ?? ""} aria-label={t("common.status")} className="!w-44">
            <option value="">{t("projects.st.open")}</option><option value="active">{t("projects.st.active")}</option><option value="closed">{t("projects.st.closed")}</option>
            <option value="archived">{t("common.archived")}</option><option value="all">{t("common.all")}</option>
          </Select>
          {companies.length > 1 && (
            <Select name="company" defaultValue={ls.f.company ?? ""} aria-label={t("projects.company")} className="!w-44">
              <option value="">{t("projects.company")}: {t("common.all")}</option>
              {companies.map((x) => <option key={x.companyId} value={x.companyId}>{x.companyName}</option>)}
            </Select>
          )}
          <Select name="kind" defaultValue={ls.f.kind ?? ""} aria-label={t("projects.kind")} className="!w-44">
            <option value="">{t("projects.kind")}: {t("common.all")}</option>
            {PROJECT_KINDS.map((k) => <option key={k} value={k}>{t(`projects.kind.${k}` as never)}</option>)}
            <option value="none">{t("list.not_set")}</option>
          </Select>
          <Select name="head" defaultValue={ls.f.head ?? ""} aria-label={t("projects.head")} className="!w-52">
            <option value="">{t("projects.head")}: {t("common.all")}</option>
            <option value="none">{t("projects.no_head_short")}</option><option value="any">{t("projects.has_head")}</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </Select>
          <Select name="region" defaultValue={ls.f.region ?? ""} aria-label={t("projects.region")} className="!w-44">
            <option value="">{t("projects.region")}: {t("common.all")}</option>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            <option value="none">{t("list.not_set")}</option>
          </Select>
        </>} />
      <Card flush>
        {res.rows.length === 0 ? <Empty>{t("common.empty")}</Empty> : (
          <TableWrap minWidth={940}>
            <thead><tr><SortTh base="/projects" state={ls} col="name">{t("common.name")}</SortTh><SortTh base="/projects" state={ls} col="company">{t("projects.company")}</SortTh><th scope="col">{t("projects.kind")}</th><th scope="col">{t("projects.head")}</th><th scope="col">{t("projects.manager")}</th><th scope="col">{t("projects.region")}</th><SortTh base="/projects" state={ls} col="status">{t("common.status")}</SortTh></tr></thead>
            <tbody>
              {res.rows.map((p) => (
                <tr key={p.id}>
                  <th scope="row"><Link href={`/projects/${p.id}`}>{p.name}</Link></th>
                  <td>{p.companyName}</td>
                  <td>{p.kind ? t(`projects.kind.${p.kind}` as never) : <span className="text-muted">—</span>}</td>
                  <td>{p.headName ?? (p.active ? <Badge tone="amber">{t("projects.no_head_short")}</Badge> : "—")}</td>
                  <td className="text-ink-2">{p.managerName ?? "—"}</td>
                  <td className="text-ink-2">{p.regionName ?? "—"}</td>
                  <td className="text-ink-2">{p.legacyStatus ?? "—"}{p.archivedAt && <> <Badge>{t("common.archived")}</Badge></>}</td>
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
