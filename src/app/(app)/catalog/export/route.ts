import { getDb } from "@/db/client";
import { ITEM_LIST, listItems } from "@/domain/catalog";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** The catalog as filtered on screen, as .xlsx or .csv. The headings are the ones the import reads back. */
export async function GET(req: Request) {
  const c = await exportUser("catalog");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, ITEM_LIST);
  const { rows } = await listItems(getDb(), ls, { all: true });
  return exportResponse(c.user.id, {
    page: "catalog", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "catalog", sheet: t("catalog.title"), rows,
    columns: [
      { heading: "Номи", value: (r) => r.item.name, width: 44 },
      { heading: "Код", value: (r) => r.item.sku, width: 16 },
      { heading: "Тоифа", value: (r) => r.categoryName, width: 24 },
      { heading: "Ўлчов бирлиги", value: (r) => r.unitName, width: 14 },
      { heading: "ИКПУ", value: (r) => r.item.ikpu, width: 20 },
      { heading: t("common.status"), value: (r) => (r.item.archivedAt ? t("common.archived") : t("common.active")), width: 12 },
    ],
  });
}
