// Клиент шаблона API для тестов на стенде. Пользователи — из backend/scripts/seed_test_data.js,
// их пароль — TEST_PASSWORD в .env в корне репозитория (образец — .env.example).
// Методы и их параметры типизированы контрактом: опечатка в имени параметра не соберётся.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import type { ApiAction, ApiError, ApiMethods, ApiResponse, ErrorCode } from "@training/types";

const ENV_FILE = new URL("../../../.env", import.meta.url);

if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const BASE_URL = process.env.HCM_URL ?? "http://127.0.0.1:8090";
const PASSWORD = process.env.TEST_PASSWORD ?? "";

if (PASSWORD === "") {
  throw new Error("Не задан пароль тестовых пользователей: TEST_PASSWORD в .env в корне репозитория (см. .env.example)");
}

/** Параметры метода чтения; у методов изменения их нет, у них тело. */
type Params<A extends ApiAction> = ApiMethods[A] extends { params: infer P } ? P : never;

export type TestUser =
  | "director" | "dev_head" | "dev1" | "dev2" | "front_lead" | "front1"
  | "sales_head" | "sales1" | "training_head" | "training1";

function apiUrl(action: string, params: object = {}): string {
  const query = new URLSearchParams({ object_code: "training_requests_api", action });

  for (const [name, value] of Object.entries(params)) {
    query.set(name, String(value));
  }

  return `${BASE_URL}/custom_web_template.html?${query}`;
}

function authHeader(user: TestUser): Record<string, string> {
  return { Authorization: `Basic ${btoa(`${user}:${PASSWORD}`)}` };
}

/** Метод чтения: параметры в строке запроса. */
export function apiGet<A extends ApiAction>(
  user: TestUser,
  action: A,
  params?: Partial<Params<A>>,
): Promise<Response> {
  return fetch(apiUrl(action, params), { headers: authHeader(user) });
}

/** Метод изменения: тело в JSON с заголовком Content-Type. Другой тип — как чужой сайт, API его отклонит. */
export function apiPost(
  user: TestUser,
  action: ApiAction,
  body: unknown,
  contentType = "application/json",
): Promise<Response> {
  return fetch(apiUrl(action), {
    method: "POST",
    headers: { ...authHeader(user), "Content-Type": contentType },
    body: JSON.stringify(body),
  });
}

async function parse<T>(response: Response): Promise<ApiResponse<T>> {
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  return (await response.json()) as ApiResponse<T>;
}

/** Успешный ответ: статус 200, ok и данные метода. */
export async function expectData<A extends ApiAction>(
  response: Response | Promise<Response>,
): Promise<ApiMethods[A]["result"]> {
  const resolved = await response;
  const result = await parse<ApiMethods[A]["result"]>(resolved);

  assert.equal(resolved.status, 200);
  assert.ok(result.ok, JSON.stringify(result));
  return result.data;
}

/** Ответ с ошибкой: HTTP-статус и код из контракта. Возвращает ошибку — для проверки полей. */
export async function expectError(
  response: Response | Promise<Response>,
  status: number,
  code: ErrorCode,
): Promise<ApiError> {
  const resolved = await response;
  const result = await parse<unknown>(resolved);

  assert.equal(resolved.status, status);
  assert.ok(!result.ok, JSON.stringify(result));
  assert.equal(result.error.code, code);
  return result.error;
}
