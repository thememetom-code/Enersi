import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { cashAccounts, cashEntryTypes, projects } from "@/db/schema";
import { BALANCE_LIST, LOAN_LIST, approveLoan, createLoan, filterBalances, filterLoans, listBalances, listLoans } from "@/domain/balances";
import { LEDGER_LIST, approveEntry, createEntry, filteredLedger, ledger, today } from "@/domain/cash";
import { GAP_LIST, filterGaps, gaps } from "@/domain/reconciliation";
import { amountMatches, amountQuery, readList } from "@/lib/list";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const D = (offset: number) => {
  const d = new Date(`${today()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function setup() {
  const owner = await makeUser(db, [{ company: "enersi", role: "owner" }], "Owner");
  const en = await companyId(db, "enersi");
  const tag = Math.random().toString(36).slice(2, 8);
  const s = await withActor(db, { userId: owner.id }, async (tx) => {
    const [kassa] = await tx.insert(cashAccounts).values({ name: `Касса ${tag}`, kind: "cash", ownership: "company", companyId: en }).returning();
    const [a] = await tx.insert(projects).values({ companyId: en, name: `Лойиҳа A ${tag}` }).returning();
    const [b] = await tx.insert(projects).values({ companyId: en, name: `Лойиҳа B ${tag}` }).returning();
    const [fuel] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "fuel"));
    return { kassa: kassa!, a: a!, b: b!, fuel: fuel! };
  });
  const entry = async (date: string, kind: string, amount: string, extra: { projectId?: string; entryTypeId?: string; comment?: string } = {}, approve = true) => {
    const id = await createEntry(db, owner.id, { accountId: s.kassa.id, companyId: en, date, kind, amount, ...extra });
    if (approve) await approveEntry(db, owner.id, id);
    return id;
  };
  return { owner, en, tag, entry, ...s };
}

describe("cash list tools", () => {
  it("reads an amount search the way people type it", () => {
    expect(["1 250 000", "1250000,5", "12.345", "abc", "1.2.3", ""].map(amountQuery)).toEqual(["1250000", "1250000.5", null, null, null, null]);
    expect(amountMatches(amountQuery("1000"), "1000.00")).toBe(true);
    expect(amountMatches(amountQuery("1000"), "10000.00")).toBe(true);
    expect(amountMatches(amountQuery("1000"), "100.00")).toBe(false);
    expect(amountMatches(amountQuery("300,5"), "-300.50")).toBe(true);
  });

  it("filters a ledger without changing its balances, and totals only what is shown", async () => {
    const s = await setup();
    await s.entry(D(-3), "founder_in", "1000", { projectId: s.a.id, comment: "аванс" });
    await s.entry(D(-2), "expense", "300", { projectId: s.a.id, entryTypeId: s.fuel.id, comment: "ёқилғи учун" });
    await s.entry(D(-1), "expense", "100", { projectId: s.a.id, entryTypeId: s.fuel.id, comment: "кутилмоқда" }, false);
    await s.entry(D(-1), "founder_in", "50", { comment: "умумий" });

    const whole = await ledger(db, s.kassa.id, D(-30), D(0));
    const expenses = await filteredLedger(db, s.kassa.id, readList({ kind: "expense" }, LEDGER_LIST));
    expect(expenses.rows.map((e) => e.amount)).toEqual(["300.00", "100.00"]);
    // The balance after each row, the opening and the closing stay those of the whole account.
    expect(expenses.rows[0]!.balanceAfter).toBe(whole.rows.find((e) => e.amount === "300.00")!.balanceAfter);
    expect([expenses.opening, expenses.closing]).toEqual([whole.opening, whole.closing]);
    expect(expenses.closing).toBe("750.00");
    // Drafts are shown but don't count in the totals.
    expect(expenses.shown).toEqual({ count: 2, in: "0.00", out: "300.00" });

    const search = (q: string, f: Record<string, string> = {}) => filteredLedger(db, s.kassa.id, readList({ q, ...f }, LEDGER_LIST)).then((x) => x.rows.map((e) => e.amount));
    expect(await search("УЧУН")).toEqual(["300.00"]);
    expect(await search("ёқилғи")).toEqual(["300.00", "100.00"]); // the type name counts too
    expect(await search("", { status: "draft" })).toEqual(["100.00"]);
    expect(await search("", { project: "none" })).toEqual(["50.00"]);
    expect(await search("", { project: s.a.id, sort: "amount", dir: "desc" })).toEqual(["1000.00", "300.00", "100.00"]);
    expect(await search("", { type: s.fuel.id })).toEqual(["300.00", "100.00"]);
    expect(await search("1000")).toEqual(["1000.00"]);
    // Dates narrow the period; the opening moves with it.
    const late = await filteredLedger(db, s.kassa.id, readList({ from: D(-1), to: D(0) }, LEDGER_LIST));
    expect(late.opening).toBe("700.00");
    expect(late.rows).toHaveLength(2);
    // A date in the future or a bad value is ignored.
    expect((await filteredLedger(db, s.kassa.id, readList({ to: D(5), kind: "nonsense" }, LEDGER_LIST))).to).toBe(D(0));
  });

  it("filters balances and loans", async () => {
    const s = await setup();
    await s.entry(D(-3), "founder_in", "1000", { projectId: s.a.id });
    const loan = await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(-1), amount: "400", dueDate: D(-1), reason: `ёқилғи ${s.tag}` });
    await approveLoan(db, s.owner.id, loan);
    await createLoan(db, s.owner.id, { lender: `p:${s.a.id}`, borrower: `p:${s.b.id}`, date: D(0), amount: "10", dueDate: D(30), reason: `қоралама ${s.tag}` });

    const balances = await listBalances(db, [s.en]);
    const mine = filterBalances(balances, readList({ q: s.tag, kind: "project", sort: "balance" }, BALANCE_LIST));
    expect(mine.map((b) => [b.name, b.balance])).toEqual([[s.b.name, "400.00"], [s.a.name, "600.00"]]);
    expect(filterBalances(balances, readList({ q: s.tag, sign: "negative" }, BALANCE_LIST))).toEqual([]);

    const loans = await listLoans(db, [s.en]);
    const by = (f: Record<string, string>) => filterLoans(loans, readList({ q: s.tag, ...f }, LOAN_LIST)).map((l) => l.amount);
    expect(by({})).toEqual(["10.00", "400.00"]);
    expect(by({ state: "overdue" })).toEqual(["400.00"]);
    expect(by({ state: "open" })).toEqual(["400.00"]);
    expect(by({ state: "draft" })).toEqual(["10.00"]);
    expect(by({ between: "yes" })).toEqual([]);
    expect(by({ sort: "amount", dir: "asc" })).toEqual(["10.00", "400.00"]);
    expect(by({ from: D(0) })).toEqual(["10.00"]);
  });

  it("filters the gap list", async () => {
    const s = await setup();
    await s.entry(D(-3), "founder_in", "777", { projectId: s.a.id, comment: `сверка ${s.tag}` });
    const all = await gaps(db, [s.en]);
    const mine = filterGaps(all, readList({ q: s.tag }, GAP_LIST));
    expect(mine.map((g) => [g.gap, g.source, g.amount])).toEqual([["no_documents", "cash", "777.00"]]);
    expect(filterGaps(all, readList({ q: s.tag, gap: "documents_pending" }, GAP_LIST))).toEqual([]);
    expect(filterGaps(all, readList({ q: s.tag, source: "bank" }, GAP_LIST))).toEqual([]);
    expect(filterGaps(all, readList({ q: s.tag, from: D(-2) }, GAP_LIST))).toEqual([]);
    const byAge = filterGaps(all, readList({ sort: "age", dir: "desc" }, GAP_LIST));
    expect(byAge.every((g, i) => i === 0 || byAge[i - 1]!.ageDays >= g.ageDays)).toBe(true);
  });
});
