// Клиент шаблона API для тестов на стенде. Пользователи и пароль — из backend/scripts/seed_test_data.js.
const BASE_URL = process.env.HCM_URL ?? "http://127.0.0.1:8090";
const PASSWORD = "Test123!";

export type TestUser =
  | "director" | "dev_head" | "dev1" | "dev2" | "front_lead" | "front1"
  | "sales_head" | "sales1" | "training_head" | "training1";

export async function callApi(user: TestUser, action: string, body?: unknown): Promise<Response> {
  const url = `${BASE_URL}/custom_web_template.html?object_code=training_requests_api&action=${action}`;
  return fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Basic ${btoa(`${user}:${PASSWORD}`)}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
