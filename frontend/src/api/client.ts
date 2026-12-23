import type { ApiAction, ApiError, ApiMethods, ApiResponse } from "@training/types";

// Шаблон API в портале. Запрос идёт с куками сессии портала, отдельная авторизация не нужна.
export const API_URL = "/custom_web_template.html?object_code=training_requests_api";

type ActionOf<M extends "GET" | "POST"> = {
  [A in ApiAction]: ApiMethods[A]["method"] extends M ? A : never;
}[ApiAction];

type GetAction = ActionOf<"GET">;
type PostAction = ActionOf<"POST">;
type ParamsOf<A extends GetAction> = ApiMethods[A]["params"];
type BodyOf<A extends PostAction> = ApiMethods[A]["body"];
type ResultOf<A extends ApiAction> = ApiMethods[A]["result"];

/** Отказ API: код и текст для пользователя, у ошибки проверки — ещё и ошибки по полям. */
export class ApiFailure extends Error {
  readonly error: ApiError;

  constructor(error: ApiError) {
    super(error.message);
    this.error = error;
  }
}

/** Текст ошибки для пользователя. */
export function errorText(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Что-то пошло не так";
}

/** Чтение. Пустые параметры в строку запроса не попадают. */
export function apiGet<A extends GetAction>(action: A, params: ParamsOf<A>): Promise<ResultOf<A>> {
  const query = new URLSearchParams({ action });
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  }
  return send(`${API_URL}&${query.toString()}`, { method: "GET" });
}

/** Изменение. Тип тела обязателен: сервер принимает POST только с application/json (защита от CSRF). */
export function apiPost<A extends PostAction>(action: A, body: BodyOf<A>): Promise<ResultOf<A>> {
  return send(`${API_URL}&action=${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function send<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, credentials: "same-origin" });
  } catch {
    throw new ApiFailure({ code: "internal", message: "Нет связи с сервером" });
  }

  // Вместо JSON портал может отдать свою страницу. Без сессии это 401 со скриптом перехода
  // на страницу входа: шаблон API до запроса даже не доходит.
  let answer: ApiResponse<T>;
  try {
    answer = (await response.json()) as ApiResponse<T>;
  } catch {
    const message =
      response.status === 401 || response.ok || response.redirected
        ? "Сессия портала истекла, обновите страницу"
        : `Сервер ответил ошибкой ${response.status}`;
    throw new ApiFailure({ code: "internal", message });
  }

  if (!answer.ok) {
    throw new ApiFailure(answer.error);
  }
  return answer.data;
}
