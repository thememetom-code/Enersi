import { eq, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { categories, importBatches, items, partners, projects, signInEvents } from "@/db/schema";
import { ITEM_LIST, createCategory, createItem, listItems } from "@/domain/catalog";
import { applyBatch, createBatch, discardBatch, getBatch, readRows, yesNo } from "@/domain/imports/batch";
import { itemImport } from "@/domain/imports/items";
import { projectImport } from "@/domain/imports/projects";
import { historyFilter, queryHistory } from "@/domain/history";
import { PROJECT_LIST, listProjects } from "@/domain/projects";
import { USER_LIST, listPeople } from "@/domain/users";
import { PARTNER_FIELDS, partnerImport } from "@/domain/imports/partners";
import { PARTNER_LIST, createPartner, listPartners } from "@/domain/partners";
import { listHref, readList } from "@/lib/list";
import { type Sheet, csvRows, readSheet, writeCsv, writeWorkbook, writeXlsx } from "@/lib/sheets";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const tag = () => Math.random().toString(36).slice(2, 8);
const tax9 = () => String(300_000_000 + Math.floor(Math.random() * 99_999_999));
const csv = (lines: string[]) => ({ name: "f.csv", bytes: Buffer.from(lines.join("\n"), "utf8") });

describe("list state in the address", () => {
  it("keeps only known sorts and filter values, and a new filter starts at page 1", () => {
    const s = readList({ q: " kabel ", sort: "taxId", dir: "desc", kind: "supplier", status: "nonsense", page: "3" }, PARTNER_LIST);
    expect(s).toEqual({ q: "kabel", sort: "taxId", dir: "desc", page: 3, f: { kind: "supplier" } });
    expect(readList({ sort: "drop table" }, PARTNER_LIST).sort).toBe("name");
    expect(listHref("/partners", s, { page: 4 })).toBe("/partners?q=kabel&sort=taxId&dir=desc&kind=supplier&page=4");
    expect(listHref("/partners", s, { kind: "customer" })).toBe("/partners?q=kabel&sort=taxId&dir=desc&kind=customer");
  });
});

describe("spreadsheets", () => {
  it("writes xlsx and csv that read back the same", async () => {
    const cols = [{ heading: "Номи", value: (r: { n: string; a: number }) => r.n }, { heading: "Сумма", value: (r: { n: string; a: number }) => r.a, kind: "money" as const }];
    const rows = [{ n: "«Кабел; Олами»", a: 1500.5 }, { n: 'a "b"', a: 2 }];
    const x = await readSheet(await writeXlsx("Лист", cols, rows), "a.xlsx");
    expect(x).toEqual([["Номи", "Сумма"], ["«Кабел; Олами»", 1500.5], ['a "b"', 2]]);
    const c = await readSheet(writeCsv(cols, rows), "a.csv");
    expect(c.slice(0, 3)).toEqual([["Номи", "Сумма"], ["«Кабел; Олами»", "1500.5"], ['a "b"', "2"]]);
    expect(csvRows("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
    await expect(readSheet(Buffer.from("x"), "old.xls")).rejects.toMatchObject({ key: "io.old_excel" });
  });

  it("finds the heading row under a title and reads headings in other languages", () => {
    const rows = readRows(PARTNER_FIELDS, [["Рўйхат"], [], ["Наименование", "ИНН", "Поставщик"], ["Ali MCHJ", "301234567", "да"], [], ["Vali", "", ""]]);
    expect(rows).toEqual([{ line: 4, values: { name: "Ali MCHJ", taxId: "301234567", supplier: "да" } }, { line: 6, values: { name: "Vali" } }]);
    expect(() => readRows(PARTNER_FIELDS, [["x", "y"]])).toThrow();
    expect([yesNo("Ҳа"), yesNo("0"), yesNo(undefined), yesNo("maybe")]).toEqual([true, false, undefined, null]);
  });
});

describe("partner list and import", () => {
  it("filters and sorts the list; export mode returns every row", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const k = tag();
    await createPartner(db, u.id, { name: `Filtr ${k} A`, isCustomer: true, isSupplier: false });
    await createPartner(db, u.id, { name: `Filtr ${k} B`, taxId: tax9(), isCustomer: false, isSupplier: true });
    const base = readList({ q: `Filtr ${k}` }, PARTNER_LIST);
    expect((await listPartners(db, base)).rows.map((p) => p.name)).toEqual([`Filtr ${k} A`, `Filtr ${k} B`]);
    expect((await listPartners(db, { ...base, dir: "desc" })).rows[0]!.name).toBe(`Filtr ${k} B`);
    expect((await listPartners(db, { ...base, f: { tax: "without" } })).rows.map((p) => p.name)).toEqual([`Filtr ${k} A`]);
    expect((await listPartners(db, { ...base, f: { kind: "supplier" } })).total).toBe(1);
    expect((await listPartners(db, readList({ q: "%" }, PARTNER_LIST))).rows.every((p) => p.name.includes("%") || p.taxId?.includes("%") || p.phone?.includes("%") || p.address?.includes("%"))).toBe(true);
  });

  it("previews, then creates and updates, never erasing with empty cells", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const k = tag(), t1 = tax9(), t2 = tax9();
    const old = await createPartner(db, u.id, { name: `Eski ${k}`, taxId: t1, isCustomer: true, isSupplier: false, phone: "+998 90 000 00 00" });
    const id = await createBatch(db, u.id, partnerImport, csv([
      "Номи;СТИР;Мижоз;Таъминотчи;Телефон",
      `«Eski ${k}» МЧЖ;${t1};;ҳа;`,         // found by tax number: becomes a supplier too, name and phone kept
      `Yangi ${k};${t2};1;0;+998 91 111 11 11`, // new
      `Yangi ${k} MCHJ;;;;`,                  // same name as the row above
      `X;12345;;;`,                           // bad name and tax number
      `Boshqa ${k};;balki;;`,                 // not yes or no
    ]));
    const b = (await getBatch(db, id, "partners"))!;
    expect(b.rows.map((r) => r.action)).toEqual(["update", "create", "error", "error", "error"]);
    expect(b.rows[0]!.changes).toEqual([{ field: "isSupplier", old: "false", new: "true" }]);
    expect(b.rows[2]!.errors[0]).toEqual({ key: "io.repeated", params: { line: "3" } });
    expect(b.rows[3]!.errors.map((e) => e.key)).toEqual(["io.p.name", "error.partner_tax_id"]);
    expect(b.counts).toEqual({ create: 1, update: 1, unchanged: 0, error: 3 });

    const before = await db.select().from(partners).where(eq(partners.id, old));
    expect(before[0]!.isSupplier).toBe(false); // nothing written before apply
    expect(await applyBatch(db, u.id, partnerImport, id)).toEqual({ created: 1, updated: 1, unchanged: 0, skipped: 3 });
    const [after] = await db.select().from(partners).where(eq(partners.id, old));
    expect([after!.name, after!.isCustomer, after!.isSupplier, after!.phone]).toEqual([`Eski ${k}`, true, true, "+998 90 000 00 00"]);
    const [made] = await db.select().from(partners).where(eq(partners.taxId, t2));
    expect([made!.name, made!.isCustomer, made!.isSupplier]).toEqual([`Yangi ${k}`, true, false]);

    await expect(applyBatch(db, u.id, partnerImport, id)).rejects.toMatchObject({ key: "io.batch_done" });
    await expect(discardBatch(db, u.id, "partners", id)).rejects.toMatchObject({ key: "io.batch_done" });
    // The stored rows cannot be changed afterwards, even directly.
    await expect(db.update(importBatches).set({ status: "preview" }).where(eq(importBatches.id, id))).rejects.toMatchObject({ cause: { message: expect.stringContaining("import batch is fixed") } });

    // Loading the same file again changes nothing.
    const again = await createBatch(db, u.id, partnerImport, csv(["Номи;СТИР;Мижоз;Таъминотчи", `Yangi ${k};${t2};1;0`]));
    expect((await getBatch(db, again, "partners"))!.rows[0]!.action).toBe("unchanged");
    await discardBatch(db, u.id, "partners", again);
  });

  it("asks a person when a name exists with another tax number", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const k = tag();
    await createPartner(db, u.id, { name: `Ikki ${k}`, taxId: tax9(), isCustomer: true, isSupplier: false });
    const id = await createBatch(db, u.id, partnerImport, csv(["Номи;СТИР", `Ikki ${k};${tax9()}`]));
    expect((await getBatch(db, id, "partners"))!.rows[0]!.errors[0]!.key).toBe("io.p.other_tax");
  });
});

