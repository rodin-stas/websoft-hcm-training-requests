import { defineConfig } from "@playwright/test";
import { BASE_URL } from "./e2e/auth";

// Сквозные тесты идут на стенде: страница приложения внутри настоящего портала.
// Браузер — установленный Google Chrome, отдельный скачивать не нужно.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
  },
});
