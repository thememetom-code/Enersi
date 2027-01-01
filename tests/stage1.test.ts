import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cashAccounts, cashEntryTypes, costCentres, projects, roles } from "@/db/schema";
import { createItem, getItem, updateItem } from "@/domain/catalog";
import { UserError } from "@/domain/errors";
import { createCostCentre, createEntryType, listCostCentres, listSharedAccounts, setAccountCompanies, setCostCentreArchived, updateEntryType } from "@/domain/lists";
import { PROJECT_LIST, countProjectsWithoutHead, getProject, listProjects, updateProject } from "@/domain/projects";
import { readList } from "@/lib/list";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();

describe("stage 1 lists", () => {
  it("seeds the plan's roles, cost centres and cash entry types", async () => {
    const codes = (await db.select({ code: roles.code }).from(roles)).map((r) => r.code);
    expect(codes).toEqual(expect.arrayContaining(["brigade_leader", "director", "staff"]));
    const cc = await db.select().from(costCentres).where(eq(costCentres.companyId, await companyId(db, "metal-flow")));
    expect(cc.map((x) => x.kind).sort()).toEqual(["management", "office", "transport", "workshop"]);
    const types = await db.select().from(cashEntryTypes);
    expect(types.filter((x) => x.direction === "expense").length).toBe(13);
    expect(types.find((x) => x.code === "other_expense")!.needsComment).toBe(true);
    expect(types.find((x) => x.code === "rent")!.places).toEqual(["overhead"]);
  });

  it("adds and archives a cost centre; codes are unique per company and nothing is deleted", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const enersi = await companyId(db, "enersi");
    await createCostCentre(db, owner.id, { companyId: enersi, code: "warehouse-x", name: "Омбор харажати", kind: "other" });
    await expect(createCostCentre(db, owner.id, { companyId: enersi, code: "warehouse-x", name: "Яна", kind: "other" })).rejects.toThrow();
    await expect(createCostCentre(db, owner.id, { companyId: enersi, code: "Bad Code!", name: "Ёмон", kind: "other" })).rejects.toBeInstanceOf(UserError);
    const x = (await listCostCentres(db)).find((c) => c.code === "warehouse-x")!;
    await setCostCentreArchived(db, owner.id, x.id, true);
    expect((await listCostCentres(db)).find((c) => c.id === x.id)!.archivedAt).not.toBeNull();
    await expect(db.delete(costCentres).where(eq(costCentres.id, x.id))).rejects.toThrow();
  });

  it("needs at least one place for a cash entry type", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    await expect(createEntryType(db, owner.id, { code: "nowhere", name: "Ҳеч қаер", direction: "expense", places: [], needsComment: false })).rejects.toBeInstanceOf(UserError);
    await createEntryType(db, owner.id, { code: "security", name: "Қўриқлаш", direction: "expense", places: ["workshop", "overhead"], needsComment: false });
    const [row] = await db.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "security"));
    await updateEntryType(db, owner.id, row!.id, { name: "Қўриқлаш хизмати", places: ["overhead", "bogus"], needsComment: true });
    const [after] = await db.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "security"));
    expect(after).toMatchObject({ name: "Қўриқлаш хизмати", places: ["overhead"], needsComment: true, direction: "expense" });
  });

  it("lets a shared kassa name the companies that use it", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const [acc] = await db.insert(cashAccounts).values({ name: "Асосий касса тест", ownership: "shared", kind: "cash" }).returning();
    const [enersi, mf] = [await companyId(db, "enersi"), await companyId(db, "metal-flow")];
    await expect(setAccountCompanies(db, owner.id, acc!.id, [enersi])).rejects.toBeInstanceOf(UserError);
    await setAccountCompanies(db, owner.id, acc!.id, [enersi, mf]);
    expect((await listSharedAccounts(db)).find((a) => a.id === acc!.id)!.companyIds.sort()).toEqual([enersi, mf].sort());
    await setAccountCompanies(db, owner.id, acc!.id, []);
    await setAccountCompanies(db, owner.id, acc!.id, [mf, enersi]);
    expect((await listSharedAccounts(db)).find((a) => a.id === acc!.id)!.companyIds.length).toBe(2);
  });
});

describe("projects", () => {
  it("sets kind, head and address, and counts active projects with no head", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const enersi = await companyId(db, "enersi");
    const [p] = await db.insert(projects).values({ companyId: enersi, name: "Зомин Сифат тест", legacyStatus: "active" }).returning();
    await db.insert(projects).values({ companyId: enersi, name: "Ёпилган тест", legacyStatus: "closed" });
    const before = await countProjectsWithoutHead(db, [enersi]);
    await updateProject(db, owner.id, p!.id, { kind: "installation", headUserId: owner.id, siteAddress: " Зомин ", managerName: "" });
    expect(await getProject(db, p!.id)).toMatchObject({ kind: "installation", headUserId: owner.id, siteAddress: "Зомин", managerName: null });
    expect(await countProjectsWithoutHead(db, [enersi])).toBe(before - 1);
    await expect(updateProject(db, owner.id, p!.id, { kind: "shop" })).rejects.toBeInstanceOf(UserError);
    const res = await listProjects(db, [enersi], readList({ q: "Зомин Сифат тест" }, PROJECT_LIST));
    expect(res.rows[0]).toMatchObject({ headName: owner.fullName, active: true });
    expect((await listProjects(db, [], readList({}, PROJECT_LIST))).rows).toEqual([]);
    await expect(db.execute(sql`update core.projects set kind = 'shop' where id = ${p!.id}`)).rejects.toThrow();
  });
});

describe("IKPU on catalog items", () => {
  it("takes 17 digits, ignores spaces and refuses anything else", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const id = await createItem(db, owner.id, { name: "ИКПУ товар", baseUnit: "kg", ikpu: "12345 67890 1234567" });
    expect((await getItem(db, id))!.item.ikpu).toBe("12345678901234567");
    await expect(updateItem(db, owner.id, id, { name: "ИКПУ товар", ikpu: "123" })).rejects.toBeInstanceOf(UserError);
    await updateItem(db, owner.id, id, { name: "ИКПУ товар", ikpu: "" });
    expect((await getItem(db, id))!.item.ikpu).toBeNull();
  });
});
