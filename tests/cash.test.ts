import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { approvalRules, cashAccountCompanies, cashAccounts, cashEntries, cashEntryTypes, costCentres, partners, projects } from "@/db/schema";
import {
  approveEntry, balanceOf, cancelEntry, closeDay, createEntry, createTransfer, getEntry, ledger, listAccounts, listCloses, money,
  reopenDay, sumMoney, today,
} from "@/domain/cash";
import { listBalances } from "@/domain/balances";
import { UserError } from "@/domain/errors";
import {
  addOfficialEntry, cancelOfficial, gapTotals, gaps, linkUnmatched, markNotOfficial, markOfficialOnly, postToOfficial, setDocumentsStatus,
} from "@/domain/reconciliation";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
/** A rule the database raised; Drizzle keeps its message on `cause`. */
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
  return withActor(db, { userId: owner.id }, async (tx) => {
    const [kassa] = await tx.insert(cashAccounts).values({ name: `Касса ${tag}`, kind: "cash", ownership: "company", companyId: enersi }).returning();
    const [bank] = await tx.insert(cashAccounts).values({ name: `Банк ${tag}`, kind: "bank", ownership: "company", companyId: enersi }).returning();
    const [shared] = await tx.insert(cashAccounts).values({ name: `Асосий ${tag}`, kind: "cash", ownership: "shared" }).returning();
    await tx.insert(cashAccountCompanies).values([{ cashAccountId: shared!.id, companyId: enersi }, { cashAccountId: shared!.id, companyId: mf }]);
    const [project] = await tx.insert(projects).values({ companyId: enersi, name: `Объект ${tag}` }).returning();
    const [supplier] = await tx.insert(partners).values({ name: `Таъминотчи ${tag}`, isSupplier: true }).returning();
    const [customer] = await tx.insert(partners).values({ name: `Мижоз ${tag}`, isCustomer: true }).returning();
    const [fuel] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "fuel"));
    const [rent] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "rent"));
    const [other] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "other_expense"));
    const [office] = await tx.select().from(costCentres).where(sql`${costCentres.companyId} = ${enersi} and ${costCentres.code} = 'office'`);
    return { owner, enersi, mf, kassa: kassa!, bank: bank!, shared: shared!, project: project!, supplier: supplier!, customer: customer!, fuel: fuel!, rent: rent!, other: other!, office: office! };
  });
}

describe("money helpers", () => {
  it("reads amounts exactly and adds them without floats", () => {
    expect(money("1 250 000,5")).toBe("1250000.50");
    expect(money("0.10")).toBe("0.10");
    expect(() => money("0")).toThrow(UserError);
    expect(() => money("-5")).toThrow(UserError);
    expect(() => money("1.234")).toThrow(UserError);
    expect(sumMoney(["0.10", "0.20", "-0.05"])).toBe("0.25");
    expect(sumMoney(["-100.00", "40.50"])).toBe("-59.50");
  });
});

