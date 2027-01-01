import { expect, test } from "@playwright/test";
import { E2E_CASHIER, E2E_KASSA } from "./global-setup";

test("a wrong password is refused with a plain message", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Электрон почта ёки телефон").fill(E2E_CASHIER.email);
  await page.getByLabel("Парол").fill("not the password");
  await page.getByRole("button", { name: "Кириш" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Логин ёки парол нотўғри.");
});

test("a cashier signs in, sees only Metal Flow and their pages, and signs out", async ({ page }) => {
  await page.goto("/companies");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Электрон почта ёки телефон").fill(E2E_CASHIER.email);
  await page.getByLabel("Парол").fill(E2E_CASHIER.password);
  await page.getByRole("button", { name: "Кириш" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Бош саҳифа" })).toBeVisible();
  await expect(page.getByText("Metal Flow", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Асосий меню" });
  await expect(nav.getByRole("link")).toHaveText(["Бош саҳифа", "Ҳамкорлар", "Касса ва банк", "Ҳужжатлар назорати", "Йўналишлар ва турлар"]);
  expect((await page.goto("/users"))!.status()).toBe(404);
  await page.goto("/");
  await page.getByRole("button", { name: "Чиқиш" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a cashier enters an expense as a draft that someone else approves", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Электрон почта ёки телефон").fill(E2E_CASHIER.email);
  await page.getByLabel("Парол").fill(E2E_CASHIER.password);
  await page.getByRole("button", { name: "Кириш" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Бош саҳифа" })).toBeVisible();
  await page.goto("/cash");
  await page.getByRole("link", { name: E2E_KASSA }).click();
  await expect(page.getByRole("heading", { level: 1, name: E2E_KASSA })).toBeVisible();
  // The entry form (the ledger's filter bar has an "Ёзув тури" too; only this form has the payee field).
  const form = page.locator("form", { has: page.getByLabel("Кимга ёки кимдан") });
  await form.getByLabel("Ёзув тури").selectOption({ label: "Харажат" });
  await form.getByLabel("Сумма, сўм").fill("150 000");
  await form.getByLabel("Харажат ёки даромад тури").selectOption({ label: "Ёқилғи" });
  await form.getByLabel("Ички харажат маркази").selectOption({ label: "Цех (Кўк Терак) (Metal Flow)" });
  await form.getByLabel("Изоҳ").fill("e2e ёқилғи");
  await form.getByRole("button", { name: "Сақлаш" }).click();
  await expect(page.getByRole("status")).toHaveText("Сақланди");
  const row = page.getByRole("row", { name: /e2e ёқилғи/ }).last();
  await expect(row).toContainText("150 000");
  await expect(row).toContainText("Қоралама");
  await expect(row.getByRole("button", { name: "Тасдиқлаш" })).toHaveCount(0);
});
