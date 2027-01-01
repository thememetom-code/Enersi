import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { BALANCE_LIST, filterBalances, listBalances } from "@/domain/balances";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** Project, workshop and shared balances as filtered on screen. */
export async function GET(req: Request) {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, BALANCE_LIST);
  const rows = filterBalances(await listBalances(getDb(), visibleCompanyIds(c.access, "cash")), ls);
  return exportResponse(c.user.id, {
    page: "cash-balances", filters: { q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "balances", sheet: t("cash.balances"), rows,
    columns: [
      { heading: t("common.name"), value: (b) => b.name, width: 36 },
      { heading: t("lists.kind"), value: (b) => t(`cash.holder.${b.kind}` as never), width: 14 },
      { heading: t("common.company"), value: (b) => b.companyName, width: 16 },
      { heading: t("cash.opening_col"), value: (b) => b.opening, kind: "money", width: 16 },
      { heading: t("cash.received"), value: (b) => b.received, kind: "money", width: 16 },
      { heading: t("cash.paid"), value: (b) => b.paid, kind: "money", width: 16 },
      { heading: t("cash.loans_col"), value: (b) => b.loans, kind: "money", width: 16 },
      { heading: t("cash.balance"), value: (b) => b.balance, kind: "money", width: 16 },
    ],
  });
}
