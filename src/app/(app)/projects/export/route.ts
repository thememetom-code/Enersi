import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { PROJECT_LIST, listProjects } from "@/domain/projects";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** Projects as filtered on screen, only in the companies this person sees. The headings are the ones the import reads back. */
export async function GET(req: Request) {
  const c = await exportUser("projects");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, PROJECT_LIST);
  const { rows } = await listProjects(getDb(), visibleCompanyIds(c.access, "projects"), ls, { all: true });
  return exportResponse(c.user.id, {
    page: "projects", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "projects", sheet: t("projects.title"), rows,
    columns: [
      { heading: "Номи", value: (p) => p.name, width: 40 },
      { heading: "Компания", value: (p) => p.companyName, width: 16 },
      { heading: "Тури", value: (p) => (p.kind ? t(`projects.kind.${p.kind}` as never) : null), width: 16 },
      { heading: "Лойиҳа раҳбари", value: (p) => p.headName, width: 24 },
      { heading: "Масъул менежер", value: (p) => p.managerName, width: 22 },
      { heading: "Вилоят", value: (p) => p.regionName, width: 20 },
      { heading: "Объект манзили", value: (p) => p.siteAddress, width: 32 },
      { heading: t("common.status"), value: (p) => p.legacyStatus, width: 16 },
      { heading: t("common.archived"), value: (p) => (p.archivedAt ? t("common.yes") : null), width: 10 },
    ],
  });
}
