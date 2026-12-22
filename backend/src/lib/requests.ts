// Заявки: списки, карточка и проверка полей.
//
// Списки и карточка строятся SQL-запросами по каталогу requests: отбор, сортировка и страница — по колонкам
// каталога с индексами. XML заявки читается только для строк текущей страницы (поля обучения
// лежат в настраиваемых полях). Так список не замедляется на десятках тысяч заявок.
// Карточка — та же строка, что в списке, поэтому видимость у них одна: заявку видно в карточке,
// только если она попадает хотя бы в один раздел пользователя.
//
// Id в SQL по XML-колонкам согласующих передаются строкой: при сравнении с числом SQL Server
// сводит 64-битные id к дробным числам и путает соседние (проверено на стенде).
import type {
  FieldErrors,
  ListResult,
  ListScope,
  RequestDetails,
  RequestInput,
  RequestItem,
  Stage,
  Status,
} from "@training/types";
import type { Viewer } from "./access";

/**
 * Параметры списка, которые собрал шаблон API. Все поля есть всегда: в серверном JS HCM чтение
 * отсутствующего свойства объекта — ошибка, а не undefined. Пустая строка — фильтра нет.
 * page и pageSize — как пришли: умолчания и границы задаёт list (0 — взять умолчание).
 */
export interface ListQuery {
  scope: ListScope;
  search: string;
  status: Status | "";
  page: number;
  pageSize: number;
}

interface ItemRow {
  id: XmlElem<number>;
  code: XmlElem<string>;
  create_date: XmlElem<Date>;
  person_id: XmlElem<number>;
  person_fullname: XmlElem<string>;
  subdivision_id: XmlElem<number>;
  subdivision_name: XmlElem<string>;
  workflow_state: XmlElem<string>;
  approver_id: XmlElem<number>;
  approver_fullname: XmlElem<string>;
  /** Пользователь среди текущих согласующих (их может быть несколько, approver_id — только первый). */
  is_current_approver: XmlElem<number>;
  training_name: XmlElem<string>;
  provider: XmlElem<string>;
  cost: XmlElem<string>;
  start_date: XmlElem<string>;
  finish_date: XmlElem<string>;
}

type Rules = typeof import("./rules");

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/**
 * Начало запроса: id пользователя в переменной @viewer. Через неё id попадает в XQuery
 * по XML-колонкам согласующих (sql:variable), строкой — см. комментарий в начале файла.
 */
function declareViewer(viewer: Viewer): string {
  return `DECLARE @viewer nvarchar(20) = ${SqlLiteral(String(viewer.id))};`;
}

/** Список значений для IN (...). */
function sqlList(values: (string | number)[]): string {
  return ArrayMerge(values, "SqlLiteral(This)", ", ");
}

/** Заявка на одном из этапов. Пустой список этапов — ни одной заявки. */
export function stageCondition(stages: Stage[]): string {
  if (stages.length == 0) {
    return "1 = 0";
  }

  return `r.workflow_state IN (${sqlList(stages)})`;
}

/**
 * Пользователь есть в XML-колонке согласующих: workflow_main_person_id — текущие,
 * workflow_person_id — все, текущие и прошлые. Нужен @viewer из declareViewer.
 * Для заявки без согласующих колонка пустая, и exist() даёт NULL, а не 0.
 */
function viewerIn(column: "workflow_person_id" | "workflow_main_person_id"): string {
  return `r.${column}.exist('/${column}[. = sql:variable("@viewer")]')`;
}

/** Ждёт решения пользователя как руководителя: он текущий согласующий на этапе руководителя. */
function awaitingApproverCondition(rules: Rules): string {
  return `(
    ${stageCondition(rules.stagesWithActions({ isAuthor: false, isCurrentApprover: true, isTrainingDepartment: false }))}
    AND ${viewerIn("workflow_main_person_id")} = 1
  )`;
}