describe("catalog list and import", () => {
  it("filters by unit and IKPU, and imports by code or name", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const k = tag();
    await createCategory(db, u.id, `Kat ${k}`);
    const [{ id: cat }] = await db.select({ id: categories.id }).from(categories).where(eq(categories.name, `Kat ${k}`)) as [{ id: string }];
    const a = await createItem(db, u.id, { name: `Tovar ${k} A`, sku: `S-${k}`, baseUnit: "m" });
    await createItem(db, u.id, { name: `Tovar ${k} B`, baseUnit: "pcs", ikpu: "12345678901234567" });
    const base = readList({ q: `Tovar ${k}` }, ITEM_LIST);
    expect((await listItems(db, { ...base, f: { unit: "pcs" } })).rows.map((r) => r.item.name)).toEqual([`Tovar ${k} B`]);
    expect((await listItems(db, { ...base, f: { ikpu: "without" } })).rows.map((r) => r.item.name)).toEqual([`Tovar ${k} A`]);

    const id = await createBatch(db, u.id, itemImport, csv([
      "Номи;Код;Тоифа;Ўлчов бирлиги;ИКПУ",
      `Tovar ${k} A yangi nom;S-${k};Kat ${k};м;`,   // by code: renamed, put in the category
      `Tovar ${k} B;;;кг;`,                          // base unit cannot change
      `Tovar ${k} C;;Yo'q ${k};дона;`,               // no such category
      `Tovar ${k} D;;;;`,                            // a new item needs a unit
      `Tovar ${k} E;E-${k};;дона;1234`,              // bad IKPU
      `Tovar ${k} F;F-${k};Kat ${k};pcs;`,           // new
    ]));
    const b = (await getBatch(db, id, "items"))!;
    expect(b.rows.map((r) => [r.action, r.errors[0]?.key])).toEqual([
      ["update", undefined], ["error", "io.i.unit_fixed"], ["error", "io.i.no_category"], ["error", "io.i.needs_unit"], ["error", "error.ikpu"], ["create", undefined],
    ]);
    expect(b.rows[0]!.changes).toEqual([{ field: "name", old: `Tovar ${k} A`, new: `Tovar ${k} A yangi nom` }, { field: "categoryId", old: null, new: `Kat ${k}` }]);
    expect(await applyBatch(db, u.id, itemImport, id)).toEqual({ created: 1, updated: 1, unchanged: 0, skipped: 4 });
    const [ia] = await db.select().from(items).where(eq(items.id, a));
    expect([ia!.name, ia!.categoryId]).toEqual([`Tovar ${k} A yangi nom`, cat]);
    const [f] = await db.select({ unit: items.baseUnit, cat: categories.name }).from(items).leftJoin(categories, eq(categories.id, items.categoryId)).where(eq(items.sku, `F-${k}`));
    expect(f).toEqual({ unit: "pcs", cat: `Kat ${k}` });
  });
});

