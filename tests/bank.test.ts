import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withActor } from "@/db/client";
import { bankImports, bankLines, cashAccounts, cashEntries, cashEntryTypes, partners, projects } from "@/db/schema";
import { BANK_LINE_LIST, entryForLine, ignoreLine, importStatement, linkLine, listImports, listLines, unlinkLine } from "@/domain/bank/statements";
import { approveEntry, cancelEntry, createEntry } from "@/domain/cash";
import { gaps } from "@/domain/reconciliation";
import { readList } from "@/lib/list";
import { testDb } from "./db";
import { companyId, makeUser } from "./helpers";

const db = testDb();
const ALL_LINES = readList({ status: "all" }, BANK_LINE_LIST);
const rule = (re: RegExp) => ({ cause: { message: expect.stringMatching(re) } });
const rnd = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

type Doc = { no: string; date: string; amount: string; out: boolean; tin?: string; name: string; purpose: string };
function oneC(ours: string, from: string, to: string, opening: string, closing: string, docs: Doc[]) {
  const d = docs.map((x) => `СекцияДокумент=Платежное поручение
Номер=${x.no}
Дата=${x.date}
Сумма=${x.amount}
ПлательщикСчет=${x.out ? ours : "20208000500777000111"}
${x.out ? "" : `ПлательщикИНН=${x.tin ?? ""}\nПлательщик1=${x.name}`}
ПолучательСчет=${x.out ? "20208000100555000999" : ours}
${x.out ? `ПолучательИНН=${x.tin ?? ""}\nПолучатель1=${x.name}` : ""}
НазначениеПлатежа=${x.purpose}
${x.out ? "ДатаСписано" : "ДатаПоступило"}=${x.date}
КонецДокумента`).join("\n");
  return Buffer.from(`1CClientBankExchange
ВерсияФормата=1.03
СекцияРасчСчет
ДатаНачала=${from}
ДатаКонца=${to}
РасчСчет=${ours}
НачальныйОстаток=${opening}
КонечныйОстаток=${closing}
КонецРасчСчет
${d}
КонецФайла
`);
}

async function setup() {
  const acc = await makeUser(db, [{ company: "enersi", role: "accountant" }], "Accountant");
  const cashier = await makeUser(db, [{ company: "enersi", role: "cashier" }], "Cashier");
  const en = await companyId(db, "enersi");
  const tin = rnd(9);
  const ours = `2020800090${rnd(10)}`;
  const s = await withActor(db, { userId: acc.id }, async (tx) => {
    const [bank] = await tx.insert(cashAccounts).values({ name: `Банк ${rnd(5)}`, kind: "bank", ownership: "company", companyId: en }).returning();
    const [client] = await tx.insert(partners).values({ name: `Мижоз ${tin}`, taxId: tin }).returning();
    const [p] = await tx.insert(projects).values({ companyId: en, name: `Лойиҳа ${rnd(5)}` }).returning();
    const [fee] = await tx.select().from(cashEntryTypes).where(eq(cashEntryTypes.code, "fuel"));
    return { bank: bank!, client: client!, project: p!, fee: fee! };
  });
  return { acc, cashier, en, tin, ours, ...s };
}