describe("cash ledger", () => {
  it("counts only approved entries, with the sign of their kind", async () => {
    const s = await setup();
    const inId = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-2), kind: "customer_in", amount: "1000", partnerId: s.customer.id, projectId: s.project.id });
    const outId = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-1), kind: "expense", amount: "150", entryTypeId: s.fuel.id, projectId: s.project.id });
    expect(await balanceOf(db, s.kassa.id)).toBe("0.00");
    await approveEntry(db, s.owner.id, inId);
    await approveEntry(db, s.owner.id, outId);
    expect(await balanceOf(db, s.kassa.id)).toBe("850.00");
    expect(await balanceOf(db, s.kassa.id, D(-2))).toBe("1000.00");
    const l = await ledger(db, s.kassa.id, D(-1), D(0));
    expect(l.opening).toBe("1000.00");
    expect(l.rows.map((r) => r.balanceAfter)).toEqual(["850.00"]);
    const pb = (await listBalances(db, [s.enersi])).find((p) => p.key === `p:${s.project.id}`)!;
    expect(pb).toMatchObject({ kind: "project", received: "1000.00", paid: "150.00", balance: "850.00" });
  });

  it("asks every cost for a destination the entry type allows, and 'other' for a comment", async () => {
    const s = await setup();
    const base = { accountId: s.kassa.id, companyId: s.enersi, date: D(0), kind: "expense", amount: "10" };
    await expect(createEntry(db, s.owner.id, { ...base, entryTypeId: s.fuel.id })).rejects.toMatchObject({ key: "cash.needs_destination" });
    await expect(createEntry(db, s.owner.id, { ...base, entryTypeId: s.rent.id, projectId: s.project.id })).rejects.toMatchObject({ key: "cash.place_not_allowed" });
    await expect(createEntry(db, s.owner.id, { ...base, entryTypeId: s.other.id, costCentreId: s.office.id })).rejects.toMatchObject({ key: "cash.needs_comment" });
    await createEntry(db, s.owner.id, { ...base, entryTypeId: s.rent.id, costCentreId: s.office.id });
    await expect(createEntry(db, s.owner.id, { ...base, kind: "supplier_out" })).rejects.toMatchObject({ key: "cash.needs_partner" });
    await expect(createEntry(db, s.owner.id, { ...base, kind: "salary" })).rejects.toMatchObject({ key: "cash.needs_payee" });
    await expect(createEntry(db, s.owner.id, { ...base, kind: "founder_in", date: D(3) })).rejects.toMatchObject({ key: "cash.future_date" });
  });

  it("keeps a shared kassa's entries to its companies and shows each company's share", async () => {
    const s = await setup();
    const owner = await companyId(db, "owner");
    await expect(createEntry(db, s.owner.id, { accountId: s.shared.id, companyId: owner, date: D(0), kind: "founder_in", amount: "5" })).rejects.toMatchObject({ key: "cash.wrong_company" });
    const a = await createEntry(db, s.owner.id, { accountId: s.shared.id, companyId: s.enersi, date: D(0), kind: "founder_in", amount: "300" });
    const b = await createEntry(db, s.owner.id, { accountId: s.shared.id, companyId: s.mf, date: D(0), kind: "supplier_out", amount: "500", partnerId: s.supplier.id });
    await approveEntry(db, s.owner.id, a);
    await approveEntry(db, s.owner.id, b);
    const acc = (await listAccounts(db, [s.enersi, s.mf])).find((x) => x.id === s.shared.id)!;
    expect(acc.balance).toBe("-200.00");
    expect(Object.fromEntries(acc.shares.map((x) => [x.companyId, x.balance]))).toEqual({ [s.enersi]: "300.00", [s.mf]: "-500.00" });
    // Even straight in the database, an entry can't use a company outside the kassa.
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.insert(cashEntries).values({ companyId: owner, cashAccountId: s.shared.id, entryDate: D(0), kind: "founder_in", amount: "1" }))).rejects.toMatchObject(rule(/account's companies/));
  });

  it("moves both sides of a transfer together and cancels an approved one by reversal", async () => {
    const s = await setup();
    const seed = await createEntry(db, s.owner.id, { accountId: s.bank.id, companyId: s.enersi, date: D(-3), kind: "founder_in", amount: "1000" });
    await approveEntry(db, s.owner.id, seed);
    await createTransfer(db, s.owner.id, { fromAccountId: s.bank.id, fromCompanyId: s.enersi, toAccountId: s.kassa.id, toCompanyId: s.enersi, date: D(-2), amount: "400" });
    const [side] = await db.select().from(cashEntries).where(sql`${cashEntries.cashAccountId} = ${s.kassa.id} and ${cashEntries.kind} = 'transfer_in'`);
    await approveEntry(db, s.owner.id, side!.id);
    expect(await balanceOf(db, s.bank.id)).toBe("600.00");
    expect(await balanceOf(db, s.kassa.id)).toBe("400.00");

    await expect(cancelEntry(db, s.owner.id, side!.id, " ")).rejects.toMatchObject({ key: "cash.needs_reason" });
    await cancelEntry(db, s.owner.id, side!.id, "нотўғри сумма");
    expect(await balanceOf(db, s.bank.id)).toBe("1000.00");
    expect(await balanceOf(db, s.kassa.id)).toBe("0.00");
    // The original day still shows the transfer; the reversal is on today.
    expect(await balanceOf(db, s.kassa.id, D(-1))).toBe("400.00");
    expect((await getEntry(db, side!.id))!.status).toBe("cancelled");
    await expect(cancelEntry(db, s.owner.id, side!.id, "яна")).rejects.toMatchObject({ key: "cash.already_cancelled" });
  });

  it("never lets an approved entry change or be deleted", async () => {
    const s = await setup();
    const id = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(0), kind: "founder_in", amount: "50" });
    await approveEntry(db, s.owner.id, id);
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.update(cashEntries).set({ amount: "5000" }).where(eq(cashEntries.id, id)))).rejects.toMatchObject(rule(/fixed/));
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.update(cashEntries).set({ status: "draft" }).where(eq(cashEntries.id, id)))).rejects.toMatchObject(rule(/fixed/));
    await expect(withActor(db, { userId: s.owner.id }, (tx) => tx.delete(cashEntries).where(eq(cashEntries.id, id)))).rejects.toThrow();
    // Official status doesn't move money, so it may still change.
    await withActor(db, { userId: s.owner.id }, (tx) => tx.update(cashEntries).set({ officialStatus: "no_documents", officialNote: "текширилди" }).where(eq(cashEntries.id, id)));
  });

  it("closes a day with the count, locks it, and reopens only with a reason, newest first", async () => {
    const s = await setup();
    const a = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-3), kind: "founder_in", amount: "700" });
    await expect(closeDay(db, s.owner.id, { accountId: s.kassa.id, day: D(-3), counted: "700" })).rejects.toMatchObject({ key: "cash.drafts_open" });
    await approveEntry(db, s.owner.id, a);
    await expect(closeDay(db, s.owner.id, { accountId: s.kassa.id, day: D(-3), counted: "690" })).rejects.toMatchObject({ key: "cash.difference_needs_note" });
    await closeDay(db, s.owner.id, { accountId: s.kassa.id, day: D(-3), counted: "690", note: "10 минг камомад" });
    await closeDay(db, s.owner.id, { accountId: s.kassa.id, day: D(-2), counted: "700" });
    const [latest, first] = await listCloses(db, s.kassa.id);
    expect(first).toMatchObject({ expected: "700.00", counted: "690.00", difference: "-10.00" });

    // Nothing lands in, or changes, a closed day.
    await expect(createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-3), kind: "founder_in", amount: "1" })).rejects.toMatchObject(rule(/closed/));
    await expect(cancelEntry(db, s.owner.id, a, "хато")).rejects.toMatchObject(rule(/closed/));
    await expect(reopenDay(db, s.owner.id, first!.id, "тузатиш")).rejects.toMatchObject({ key: "cash.reopen_latest" });
    await expect(reopenDay(db, s.owner.id, latest!.id, "")).rejects.toMatchObject({ key: "cash.needs_reason" });
    await reopenDay(db, s.owner.id, latest!.id, "тузатиш");
    await reopenDay(db, s.owner.id, first!.id, "тузатиш");
    await cancelEntry(db, s.owner.id, a, "хато");
    expect(await balanceOf(db, s.kassa.id)).toBe("0.00");
  });

  it("needs a second person to approve above the owner's limit", async () => {
    const s = await setup();
    const other = await makeUser(db, [{ company: "enersi", role: "accountant" }], "Checker");
    await withActor(db, { userId: s.owner.id }, (tx) => tx.insert(approvalRules).values({ area: "cash", action: "approve", companyId: s.enersi, minAmount: "1000000" }));
    const small = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(0), kind: "founder_out", amount: "999999" });
    const big = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(0), kind: "founder_out", amount: "1000000" });
    await approveEntry(db, s.owner.id, small);
    await expect(approveEntry(db, s.owner.id, big)).rejects.toMatchObject({ key: "cash.needs_second_person" });
    await approveEntry(db, other.id, big);
    await withActor(db, { userId: s.owner.id }, (tx) => tx.update(approvalRules).set({ archivedAt: new Date() }).where(eq(approvalRules.companyId, s.enersi)));
  });
});

