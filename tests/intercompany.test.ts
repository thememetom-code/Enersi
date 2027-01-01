import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { cashAccountCompanies, cashAccounts, cashEntries, cashEntryTypes, costCentres, projects } from "@/db/schema";
import { approveLoan, createLoan, listBalances, repayLoan, setHolderOpening } from "@/domain/balances";
import { approveEntry, cancelEntry, createEntry, createTransfer, sumMoney, today } from "@/domain/cash";
import { debtItems, monthBounds, monthStatement, pairBalances } from "@/domain/intercompany";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const D = (offset: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function setup() {
  const owner = await makeUser(db, [{ company: "enersi", role: "owner" }, { company: "metal-flow", role: "owner" }], "Owner");
  const en = await companyId(db, "enersi");
  const mf = await companyId(db, "metal-flow");
  const tag = Math.random().toString(36).slice(2, 8);
  const s = await withActor(db, { userId: owner.id }, async (tx) => {
    const [enBank] = await tx.insert(cashAccounts).values({ name: `Enersi банк ${tag}`, kind: "bank", ownership: "company", companyId: en }).returning();
    const [mfBank] = await tx.insert(cashAccounts).values({ name: `MF банк ${tag}`, kind: "bank", ownership: "company", companyId: mf }).returning();
    const [shared] = await tx.insert(cashAccounts).values({ name: `Умумий касса ${tag}`, kind: "cash", ownership: "shared" }).returning();
    await tx.insert(cashAccountCompanies).values([{ cashAccountId: shared!.id, companyId: en }, { cashAccountId: shared!.id, companyId: mf }]);
    const [enP] = await tx.insert(projects).values({ companyId: en, name: `E ${tag}` }).returning();
    const [mfP] = await tx.insert(projects).values({ companyId: mf, name: `M ${tag}` }).returning();
    const [fuel] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "fuel"));
    const [shop] = await tx.select().from(costCentres).where(sql`${costCentres.companyId} = ${mf} and ${costCentres.kind} = 'workshop'`);
    return { enBank: enBank!, mfBank: mfBank!, shared: shared!, enP: enP!, mfP: mfP!, fuel: fuel!, shop: shop! };
  });
  /** What Metal Flow owes Enersi, by source (negative: Enersi owes Metal Flow). */
  type Owed = { total: number; paid_for: number; transfer: number; loan: number; repayment: number; share: number };
  const mfOwes = async (upTo = today()): Promise<Owed> => {
    const p = (await pairBalances(db, [en, mf], upTo)).find((x) => [x.a, x.b].sort().join() === [en, mf].sort().join());
    if (!p) return { total: 0, paid_for: 0, transfer: 0, loan: 0, repayment: 0, share: 0 };
    const sign = p.a === mf ? 1 : -1;
    return { total: sign * Number(p.amount), ...Object.fromEntries(Object.entries(p.bySource).map(([k, v]) => [k, sign * Number(v)])) } as Owed;
  };
  const approved = async (id: Promise<string>) => { const x = await id; await approveEntry(db, owner.id, x); return x; };
  return { owner, en, mf, mfOwes, approved, ...s };
}