describe("project list and import", () => {
  it("filters by head and kind, and fills in project fields only where the person has the right", async () => {
    const enersi = await companyId(db, "enersi"), mf = await companyId(db, "metal-flow");
    const k = tag();
    const me = await makeUser(db, [{ company: "enersi", role: "owner" }], `Rahbar ${k}`);
    const other = await makeUser(db, [{ company: "metal-flow", role: "owner" }], `Boshqa ${k}`);
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.source', 'system', true)`);
      await tx.insert(projects).values([
        { companyId: enersi, name: `Loyiha ${k} A` },
        { companyId: enersi, name: `Loyiha ${k} B`, kind: "production", headUserId: me.id },
        { companyId: mf, name: `Loyiha ${k} C` },
      ]);
    });
    const base = readList({ q: `Loyiha ${k}` }, PROJECT_LIST);
    expect((await listProjects(db, [enersi, mf], { ...base, f: { head: "none" } })).rows.map((p) => p.name)).toEqual([`Loyiha ${k} A`, `Loyiha ${k} C`]);
    expect((await listProjects(db, [enersi, mf], { ...base, f: { kind: "production" } })).rows.map((p) => p.name)).toEqual([`Loyiha ${k} B`]);
    expect((await listProjects(db, [enersi], base)).total).toBe(2);

    const ctx = { companyIds: [enersi] };
    const id = await createBatch(db, me.id, projectImport, csv([
      "Номи;Компания;Тури;Лойиҳа раҳбари;Вилоят;Объект манзили",
      `Loyiha ${k} A;;Монтаж;${me.email};Тошкент шаҳри;Чилонзор 5`, // all filled in
      `Loyiha ${k} B;;;;;`,                                         // nothing to change
      `Loyiha ${k} C;;Монтаж;;;`,                                   // another company: not found for this person
      `Loyiha ${k} A;;;;;`,                                         // repeated
      `Loyiha ${k} B;;дўкон;Boshqa ${k};Марс;`,                     // bad kind, head without a role here, no such region
    ]), ctx);
    const b = (await getBatch(db, id, "projects", me.id))!;
    expect(b.rows.map((r) => [r.action, r.errors.map((e) => e.key)])).toEqual([
      ["update", []], ["unchanged", []], ["error", ["io.pr.not_found"]], ["error", ["io.repeated"]], ["error", ["io.pr.kind", "io.pr.head_company", "io.pr.no_region"]],
    ]);
    expect(b.rows[0]!.changes!.map((c) => [c.field, c.new])).toEqual([["kind", "Монтаж"], ["headUserId", `Rahbar ${k}`], ["regionId", "Тошкент шаҳри"], ["siteAddress", "Чилонзор 5"]]);
    // Someone else can't see or apply this person's project import.
    expect(await getBatch(db, id, "projects", other.id)).toBeNull();
    await expect(applyBatch(db, other.id, projectImport, id, { companyIds: [mf] })).rejects.toMatchObject({ key: "error.not_found" });
    expect(await applyBatch(db, me.id, projectImport, id, ctx)).toEqual({ created: 0, updated: 1, unchanged: 1, skipped: 3 });
    const [a] = await db.select().from(projects).where(eq(projects.name, `Loyiha ${k} A`));
    expect([a!.kind, a!.headUserId, a!.siteAddress]).toEqual(["installation", me.id, "Чилонзор 5"]);
  });
});

