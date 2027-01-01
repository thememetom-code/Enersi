import { getDb } from "@/db/client";
import { visibleCompanyIds } from "@/domain/access/access";
import { BANK_LINE_LIST, listLines } from "@/domain/bank/statements";
import { listAccounts } from "@/domain/cash";
import { formatDateTime } from "@/lib/format";
import { readList } from "@/lib/list";
import { exportResponse, exportUser, notAllowed } from "@/server/export";

/** A bank or card account's statement lines as filtered on screen, with what each was matched to. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await exportUser("cash");
  if (!c) return notAllowed();
  const { id } = await params;
  const db = getDb();
  // The same rule as the page: a bank or card account of a company this person sees in cash.
  const me = (await listAccounts(db, visibleCompanyIds(c.access, "cash"))).find((a) => a.id === id);
  if (!me || (me.kind !== "bank" && me.kind !== "card")) return notAllowed();
  const { t } = c;
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const ls = readList(sp.show === "all" && !sp.status ? { ...sp, status: "all" } : sp, BANK_LINE_LIST);
  const rows = await listLines(db, id, ls, { all: true });
  return exportResponse(c.user.id, {
    page: "cash-bank", filters: { account: id, q: ls.q, sort: ls.sort, dir: ls.dir, ...ls.f }, format: sp.format ?? null,
    fileName: "bank-lines", sheet: me.name, rows,
    columns: [
      { heading: t("common.date"), value: (l) => l.lineDate, kind: "date", width: 12 },
      { heading: "№", value: (l) => l.docNumber, width: 10 },
      { heading: t("bank.counterparty"), value: (l) => l.partnerName ?? l.counterpartyName, width: 30 },
      { heading: t("common.tax_id"), value: (l) => l.counterpartyTaxId, width: 14 },
      { heading: t("bank.purpose"), value: (l) => l.purpose, width: 44 },
      { heading: t("cash.in"), value: (l) => (l.direction === "in" ? l.amount : null), kind: "money", width: 16 },
      { heading: t("cash.out"), value: (l) => (l.direction === "out" ? l.amount : null), kind: "money", width: 16 },
      { heading: t("common.status"), value: (l) => t(`bank.st.${l.status}` as never), width: 14 },
      { heading: t("bank.entry"), value: (l) => (l.entry ? `${t(`cash.k.${l.entry.kind}` as never)} · ${l.entry.entryDate} · ${t(`cash.s.${l.entry.status}` as never)}` : null), width: 30 },
      { heading: t("cash.cancel_reason"), value: (l) => l.ignoreReason, width: 24 },
      { heading: t("list.created"), value: (l) => formatDateTime(l.createdAt), width: 18 },
    ],
  });
}
