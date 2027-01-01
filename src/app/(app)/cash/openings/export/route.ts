import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { openingsView } from "@/domain/balances";
import { exportUser, notAllowed, sheet, workbookResponse } from "@/server/export";

/** Opening balances: accounts, projects and workshops, and the per-company summary; one Excel file, a sheet each. */
export async function GET() {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { t } = c;
  const { rows, openings, summary } = await openingsView(getDb(), visibleCompanyIds(c.access, "cash"));
  return workbookResponse(c.user.id, {
    page: "cash-openings", fileName: "openings",
    sheets: [
      sheet(t("opening.accounts"), [
        { heading: t("common.name"), value: (r) => r.a.name, width: 28 },
        { heading: t("common.company"), value: (r) => r.companyName, width: 16 },
        { heading: t("opening.old_app"), value: (r) => r.old, kind: "money", width: 18 },
        { heading: t("cash.amount"), value: (r) => r.entered?.amount ?? null, kind: "money", width: 18 },
        { heading: t("common.date"), value: (r) => r.entered?.entryDate ?? null, kind: "date", width: 12 },
      ], rows),
      sheet(t("opening.holders"), [
        { heading: t("common.name"), value: (h) => h.name, width: 32 },
        { heading: t("common.company"), value: (h) => h.companyName, width: 16 },
        { heading: t("opening.signed_amount"), value: (h) => h.signed, kind: "money", width: 18 },
        { heading: t("common.date"), value: (h) => h.loanDate, kind: "date", width: 12 },
        { heading: t("common.status"), value: (h) => t(`cash.s.${h.status}` as never), width: 14 },
      ], openings.holders),
      sheet(t("opening.summary"), [
        { heading: t("common.company"), value: (s) => s.name, width: 18 },
        { heading: t("opening.accounts_total"), value: (s) => s.inAccounts, kind: "money", width: 20 },
        { heading: t("opening.holders_total"), value: (s) => s.toHolders, kind: "money", width: 20 },
        { heading: t("opening.shared_left"), value: (s) => s.left, kind: "money", width: 20 },
      ], summary),
    ],
  });
}