describe("reconciliation", () => {
  async function approved(s: Awaited<ReturnType<typeof setup>>, amount: string, extra: Partial<Parameters<typeof createEntry>[2]> = {}) {
    const id = await createEntry(db, s.owner.id, { accountId: s.kassa.id, companyId: s.enersi, date: D(-1), kind: "supplier_out", amount, partnerId: s.supplier.id, ...extra });
    await approveEntry(db, s.owner.id, id);
    return id;
  }
  const gapOf = async (id: string) => (await gaps(db, [await companyId(db, "enersi")])).find((g) => g.id === id);

  it("lists every approved record until it is posted in full or marked not for the official books", async () => {
    const s = await setup();
    const a = await approved(s, "1200");
    expect(await gapOf(a)).toMatchObject({ gap: "no_documents", amount: "1200.00" });

    await expect(setDocumentsStatus(db, s.owner.id, a, { status: "documents_pending" }, false)).rejects.toMatchObject({ key: "cash.bad_date" });
    await setDocumentsStatus(db, s.owner.id, a, { status: "documents_pending", dueDate: D(-1), responsibleId: s.owner.id }, false);
    expect(await gapOf(a)).toMatchObject({ gap: "documents_pending", overdue: true, responsibleName: "Owner" });

    // Posted for less than was paid: the difference stays in view.
    const o = await postToOfficial(db, s.owner.id, { links: [{ cashEntryId: a, amount: "1000" }], date: D(0), debitAccount: "6010", creditAccount: "5010", documentRef: "ЭСФ 17" });
    expect(await gapOf(a)).toMatchObject({ gap: "difference", posted: "1000.00", difference: "200.00" });
    await postToOfficial(db, s.owner.id, { links: [{ cashEntryId: a, amount: "200" }], date: D(0) });
    expect(await gapOf(a)).toBeUndefined();

    // Cancelling an official entry puts the record back in the list as far as it is no longer covered.
    await expect(cancelOfficial(db, s.owner.id, o, "")).rejects.toMatchObject({ key: "cash.needs_reason" });
    await cancelOfficial(db, s.owner.id, o, "нотўғри ҳисоб");
    expect(await gapOf(a)).toMatchObject({ gap: "difference", difference: "1000.00" });

    const b = await approved(s, "50");
    await expect(markNotOfficial(db, s.owner.id, b, " ")).rejects.toMatchObject({ key: "cash.needs_reason" });
    await markNotOfficial(db, s.owner.id, b, "ички ўтказма");
    expect(await gapOf(b)).toBeUndefined();
    await expect(setDocumentsStatus(db, s.owner.id, b, { status: "no_documents" }, false)).rejects.toMatchObject({ key: "error.forbidden" });
    await expect(postToOfficial(db, s.owner.id, { links: [{ cashEntryId: b, amount: "50" }], date: D(0) })).rejects.toMatchObject({ key: "rec.not_official_error" });
  });

  it("lets an unposted record and its reversal cancel out, but a posted one's reversal needs posting", async () => {
    const s = await setup();
    const a = await approved(s, "300");
    await cancelEntry(db, s.owner.id, a, "хато");
    const [revA] = await db.select().from(cashEntries).where(eq(cashEntries.reversalOfId, a));
    const list = await gaps(db, [s.enersi]);
    expect(list.filter((g) => g.id === a || g.id === revA!.id)).toEqual([]);

    const b = await approved(s, "400");
    await postToOfficial(db, s.owner.id, { links: [{ cashEntryId: b, amount: "400" }], date: D(0) });
    await cancelEntry(db, s.owner.id, b, "қайтарилди");
    const [rev] = await db.select().from(cashEntries).where(eq(cashEntries.reversalOfId, b));
    expect(await gapOf(b)).toBeUndefined();
    expect(await gapOf(rev!.id)).toMatchObject({ gap: "no_documents", amount: "400.00" });
  });

  it("shows an official entry with no management record until one is linked or it is marked official only", async () => {
    const s = await setup();
    const u = await addOfficialEntry(db, s.owner.id, "unmatched", { companyId: s.enersi, date: D(-2), amount: "75", description: "Банк кўчирмаси: комиссия" });
    expect(await gapOf(u)).toMatchObject({ gap: "management_missing", source: "official" });
    const e = await approved(s, "75");
    await linkUnmatched(db, s.owner.id, u, e);
    expect(await gapOf(u)).toBeUndefined();
    expect(await gapOf(e)).toBeUndefined();

    const v = await addOfficialEntry(db, s.owner.id, "unmatched", { companyId: s.enersi, date: D(-2), amount: "20" });
    await markOfficialOnly(db, s.owner.id, v, "курс фарқи");
    expect(await gapOf(v)).toBeUndefined();
    await expect(addOfficialEntry(db, s.owner.id, "official_only", { companyId: s.enersi, date: D(0), amount: "1" })).rejects.toMatchObject({ key: "cash.needs_reason" });
    expect(gapTotals(await gaps(db, [s.enersi])).length).toBeGreaterThan(0);
  });
});
