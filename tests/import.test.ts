import { mkdtemp, readdir, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cashAccounts, importFindings, items, legacyChanges, legacyUsers, partnerDuplicates, partners, projects, unitIssues, warehouses } from "@/db/schema";
import { withActor } from "@/db/client";
import { runNightlyImport } from "@/import/run";
import { recordsOf } from "@/import/load";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const sample = path.resolve(import.meta.dirname, "fixtures/storage.sample.json");

async function findings(runId: string) {
  const rows = await db.select().from(importFindings).where(eq(importFindings.runId, runId));
  return { all: rows, bad: rows.filter((f) => !f.ok), of: (kind: string) => rows.filter((f) => f.kind === kind) };
}

describe("records of one old data type", () => {
  it("keeps old ids, and gives records without one a content id", () => {
    const r = recordsOf([{ id: 7, a: 1 }, { a: 2 }, { id: 7, a: 3 }]);
    expect(r.map((x) => x.oldId)).toEqual(["7", expect.stringMatching(/^hash:/), "7#2"]);
    expect(recordsOf({ x: { name: "a" }, y: { name: "b" } }).map((x) => x.oldId)).toEqual(["x", "y"]);
  });
});

describe("nightly copy", () => {
  it("loads, cleans, checks and reports — and running twice changes nothing", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    const first = await runNightlyImport(db, { sourceFile: sample, dataDir, alert: false });
    expect(first.status).toBe("mismatch");

    // Every type in its own legacy table, counts matching.
    const f = await findings(first.runId);
    const counts = f.of("count");
    expect(counts.length).toBe(13);
    expect(counts.every((c) => c.ok)).toBe(true);
    expect(f.of("no_id").map((x) => [x.subject, x.actual])).toEqual([["attendance", "1"]]);

    // Old IDs kept in the core lists.
    const [steel] = await db.select().from(items).where(eq(items.legacyId, "i1"));
    expect(steel).toMatchObject({ name: "Пўлат лист 2 мм", baseUnit: "kg" });
    expect((await db.select().from(warehouses).where(isNotNull(warehouses.legacyId))).length).toBe(2);
    expect((await db.select().from(legacyUsers)).map((u) => u.legacyId).sort()).toEqual(["u1", "u2", "u3"]);
    const [founder] = await db.select().from(cashAccounts).where(eq(cashAccounts.legacyId, "a3"));
    expect(founder).toMatchObject({ ownership: "founder", companyId: null });

    // Problems listed, not guessed.
    expect(f.of("unknown_unit").map((x) => x.subject)).toEqual(["Изолятор"]);
    expect(f.of("unknown_company").map((x) => x.subject)).toEqual(expect.arrayContaining(["project: Noma'lum", "mystery-org"]));
    expect(f.of("negative_stock").map((x) => [x.subject, x.actual])).toEqual([["Кабел ВВГ 3x2.5", "-15"]]);
    expect(f.of("duplicate_person").map((x) => x.subject)).toEqual(["жасур раҳимов"]);
    expect(f.of("bad_tax_id").map((x) => x.actual)).toEqual(["30333"]);
    expect(f.of("missing_link").map((x) => x.subject)).toEqual(expect.arrayContaining(["Изолятор → category c9", "item i404"]));
    const mixed = f.of("mixed_units");
    expect(mixed.map((x) => x.subject)).toEqual(["Пўлат лист 2 мм"]);
    const [issue] = await db.select().from(unitIssues).where(eq(unitIssues.itemId, steel!.id));
    expect(Object.keys((issue!.evidence as { seen: object }).seen).sort()).toEqual(["лист", "т"]);

    // Cash balance: 1 000 000 + 2 400 000 − 550 000 = 2 850 000 matches; the bank is 150 000 short.
    const bal = Object.fromEntries(f.of("cash_balance").map((x) => [x.subject, [x.ok, x.expected, x.actual]]));
    expect(bal["Асосий касса"]).toEqual([true, "2850000", "2850000"]);
    expect(bal["Банк"]).toEqual([false, "5000000", "5150000"]);

    // Duplicates listed for a person, nothing merged.
    const [p1] = await db.select().from(partners).where(eq(partners.legacyId, "p1"));
    const pairs = await db.select().from(partnerDuplicates).where(eq(partnerDuplicates.status, "open"));
    expect(pairs.some((p) => p.partnerAId === p1!.id || p.partnerBId === p1!.id)).toBe(true);
    expect((await db.select().from(partners).where(and(isNotNull(partners.legacyId), isNotNull(partners.mergedIntoId)))).length).toBe(0);

    // Old history copied, read-only.
    const [old] = await db.select().from(legacyChanges).where(eq(legacyChanges.legacyId, "l1"));
    expect(old).toMatchObject({ userName: "Дилноза Каримова", entity: "transactions", recordRef: "t2" });

    // Second run of the same file: same result, no new history.
    const before = (await db.execute(sql`select count(*)::int as n from audit.change_log where source = 'import'`)).rows[0] as { n: number };
    const second = await runNightlyImport(db, { sourceFile: sample, dataDir, alert: false });
    const after = (await db.execute(sql`select count(*)::int as n from audit.change_log where source = 'import'`)).rows[0] as { n: number };
    expect(second.status).toBe("mismatch");
    expect(second.problems).toBe(first.problems);
    expect(after.n).toBe(before.n);
    expect((await readdir(dataDir)).length).toBe(1);
  });

  it("archives what the old app removed and keeps edits made in the new app", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }]);
    await runNightlyImport(db, { sourceFile: sample, dataDir, alert: false });
    const [p3] = await db.select().from(partners).where(eq(partners.legacyId, "p3"));
    await withActor(db, { userId: owner.id }, (tx) => tx.update(partners).set({ phone: "+998901112233" }).where(eq(partners.id, p3!.id)));

    const file = JSON.parse(await (await import("node:fs/promises")).readFile(sample, "utf8"));
    file.projects = file.projects.filter((p: { id: string }) => p.id !== "pr2");
    const changed = path.join(dataDir, "changed.json");
    await writeFile(changed, JSON.stringify(file));
    await runNightlyImport(db, { sourceFile: changed, dataDir, alert: false });

    const [pr2] = await db.select().from(projects).where(eq(projects.legacyId, "pr2"));
    expect(pr2!.archivedAt).not.toBeNull();
    const [p3after] = await db.select().from(partners).where(eq(partners.id, p3!.id));
    expect(p3after!.phone).toBe("+998901112233");
  });

  it("keeps the last good copy and reports when a night fails", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    const bad = path.join(dataDir, "bad.json");
    await writeFile(bad, "{ not json");
    const before = (await db.execute(sql`select count(*)::int as n from core.partners`)).rows[0];
    const r = await runNightlyImport(db, { sourceFile: bad, dataDir, alert: false });
    expect(r.status).toBe("failed");
    expect((await db.execute(sql`select count(*)::int as n from core.partners`)).rows[0]).toEqual(before);
  });

  it("removes raw copies older than 30 days", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    await mkdir(path.join(dataDir, "2026-10-01"));
    await mkdir(path.join(dataDir, "2026-12-01"));
    await runNightlyImport(db, { sourceFile: sample, dataDir, alert: false, now: new Date("2026-12-18T21:00:00Z") });
    expect((await readdir(dataDir)).sort()).toEqual(["2026-12-01", "2026-12-19"]);
  });
});

