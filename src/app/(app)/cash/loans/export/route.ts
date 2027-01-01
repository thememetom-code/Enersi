import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { LOAN_LIST, filterLoans, listLoans } from "@/domain/balances";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** Loans between projects, workshops and shared money, as filtered on screen. */
export async function GET(req: Request) {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, LOAN_LIST);
  const rows = filterLoans(await listLoans(getDb(), visibleCompanyIds(c.access, "cash")), ls);
  return exportResponse(c.user.id, {
    page: "cash-loans", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "loans", sheet: t("loan.title"), rows,
    columns: [
      { heading: t("common.date"), value: (l) => l.loanDate, kind: "date", width: 12 },
      { heading: t("loan.lender"), value: (l) => l.lenderName, width: 28 },
      { heading: `${t("loan.lender")}: ${t("common.company")}`, value: (l) => l.lenderCompany, width: 16 },
      { heading: t("loan.borrower"), value: (l) => l.borrowerName, width: 28 },
      { heading: `${t("loan.borrower")}: ${t("common.company")}`, value: (l) => l.borrowerCompany, width: 16 },
      { heading: t("loan.lent"), value: (l) => l.amount, kind: "money", width: 16 },
      { heading: t("loan.repaid"), value: (l) => l.repaid, kind: "money", width: 16 },
      { heading: t("loan.left"), value: (l) => (l.status === "approved" ? l.left : null), kind: "money", width: 16 },
      { heading: t("loan.due"), value: (l) => l.dueDate, kind: "date", width: 12 },
      { heading: t("common.status"), value: (l) => t(`cash.s.${l.status}` as never) + (l.overdue ? ` · ${t("loan.overdue")}` : ""), width: 20 },
      { heading: t("common.note"), value: (l) => [l.reason, l.cancelReason].filter(Boolean).join(" · ") || null, width: 30 },
      { heading: t("cash.by"), value: (l) => l.creatorName, width: 20 },
    ],
  });
}