describe("debts between companies", () => {
  it("counts a payment for the other company's project, and a transfer between the companies settles it", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.mfP.id}`, date: D(-3), amount: "500" });
    const before = await s.mfOwes();
    const pay = await s.approved(createEntry(db, s.owner.id, { accountId: s.enBank.id, companyId: s.en, date: D(-2), kind: "expense", amount: "100", entryTypeId: s.fuel.id, projectId: s.mfP.id }));
    let now = await s.mfOwes();
    expect(now.paid_for - before.paid_for).toBe(100);

    // The project's balance falls; Enersi's shared money does not.
    const bal = (await listBalances(db, [s.mf])).find((b) => b.key === `p:${s.mfP.id}`)!;
    expect(bal.balance).toBe("400.00");

    const t = await createTransfer(db, s.owner.id, { fromAccountId: s.mfBank.id, fromCompanyId: s.mf, toAccountId: s.enBank.id, toCompanyId: s.en, date: D(-1), amount: "60" });
    const [tIn] = await db.select().from(cashEntries).where(sql`${cashEntries.transferId} = ${t} and ${cashEntries.kind} = 'transfer_in'`);
    await approveEntry(db, s.owner.id, tIn!.id);
    now = await s.mfOwes();
    expect(now.total - before.total).toBe(40);

    // Cancelling the payment takes its debt back out.
    await cancelEntry(db, s.owner.id, pay, "хато");
    now = await s.mfOwes();
    expect(now.total - before.total).toBe(-60);
  });

  it("turns a negative share of a shared kassa into a debt, and moving the share keeps it", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `w:${s.shop.id}`, date: D(-3), amount: "1000" });
    await s.approved(createEntry(db, s.owner.id, { accountId: s.shared.id, companyId: s.en, date: D(-3), kind: "founder_in", amount: "900" }));
    const before = await s.mfOwes();
    await s.approved(createEntry(db, s.owner.id, { accountId: s.shared.id, companyId: s.mf, date: D(-2), kind: "expense", amount: "300", entryTypeId: s.fuel.id, costCentreId: s.shop.id }));
    let now = await s.mfOwes();
    expect(now.share - before.share).toBe(300);

    // Metal Flow's share goes back to zero; what it took becomes a transfer from Enersi to Metal Flow.
    const t = await createTransfer(db, s.owner.id, { fromAccountId: s.shared.id, fromCompanyId: s.en, toAccountId: s.shared.id, toCompanyId: s.mf, date: D(0), amount: "300" });
    const sides = await db.select().from(cashEntries).where(eq(cashEntries.transferId, t));
    expect(sides.every((x) => x.officialStatus === "not_official")).toBe(true);
    await approveEntry(db, s.owner.id, sides[0]!.id);
    now = await s.mfOwes();
    expect(now.share - before.share).toBe(0);
    expect(now.transfer - before.transfer).toBe(300);
    expect(now.total - before.total).toBe(300);

    await expect(createTransfer(db, s.owner.id, { fromAccountId: s.shared.id, fromCompanyId: s.en, toAccountId: s.shared.id, toCompanyId: s.en, date: D(0), amount: "1" }))
      .rejects.toMatchObject({ key: "cash.same_account" });
  });

  it("counts a loan from one company's project to another's until it is repaid", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.enP.id}`, date: D(-5), amount: "200" });
    const before = await s.mfOwes();
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.enP.id}`, borrower: `p:${s.mfP.id}`, date: D(-3), amount: "80", dueDate: D(10) });
    await approveLoan(db, s.owner.id, loan);
    // Enersi holds Metal Flow's borrowed money until it pays it across.
    expect((await s.mfOwes()).loan - before.loan).toBe(-80);
    await repayLoan(db, s.owner.id, loan, { amount: "30", date: D(-1) });
    const now = await s.mfOwes();
    expect(now.total - before.total).toBe(-50);
  });

  it("matches every company's balances against the money in its accounts", async () => {
    const all = await db.execute(sql`select id from core.companies`);
    const ids = (all.rows as { id: string }[]).map((r) => r.id);
    const [items, balances] = await Promise.all([debtItems(db, "9999-12-31"), listBalances(db, ids)]);
    const cash = (await db.execute(sql`select company_id, sum(signed_amount)::numeric(20,2)::text as total from core.cash_entries where status in ('approved','cancelled') group by 1`)).rows as { company_id: string; total: string }[];
    for (const c of ids) {
      const held = sumMoney(balances.filter((b) => b.holder.companyId === c).map((b) => b.balance));
      const money = cash.find((x) => x.company_id === c)?.total ?? "0.00";
      const owed = sumMoney([...items.filter((i) => i.creditorId === c).map((i) => i.amount), ...items.filter((i) => i.debtorId === c).map((i) => `-${i.amount}`.replace("--", ""))]);
      expect(sumMoney([held, `-${money}`.replace("--", "")])).toBe(owed);
    }
  });

  it("shows a month with what was owed at the start, each record, and what is owed at the end", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.mfP.id}`, date: D(-70), amount: "500" });
    const month = D(-40).slice(0, 7);
    const { first, last } = monthBounds(month);
    const stBefore = (await monthStatement(db, [s.en, s.mf], month)).find((p) => [p.a, p.b].includes(s.mf) && [p.a, p.b].includes(s.en));
    await s.approved(createEntry(db, s.owner.id, { accountId: s.enBank.id, companyId: s.en, date: first, kind: "expense", amount: "70", entryTypeId: s.fuel.id, projectId: s.mfP.id }));
    const st = (await monthStatement(db, [s.en, s.mf], month)).find((p) => [p.a, p.b].includes(s.mf) && [p.a, p.b].includes(s.en))!;
    expect(st.items.filter((i) => i.place === s.mfP.name)).toEqual([expect.objectContaining({ date: first, source: "paid_for", debtorName: "Metal Flow", creditorName: "Enersi", amount: "70.00" })]);
    const sign = st.a === s.mf ? 1 : -1;
    expect(sign * (Number(st.amount) - Number(stBefore?.amount ?? 0))).toBe(70);
    expect(st.opening).toBe(stBefore?.opening ?? "0.00");
    expect(last >= first).toBe(true);
    expect(() => monthBounds("2026-13")).toThrow();
  });
});
