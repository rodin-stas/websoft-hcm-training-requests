import type { Browser, BrowserContext, Page } from "@playwright/test";
import type { ApiMethods, ApiResponse } from "@training/types";
import { API_URL } from "../src/api/client";

// Пользователи и пароль — из backend/scripts/seed_test_data.js. Входим через Basic-авторизацию:
// заголовок уходит с каждым запросом, форма входа портала не нужна.
const PASSWORD = "Test123!";

export const BASE_URL = process.env.HCM_URL ?? "http://127.0.0.1:8090";

function authorization(user: string): string {
  return `Basic ${btoa(`${user}:${PASSWORD}`)}`;
}

const contexts: BrowserContext[] = [];

/** Приложение в отдельном контексте браузера: у каждого пользователя своя сессия портала. */
export async function openApp(browser: Browser, user: string, path = "/my"): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: { Authorization: authorization(user) } });
  contexts.push(context);
  const page = await context.newPage();
  await page.goto(`/_wt/training_requests#${path}`);
  return page;
}

/** Закрыть всё, что открыл openApp: вызывать в afterEach. */
export async function closeApps(): Promise<void> {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
}

/** Подготовка данных и уборка за тестами — напрямую через API, без интерфейса. */
export async function apiPost<A extends "create" | "action">(
  user: string,
  action: A,
  body: ApiMethods[A]["body"],
): Promise<ApiResponse<ApiMethods[A]["result"]>> {
  const response = await fetch(`${BASE_URL}${API_URL}&action=${action}`, {
    method: "POST",
    headers: { Authorization: authorization(user), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as ApiResponse<ApiMethods[A]["result"]>;
}
