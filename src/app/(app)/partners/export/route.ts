import { getDb } from "@/db/client";
import { PARTNER_LIST, listPartners } from "@/domain/partners";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** The partner list as filtered on screen, as .xlsx or .csv. The headings are the ones the import reads back. */
export async function GET(req: Request) {
  const c = await exportUser("partners");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, PARTNER_LIST);
  const { rows } = await listPartners(getDb(), ls, { all: true });
  const yes = (b: boolean) => (b ? t("common.yes") : t("common.no"));
  return exportResponse(c.user.id, {
    page: "partners", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "partners", sheet: t("partners.title"), rows,
    columns: [
      { heading: "Номи", value: (p) => p.name, width: 40 },
      { heading: "СТИР", value: (p) => p.taxId, width: 16 },
      { heading: "Мижоз", value: (p) => yes(p.isCustomer), width: 10 },
      { heading: "Таъминотчи", value: (p) => yes(p.isSupplier), width: 12 },
      { heading: "Телефон", value: (p) => p.phone, width: 18 },
      { heading: "Манзил", value: (p) => p.address, width: 36 },
      { heading: "Изоҳ", value: (p) => p.note, width: 30 },
      { heading: t("common.status"), value: (p) => (p.archivedAt ? t("common.archived") : t("common.active")), width: 12 },
      { heading: t("list.created"), value: (p) => p.createdAt.toISOString().slice(0, 10), kind: "date", width: 14 },
    ],
  });
}