describe("bank statements", () => {
  it("matches lines to entries, drafts known partners, and leaves the rest for a person", async () => {
    const s = await setup();
    // A founder top-up already entered and approved two days after the bank's date still matches.
    const top = await createEntry(db, s.cashier.id, { accountId: s.bank.id, companyId: s.en, date: "2026-12-04", kind: "founder_in", amount: "5000000" });
    await approveEntry(db, s.acc.id, top);
    const file = oneC(s.ours, "01.12.2026", "10.12.2026", "0.00", "16485000.00", [
      { no: "1", date: "02.12.2026", amount: "5000000.00", out: false, name: "Асосчи", purpose: "Ҳисобни тўлдириш" },
      { no: "2", date: "05.12.2026", amount: "12000000.00", out: false, tin: s.tin, name: "Мижоз", purpose: "Шартнома 45 бўйича" },
      { no: "3", date: "06.12.2026", amount: "15000.00", out: true, name: "Банк", purpose: "Комиссия" },
      { no: "4", date: "07.12.2026", amount: "500000.00", out: true, name: "Ёқилғи шохобчаси", purpose: "Ёқилғи" },
    ]);
    const r = await importStatement(db, s.acc.id, s.bank.id, { name: "dec.txt", bytes: file });
    expect(r).toMatchObject({ lines: 4, fresh: 4, matched: 1, drafts: 1, unmatched: 2 });
    const [acc] = await db.select().from(cashAccounts).where(eq(cashAccounts.id, s.bank.id));
    expect(acc!.bankAccountNumber).toBe(s.ours);

    const lines = await listLines(db, s.bank.id, ALL_LINES);
    const byNo = (n: string) => lines.find((l) => l.docNumber === n)!;
    expect(byNo("1")).toMatchObject({ status: "matched", cashEntryId: top });
    expect(byNo("2")).toMatchObject({ status: "matched", partnerId: s.client.id });
    expect(byNo("2").entry).toMatchObject({ kind: "customer_in", status: "draft", partnerId: s.client.id, amount: "12000000.00", entryDate: "2026-12-05" });

    // The page's filters: unmatched lines by default, then direction, search (text, tax number, amount), dates and sort.
    const view = (f: Record<string, string>) => listLines(db, s.bank.id, readList(f, BANK_LINE_LIST)).then((x) => x.map((l) => l.docNumber));
    expect(await view({})).toEqual(["4", "3"]);
    expect(await view({ status: "matched", sort: "amount", dir: "desc" })).toEqual(["2", "1"]);
    expect(await view({ status: "all", direction: "in", sort: "date", dir: "asc" })).toEqual(["1", "2"]);
    expect(await view({ status: "all", q: "комиссия" })).toEqual(["3"]);
    expect(await view({ status: "all", q: s.tin })).toEqual(["2"]);
    expect(await view({ status: "all", q: "12 000 000" })).toEqual(["2"]);
    expect(await view({ status: "all", q: "15000" })).toEqual(["3"]);
    expect(await view({ status: "all", from: "2026-12-06", to: "2026-12-06" })).toEqual(["3"]);
    expect((await listLines(db, s.bank.id, readList({}, BANK_LINE_LIST), { all: true })).every((l) => l.suggestions.length === 0)).toBe(true);

    // The reconciliation view shows what the bank did that nobody recorded, including the draft.
    const missing = (await gaps(db, [s.en])).filter((g) => g.source === "bank" && g.accountId === s.bank.id);
    expect(missing.map((g) => g.amount).sort()).toEqual(["12000000.00", "15000.00", "500000.00"]);

    // A person enters the fuel line; the direction must fit.
    await expect(entryForLine(db, s.cashier.id, byNo("4").id, { companyId: s.en, kind: "founder_in" })).rejects.toMatchObject({ key: "bank.wrong_direction" });
    const fuel = await entryForLine(db, s.cashier.id, byNo("4").id, { companyId: s.en, kind: "expense", entryTypeId: s.fee.id, projectId: s.project.id });
    const [fe] = await db.select().from(cashEntries).where(eq(cashEntries.id, fuel));
    expect(fe).toMatchObject({ entryDate: "2026-12-07", amount: "500000.00", comment: "Ёқилғи", status: "draft" });

    // The fee: ignoring needs a reason; linking needs the same amount.
    await expect(ignoreLine(db, s.acc.id, byNo("3").id, " ")).rejects.toMatchObject({ key: "cash.needs_reason" });
    await expect(linkLine(db, s.acc.id, byNo("1").id, top)).rejects.toMatchObject({ key: "bank.line_done" });
    await unlinkLine(db, s.acc.id, byNo("1").id);
    await expect(linkLine(db, s.acc.id, byNo("3").id, top)).rejects.toMatchObject({ key: "bank.amount_differs" });
    await linkLine(db, s.acc.id, byNo("1").id, top);

    // A bank line's figures never change.
    await expect(withActor(db, { userId: s.acc.id }, (tx) => tx.update(bankLines).set({ amount: "1" }).where(eq(bankLines.id, byNo("3").id)))).rejects.toMatchObject(rule(/fixed/));
    await expect(withActor(db, { userId: s.acc.id }, (tx) => tx.delete(bankLines).where(eq(bankLines.id, byNo("3").id)))).rejects.toThrow();

    // Cancelling the matched entry sends its line back to wait for the right record.
    await cancelEntry(db, s.acc.id, top, "нотўғри киритилган", "2026-12-10");
    expect((await listLines(db, s.bank.id, ALL_LINES)).find((l) => l.docNumber === "1")).toMatchObject({ status: "unmatched", cashEntryId: null });
  });

  it("skips a file loaded before and lines from an overlapping statement, and checks the account number", async () => {
    const s = await setup();
    const a = { no: "10", date: "03.12.2026", amount: "700000.00", out: false, name: "X", purpose: "A" };
    const b = { no: "11", date: "04.12.2026", amount: "300000.00", out: true, name: "Y", purpose: "B" };
    const first = oneC(s.ours, "01.12.2026", "03.12.2026", "0.00", "700000.00", [a]);
    await importStatement(db, s.acc.id, s.bank.id, { name: "1.txt", bytes: first });
    await expect(importStatement(db, s.acc.id, s.bank.id, { name: "1-copy.txt", bytes: first })).rejects.toMatchObject({ key: "bank.same_file" });
    const r = await importStatement(db, s.acc.id, s.bank.id, { name: "2.txt", bytes: oneC(s.ours, "01.12.2026", "04.12.2026", "0.00", "400000.00", [a, b]) });
    expect(r).toMatchObject({ lines: 2, fresh: 1 });
    expect(await listLines(db, s.bank.id, ALL_LINES)).toHaveLength(2);

    await expect(importStatement(db, s.acc.id, s.bank.id, { name: "3.txt", bytes: oneC(`2020800090${rnd(10)}`, "05.12.2026", "05.12.2026", "0", "0", [b]) }))
      .rejects.toMatchObject({ key: "bank.wrong_account", params: { number: s.ours } });
    const [kassa] = await withActor(db, { userId: s.acc.id }, (tx) => tx.insert(cashAccounts).values({ name: `Касса ${rnd(4)}`, kind: "cash", ownership: "company", companyId: s.en }).returning());
    await expect(importStatement(db, s.acc.id, kassa!.id, { name: "4.txt", bytes: first })).rejects.toMatchObject({ key: "bank.not_bank" });
    const [other] = await withActor(db, { userId: s.acc.id }, (tx) => tx.insert(cashAccounts).values({ name: `Банк 2 ${rnd(4)}`, kind: "bank", ownership: "company", companyId: s.en }).returning());
    await expect(importStatement(db, s.acc.id, other!.id, { name: "5.txt", bytes: first })).rejects.toMatchObject({ key: "bank.number_elsewhere" });
    // The import record itself is fixed.
    const [imp] = await db.select().from(bankImports).where(eq(bankImports.cashAccountId, s.bank.id)).limit(1);
    await expect(withActor(db, { userId: s.acc.id }, (tx) => tx.update(bankImports).set({ closingBalance: "1" }).where(eq(bankImports.id, imp!.id)))).rejects.toMatchObject(rule(/fixed/));
  });

  it("compares the bank's balances with the app's, and leaves ties for a person", async () => {
    const s = await setup();
    for (const d of ["2026-12-02", "2026-12-04"]) {
      const id = await createEntry(db, s.cashier.id, { accountId: s.bank.id, companyId: s.en, date: d, kind: "founder_in", amount: "100" });
      await approveEntry(db, s.acc.id, id);
    }
    // One bank line of 100 on the 3rd sits between two equal entries, one day either side: a tie.
    const r = await importStatement(db, s.acc.id, s.bank.id, { name: "b.txt", bytes: oneC(s.ours, "01.12.2026", "05.12.2026", "0.00", "150.00", [
      { no: "1", date: "03.12.2026", amount: "100.00", out: false, name: "Асосчи", purpose: "Тўлдириш" },
    ]) });
    expect(r).toMatchObject({ matched: 0, unmatched: 1 });
    const [line] = await listLines(db, s.bank.id, ALL_LINES);
    expect(line!.suggestions).toHaveLength(2);
    const [imp] = await listImports(db, s.bank.id);
    expect(imp).toMatchObject({ openingBalance: "0.00", appOpening: "0.00", closingBalance: "150.00", appClosing: "200.00", closingDiff: "-50.00" });
  });
});
