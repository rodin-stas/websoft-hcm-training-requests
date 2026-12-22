// Документооборот заявки: что делает каждое действие, подача заявки, действия из API и история.
//
// Действия выполняет платформа (tools.workflow_action_process). У каждого действия в карточке
// документооборота одна операция — скрипт workflow/action.script.js, а он вызывает run(): так
// действие одинаково работает из API и из стандартных интерфейсов HCM.
// Подача — «действие по умолчанию» submit: его платформа выполняет при первом сохранении заявки,
// а при ошибке отменяет сохранение. Кнопкой submit не появляется: у действия стоит флаг is_false.
//
// Согласующие хранятся в workflow_matchings заявки: is_main — текущий согласующий, остальные —
// те, кто уже принял решение. Из них каталог строит колонки workflow_main_person_id и workflow_person_id,
// а по ним — разделы «Ждут моего решения» и «Решал я».
import type { AllowedAction, ErrorCode, HistoryEntry, RequestInput, Stage } from "@training/types";

type Access = typeof import("./access");
type Budget = typeof import("./budget");
type Log = typeof import("./log");
type Requests = typeof import("./requests");
type Rules = typeof import("./rules");

/** Кто выполняет действие: null, если его запустил не пользователь. */
type Actor = CollaboratorDocumentTopElem | null;

/** Итог действия: пустая строка — успех, иначе код ошибки из контракта. */
export type ActionResult = "" | ErrorCode;

/** Итог создания: id заявки или код ошибки (тогда id = 0). */
export interface CreateResult {
  id: number;
  error: ActionResult;
}

/** Ответ tools.workflow_action_process: поля, которые нужны API (в типах платформы описан неточно). */
interface ProcessResult {
  /** 0 — выполнено, иначе ошибка платформы (например, нет такого действия). */
  error: number;
  error_text: string;
  workflow_action_message: string;
}

type ProcessAction = (
  source: RequestDocument,
  actionCode: string,
  workflowId: number,
  workflowDoc: null,
  alterCurObjectId: null,
  checkConditions: boolean,
  portalRequest: null,
  curUser: CollaboratorDocumentTopElem,
) => ProcessResult;

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/** Значение настраиваемого поля заявки; нет поля — пустая строка. */
function customValue(request: RequestDocumentTopElem, name: string): string {
  const elem = ArrayOptFindByKey(request.custom_elems, name, "name");

  if (elem == undefined) {
    return "";
  }

  return String(elem.value.Value);
}

export function setCustomValue(request: RequestDocumentTopElem, name: string, value: string | number): void {
  request.custom_elems.ObtainChildByKey(name).value.Value = String(value);
}

/** Снять отметку «текущий согласующий» со всех: сами согласующие остаются в заявке. */
function clearCurrentApprovers(request: RequestDocumentTopElem): void {
  const matchings = ArraySelectAll(request.workflow_matchings);
  let i: number;

  for (i = 0; i < matchings.length; i++) {
    matchings[i].is_main.Value = false;
  }
}

/**
 * Перевести заявку на этап. Тот, кто решал, остаётся в согласующих без отметки «текущий» —
 * так заявка попадает ему в «Решал я». decider = null — никого не добавлять (отмена автором).
 */
function decide(request: RequestDocumentTopElem, decider: Actor, stage: Stage): ActionResult {
  clearCurrentApprovers(request);

  // Обе проверки: в SP-XML null != undefined, а платформа передаёт curUser = null.
  if (decider != null && decider != undefined) {
    request.workflow_matchings.ObtainChildByKey(decider.id.Value, "person_id");
  }

  request.workflow_state.Value = stage;
  return "";
}

/** Отдать заявку на решение непосредственному руководителю автора (правило 3). */
function toManager(request: RequestDocumentTopElem): ActionResult {
  const managerId = lib<Access>("access").managerOf(request.person_id.Value);

  if (managerId == undefined) {
    return "no_manager";
  }

  clearCurrentApprovers(request);
  request.workflow_matchings.ObtainChildByKey(managerId, "person_id").is_main.Value = true;
  request.workflow_state.Value = "boss_approval";
  return "";
}

