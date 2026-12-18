import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatMoney, formatQty, todayTashkent } from "./format";

describe("format", () => {
  it("groups so'm with spaces and keeps exact decimals", () => {
    expect(formatMoney("1204500000.00")).toBe("1\u00a0204\u00a0500\u00a0000");
    expect(formatMoney("-4800000.50")).toBe("−4\u00a0800\u00a0000,50");
    expect(formatMoney(null)).toBe("—");
  });
  it("keeps quantities exact: 6.3 stays 6,3", () => {
    expect(formatQty("6.3000")).toBe("6,3");
    expect(formatQty("6300.0000")).toBe("6\u00a0300");
  });
  it("shows business dates as typed and moments in Tashkent time", () => {
    expect(formatDate("2026-12-17")).toBe("17.12.2026");
    expect(formatDateTime(new Date("2026-12-17T21:30:00Z"))).toBe("18.12.2026 02:30");
    expect(todayTashkent(new Date("2026-12-17T20:00:00Z"))).toBe("2026-12-18");
  });
});
