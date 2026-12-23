/// @html

// Шаблон API заявок на внешнее обучение:
// /custom_web_template.html?object_code=training_requests_api&action=<метод>.
//
// Шаблон только разбирает запрос, проверяет метод HTTP и собирает ответ. Права, выборки и правила —
// в библиотеках lib/. Методы, параметры и ответы описаны в контракте types/index.d.ts.
// curUserID и curUser задаёт платформа до запуска кода шаблона: без входа сюда не попасть.

import type {
  AllowedAction,
  ApiAction,
  ApiError,
  ApiMethods,
  ApiResponse,
  ErrorCode,
  FieldErrors,
  ListScope,
  RequestDetails,
  RequestInput,
  Status,
  WorkflowAction,
} from "@training/types";
import type { Viewer } from "./lib/access";

type Access = typeof import("./lib/access");
type Budget = typeof import("./lib/budget");
type Log = typeof import("./lib/log");
type Requests = typeof import("./lib/requests");
type Rules = typeof import("./lib/rules");
type Workflow = typeof import("./lib/workflow");
type ActionResult = import("./lib/workflow").ActionResult;

/** Ответ шаблона: HTTP-статус и тело по контракту. */
interface Reply {
  status: number;
  body: ApiResponse<unknown>;
}

/** Методы и их метод HTTP. Тип связан с контрактом: пропущенный метод или GET вместо POST не соберётся. */
const HTTP_METHODS: { [A in ApiAction]: ApiMethods[A]["method"] } = {
  me: "GET",
  list: "GET",
  get: "GET",
  history: "GET",
  budget: "GET",
  create: "POST",
  update: "POST",
  action: "POST",
};

// Допустимые значения параметров списка. Record по типу из контракта: новое значение в контракте
// без правки здесь не соберётся.
const LIST_SCOPES: Record<ListScope, true> = { my: true, pending: true, decided: true, all: true };
const STATUSES: Record<Status, true> = { waiting: true, approved: true, rejected: true, cancelled: true };
const WORKFLOW_ACTIONS: Record<WorkflowAction, true> = {
  boss_approve: true,
  boss_reject: true,
  training_approve: true,
  training_reject: true,
  pay: true,
  finish: true,
  cancel: true,
};

/** Библиотека приложения из lib/ по имени файла. */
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

