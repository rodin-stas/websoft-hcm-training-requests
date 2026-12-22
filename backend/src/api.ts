/// @html

// Шаблон API заявок на внешнее обучение:
// /custom_web_template.html?object_code=training_requests_api&action=<метод>.
//
// Шаблон только разбирает запрос, проверяет метод HTTP и собирает ответ. Права, выборки и правила —
// в библиотеках lib/. Методы, параметры и ответы описаны в контракте types/index.d.ts.
// curUserID и curUser задаёт платформа до запуска кода шаблона: без входа сюда не попасть.

import type {
  ApiAction,
  ApiError,
  ApiMethods,
  ApiResponse,
  ErrorCode,
  FieldErrors,
  ListScope,
  Status,
} from "@training/types";
import type { Viewer } from "./lib/access";

type Access = typeof import("./lib/access");
type Budget = typeof import("./lib/budget");
type Log = typeof import("./lib/log");
type Requests = typeof import("./lib/requests");

/** Ответ шаблона: HTTP-статус и тело по контракту. */
interface Reply {
  status: number;
  body: ApiResponse<unknown>;
}

/**
 * Готовые методы и их метод HTTP. Тип связан с контрактом: опечатка в имени или GET вместо POST
 * не соберётся. Когда будут готовы все методы, «?» убрать — тогда сборка потребует полный список.
 */
const HTTP_METHODS: { [A in ApiAction]?: ApiMethods[A]["method"] } = {
  me: "GET",
  list: "GET",
  get: "GET",
  budget: "GET",
};

// Допустимые значения параметров списка. Record по типу из контракта: новое значение в контракте
// без правки здесь не соберётся.
const LIST_SCOPES: Record<ListScope, true> = { my: true, pending: true, decided: true, all: true };
const STATUSES: Record<Status, true> = { waiting: true, approved: true, rejected: true, cancelled: true };

function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/** HTTP-статус для кода ошибки: дублирует результат для журналов и инструментов браузера. */
function httpStatus(code: ErrorCode): number {
  switch (code) {
    case "validation":
      return 400;
    case "forbidden":
      return 403;
    case "not_found":
      return 404;
    case "wrong_stage":
    case "budget_exceeded":
    case "no_budget":
    case "no_manager":
      return 409;
    default:
      return 500;
  }
}

function success(data: unknown): Reply {
  return { status: 200, body: { ok: true, data: data } };
}

function failure(code: ErrorCode, message: string, fields?: FieldErrors): Reply {
  const error: ApiError = { code: code, message: message };

  if (fields != undefined) {
    error.fields = fields;
  }

  return { status: httpStatus(code), body: { ok: false, error: error } };
}

/**
 * Параметр строки запроса; нет параметра — пустая строка.
 * HCM 2025.2 приводит имена параметров к нижнему регистру (pageSize приходит как pagesize),
 * а GetOptProperty регистр различает. Ищем имя как есть, потом в нижнем регистре: так работает при любом поведении версии.
 */
function queryParam(name: string): string {
  const value = Request.Query.GetOptProperty(name);

  if (value != undefined) {
    return String(value);
  }

  return String(Request.Query.GetOptProperty(StrLowerCase(name), ""));
}

function listRequests(viewer: Viewer): Reply {
  const scope = queryParam("scope");
  const status = queryParam("status");

  if (LIST_SCOPES.GetOptProperty(scope) == undefined) {
    return failure("validation", "Неизвестный раздел списка: " + scope);
  }

  if (!IsEmptyValue(status) && STATUSES.GetOptProperty(status) == undefined) {
    return failure("validation", "Неизвестный статус: " + status);
  }

  return success(lib<Requests>("requests").list({
    scope: scope as ListScope,
    search: queryParam("search"),
    status: status as Status | "",
    // Неверный номер страницы — не ошибка запроса: умолчания и границы задаёт библиотека.
    page: OptInt(queryParam("page"), 0),
    pageSize: OptInt(queryParam("pageSize"), 0),
  }, viewer));
}

function getRequest(viewer: Viewer): Reply {
  const id = OptInt(queryParam("id"), 0);

  if (id <= 0) {
    return failure("validation", "Не указан id заявки");
  }

  const result = lib<Requests>("requests").details(id, viewer);

  if (result == undefined) {
    return failure("not_found", "Заявка не найдена");
  }

  return success(result);
}

function budgets(viewer: Viewer): Reply {
  const year = OptInt(queryParam("year"), Year(Date()));
  return success(lib<Budget>("budget").budgetsForUser(viewer, year));
}

function dispatch(action: string): Reply {
  const expected = HTTP_METHODS.GetOptProperty(action);

  if (expected == undefined) {
    return failure("validation", "Неизвестный метод API: " + action);
  }

  if (Request.Method != expected) {
    return failure("validation", "Метод " + action + " вызывается через " + expected);
  }

  const viewer = lib<Access>("access").viewerOf(curUserID);

  switch (action) {
    case "me":
      return success(lib<Access>("access").currentUser(curUser, viewer));
    case "list":
      return listRequests(viewer);
    case "get":
      return getRequest(viewer);
    case "budget":
      return budgets(viewer);
    default:
      // Метод есть в HTTP_METHODS, но обработчика нет: ошибка в этом файле, а не в запросе.
      return failure("internal", "Нет обработчика метода " + action);
  }
}

function main(): void {
  const action = queryParam("action");
  let reply: Reply;

  try {
    reply = dispatch(action);
  } catch (err) {
    // Текст исключения может содержать SQL и пути на сервере: пользователю он не нужен, он — в журнал.
    lib<Log>("log").error("Ошибка метода API", { action: action, user: String(curUserID), error: String(err) });
    reply = failure("internal", "Ошибка сервера, подробности в журнале training_requests");
  }

  Request.RespContentType = "application/json";
  Request.SetRespStatus(reply.status, "");
  Response.Write(tools.object_to_text(reply.body, "json"));
}

main();
