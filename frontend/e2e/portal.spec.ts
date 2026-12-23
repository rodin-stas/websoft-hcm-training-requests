import { expect, test } from "@playwright/test";
import { closeApps, openApp } from "./auth";

test.afterEach(closeApps);

test("приложение открывается в портале на весь экран", async ({ browser }) => {
  const page = await openApp(browser, "dev1");

  const app = page.locator(".training-requests-app");
  await expect(app.getByText("Внешнее обучение")).toBeVisible();
  await expect(app.getByRole("button", { name: "Новая заявка" })).toBeVisible();

  // Шапка портала на месте, а страница не прокручивается: прокрутка только внутри приложения.
  await expect(page.locator("header.header")).toBeVisible();
  const pageScrolls = await page.evaluate(
    () => document.scrollingElement!.scrollHeight > document.scrollingElement!.clientHeight,
  );
  expect(pageScrolls).toBe(false);
});

test("разделы видны по правам, чужой раздел по ссылке не открывается", async ({ browser }) => {
  const employee = await openApp(browser, "dev1", "/approvals");
  await expect(employee).toHaveURL(/#\/my$/);
  await expect(employee.getByRole("tab")).toHaveText(["Мои заявки"]);

  const manager = await openApp(browser, "dev_head");
  await expect(manager.getByRole("tab")).toHaveText(["Мои заявки", "Согласование", "Все заявки"]);

  const training = await openApp(browser, "training1");
  await expect(training.getByRole("tab")).toHaveText(["Мои заявки", "Согласование", "Все заявки"]);
});