/** Какие заявки видны в разделе. Сотрудник без ролей видит только свои. */
function scopeCondition(scope: ListScope, viewer: Viewer, rules: Rules): string {
  if (scope == "my") {
    return `r.person_id = ${SqlLiteral(viewer.id)}`;
  }

  if (scope == "pending") {
    // Руководителю — где он текущий согласующий: признак «руководитель» не нужен, условие и так по данным.
    let decide = awaitingApproverCondition(rules);

    if (viewer.isTrainingDepartment) {
      decide = `(${decide} OR ${stageCondition(rules.stagesWithActions({ isAuthor: false, isCurrentApprover: false, isTrainingDepartment: true }))})`;
    }

    // Свою заявку не согласуешь (правило 3), кем бы ни был в ней.
    return `(${decide} AND r.person_id <> ${SqlLiteral(viewer.id)})`;
  }

  if (scope == "decided") {
    return `(${viewerIn("workflow_person_id")} = 1 AND ISNULL(${viewerIn("workflow_main_person_id")}, 0) = 0)`;
  }

  if (scope == "all") {
    if (viewer.isTrainingDepartment) {
      return "1 = 1";
    }

    if (ArrayCount(viewer.subordinates) > 0) {
      return `r.person_id IN (${sqlList(viewer.subordinates)})`;
    }
  }

  return "1 = 0";
}

/** Заявка видна пользователю хотя бы в одном разделе: так проверяется доступ к карточке. */
function visibleCondition(viewer: Viewer, rules: Rules): string {
  return `(
    ${scopeCondition("my", viewer, rules)}
    OR ${scopeCondition("pending", viewer, rules)}
    OR ${scopeCondition("decided", viewer, rules)}
    OR ${scopeCondition("all", viewer, rules)}
  )`;
}

/** Id типа заявки «Внешнее обучение»: тот же тип, по которому requestsWhere отбирает заявки. */
export function requestTypeId(): number {
  const row = ArrayOptFirstElem(XQuery<{ id: XmlElem<number> }>(`sql:
    SELECT TOP 1 id FROM dbo.request_types WHERE code = 'training'`));

  if (row == undefined) {
    throw "Не найден тип заявки с кодом training: проверьте настройку стенда";
  }

  return row.id.Value;
}

/** Только заявки на внешнее обучение плюс условие. */
export function requestsWhere(condition: string): string {
  return `r.request_type_id = (SELECT id FROM dbo.request_types WHERE code = 'training') AND ${condition}`;
}

/** Строки заявок для ответа: новые сверху, offset/size — страница. */
function itemRows(where: string, viewer: Viewer, offset: number, size: number): ItemRow[] {
  return ArraySelectAll(XQuery<ItemRow>(`sql:
    ${declareViewer(viewer)}
    WITH page AS (
      SELECT r.id, r.code, r.create_date, r.person_id, r.person_fullname,
        r.person_subdivision_name AS subdivision_name, r.workflow_state,
        r.workflow_main_person_id.value('(/workflow_main_person_id)[1]', 'bigint') AS approver_id,
        CASE WHEN ${viewerIn("workflow_main_person_id")} = 1 THEN 1 ELSE 0 END AS is_current_approver
      FROM dbo.requests r
      WHERE ${where}
      ORDER BY r.create_date DESC, r.id DESC
      OFFSET ${SqlLiteral(offset)} ROWS
      FETCH NEXT ${SqlLiteral(size)} ROWS ONLY
    )
    SELECT page.*, a.fullname AS approver_fullname,
      d.data.value('(/request/person_subdivision_id)[1]', 'bigint') AS subdivision_id,
      d.data.value('(/request/custom_elems/custom_elem[name="training_name"]/value)[1]', 'nvarchar(1000)') AS training_name,
      d.data.value('(/request/custom_elems/custom_elem[name="provider"]/value)[1]', 'nvarchar(1000)') AS provider,
      d.data.value('(/request/custom_elems/custom_elem[name="cost"]/value)[1]', 'nvarchar(1000)') AS cost,
      d.data.value('(/request/custom_elems/custom_elem[name="start_date"]/value)[1]', 'nvarchar(1000)') AS start_date,
      d.data.value('(/request/custom_elems/custom_elem[name="finish_date"]/value)[1]', 'nvarchar(1000)') AS finish_date
    FROM page
    JOIN dbo.request d ON d.id = page.id
    LEFT JOIN dbo.collaborators a ON a.id = page.approver_id
    ORDER BY page.create_date DESC, page.id DESC`));
}

