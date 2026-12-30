import { renameCompany } from "@/domain/companies";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeLog, companies, companyDetails, partners } from "@/db/schema";
import { createCompany, getCompany, listInvestors, setCompanyDetails, createInvestor, setInvestorShare } from "@/domain/companies";
import { createPartner, decideDuplicate, listDuplicates } from "@/domain/partners";
import { addConversion, createItem, getItem } from "@/domain/catalog";
import { createUser, setUserRoles } from "@/domain/users";
import { queryHistory } from "@/domain/history";
import { loadAccess } from "@/domain/access/access";
import { UserError } from "@/domain/errors";
import { testDb } from "./db";
import { companyId, makeUser, roleId } from "./helpers";

const db = testDb();

describe("companies", () => {
  it("adds a company and keeps past legal details when they change", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const id = await createCompany(db, owner.id, { name: "Янги Компания", code: "yangi-test", kind: "company" });
    await setCompanyDetails(db, owner.id, id, { legalForm: "МЧЖ", taxId: "301234567", address: "Тошкент", validFrom: "2026-01-01" });
    await setCompanyDetails(db, owner.id, id, { legalForm: "МЧЖ", taxId: "301234567", address: "Чирчиқ", validFrom: "2026-12-01" });
    await expect(setCompanyDetails(db, owner.id, id, { validFrom: "2026-06-01" })).rejects.toBeInstanceOf(UserError);
    const c = await getCompany(db, id);
    expect(c!.details.map((d) => [d.address, d.validFrom, d.validTo])).toEqual([["Тошкент", "2026-01-01", "2026-12-01"], ["Чирчиқ", "2026-12-01", null]]);
    const logged = await db.select().from(changeLog).where(and(eq(changeLog.tableName, "company_details"), eq(changeLog.actorUserId, owner.id)));
    expect(logged.length).toBe(3);
    const [cur] = await db.select().from(companyDetails).where(and(eq(companyDetails.companyId, id)));
    expect(cur).toBeTruthy();
  });

  it("changes an investor's share from a date, keeping the old one", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const id = await createCompany(db, owner.id, { name: "Улуш Тест", code: "share-test", kind: "company" });
    const inv = await createInvestor(db, owner.id, { fullName: "Ali Valiyev" });
    await setInvestorShare(db, owner.id, { investorId: inv, companyId: id, percent: "30", validFrom: "2026-01-01" });
    await setInvestorShare(db, owner.id, { investorId: inv, companyId: id, percent: "25,5", validFrom: "2026-07-01" });
    const mine = (await listInvestors(db)).find((i) => i.id === inv)!;
    expect(mine.shares.map((s) => [s.sharePercent, s.validFrom, s.validTo])).toEqual([["30.0000", "2026-01-01", "2026-07-01"], ["25.5000", "2026-07-01", null]]);
  });
});

describe("partners", () => {
  it("lists likely duplicates and merges only when a person says so", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const a = await createPartner(db, owner.id, { name: "«Дублет Тест» МЧЖ", isCustomer: true, isSupplier: false });
    const b = await createPartner(db, owner.id, { name: '"Dublet Test" MCHJ', isCustomer: false, isSupplier: true });
    const pair = (await listDuplicates(db)).find((d) => [d.a.id, d.b.id].sort().join() === [a, b].sort().join());
    expect(pair?.reason).toBe("same_name");
    const [stillThere] = await db.select().from(partners).where(eq(partners.id, b));
    expect(stillThere!.archivedAt).toBeNull();
    await decideDuplicate(db, owner.id, pair!.id, { status: "merged", keepId: a });
    const [merged] = await db.select().from(partners).where(eq(partners.id, b));
    expect(merged!.mergedIntoId).toBe(a);
    expect(merged!.archivedAt).not.toBeNull();
  });
});

describe("catalog", () => {
  it("adds fixed conversions to the base unit", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const id = await createItem(db, owner.id, { name: "Кабел ВВГ 3x2.5", baseUnit: "m" });
    await addConversion(db, owner.id, id, "roll", "100");
    await expect(addConversion(db, owner.id, id, "km", "-1")).rejects.toBeInstanceOf(UserError);
    const item = await getItem(db, id);
    expect(item!.conversions.map((c) => [c.unit, c.factor])).toEqual([["m", "1.00000000"], ["roll", "100.00000000"]]);
  });
});

describe("users", () => {
  it("creates a login with roles per company and changes them later", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }], "Эгаси");
    const metal = await companyId(db, "metal-flow");
    const enersi = await companyId(db, "enersi");
    const id = await createUser(db, owner.id, { fullName: "Дилноза Каримова", phone: "90 555 11 22", password: "temporary-pass", grants: [{ companyId: metal, roleId: await roleId(db, "cashier") }] });
    await expect(createUser(db, owner.id, { fullName: "Бошқа", phone: "+998905551122", password: "temporary-pass", grants: [] })).rejects.toMatchObject({ key: "error.login_taken" });
    await setUserRoles(db, owner.id, id, [{ companyId: enersi, roleId: await roleId(db, "cashier") }]);
    const a = await loadAccess(db, id);
    expect(a.companies.map((c) => c.companyName)).toEqual(["Enersi"]);
    const h = await queryHistory(db, { table: "user_company_roles", actor: "Эгаси" });
    expect(h.rows.map((r) => r.action)).toEqual(expect.arrayContaining(["create", "archive"]));
  });

  it("does not let the owner remove their own owner role", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    await expect(setUserRoles(db, owner.id, owner.id, [])).rejects.toMatchObject({ key: "error.own_owner_role" });
  });
});

describe("company short name", () => {
  it("is saved next to the full name and shown in people's company lists", async () => {
    const owner = await makeUser(db, [{ company: "metal-flow", role: "owner" }]);
    const id = await companyId(db, "metal-flow");
    const [before] = await db.select().from(companies).where(eq(companies.id, id));
    await renameCompany(db, owner.id, id, "Metal Flow MCHJ", " MF ");
    const [co] = await db.select().from(companies).where(eq(companies.id, id));
    expect(co).toMatchObject({ name: "Metal Flow MCHJ", shortName: "MF" });
    expect((await loadAccess(db, owner.id)).companies.find((c) => c.companyId === id)?.companyName).toBe("MF");
    await renameCompany(db, owner.id, id, before!.name, "");
    const [back] = await db.select().from(companies).where(eq(companies.id, id));
    expect(back!.shortName).toBeNull();
  });
});