describe("people, history and several-sheet exports", () => {
  it("filters people by role and 2FA, with no secrets in the rows", async () => {
    const k = tag();
    const u = await makeUser(db, [{ company: "metal-flow", role: "cashier" }], `Kassir ${k}`);
    const rows = await listPeople(db, readList({ q: `Kassir ${k}`, role: "cashier", code: "off" }, USER_LIST));
    expect(rows.map((r) => r.id)).toEqual([u.id]);
    expect(Object.keys(rows[0]!)).not.toContain("passwordHash");
    expect(Object.keys(rows[0]!)).not.toContain("totpSecret");
    expect(await listPeople(db, readList({ q: `Kassir ${k}`, role: "owner" }, USER_LIST))).toEqual([]);
    // Last sign-in comes from that person's own successful sign-ins, not anyone else's.
    expect(rows[0]!.lastSignIn).toBeNull();
    await db.insert(signInEvents).values([
      { userId: u.id, identifier: u.email!, success: true, reason: "ok", at: new Date("2026-12-30T08:00:00Z") },
      { userId: u.id, identifier: u.email!, success: false, reason: "bad_password", at: new Date("2026-12-31T08:00:00Z") },
    ]);
    const [again] = await listPeople(db, readList({ q: `Kassir ${k}` }, USER_LIST));
    expect(again!.lastSignIn).toEqual(new Date("2026-12-30T08:00:00Z"));
  });

  it("filters history by kind of change, and export mode returns every row", async () => {
    const u = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    const p = await createPartner(db, u.id, { name: `Tarix ${tag()}`, isCustomer: true, isSupplier: false });
    const f = historyFilter({ table: "partners", record: p, action: "create" });
    const { rows } = await queryHistory(db, f, { all: true });
    expect(rows.map((r) => r.action)).toEqual(["create"]);
    expect((await queryHistory(db, historyFilter({ table: "partners", record: p, action: "update" }))).rows).toEqual([]);
    expect(historyFilter({ action: "drop" }).action).toBeUndefined();
  });

  it("writes a workbook with one sheet per table", async () => {
    const buf = await writeWorkbook([
      { name: "Бир", columns: [{ heading: "A", value: (r: { a: string }) => r.a }], rows: [{ a: "x" }] },
      { name: "Бир", columns: [{ heading: "B", value: (r: { b: number }) => r.b, kind: "number" }], rows: [{ b: 2 }] },
    ] as unknown as Sheet<never>[]);
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => [w.name, w.getCell("A2").value])).toEqual([["Бир", "x"], ["Бир 2", 2]]);
  });
});