/** Пользователь — согласующий хотя бы одной заявки, сейчас или раньше: показывать ли ему «Согласование». */
export function isApproverOfAny(viewer: Viewer): boolean {
  const row = ArrayOptFirstElem(XQuery(`sql:
    ${declareViewer(viewer)}
    SELECT TOP 1 r.id FROM dbo.requests r
    WHERE ${requestsWhere(`${viewerIn("workflow_person_id")} = 1`)}`));
  return row != undefined;
}

/** Авторы заявок, которые ждут решения пользователя как руководителя: из их бюджетов он согласует. */
export function awaitingAuthors(viewer: Viewer): number[] {
  const rows = ArraySelectAll(XQuery<{ person_id: XmlElem<number> }>(`sql:
    ${declareViewer(viewer)}
    SELECT DISTINCT r.person_id FROM dbo.requests r
    WHERE ${requestsWhere(awaitingApproverCondition(lib<Rules>("rules")))}`));
  return ArrayExtract(rows, "This.person_id.Value") as number[];
}

/** Дата настраиваемого поля в "YYYY-MM-DD" (в поле она может храниться с временем). */
function isoDate(date: Date | undefined): string {
  if (date == undefined) {
    return "";
  }

  return StrXmlDate(date, false);
}

function toItem(row: ItemRow, rules: Rules): RequestItem {
  const stage = String(row.workflow_state) as Stage;
  const startDate = OptDate(String(row.start_date));
  const approverId = OptInt(row.approver_id);
  return {
    id: String(row.id),
    code: String(row.code),
    createdAt: StrXmlDate(row.create_date.Value),
    employee: { id: String(row.person_id), fullname: String(row.person_fullname) },
    subdivision: { id: String(row.subdivision_id), name: String(row.subdivision_name) },
    trainingName: String(row.training_name),
    provider: String(row.provider),
    cost: OptReal(row.cost, 0),
    startDate: isoDate(startDate),
    finishDate: isoDate(OptDate(String(row.finish_date))),
    // Год бюджета — год даты начала (правило 1).
    year: (startDate == undefined ? 0 : Year(startDate)),
    stage: stage,
    status: rules.statusOfStage(stage),
    approver: (approverId == undefined ? null : { id: String(approverId), fullname: String(row.approver_fullname) }),
  };
}

/** Номер страницы и размер, приведённые к допустимым: по умолчанию 20 строк, не больше 100. */
function normalizePaging(query: ListQuery): { page: number; pageSize: number } {
  let page = query.page;
  let pageSize = query.pageSize;

  if (page < 1) {
    page = 1;
  }

  if (pageSize < 1) {
    pageSize = 20;
  }

  if (pageSize > 100) {
    pageSize = 100;
  }

  return { page: page, pageSize: pageSize };
}

/**
 * Список заявок для экрана: «Мои заявки» (my), «Ждут моего решения» (pending),
 * «Решал я» (decided), «Все заявки» (all). Новые сверху.
 *
 * Общее число — отдельным COUNT, а не COUNT(*) OVER() в запросе страницы: окно заставило бы
 * SQL Server прочитать и отсортировать все подходящие заявки даже ради первой страницы.
 */