/** Текст для пользователя к коду ошибки, который вернули библиотеки. */
function errorMessage(code: ErrorCode): string {
  switch (code) {
    case "wrong_stage":
      return "Заявка уже на другом этапе: обновите страницу";
    case "budget_exceeded":
      return "Согласование превысит остаток бюджета подразделения на год";
    case "no_budget":
      return "На подразделение сотрудника и год обучения бюджет не заведён";
    case "no_manager":
      return "У сотрудника нет непосредственного руководителя";
    default:
      return "Ошибка сервера, подробности в журнале training_requests";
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

/**
 * Тело методов изменения — только JSON с заголовком Content-Type: application/json. Чужой сайт может
 * отправить POST с куками пользователя лишь как форму или text/plain: с таким заголовком браузер
 * сначала спросит разрешение (CORS), и запрос не уйдёт. Так закрыт межсайтовый вызов действий (CSRF).
 * Заголовок ищем как есть и в нижнем регистре: платформа отдаёт имена заголовков в том виде, как их прислали.
 */
function isJsonBody(): boolean {
  const contentType = Request.Header.GetOptProperty("Content-Type", Request.Header.GetOptProperty("content-type", ""));
  return StrBegins(String(contentType), "application/json", true);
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

/** Тело POST-запроса как объект. Неверный JSON платформа разбирает в пустой объект: дальше это ошибки полей. */
function body(): object {
  return tools.read_object(Request.Body);
}

/** Строковое поле тела без пробелов по краям; нет поля — пустая строка. */
function bodyText(data: object, name: string): string {
  return Trim(String(data.GetOptProperty(name, "")));
}

/** Заявка, видимая пользователю, или ответ с ошибкой. id приходит строкой (контракт) или числом. */
function visibleRequest(id: unknown, viewer: Viewer): RequestDetails | Reply {
  const requestId = OptInt(id, 0);

  if (requestId <= 0) {
    return failure("validation", "Не указан id заявки");
  }

  const details = lib<Requests>("requests").details(requestId, viewer);

  if (details == undefined) {
    return failure("not_found", "Заявка не найдена");
  }

  return details;
}

function isReply(value: RequestDetails | Reply): value is Reply {
  return value.GetOptProperty("body") != undefined;
}

/** Может ли пользователь выполнить действие; если нет — почему: не его действие или этап уже другой. */
function refusal(details: RequestDetails, action: AllowedAction): Reply | undefined {
  if (details.allowedActions.indexOf(action) != -1) {
    return undefined;
  }

  if (lib<Rules>("rules").stageAllowsAction(action, details.stage)) {
    return failure("forbidden", "Это действие с заявкой вам недоступно");
  }

  return failure("wrong_stage", errorMessage("wrong_stage"));
}

function getRequest(id: unknown, viewer: Viewer): Reply {
  const details = visibleRequest(id, viewer);
  return (isReply(details) ? details : success(details));
}

function history(viewer: Viewer): Reply {
  const details = visibleRequest(queryParam("id"), viewer);

  if (isReply(details)) {
    return details;
  }

  return success(lib<Workflow>("workflow").history(OptInt(details.id, 0)));
}

/** Ответ после действия: свежая карточка заявки или ошибка документооборота. */
function afterAction(error: ActionResult, requestId: number, viewer: Viewer): Reply {
  if (error != "") {
    return failure(error, errorMessage(error));
  }

  return getRequest(requestId, viewer);
}

/** Подать заявку. Этап, согласующего и год бюджета ставит документооборот (действие submit). */
function createRequest(viewer: Viewer): Reply {
  const data = body();
  // Все поля есть в объекте, пусть и пустые: validateInput читает каждое.
  const input: RequestInput = {
    trainingName: bodyText(data, "trainingName"),
    provider: bodyText(data, "provider"),
    cost: OptReal(data.GetOptProperty("cost")),
    startDate: bodyText(data, "startDate"),
    finishDate: bodyText(data, "finishDate"),
  };
  const fields = lib<Requests>("requests").validateInput(input);

  if (fields != undefined) {
    return failure("validation", "Проверьте поля заявки", fields);
  }

  const created = lib<Workflow>("workflow").create(input, curUser);
  return afterAction(created.error, created.id, viewer);
}

/**
 * Выполнить действие над видимой заявкой: права, комментарий к отказу, документооборот, свежая карточка в ответ.
 * cost — новая стоимость для change_cost, для остальных действий 0.
 */
function perform(data: object, action: AllowedAction, cost: number, viewer: Viewer): Reply {
  const details = visibleRequest(data.GetOptProperty("id"), viewer);

  if (isReply(details)) {
    return details;
  }

  const refused = refusal(details, action);

  if (refused != undefined) {
    return refused;
  }

  const comment = bodyText(data, "comment");

  if (lib<Rules>("rules").isCommentRequired(action) && IsEmptyValue(comment)) {
    return failure("validation", "Укажите причину отказа");
  }

  const requestId = OptInt(details.id, 0);
  return afterAction(lib<Workflow>("workflow").act(requestId, action, comment, cost, curUser), requestId, viewer);
}

/** Изменить стоимость: только автор и только до оплаты. После согласования заявка уходит на согласование заново. */
function updateRequest(viewer: Viewer): Reply {
  const data = body();
  const cost = OptReal(data.GetOptProperty("cost"));
  const costError = lib<Requests>("requests").costError(cost);

  if (costError != undefined) {
    return failure("validation", "Проверьте поля заявки", { cost: costError });
  }

  return perform(data, "change_cost", cost as number, viewer);
}

/** Действие документооборота над заявкой. */
function requestAction(viewer: Viewer): Reply {
  const data = body();
  const action = bodyText(data, "action");

  if (WORKFLOW_ACTIONS.GetOptProperty(action) == undefined) {
    return failure("validation", "Неизвестное действие: " + action);
  }

  return perform(data, action as WorkflowAction, 0, viewer);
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

  if (expected == "POST" && !isJsonBody()) {
    return failure("validation", "Тело метода " + action + " передаётся в JSON с Content-Type: application/json");
  }

  const viewer = lib<Access>("access").viewerOf(curUserID);

  switch (action) {
    case "me":
      return success(lib<Access>("access").currentUser(curUser, viewer));
    case "list":
      return listRequests(viewer);
    case "get":
      return getRequest(queryParam("id"), viewer);
    case "history":
      return history(viewer);
    case "budget":
      return budgets(viewer);
    case "create":
      return createRequest(viewer);
    case "update":
      return updateRequest(viewer);
    case "action":
      return requestAction(viewer);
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
    reply = failure("internal", errorMessage("internal"));
  }

  Request.RespContentType = "application/json";
  Request.SetRespStatus(reply.status, "");
  Response.Write(tools.object_to_text(reply.body, "json"));
}

main();
