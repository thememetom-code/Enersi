import { describe, expect, it } from "vitest";
import { nameKey } from "./names";
import { normalizePhone, parseIdentifier } from "./identifiers";

describe("partner name keys", () => {
  it("treats the same name in either script, with or without legal form, as one", () => {
    expect(nameKey("«Кабел Олами» МЧЖ")).toBe("kabel olami");
    expect(nameKey('"Kabel Olami" MCHJ')).toBe("kabel olami");
    expect(nameKey("ООО Темир Профиль")).toBe(nameKey("Temir Profil"));
  });
});

describe("login identifiers", () => {
  it("normalises Uzbek phone numbers", () => {
    expect(normalizePhone("90 123 45 67")).toBe("+998901234567");
    expect(normalizePhone("+998 (90) 123-45-67")).toBe("+998901234567");
    expect(normalizePhone("12")).toBeNull();
  });
  it("tells email from phone", () => {
    expect(parseIdentifier(" Owner@Enersi.uz ")).toEqual({ email: "owner@enersi.uz" });
    expect(parseIdentifier("901234567")).toEqual({ phone: "+998901234567" });
  });
});
