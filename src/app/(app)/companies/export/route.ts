import { getDb } from "@/db/client";
import { can } from "@/domain/access/access";
import { listCompanies, listInvestors } from "@/domain/companies";
import { exportUser, notAllowed, sheet, workbookResponse } from "@/server/export";

/** Companies with their current legal details and bank accounts, and investors' shares: one Excel file, a sheet each. */
export async function GET() {
  const c = await exportUser("companies");
  if (!c) return notAllowed();
  const { t } = c;
  const db = getDb();
  // The same companies the page shows.
  const visible = new Set(c.access.companies.filter((x) => x.rights.get("companies")?.view).map((x) => x.companyId));
  const editable = can(c.access, "companies", "create");
  const companies = (await listCompanies(db)).filter((x) => visible.has(x.id) || editable);
  const investors = await listInvestors(db);
  const shares = investors.flatMap((i) => i.shares.map((s) => ({ i, s })));
  const banks = companies.flatMap((co) => co.banks.map((b) => ({ co, b })));
  return workbookResponse(c.user.id, {
    page: "companies", fileName: "companies",
    sheets: [
      sheet(t("companies.list"), [
        { heading: t("common.name"), value: (x) => x.name, width: 36 },
        { heading: t("companies.short_name"), value: (x) => x.shortName, width: 18 },
        { heading: t("companies.code"), value: (x) => x.code, width: 14 },
        { heading: t("companies.kind"), value: (x) => t(x.kind === "owner" ? "companies.kind_owner" : "companies.kind_company"), width: 14 },
        { heading: t("companies.legal_form"), value: (x) => x.details?.legalForm, width: 12 },
        { heading: t("common.tax_id"), value: (x) => x.details?.taxId, width: 14 },
        { heading: t("common.address"), value: (x) => x.details?.address, width: 36 },
        { heading: t("common.status"), value: (x) => (x.archivedAt ? t("common.archived") : t("common.active")), width: 12 },
      ], companies),
      sheet(t("companies.banks"), [
        { heading: t("projects.company"), value: (x) => x.co.shortName ?? x.co.name, width: 20 },
        { heading: t("companies.bank_name"), value: (x) => x.b.bankName, width: 32 },
        { heading: t("companies.bank_code"), value: (x) => x.b.bankCode, width: 12 },
        { heading: t("companies.account_number"), value: (x) => x.b.accountNumber, width: 26 },
        { heading: t("common.from"), value: (x) => x.b.validFrom, kind: "date", width: 12 },
      ], banks),
      sheet(t("investors.title"), [
        { heading: t("users.full_name"), value: (x) => x.i.fullName, width: 28 },
        { heading: t("projects.company"), value: (x) => x.s.companyName, width: 20 },
        { heading: t("investors.share"), value: (x) => Number(x.s.sharePercent), kind: "number", width: 10 },
        { heading: t("common.from"), value: (x) => x.s.validFrom, kind: "date", width: 12 },
        { heading: t("common.to"), value: (x) => x.s.validTo, kind: "date", width: 12 },
        { heading: t("common.phone"), value: (x) => x.i.phone, width: 16 },
      ], shares),
    ],
  });
}
