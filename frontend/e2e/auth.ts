import type { Page } from "@playwright/test";

// Пользователи и пароль — из backend/scripts/seed_test_data.js. Входим через Basic-авторизацию:
// заголовок уходит с каждым запросом, форма входа портала не нужна.
const PASSWORD = "Test123!";

export async function loginAs(page: Page, user: string): Promise<void> {
  await page.setExtraHTTPHeaders({ Authorization: `Basic ${btoa(`${user}:${PASSWORD}`)}` });
}
