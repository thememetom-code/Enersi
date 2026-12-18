import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { changeLog, investorShares, investors, itemUnits, items, units } from "@/db/schema";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();

async function rejects(p: Promise<unknown>, pattern: RegExp) {
  const e = await p.then(() => null, (err: unknown) => err as Error & { cause?: Error });
  expect(e, "expected the database to refuse").not.toBeNull();
  expect(`${e!.message} ${e!.cause?.message ?? ""}`).toMatch(pattern);
}

describe("database rules", () => {
  it("never deletes records", async () => {
    await rejects(db.execute(sql`delete from core.units where code = 'kg'`), /never deleted/);
    await rejects(db.execute(sql`truncate core.partners cascade`), /never deleted/);
  });

  it("records every change with who, when and old/new values", async () => {
    const owner = await makeUser(db, [{ company: "enersi", role: "owner" }], "Owner Person");
    const [u] = await withActor(db, { userId: owner.id }, (tx) => tx.insert(units).values({ code: "box", name: "қути", dimension: "count" }).returning());
    await withActor(db, { userId: owner.id }, (tx) => tx.update(units).set({ name: "қути (катта)" }).where(eq(units.id, u!.id)));
    await withActor(db, { userId: owner.id }, (tx) => tx.update(units).set({ archivedAt: new Date() }).where(eq(units.id, u!.id)));
    const log = await db.select().from(changeLog).where(and(eq(changeLog.tableName, "units"), eq(changeLog.recordId, u!.id))).orderBy(changeLog.id);
    expect(log.map((l) => l.action)).toEqual(["create", "update", "archive"]);
    expect(log.every((l) => l.actorUserId === owner.id && l.source === "app")).toBe(true);
    expect(log[1]!.changes).toEqual({ name: { old: "қути", new: "қути (катта)" } });
  });

  it("refuses a change from the app without a signed-in person", async () => {
    await rejects(
      db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.source', 'app', true)`);
        await tx.insert(units).values({ code: "nobody", name: "x", dimension: "count" });
      }),
      /no signed-in user/,
    );
  });

  it("lets nobody change or delete history", async () => {
    await rejects(db.execute(sql`update audit.change_log set action = 'update' where id = (select min(id) from audit.change_log)`), /cannot be changed/);
    await rejects(db.execute(sql`delete from audit.change_log`), /cannot be changed/);
    await rejects(db.execute(sql`truncate audit.change_log`), /cannot be changed/);
  });

  it("never writes secrets into history", async () => {
    const u = await makeUser(db);
    await withActor(db, { userId: u.id }, (tx) => tx.execute(sql`update core.users set password_hash = 'x', totp_secret = 'SECRET' where id = ${u.id}`));
    const [entry] = await db.select().from(changeLog).where(and(eq(changeLog.tableName, "users"), eq(changeLog.recordId, u.id), eq(changeLog.action, "update")));
    expect(JSON.stringify(entry!.changes)).not.toContain("SECRET");
  });

  it("gives every item its base unit with factor 1, fixed for good", async () => {
    const u = await makeUser(db);
    const [it1] = await withActor(db, { userId: u.id }, (tx) => tx.insert(items).values({ name: "Пўлат лист 2 мм", baseUnit: "kg" }).returning());
    const conv = await db.select().from(itemUnits).where(eq(itemUnits.itemId, it1!.id));
    expect(conv).toHaveLength(1);
    expect(conv[0]).toMatchObject({ unit: "kg", factor: "1.00000000" });
    await rejects(withActor(db, { userId: u.id }, (tx) => tx.update(items).set({ baseUnit: "t" }).where(eq(items.id, it1!.id))), /base unit cannot change/);
    await rejects(withActor(db, { userId: u.id }, (tx) => tx.insert(itemUnits).values({ itemId: it1!.id, unit: "t", factor: "0" })), /item_units_factor_ck/);
    await withActor(db, { userId: u.id }, (tx) => tx.insert(itemUnits).values({ itemId: it1!.id, unit: "t", factor: "1000" }));
    await rejects(withActor(db, { userId: u.id }, (tx) => tx.update(itemUnits).set({ factor: "999" }).where(and(eq(itemUnits.itemId, it1!.id), eq(itemUnits.unit, "t")))), /fixed once set/);
  });

  it("keeps money and quantities exact", async () => {
    const r = await db.execute(sql`select (0.1::numeric(20,2) + 0.2::numeric(20,2))::text as m, 6.3::numeric(20,4)::text as q`);
    expect(r.rows[0]).toEqual({ m: "0.30", q: "6.3000" });
  });

  it("never lets investors' shares in a company pass 100%", async () => {
    const u = await makeUser(db);
    const metal = await companyId(db, "metal-flow");
    const [a, b] = await withActor(db, { userId: u.id }, (tx) => tx.insert(investors).values([{ fullName: "Инвестор А" }, { fullName: "Инвестор Б" }]).returning());
    await withActor(db, { userId: u.id }, (tx) => tx.insert(investorShares).values({ investorId: a!.id, companyId: metal, sharePercent: "60", validFrom: "2026-01-01" }));
    await rejects(
      withActor(db, { userId: u.id }, (tx) => tx.insert(investorShares).values({ investorId: b!.id, companyId: metal, sharePercent: "45", validFrom: "2026-06-01" })),
      /add up to/,
    );
    // Overlapping periods for the same investor are refused too.
    await rejects(
      withActor(db, { userId: u.id }, (tx) => tx.insert(investorShares).values({ investorId: a!.id, companyId: metal, sharePercent: "10", validFrom: "2026-03-01" })),
      /investor_shares_no_overlap/,
    );
  });
});
