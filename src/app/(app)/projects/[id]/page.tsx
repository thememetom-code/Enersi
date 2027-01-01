import { notFound } from "next/navigation";
import { Shell } from "@/components/shell";
import { Badge, Button, Card, Field, Flash, Input, LinkButton, PageHeader, Select } from "@/components/ui";
import { getDb } from "@/db/client";
import { PROJECT_KINDS } from "@/db/schema";
import { can, visibleCompanyIds } from "@/domain/access/access";
import { getProject, isActiveProject, listRegions } from "@/domain/projects";
import { listUsers } from "@/domain/users";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { updateProjectAction } from "../actions";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("projects");
  const { t } = c;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = getDb();
  const p = await getProject(db, id);
  if (!p || !visibleCompanyIds(c.access, "projects").includes(p.companyId)) notFound();
  const [people, regions] = await Promise.all([listUsers(db), listRegions(db)]);
  // A head is someone with a role in the project's company.
  const heads = people.filter((u) => !u.archivedAt && u.grants.some((g) => g.companyId === p.companyId));
  const editable = can(c.access, "projects", "create", p.companyId) && !p.archivedAt;
  const company = c.access.companies.find((x) => x.companyId === p.companyId)?.companyName;

  return (
    <Shell c={c} active="/projects">
      <PageHeader title={p.name}
        subtitle={<span className="flex flex-wrap gap-2">{company && <Badge tone="blue">{company}</Badge>}{p.archivedAt && <Badge>{t("common.archived")}</Badge>}{!p.headUserId && isActiveProject(p) && <Badge tone="amber">{t("projects.no_head_short")}</Badge>}{p.legacyId && <Badge>ID {p.legacyId}</Badge>}</span>}
        actions={<><LinkButton href="/projects">{t("common.back")}</LinkButton><LinkButton variant="ghost" href={`/history?table=projects&record=${p.id}`}>{t("common.history")}</LinkButton></>} />
      <Flash {...flashFrom(t as never, await searchParams)} />
      <Card>
        <form action={updateProjectAction} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={p.id} />
          <fieldset disabled={!editable} className="contents">
            <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
              <Field label={t("projects.kind")}>
                <Select name="kind" defaultValue={p.kind ?? ""}><option value="">—</option>{PROJECT_KINDS.map((k) => <option key={k} value={k}>{t(`projects.kind.${k}` as never)}</option>)}</Select>
              </Field>
              <Field label={t("projects.head")} hint={t("projects.head_hint")}>
                <Select name="headUserId" defaultValue={p.headUserId ?? ""}><option value="">—</option>{heads.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</Select>
              </Field>
              <Field label={t("projects.manager")}><Input name="managerName" defaultValue={p.managerName ?? ""} /></Field>
              <Field label={t("projects.region")}>
                <Select name="regionId" defaultValue={p.regionId ?? ""}><option value="">—</option>{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select>
              </Field>
            </div>
            <Field label={t("projects.site_address")}><Input name="siteAddress" defaultValue={p.siteAddress ?? ""} /></Field>
            {editable && <Button variant="primary" className="self-start">{t("common.save")}</Button>}
          </fieldset>
        </form>
      </Card>
      <p className="m-0 text-xs text-muted">{t("projects.copy_note")}</p>
    </Shell>
  );
}
