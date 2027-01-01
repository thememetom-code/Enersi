import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { GAP_LIST, filterGaps, gaps } from "@/domain/reconciliation";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** The gap list between management and official records, as filtered on screen. */
export async function GET(req: Request) {
  const c = await exportUser("reconciliation");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, GAP_LIST);
  const rows = filterGaps(await gaps(getDb(), visibleCompanyIds(c.access, "reconciliation")), ls);
  return exportResponse(c.user.id, {
    page: "reconciliation", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "reconciliation", sheet: t("rec.gaps"), rows,
    columns: [
      { heading: t("common.date"), value: (g) => g.date, kind: "date", width: 12 },
      { heading: t("common.company"), value: (g) => g.companyName, width: 16 },
      { heading: t("rec.gap"), value: (g) => t(`rec.g.${g.gap}` as never), width: 22 },
      { heading: t("rec.source"), value: (g) => t(`rec.src.${g.source}` as never), width: 16 },
      { heading: t("cash.entry_kind"), value: (g) => (g.source === "cash" ? t(`cash.k.${g.kind}` as never) : g.source === "bank" ? t(`rec.${g.kind}` as never) : null), width: 20 },
      { heading: t("cash.account"), value: (g) => g.accountName, width: 20 },
      { heading: t("cash.project"), value: (g) => g.projectName, width: 24 },
      { heading: t("cash.comment"), value: (g) => g.partnerOrNote, width: 36 },
      { heading: t("cash.amount"), value: (g) => g.amount, kind: "money", width: 16 },
      { heading: t("rec.posted"), value: (g) => g.posted, kind: "money", width: 16 },
      { heading: t("cash.difference"), value: (g) => g.difference, kind: "money", width: 16 },
      { heading: t("rec.age"), value: (g) => g.ageDays, kind: "number", width: 10 },
      { heading: t("rec.due"), value: (g) => g.dueDate, kind: "date", width: 12 },
      { heading: t("rec.overdue_col"), value: (g) => (g.overdue ? t("common.yes") : null), width: 14 },
      { heading: t("rec.responsible"), value: (g) => g.responsibleName, width: 20 },
    ],
  });
}
