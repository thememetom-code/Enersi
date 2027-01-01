import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { csvRows, parseAmount, parseDate, parseStatement } from "@/domain/bank/parse";

const OURS = "20208000900123456001";
const ONE_C = `1CClientBankExchange
ВерсияФормата=1.03
Кодировка=Windows
ДатаНачала=01.12.2026
ДатаКонца=31.12.2026
РасчСчет=${OURS}
СекцияРасчСчет
ДатаНачала=01.12.2026
ДатаКонца=31.12.2026
РасчСчет=${OURS}
НачальныйОстаток=40000000.00
ВсегоПоступило=12000000.00
ВсегоСписано=2500000.00
КонечныйОстаток=49500000.00
КонецРасчСчет
СекцияДокумент=Платежное поручение
Номер=118
Дата=04.12.2026
Сумма=12000000.00
ПлательщикСчет=20208000500777000111
ПлательщикИНН=301234567
Плательщик1=ООО "Тошкент Қурилиш"
ПолучательСчет=${OURS}
ПолучательИНН=305000111
Получатель1=ENERSI
НазначениениеПлатежа=
НазначениеПлатежа=Оплата по договору № 45 за панели
ДатаПоступило=05.12.2026
КонецДокумента
СекцияДокумент=Платежное поручение
Номер=77
Дата=06.12.2026
Сумма=2500000.00
ПлательщикСчет=${OURS}
ПлательщикИНН=305000111
Плательщик1=ENERSI
ПолучательСчет=20208000100555000999
ПолучательИНН=302999888
Получатель1=ЧП "Metall Savdo"
НазначениеПлатежа=За профиль
НазначениеПлатежа1=счет 12
ДатаСписано=06.12.2026
КонецДокумента
КонецФайла
`;

describe("reading bank statements", () => {
  it("reads amounts and dates written in the usual ways", () => {
    expect(["1 234 567,89", "1,234,567.89", "1234567.89", "1.234.567,89", "12 000 000", "-500,5", "abc", ""].map(parseAmount))
      .toEqual(["1234567.89", "1234567.89", "1234567.89", "1234567.89", "12000000.00", "500.50", null, null]);
    expect(["05.12.2026", "5/12/2026", "2026-12-05", "31.02.2026", new Date(Date.UTC(2026, 11, 5)), 46361].map(parseDate))
      .toEqual(["2026-12-05", "2026-12-05", "2026-12-05", null, "2026-12-05", "2026-12-05"]);
  });

  it("reads the 1C exchange format in Windows-1251, with the direction from our account number", async () => {
    const buf = Buffer.from(new Uint8Array([...ONE_C].map((ch) => {
      const c = ch.codePointAt(0)!;
      if (c < 128) return c;
      if (c >= 0x410 && c <= 0x44f) return c - 0x410 + 0xc0;
      return ({ 0x401: 0xa8, 0x451: 0xb8, 0x2116: 0xb9, 0x49a: 0x8d, 0x49b: 0x9d } as Record<number, number>)[c] ?? 0x3f;
    })));
    const s = await parseStatement(buf, "vypiska.txt");
    expect(s).toMatchObject({ format: "1c", accountNumber: OURS, periodFrom: "2026-12-01", periodTo: "2026-12-31", openingBalance: "40000000.00", closingBalance: "49500000.00", skipped: 0 });
    expect(s.lines).toHaveLength(2);
    expect(s.lines[0]).toMatchObject({ date: "2026-12-05", direction: "in", amount: "12000000.00", docNumber: "118", counterpartyTaxId: "301234567", counterpartyAccount: "20208000500777000111", purpose: "Оплата по договору № 45 за панели" });
    expect(s.lines[1]).toMatchObject({ date: "2026-12-06", direction: "out", amount: "2500000.00", counterpartyName: 'ЧП "Metall Savdo"', counterpartyTaxId: "302999888", purpose: "За профиль счет 12" });
    // The same file read as UTF-8 gives the same lines, so overlapping statements find them again.
    const again = await parseStatement(Buffer.from(ONE_C, "utf8"), "x.txt");
    expect(again.lines.map((l) => l.hash)).toEqual(s.lines.map((l) => l.hash));
  });

  it("finds the columns of an Excel statement with a two-row heading in Uzbek", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Кўчирма");
    ws.addRow(["ҲИСОБВАРАҚ КЎЧИРМАСИ"]);
    ws.addRow([`Ҳисоб рақами: ${OURS}`]);
    ws.addRow(["Кириш қолдиғи", null, null, "40 000 000,00"]);
    ws.addRow([]);
    ws.addRow(["Сана", "Ҳужжат рақами", "Мижоз номи", "СТИР", "Ҳисоб рақами", "Сумма", null, "Тўлов мақсади"]);
    ws.addRow([null, null, null, null, null, "Дебет", "Кредит", null]);
    ws.addRow([new Date(Date.UTC(2026, 11, 5)), "118", "Тошкент Қурилиш", "301234567", "20208000500777000111", null, 12000000, "Шартнома 45"]);
    ws.addRow(["06.12.2026", "77", "Metall Savdo", 302999888, "20208000100555000999", "2 500 000,00", null, "Профиль"]);
    ws.addRow(["06.12.2026", null, "Банк", null, null, "15 000", null, "Комиссия"]);
    ws.addRow(["06.12.2026", null, "Банк", null, null, "15 000", null, "Комиссия"]);
    ws.addRow(["Жами айланма", null, null, null, null, "2 530 000", "12 000 000"]);
    ws.addRow(["Чиқиш қолдиғи", null, null, "49 470 000,00"]);
    const s = await parseStatement(Buffer.from(await wb.xlsx.writeBuffer()), "kochirma.xlsx");
    expect(s).toMatchObject({ format: "table", accountNumber: OURS, openingBalance: "40000000.00", closingBalance: "49470000.00", periodFrom: "2026-12-05", periodTo: "2026-12-06", skipped: 2 });
    expect(s.lines.map((l) => [l.date, l.direction, l.amount, l.counterpartyTaxId, l.purpose])).toEqual([
      ["2026-12-05", "in", "12000000.00", "301234567", "Шартнома 45"],
      ["2026-12-06", "out", "2500000.00", "302999888", "Профиль"],
      ["2026-12-06", "out", "15000.00", null, "Комиссия"],
      ["2026-12-06", "out", "15000.00", null, "Комиссия"],
    ]);
    // Two equal fees on one day stay two lines.
    expect(new Set(s.lines.map((l) => l.hash)).size).toBe(4);
  });

  it("reads a CSV with a signed amount column, and says when it can't find the columns", async () => {
    expect(csvRows('a;"b;c";d\r\n1;"say ""hi""";3\n')).toEqual([["a", "b;c", "d"], ["1", 'say "hi"', "3"]]);
    const csv = "Date;Amount;Name;Purpose\n05.12.2026;12000000;Client;Pay\n06.12.2026;-2500000,50;Supplier;Goods\n";
    const s = await parseStatement(Buffer.from(csv), "st.csv");
    expect(s.lines.map((l) => [l.direction, l.amount])).toEqual([["in", "12000000.00"], ["out", "2500000.50"]]);
    await expect(parseStatement(Buffer.from("x;y\n1;2\n"), "st.csv")).rejects.toMatchObject({ key: "bank.no_columns" });
    await expect(parseStatement(Buffer.from("x"), "st.xls")).rejects.toMatchObject({ key: "bank.old_excel" });
    await expect(parseStatement(Buffer.from("PK\u0003\u0004junk"), "st.xlsx")).rejects.toMatchObject({ key: "bank.bad_file" });
  });
});
