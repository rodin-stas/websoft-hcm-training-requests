import { defineConfig } from "@playwright/test";

// Сквозные тесты идут на стенде: страница приложения внутри настоящего портала.
// Браузер — установленный Google Chrome, отдельный скачивать не нужно.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.HCM_URL ?? "http://127.0.0.1:8090",
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
  },
});