/**
 * Согласование руководителем: резерв в бюджете года даты начала (правило 1), сумма согласованных
 * не превышает лимит (правило 2). Период ищется здесь, а не при подаче: заявку можно подать
 * раньше, чем заведут бюджет на её год.
 */
function bossApprove(request: RequestDocumentTopElem, actor: Actor): ActionResult {
  const budget = lib<Budget>("budget");
  const startDate = OptDate(customValue(request, "start_date"));
  const periodId = (startDate == undefined ? undefined : budget.periodOfYear(Year(startDate)));

  if (periodId == undefined) {
    return "no_budget";
  }

  request.budget_period_id.Value = periodId;
  const reserved = budget.reserve(request, OptReal(customValue(request, "cost"), 0));

  if (reserved != "ok") {
    return reserved;
  }

  return decide(request, actor, "training_approval");
}

/**
 * Изменение стоимости автором до оплаты. Новую стоимость API записывает в заявку до запуска действия.
 * На этапе руководителя этого достаточно. После его согласования прежний резерв уже не про эту сумму:
 * заявка снова уходит руководителю, а резерв возвращается в бюджет.
 */
function changeCost(request: RequestDocumentTopElem): ActionResult {
  if (request.workflow_state.Value == "boss_approval") {
    return "";
  }

  // Сначала руководитель: без него действие прервётся, и резерв должен остаться как был.
  const sent = toManager(request);

  if (sent == "") {
    lib<Budget>("budget").release(request);
  }

  return sent;
}

function runAction(action: string, request: RequestDocumentTopElem, actor: Actor): ActionResult {
  switch (action) {
    case "submit":
      return toManager(request);
    case "boss_approve":
      return bossApprove(request, actor);
    case "boss_reject":
      return decide(request, actor, "rejected");
    case "training_approve":
      return decide(request, actor, "payment");
    case "training_reject":
      // Отказ после резерва: деньги возвращаются в бюджет.
      lib<Budget>("budget").release(request);
      return decide(request, actor, "rejected");
    case "pay":
      // Оплата: резерв списывается (правило 4).
      lib<Budget>("budget").charge(request);
      return decide(request, actor, "in_training");
    case "finish":
      return decide(request, actor, "completed");
    case "cancel":
      // Отмена автором до оплаты: резерв, если он был, возвращается (правило 6).
      // Автор не решал, поэтому в согласующие его не добавляем.
      lib<Budget>("budget").release(request);
      return decide(request, null, "cancelled");
    case "change_cost":
      return changeCost(request);
    default:
      throw "Неизвестное действие документооборота: " + action;
  }
}

/**
 * Выполнить действие над заявкой — его вызывает скрипт операции, откуда бы ни запустили действие.
 * Этап проверяется здесь, по документу, который сейчас сохранят: условие действия в карточке
 * ссылается на curObject портала и вне портала не работает. Ошибка возвращается кодом:
 * исключение в операции при подаче платформа проглотила бы и сохранила заявку без согласующего.
 */
export function run(action: string, request: RequestDocumentTopElem, actor: Actor): ActionResult {
  const stage = request.workflow_state.Value as Stage;

  try {
    if (action != "submit" && !lib<Rules>("rules").stageAllowsAction(action as AllowedAction, stage)) {
      return "wrong_stage";
    }

    return runAction(action, request, actor);
  } catch (err) {
    lib<Log>("log").error("Ошибка действия документооборота", {
      action: action,
      request: String(request.Doc.DocID),
      error: String(err),
    });
    return "internal";
  }
}

/**
 * Подать заявку от имени автора. Поля уже проверены (requests.validateInput). Этап, согласующего
 * и первую запись истории при сохранении ставит платформа: этап по умолчанию и действие submit.
 */
