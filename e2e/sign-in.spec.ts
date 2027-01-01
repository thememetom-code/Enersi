import { expect, test } from "@playwright/test";
import { E2E_CASHIER } from "./global-setup";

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
  await expect(nav.getByRole("link")).toHaveText(["Бош саҳифа", "Ҳамкорлар", "Йўналишлар ва турлар"]);
  expect((await page.goto("/users"))!.status()).toBe(404);
  await page.goto("/");
  await page.getByRole("button", { name: "Чиқиш" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