export function list(query: ListQuery, viewer: Viewer): ListResult {
  const rules = lib<Rules>("rules");
  const paging = normalizePaging(query);
  const offset = (paging.page - 1) * paging.pageSize;
  const conditions: string[] = [scopeCondition(query.scope, viewer, rules)];
  let escaped: string;

  if (!IsEmptyValue(query.status)) {
    conditions.push(stageCondition(rules.stagesOfStatus(query.status)));
  }

  if (!(tools_library.string_is_null_or_empty(query.search) as boolean)) {
    // Поиск по части ФИО сотрудника; символы шаблона LIKE экранируются.
    escaped = StrReplace(StrReplace(StrReplace(Trim(query.search), "[", "[[]"), "%", "[%]"), "_", "[_]");
    conditions.push(`r.person_fullname LIKE ${SqlLiteral("%" + escaped + "%")}`);
  }

  const where = requestsWhere(conditions.join(" AND "));

  const countRow = ArrayOptFirstElem(XQuery<{ total: XmlElem<number> }>(`sql:
    ${declareViewer(viewer)}
    SELECT COUNT(*) AS total FROM dbo.requests r WHERE ${where}`));
  const total = (countRow == undefined ? 0 : OptInt(countRow.total, 0));

  const items: RequestItem[] = [];
  let rows: ItemRow[];
  let i: number;

  if (total > offset) {
    rows = itemRows(where, viewer, offset, paging.pageSize);

    for (i = 0; i < ArrayCount(rows); i++) {
      items.push(toItem(rows[i], rules));
    }
  }

  return { items: items, total: total, page: paging.page, pageSize: paging.pageSize };
}

/**
 * Карточка заявки с действиями, которые доступны пользователю. undefined — заявки нет
 * или пользователю её не видно (для него это одно и то же).
 */
export function details(requestId: number, viewer: Viewer): RequestDetails | undefined {
  const rules = lib<Rules>("rules");
  const where = requestsWhere(`r.id = ${SqlLiteral(requestId)} AND ${visibleCondition(viewer, rules)}`);
  const row = ArrayOptFirstElem(itemRows(where, viewer, 0, 1));

  if (row == undefined) {
    return undefined;
  }

  const result = toItem(row, rules) as RequestDetails;
  result.allowedActions = rules.allowedActions(result.stage, {
    isAuthor: OptInt(row.person_id) == viewer.id,
    isCurrentApprover: OptInt(row.is_current_approver) == 1,
    isTrainingDepartment: viewer.isTrainingDepartment,
  });
  return result;
}

/** Ошибка стоимости для пользователя или undefined. Стоимость приходит числом (OptReal), неразобранная — undefined. */
export function costError(cost: number | undefined): string | undefined {
  if (cost == undefined || !(cost > 0)) {
    return "Стоимость должна быть больше нуля";
  }

  return undefined;
}

/**
 * Проверка полей заявки. Стоимость приходит уже числом (OptReal), неразобранная — undefined.
 * В объекте должны быть все поля, пусть и со значением undefined: чтение отсутствующего
 * свойства на сервере — ошибка. Возвращает undefined, если ошибок нет.
 */
export function validateInput(input: Partial<RequestInput>): FieldErrors | undefined {
  const errors: FieldErrors = {};
  let hasErrors = false;
  const startDate = OptDate(input.startDate);
  const finishDate = OptDate(input.finishDate);

  if (tools_library.string_is_null_or_empty(input.trainingName as string) as boolean) {
    errors.trainingName = "Укажите название обучения";
    hasErrors = true;
  }

  if (tools_library.string_is_null_or_empty(input.provider as string) as boolean) {
    errors.provider = "Укажите провайдера";
    hasErrors = true;
  }

  const costText = costError(input.cost);

  if (costText != undefined) {
    errors.cost = costText;
    hasErrors = true;
  }

  if (startDate == undefined) {
    errors.startDate = "Укажите дату начала";
    hasErrors = true;
  }

  if (finishDate == undefined) {
    errors.finishDate = "Укажите дату окончания";
    hasErrors = true;
  } else if (startDate != undefined && finishDate < startDate) {
    errors.finishDate = "Дата окончания раньше даты начала";
    hasErrors = true;
  }

  if (hasErrors) {
    return errors;
  }

  return undefined;
}
