import { getDb } from "@/db/client";
import { listCompanies } from "@/domain/companies";
import { listCostCentres, listEntryTypes, listSharedAccounts } from "@/domain/lists";
import { exportUser, notAllowed, sheet, workbookResponse } from "@/server/export";

/** Cost centres, expense and income types, and shared kassas: one Excel file, a sheet each. */
export async function GET() {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { t } = c;
  const db = getDb();
  const [centres, types, accounts, comps] = await Promise.all([listCostCentres(db), listEntryTypes(db), listSharedAccounts(db), listCompanies(db)]);
  const compName = new Map(comps.map((x) => [x.id, x.shortName ?? x.name]));
  const status = (x: { archivedAt: Date | null }) => (x.archivedAt ? t("common.archived") : t("common.active"));
  return workbookResponse(c.user.id, {
    page: "lists", fileName: "destinations-and-types",
    sheets: [
      sheet(t("lists.cost_centres"), [
        { heading: t("common.name"), value: (x) => x.name, width: 30 },
        { heading: t("lists.code"), value: (x) => x.code, width: 16 },
        { heading: t("projects.company"), value: (x) => x.companyName, width: 18 },
        { heading: t("lists.kind"), value: (x) => t(`lists.cc.${x.kind}` as never), width: 16 },
        { heading: t("common.status"), value: status, width: 12 },
      ], centres),
      sheet(t("lists.entry_types"), [
        { heading: t("common.name"), value: (x) => x.name, width: 30 },
        { heading: t("lists.code"), value: (x) => x.code, width: 18 },
        { heading: t("lists.direction"), value: (x) => t(`lists.dir.${x.direction}` as never), width: 12 },
        { heading: t("lists.places"), value: (x) => x.places.map((p) => t(`lists.place.${p}` as never)).join(", "), width: 36 },
        { heading: t("lists.needs_comment"), value: (x) => (x.needsComment ? t("common.yes") : t("common.no")), width: 14 },
        { heading: t("common.status"), value: status, width: 12 },
      ], types),
      sheet(t("lists.shared_kassas"), [
        { heading: t("common.name"), value: (x) => x.name, width: 30 },
        { heading: t("lists.shared_by"), value: (x) => x.companyIds.map((id) => compName.get(id) ?? id).join(", "), width: 40 },
      ], accounts),
    ],
  });
}
