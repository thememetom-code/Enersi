import { describe, expect, it } from "vitest";
import { toLatin } from "./translit";
import { translate } from "./index";

describe("toLatin", () => {
  it.each([
    ["Бош саҳифа", "Bosh sahifa"],
    ["Ўзгаришлар тарихи", "Oʻzgarishlar tarixi"],
    ["Ғалла", "Gʻalla"],
    ["Ер", "Yer"],
    ["Касса ва банк", "Kassa va bank"],
    ["Шарт", "Shart"],
    ["ШАРТНОМА", "SHARTNOMA"],
    ["Таъминотчи", "Taʼminotchi"],
    ["Цех бошлиғи", "Sex boshligʻi"],
    ["Тошкент вилояти", "Toshkent viloyati"],
    ["НАЗОРАТ", "NAZORAT"],
    ["СТИР", "STIR"],
    ["Метал Flow 2026", "Metal Flow 2026"],
  ])("%s → %s", (cyr, lat) => {
    expect(toLatin(cyr)).toBe(lat);
  });

  it("fills values into texts in both scripts", () => {
    expect(translate("cyrl", "error.password_short", { min: 10 })).toBe("Парол камида 10 белгидан иборат бўлсин.");
    expect(translate("latn", "error.password_short", { min: 10 })).toBe("Parol kamida 10 belgidan iborat boʻlsin.");
  });
});
