import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { cashAccounts, cashEntries, cashEntryTypes, costCentres, projectLoans, projects } from "@/db/schema";
import {
  approveLoan, cancelLoan, cancelRepayment, createLoan, holderBalance, listBalances, listLoans, listOpenings, repayLoan, setAccountOpening, setHolderOpening,
} from "@/domain/balances";
import { approveEntry, createEntry, sumMoney, today } from "@/domain/cash";
import { gaps } from "@/domain/reconciliation";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const rule = (re: RegExp) => ({ cause: { message: expect.stringMatching(re) } });
const D = (offset: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function setup() {
  const owner = await makeUser(db, [{ company: "enersi", role: "owner" }, { company: "metal-flow", role: "owner" }], "Owner");
  const enersi = await companyId(db, "enersi");
  const mf = await companyId(db, "metal-flow");
  const tag = Math.random().toString(36).slice(2, 8);
  const s = await withActor(db, { userId: owner.id }, async (tx) => {
    const [kassa] = await tx.insert(cashAccounts).values({ name: `Касса ${tag}`, kind: "cash", ownership: "company", companyId: enersi }).returning();
    const [a] = await tx.insert(projects).values({ companyId: enersi, name: `A ${tag}` }).returning();
    const [b] = await tx.insert(projects).values({ companyId: enersi, name: `B ${tag}` }).returning();
    const [m] = await tx.insert(projects).values({ companyId: mf, name: `M ${tag}` }).returning();
    const [fuel] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "fuel"));
    const [shop] = await tx.select().from(costCentres).where(sql`${costCentres.companyId} = ${mf} and ${costCentres.kind} = 'workshop'`);
    return { kassa: kassa!, a: a!, b: b!, m: m!, fuel: fuel!, shop: shop! };
  });
  return { owner, enersi, mf, ...s };
}

