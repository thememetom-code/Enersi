import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { today } from "@/domain/cash";
import { monthBounds, monthStatement, shareDebts } from "@/domain/intercompany";
import { exportUser, notAllowed, sheet, workbookResponse } from "@/server/export";

/**
 * The month's statement between companies, as on the page: one row per pair of companies, then every record.
 * Amounts are from the debtor's side, like the page: positive means the debtor owes more.
 */
export async function GET(req: Request) {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { t } = c;
  const sp = new URL(req.url).searchParams;
  const now = today();
  const month = /^\d{4}-\d{2}$/.test(sp.get("month") ?? "") && sp.get("month")! <= now.slice(0, 7) ? sp.get("month")! : now.slice(0, 7);
  const { last } = monthBounds(month);
  const end = last < now ? last : now;
  const db = getDb();
  const [pairs, shares] = await Promise.all([monthStatement(db, visibleCompanyIds(c.access, "cash"), month), shareDebts(db, end)]);
  const flip = (v: string) => (v === "0.00" ? v : v.startsWith("-") ? v.slice(1) : `-${v}`);
  const pairOwed = (p: { a: string; debtorId: string }, aToB: string) => (p.a === p.debtorId ? aToB : flip(aToB));
  const records = pairs.flatMap((p) => [
    ...p.items.map((i) => ({
      date: i.date, debtor: p.debtorName, creditor: p.creditorName, source: t(`ic.src.${i.source}` as never),
      what: [i.accountName && i.counterAccountName ? `${i.accountName} → ${i.counterAccountName}` : i.accountName, i.place, i.about].filter(Boolean).join(" · ") || null,
      amount: p.debtorId === i.debtorId ? i.amount : flip(i.amount),
    })),
    ...shares.filter((s) => s.debtorId === p.debtorId && s.creditorId === p.creditorId).map((s) => ({
      date: end, debtor: p.debtorName, creditor: p.creditorName, source: t("ic.src.share"), what: s.accountName, amount: s.amount,
    })),
  ]);
  return workbookResponse(c.user.id, {
    page: "cash-intercompany", fileName: `intercompany-${month}`, dated: false, filters: { month },
    sheets: [
      sheet(t("ic.title"), [
        { heading: t("ic.debtor"), value: (p) => p.debtorName, width: 18 },
        { heading: t("ic.creditor"), value: (p) => p.creditorName, width: 18 },
        { heading: t("ic.opening"), value: (p) => pairOwed(p, p.opening), kind: "money", width: 18 },
        { heading: end === last ? t("ic.closing") : t("ic.closing_today"), value: (p) => p.toSettle, kind: "money", width: 18 },
        ...(["paid_for", "transfer", "loan", "repayment", "share"] as const).map((k) => ({
          heading: t(`ic.src.${k}` as never), value: (p: (typeof pairs)[number]) => pairOwed(p, p.bySource[k] ?? "0.00"), kind: "money" as const, width: 16,
        })),
      ], pairs),
      sheet(t("ic.records"), [
        { heading: t("common.date"), value: (r) => r.date, kind: "date", width: 12 },
        { heading: t("ic.debtor"), value: (r) => r.debtor, width: 18 },
        { heading: t("ic.creditor"), value: (r) => r.creditor, width: 18 },
        { heading: t("cash.entry_kind"), value: (r) => r.source, width: 20 },
        { heading: t("cash.comment"), value: (r) => r.what, width: 40 },
        { heading: t("cash.amount"), value: (r) => r.amount, kind: "money", width: 18 },
      ], records),
    ],
  });
}
