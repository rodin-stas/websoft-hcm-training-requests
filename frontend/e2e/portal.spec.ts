import { expect, test } from "@playwright/test";
import { loginAs } from "./auth";

test("приложение открывается в портале на весь экран и достаёт до API", async ({ page }) => {
  await loginAs(page, "dev1");
  await page.goto("/_wt/training_requests");

  const app = page.locator(".training-requests-app");
  await expect(app.getByText("Заявки на внешнее обучение")).toBeVisible();
  await expect(app.getByText('"ok":true')).toBeVisible();

  // Шапка портала на месте, а страница не прокручивается: прокрутка только внутри приложения.
  await expect(page.locator("header.header")).toBeVisible();
  const pageScrolls = await page.evaluate(
    () => document.scrollingElement!.scrollHeight > document.scrollingElement!.clientHeight,
  );
  expect(pageScrolls).toBe(false);
});