export function create(input: RequestInput, author: CollaboratorDocumentTopElem): CreateResult {
  const doc = tools.new_doc_by_name<RequestDocument>("request", false);
  const te = doc.TopElem;
  tools.common_filling("request_type", te, lib<Requests>("requests").requestTypeId());
  te.person_id.Value = author.id.Value;
  tools.common_filling("collaborator", te, author.id.Value, author);
  setCustomValue(te, "training_name", input.trainingName);
  setCustomValue(te, "provider", input.provider);
  setCustomValue(te, "cost", input.cost);
  setCustomValue(te, "start_date", input.startDate);
  setCustomValue(te, "finish_date", input.finishDate);
  doc.BindToDb(DefaultDb);

  try {
    doc.Save();
  } catch (err) {
    // Если submit вернул ошибку, платформа отменяет сохранение (Cancel в OnBeforeSave заявки).
    // Заявка в базу не попала, код ошибки — в итоге действия. Так же отмену разбирает портал (request_create.html).
    if (!IsCancelError(err)) {
      throw err;
    }

    const processed = te.view.workflow_action_result.Value as object;
    return { id: 0, error: processed.GetOptProperty("workflow_action_message", "internal") };
  }

  return { id: doc.DocID, error: "" };
}

/**
 * Выполнить действие от имени пользователя: права и комментарий уже проверил API.
 * cost — новая стоимость для change_cost. Если действие прервано, заявка не сохраняется.
 */
export function act(
  requestId: number,
  action: AllowedAction,
  comment: string,
  cost: number,
  actor: CollaboratorDocumentTopElem,
): ActionResult {
  const doc = OpenDoc<RequestDocument>(UrlFromDocID(requestId));
  const te = doc.TopElem;
  const beginState = te.workflow_state.Value;

  if (lib<Rules>("rules").isCommentRequired(action)) {
    te.workflow_fields.ObtainChildByKey("reject_comment").value.Value = comment;
  }

  if (action == "change_cost") {
    setCustomValue(te, "cost", cost);
  }

  // Платформенная функция с окружением вызывающего: звать только как tools.workflow_action_process(...),
  // в переменной она теряет параметры. Условия действия не проверяем (false): этап проверяет run().
  const result = (tools as unknown as { workflow_action_process: ProcessAction }).workflow_action_process(
    doc,
    action,
    te.workflow_id.Value,
    null,
    null,
    false,
    null,
    actor,
  );

  if (result.error != 0) {
    throw "Документооборот: " + result.error_text;
  }

  if (result.workflow_action_message != "") {
    return result.workflow_action_message as ActionResult;
  }

  // Историю действия пишет вызывающий код, как и портал (libPortal.ProcessWorkflowActionEnv).
  // Не add_workflow_log_entry: он пропускает запись, если этап не сменился, а изменение стоимости
  // на этапе руководителя тоже должно попасть в историю.
  const entry = te.workflow_log_entrys.AddChild();
  entry.create_date.Value = Date();
  entry.action_id.Value = action;
  entry.person_id.Value = actor.id.Value;
  entry.person_fullname.Value = actor.fullname();
  entry.begin_state.Value = beginState;
  entry.finish_state.Value = te.workflow_state.Value;
  doc.Save();
  return "";
}

/** История заявки: кто, когда и что сделал. Видимость заявки проверяет API. */
export function history(requestId: number): HistoryEntry[] {
  const request = OpenDoc<RequestDocument>(UrlFromDocID(requestId)).TopElem;
  const workflow = OpenDoc<WorkflowDocument>(UrlFromDocID(request.workflow_id.Value)).TopElem;
  const entries = ArraySelectAll(request.workflow_log_entrys);
  const rejectComment = ArrayOptFindByKey(request.workflow_fields, "reject_comment", "name");
  const rules = lib<Rules>("rules");
  const result: HistoryEntry[] = [];
  let action: WorkflowDocumentAction | undefined;
  let i: number;

  for (i = 0; i < entries.length; i++) {
    action = ArrayOptFindByKey(workflow.actions, entries[i].action_id.Value, "code");
    result.push({
      date: StrXmlDate(entries[i].create_date.Value),
      actor: { id: String(entries[i].person_id.Value), fullname: entries[i].person_fullname.Value },
      action: (action == undefined ? entries[i].action_id.Value : action.name.Value),
      // У первой записи (подача) этапа «до» нет.
      fromStage: (IsEmptyValue(entries[i].begin_state.Value) ? null : entries[i].begin_state.Value as Stage),
      toStage: entries[i].finish_state.Value as Stage,
      // Отказ — конечный этап, поэтому комментарий к отказу у заявки один.
      comment: (
        rejectComment != undefined && rules.isCommentRequired(entries[i].action_id.Value as AllowedAction)
          ? rejectComment.value.Value
          : null
      ),
    });
  }

  return result;
}
