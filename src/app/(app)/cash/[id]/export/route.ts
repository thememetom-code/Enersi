import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { LEDGER_LIST, filteredLedger, getAccount } from "@/domain/cash";
import { formatDateTime } from "@/lib/format";
import { isUuid, readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** One account's ledger as filtered on screen, with the account's balance after each entry. Logged like every export. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { id } = await params;
  const db = getDb();
  const account = isUuid(id) ? await getAccount(db, id) : null;
  const visible = visibleCompanyIds(c.access, "cash");
  // The same rule as the page: an account of a company this person sees in cash.
  if (!account || !(account.companyIds.some((x) => visible.includes(x)) || account.companyIds.length === 0)) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp, LEDGER_LIST);
  const book = await filteredLedger(db, id, ls);
  const neg = (v: string) => v.startsWith("-");
  return exportResponse(c.user.id, {
    page: "cash", filters: { account: id, q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f, from: book.from, to: book.to }, format: sp.format ?? null,
    fileName: `cash-${book.from}-${book.to}`, dated: false, sheet: account.name, rows: book.rows,
    columns: [
      { heading: t("common.date"), value: (e) => e.entryDate, kind: "date", width: 12 },
      { heading: t("common.company"), value: (e) => e.companyName, width: 16 },
      { heading: t("cash.entry_kind"), value: (e) => t(`cash.k.${e.kind}` as never) + (e.reversalOfId ? ` (${t("cash.reversal")})` : ""), width: 20 },
      { heading: t("cash.partner"), value: (e) => e.partnerName, width: 28 },
      { heading: t("cash.entry_type"), value: (e) => e.typeName, width: 22 },
      { heading: t("cash.project"), value: (e) => e.projectName, width: 24 },
      { heading: t("cash.cost_centre"), value: (e) => e.costCentreName, width: 20 },
      { heading: t("cash.to_account"), value: (e) => e.counterName, width: 20 },
      { heading: t("cash.payee"), value: (e) => e.payee, width: 20 },
      { heading: t("cash.comment"), value: (e) => e.comment, width: 30 },
      { heading: t("cash.in"), value: (e) => (neg(e.signedAmount) ? null : e.amount), kind: "money", width: 16 },
      { heading: t("cash.out"), value: (e) => (neg(e.signedAmount) ? e.amount : null), kind: "money", width: 16 },
      { heading: t("cash.balance"), value: (e) => e.balanceAfter, kind: "money", width: 16 },
      { heading: t("common.status"), value: (e) => t(`cash.s.${e.status}` as never), width: 14 },
      { heading: t("cash.official"), value: (e) => (e.status === "draft" ? null : t(`rec.o.${e.officialStatus}` as never)), width: 20 },
      { heading: t("cash.cancel_reason"), value: (e) => e.cancelReason, width: 24 },
      { heading: t("cash.by"), value: (e) => e.creatorName, width: 20 },
      { heading: t("list.created"), value: (e) => formatDateTime(e.createdAt), width: 18 },
    ],
  });
}