describe("copy taken from the old app's database (one table per type, snake_case columns)", () => {
  it("matches companies by name, reads shared accounts, and counts transfers but not cancelled records", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    const file = {
      organizations: [{ id: "org-mf", name: "metal  flow" }, { id: "nfs", name: "NFS Test" }],
      partners: [
        { id: "db-p1", seq: "1", type: "supplier", name: "DB Supplier", tax_id: "123456789", phone: null, address: null },
        { id: "db-p2", seq: "2", type: "customer", name: "DB Private Person", tax_id: "Personal", phone: null, address: null },
      ],
      warehouses: [{ id: "db-w1", name: "Kogon", status: "active" }, { id: "db-w2", name: "Metal Flow - Tsex", status: "active" }, { id: "db-w3", name: "Somewhere", status: "active" }],
      accounts: [
        { id: "db-a1", organization_id: "org-mf", type: "cash", shared: false, closed: false, founder_partner_id: null, name: "DB Kassa", opening_balance: "100.00" },
        { id: "db-a3", organization_id: "nfs", type: "cash", shared: false, closed: false, founder_partner_id: null, name: "DB NFS Kassa", opening_balance: "0" },
        { id: "db-a2", organization_id: null, type: "bank", shared: true, closed: false, founder_partner_id: null, name: "DB Shared", opening_balance: "0" },
      ],
      transactions: [
        { id: "db-t1", kind: "income", account_id: "db-a1", to_account_id: null, amount: "50.50", status: "active" },
        { id: "db-t2", kind: "transfer", account_id: "db-a1", to_account_id: "db-a2", amount: "30", status: "active" },
        { id: "db-t3", kind: "expense", account_id: "db-a1", to_account_id: null, amount: "1000", status: "cancelled" },
      ],
    };
    const src = path.join(dataDir, "incoming.json");
    await writeFile(src, JSON.stringify(file));
    const r = await runNightlyImport(db, { sourceFile: src, dataDir, alert: false });
    expect(r.status).not.toBe("failed");
    const f = await findings(r.runId);
    expect(f.of("unknown_company").map((x) => x.subject)).not.toContain("org-mf");
    expect(f.of("unknown_company").map((x) => x.subject)).not.toContain("nfs");
    const [a3] = await db.select().from(cashAccounts).where(eq(cashAccounts.legacyId, "db-a3"));
    expect(a3!.companyId).toBe(await companyId(db, "enersi"));
    const bal = Object.fromEntries(f.of("cash_balance").map((x) => [x.subject, Number(x.actual)]));
    expect(bal["DB Kassa"]).toBe(120.5);
    expect(bal["DB Shared"]).toBe(30);
    const [a1] = await db.select().from(cashAccounts).where(eq(cashAccounts.legacyId, "db-a1"));
    const [a2] = await db.select().from(cashAccounts).where(eq(cashAccounts.legacyId, "db-a2"));
    expect(a1).toMatchObject({ ownership: "company", kind: "cash" });
    expect(a1!.companyId).toBe(await companyId(db, "metal-flow"));
    expect(a2).toMatchObject({ ownership: "shared", kind: "bank", companyId: null });
    expect(f.of("bad_tax_id").map((x) => x.subject)).not.toContain("DB Private Person");
    const wh = Object.fromEntries((await db.select().from(warehouses).where(isNotNull(warehouses.legacyId))).map((w) => [w.legacyId, w.companyId]));
    expect(wh["db-w1"]).toBe(await companyId(db, "enersi"));
    expect(wh["db-w2"]).toBe(await companyId(db, "metal-flow"));
    expect(wh["db-w3"]).toBeUndefined();
    expect(f.of("unknown_company").map((x) => x.subject)).toContain("warehouse: Somewhere");
  });

  it("brings project kind, manager and IKPU codes, and never wipes a kind set in the new app", async () => {
    const dataDir = await mkdtemp(path.join(tmpdir(), "enersi-import-"));
    const file = {
      projects: [
        { id: "k-p1", name: "Kind Prod", organization_id: "enersi", kind: "production", includes_installation: "true", manager: "Ali", status: "active" },
        { id: "k-p2", name: "Kind Inst", organization_id: "enersi", kind: "installation", manager: null, status: "active" },
        { id: "k-p3", name: "Kind Odd", organization_id: "enersi", kind: "quick", status: "active" },
      ],
      catalog_items: [
        { id: "k-i1", name: "Kabel IKPU", unit: "м", standard_code: "12345678901234567" },
        { id: "k-i2", name: "Kabel Bad IKPU", unit: "м", standard_code: "123" },
      ],
    };
    const src = path.join(dataDir, "incoming.json");
    await writeFile(src, JSON.stringify(file));
    const r = await runNightlyImport(db, { sourceFile: src, dataDir, alert: false });
    expect(r.status).not.toBe("failed");
    const f = await findings(r.runId);
    const byId = Object.fromEntries((await db.select().from(projects).where(isNotNull(projects.legacyId))).map((p) => [p.legacyId, p]));
    expect(byId["k-p1"]).toMatchObject({ kind: "both", managerName: "Ali" });
    expect(byId["k-p2"]).toMatchObject({ kind: "installation", managerName: null });
    expect(byId["k-p3"]!.kind).toBeNull();
    expect(f.of("unknown_project_kind").map((x) => x.subject)).toContain("quick");
    const it = Object.fromEntries((await db.select().from(items).where(isNotNull(items.legacyId))).map((i) => [i.legacyId, i.ikpu]));
    expect(it["k-i1"]).toBe("12345678901234567");
    expect(it["k-i2"]).toBeNull();
    expect(f.of("bad_ikpu").map((x) => x.subject)).toContain("Kabel Bad IKPU");

    // Records copied before these fields existed get them on a later night, without any change in the old app.
    await db.execute(sql`update core.projects set kind = null, manager_name = null where legacy_id = 'k-p1'`);
    await db.execute(sql`update core.items set ikpu = null where legacy_id = 'k-i1'`);
    await db.execute(sql`update core.projects set kind = 'production' where legacy_id = 'k-p2'`);
    const r2 = await runNightlyImport(db, { sourceFile: src, dataDir, alert: false, now: new Date(Date.now() + 86_400_000) });
    expect(r2.status).not.toBe("failed");
    const again = Object.fromEntries((await db.select().from(projects).where(isNotNull(projects.legacyId))).map((p) => [p.legacyId, p]));
    expect(again["k-p1"]).toMatchObject({ kind: "both", managerName: "Ali" });
    expect(again["k-p2"]!.kind).toBe("production");
    const [i1] = await db.select().from(items).where(eq(items.legacyId, "k-i1"));
    expect(i1!.ikpu).toBe("12345678901234567");
  });
});
