import { Shell } from "@/components/shell";
import { ImportUpload } from "@/components/import-view";
import { Flash, LinkButton, PageHeader } from "@/components/ui";
import { getDb } from "@/db/client";
import { listBatches } from "@/domain/imports/batch";
import { requirePage } from "@/server/auth";
import { flashFrom } from "@/server/forms";
import { IMPORTS } from "@/server/imports";

export default async function ProjectsImportPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const c = await requirePage("projects", "create");
  const { t } = c;
  const sp = await searchParams;
  const io = IMPORTS.projects;
  const recent = await listBatches(getDb(), "projects", c.user.id);
  return (
    <Shell c={c} active="/projects">
      <PageHeader title={t(io.title as never)} actions={<LinkButton href="/projects">{t("common.back")}</LinkButton>} />
      <Flash {...flashFrom(t as never, sp)} />
      <ImportUpload t={t} kind="projects" base="/projects" rules={io.rules} fields={io.spec.fields} recent={recent} />
    </Shell>
  );
}