describe("project balances and loans", () => {
  it("stops a payment that would take a project below zero, until a loan covers it", async () => {
    const s = await setup();
    const inId = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-1), kind: "founder_in", amount: "1000" });
    await approveEntry(db, s.owner.id, inId);
    const pay = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(0), kind: "expense", amount: "300", entryTypeId: s.fuel.id, projectId: s.b.id });
    await expect(approveEntry(db, s.owner.id, pay)).rejects.toMatchObject({ key: "cash.project_short", params: { short: "300" } });

    // Project A (with an opening balance) lends to B; the draft counts for nothing until approved.
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.a.id}`, date: D(-1), amount: "1000" });
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(0), amount: "500", dueDate: D(30), reason: "ёқилғи учун" });
    expect(await holderBalance(db, { companyId: s.enersi, projectId: s.b.id, costCentreId: null })).toBe("0.00");
    await approveLoan(db, s.owner.id, loan);
    await approveEntry(db, s.owner.id, pay);
    const bal = Object.fromEntries((await listBalances(db, [s.enersi])).filter((x) => [`p:${s.a.id}`, `p:${s.b.id}`].includes(x.key)).map((x) => [x.name, x.balance]));
    expect(bal).toEqual({ [s.a.name]: "500.00", [s.b.name]: "200.00" });
  });

  it("lets a project lend no more than it has, and checks the loan's own rules", async () => {
    const s = await setup();
    await expect(createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.a.id}`, date: D(0), amount: "1", dueDate: D(1) })).rejects.toMatchObject({ key: "loan.same_sides" });
    await expect(createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(0), amount: "1", dueDate: D(-1) })).rejects.toMatchObject({ key: "loan.due_before" });
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(0), amount: "100", dueDate: D(10) });
    await expect(approveLoan(db, s.owner.id, loan)).rejects.toMatchObject({ key: "loan.lender_short", params: { balance: "0" } });
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.a.id}`, date: D(-5), amount: "250" });
    await approveLoan(db, s.owner.id, loan);
    await expect(approveLoan(db, s.owner.id, loan)).rejects.toMatchObject({ key: "cash.not_draft" });
    // Once approved, the loan itself never changes.
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.update(projectLoans).set({ amount: "1" }).where(eq(projectLoans.id, loan)))).rejects.toMatchObject(rule(/fixed/));
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.delete(projectLoans).where(eq(projectLoans.id, loan)))).rejects.toThrow();
  });

  it("repays as new records, up to what is left and what the borrower has", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.a.id}`, date: D(-5), amount: "250" });
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(-3), amount: "30", dueDate: D(-1) });
    await approveLoan(db, s.owner.id, loan);
    let row = (await listLoans(db, [s.enersi])).find((l) => l.id === loan)!;
    expect(row).toMatchObject({ left: "30.00", overdue: true, betweenCompanies: false, canRepay: "30.00" });

    await expect(repayLoan(db, s.owner.id, loan, { amount: "31", date: D(0) })).rejects.toMatchObject({ key: "loan.repay_too_much" });
    await repayLoan(db, s.owner.id, loan, { amount: "10", date: D(0) });
    expect(await holderBalance(db, { companyId: s.enersi, projectId: s.a.id, costCentreId: null })).toBe("230.00");
    expect(await holderBalance(db, { companyId: s.enersi, projectId: s.b.id, costCentreId: null })).toBe("20.00");
    row = (await listLoans(db, [s.enersi])).find((l) => l.id === loan)!;
    expect(row).toMatchObject({ repaid: "10.00", left: "20.00" });
    await expect(cancelLoan(db, s.owner.id, loan, "хато")).rejects.toMatchObject({ key: "loan.has_repayments" });

    // B spends its money: it can't repay more than it has.
    await withActor(db, { userId: s.owner.id }, (tx) => tx.insert(projectLoans).values({
      kind: "opening", loanDate: D(-5), amount: "20", status: "approved", lenderCompanyId: s.enersi, lenderProjectId: s.b.id, borrowerCompanyId: s.enersi,
    }));
    await expect(repayLoan(db, s.owner.id, loan, { amount: "20", date: D(0) })).rejects.toMatchObject({ key: "loan.borrower_short" });

    const [rep] = row.repayments;
    await cancelRepayment(db, s.owner.id, rep!.id, "нотўғри");
    expect((await listLoans(db, [s.enersi])).find((l) => l.id === loan)!.left).toBe("30.00");
  });

  it("marks a loan from one company's project to another's as a debt between the companies", async () => {
    const s = await setup();
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.a.id}`, date: D(-5), amount: "100" });
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `w:${s.shop.id}`, date: D(0), amount: "40", dueDate: D(20) });
    await approveLoan(db, s.owner.id, loan);
    const row = (await listLoans(db, [s.mf])).find((l) => l.id === loan)!;
    expect(row).toMatchObject({ betweenCompanies: true, lenderCompany: "Enersi", borrowerCompany: "Metal Flow" });
  });
});

describe("opening balances", () => {
  it("opens an account once, before any other entry, outside the official books", async () => {
    const s = await setup();
    await setAccountOpening(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-10), amount: "12 500 000" });
    await expect(setAccountOpening(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-10), amount: "1" })).rejects.toMatchObject({ key: "opening.exists" });
    const [e] = await db.select().from(cashEntries).where(sql`${cashEntries.cashAccountId} = ${s.kassa.id} and ${cashEntries.kind} = 'opening'`);
    expect(e).toMatchObject({ status: "approved", signedAmount: "12500000.00", officialStatus: "not_official" });
    expect((await gaps(db, [s.enersi])).find((g) => g.id === e!.id)).toBeUndefined();

    const [other] = await withActor(db, { userId: s.owner.id }, (tx) => tx.insert(cashAccounts).values({ name: `Банк ${Math.random()}`, kind: "bank", ownership: "company", companyId: s.enersi }).returning());
    await createEntry(db, s.owner.id, { accountId: other!.id, companyId: s.enersi, date: D(-3), kind: "founder_in", amount: "5" });
    await expect(setAccountOpening(db, s.owner.id, { accountId: other!.id, companyId: s.enersi, date: D(-2), amount: "1" })).rejects.toMatchObject({ key: "opening.entries_before" });
  });

  it("moves project openings from shared money, so every balance still adds up to the cash", async () => {
    const s = await setup();
    await setAccountOpening(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-10), amount: "1000" });
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.a.id}`, date: D(-10), amount: "700" });
    await setHolderOpening(db, s.owner.id, { holder: `p:${s.b.id}`, date: D(-10), amount: "−200" });
    await expect(setHolderOpening(db, s.owner.id, { holder: `p:${s.b.id}`, date: D(-10), amount: "5" })).rejects.toMatchObject({ key: "opening.exists" });
    await expect(setHolderOpening(db, s.owner.id, { holder: `s:${s.enersi}`, date: D(-10), amount: "5" })).rejects.toMatchObject({ key: "error.invalid" });

    const mine = (await listBalances(db, [s.enersi])).filter((x) => [`p:${s.a.id}`, `p:${s.b.id}`].includes(x.key));
    expect(Object.fromEntries(mine.map((x) => [x.name, x.balance]))).toEqual({ [s.a.name]: "700.00", [s.b.name]: "-200.00" });
    const o = await listOpenings(db, [s.enersi]);
    expect(o.holders.filter((h) => [s.a.name, s.b.name].includes(h.name)).map((h) => h.signed).sort()).toEqual(["-200.00", "700.00"]);

    // Over the whole group, all balances together equal the money in all accounts.
    const all = await listBalances(db, [s.enersi, s.mf, await companyId(db, "owner")]);
    const [cash] = await db.select({ total: sql<string>`coalesce(sum(signed_amount), 0)::numeric(20,2)::text` }).from(cashEntries).where(sql`status in ('approved','cancelled')`);
    expect(sumMoney(all.map((x) => x.balance))).toBe(cash!.total);
  });
});
