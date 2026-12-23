// Бюджет на подразделение и год и движение денег по заявкам.
//
// Бюджет — у центра затрат сотрудника: его находит коробочная tools.get_cost_center_id_by_person_id
// (подразделение сотрудника или ближайший родитель с центром затрат, с учётом общих настроек HCM).
// У центра затрат берётся бюджет типа «Внешнее обучение» на бюджетный период заявки.
// Деньги по заявке — одна выплата с кодом training_<id заявки>: plan — резерв, close — списано,
// cancel — деньги вернулись. Остаток = лимит − (резерв + списано). Какие деньги нужны на каком этапе,
// решают правила (rules.moneyOf), а документооборот приводит выплату к ним после каждого действия.
import type { BudgetInfo } from "@training/types";
import type { Viewer } from "./access";
import type { Money } from "./rules";

type Requests = typeof import("./requests");

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/** Бюджет, в котором резервируется заявка. */
interface BudgetRef {
  id: XmlElem<number>;
  currency: XmlElem<string>;
}

/** Бюджет действующий или планируемый (на следующий год его заводят заранее); отменённые и архивные не в счёт. */
function usableBudget(): string {
  return "b.state NOT IN ('cancel', 'archive')";
}

interface BudgetRow {
  id: XmlElem<number>;
  cost: XmlElem<number>;
  cc_id: XmlElem<number>;
  cc_name: XmlElem<string>;
  year: XmlElem<string>;
  reserved: XmlElem<number>;
  charged: XmlElem<number>;
}

interface PaymentRow {
  id: XmlElem<number>;
  status: XmlElem<string>;
}

/** Бюджеты с суммами: лимит, резерв и списано. where — условие на b (бюджет) и bp (период). */
function budgetRows(where: string): BudgetInfo[] {
  const rows = ArraySelectAll(XQuery<BudgetRow>(`sql:
    SELECT b.id, b.cost, cc.id AS cc_id, cc.name AS cc_name, bp.code AS year,
      ISNULL(SUM(CASE WHEN p.status = 'plan' THEN p.sum END), 0) AS reserved,
      ISNULL(SUM(CASE WHEN p.status = 'close' THEN p.sum END), 0) AS charged
    FROM dbo.budgets b
    JOIN dbo.budget_types bt ON bt.id = b.type_id AND bt.code = 'training'
    JOIN dbo.budget_periods bp ON bp.id = b.budget_period_id
    JOIN dbo.cost_centers cc ON cc.id = b.cost_center_id
    LEFT JOIN dbo.payments p ON p.budget_id = b.id AND p.status IN ('plan', 'close')
    WHERE ${usableBudget()} AND ${where}
    GROUP BY b.id, b.cost, cc.id, cc.name, bp.code
    ORDER BY cc.name`));
  const result: BudgetInfo[] = [];
  let i: number;
  let row: BudgetRow;
  let limit: number;
  let reserved: number;
  let charged: number;

  for (i = 0; i < ArrayCount(rows); i++) {
    row = rows[i];
    limit = OptReal(row.cost, 0);
    reserved = OptReal(row.reserved, 0);
    charged = OptReal(row.charged, 0);
    result.push({
      id: String(row.id),
      costCenter: { id: String(row.cc_id), name: String(row.cc_name) },
      year: OptInt(row.year, 0),
      limit: limit,
      reserved: reserved,
      charged: charged,
      available: limit - (reserved + charged),
    });
  }

  return result;
}

/** Центр затрат сотрудника или undefined. */
function costCenterOf(personId: number): number | undefined {
  return OptInt(tools.get_cost_center_id_by_person_id(personId));
}

/** Бюджетный период года (по коду) или undefined. Заявка относится к году даты начала (правило 1). */
function periodOfYear(year: number): number | undefined {
  const row = ArrayOptFirstElem(XQuery<{ id: XmlElem<number> }>(`sql:
    SELECT TOP 1 id FROM dbo.budget_periods WHERE code = ${SqlLiteral(String(year))}`));

  if (row == undefined) {
    return undefined;
  }

  return OptInt(row.id);
}

/** Бюджет обучения сотрудника на период (id и валюта) или undefined. */
function budgetOf(personId: number, periodId: number): BudgetRef | undefined {
  const costCenterId = costCenterOf(personId);

  if (costCenterId == undefined) {
    return undefined;
  }

  return ArrayOptFirstElem(XQuery<BudgetRef>(`sql:
    SELECT TOP 1 b.id, b.currency FROM dbo.budgets b
    JOIN dbo.budget_types bt ON bt.id = b.type_id AND bt.code = 'training'
    WHERE ${usableBudget()} AND b.cost_center_id = ${SqlLiteral(costCenterId)}
      AND b.budget_period_id = ${SqlLiteral(periodId)}`));
}

/**
 * Бюджеты, из которых согласует пользователь, на год. Отдел обучения видит все бюджеты обучения.
 * Руководитель — бюджеты центров затрат прямых подчинённых и авторов заявок, которые ждут его решения:
 * согласующим бывает и заместитель или руководитель по должности без подчинённых в карточке.
 */
export function budgetsForUser(viewer: Viewer, year: number): BudgetInfo[] {
  const yearCondition = `bp.code = ${SqlLiteral(String(year))}`;

  if (viewer.isTrainingDepartment) {
    return budgetRows(yearCondition);
  }

  const requests = lib<Requests>("requests");
  const persons = ArrayUnion(viewer.subordinates, requests.awaitingAuthors(viewer)) as number[];
  const costCenters: number[] = [];
  let costCenterId: number | undefined;
  let i: number;

  for (i = 0; i < ArrayCount(persons); i++) {
    costCenterId = costCenterOf(persons[i]);

    if (costCenterId != undefined) {
      costCenters.push(costCenterId);
    }
  }

  if (costCenters.length == 0) {
    return [];
  }

  return budgetRows(`${yearCondition} AND b.cost_center_id IN (${requests.sqlList(costCenters)})`);
}

/** Код выплаты заявки. */
function paymentCode(request: RequestDocumentTopElem): string {
  return "training_" + request.id.Value;
}

/**
 * Выплата заявки из каталога или undefined, если резерва ещё не было. Без бюджетного периода резерва
 * не было точно (период ставит reserve) — тогда и запрос не нужен. По автору — ради индекса: у code его нет.
 */
function paymentOf(request: RequestDocumentTopElem): PaymentRow | undefined {
  if (!request.budget_period_id.HasValue) {
    return undefined;
  }

  return ArrayOptFirstElem(XQuery<PaymentRow>(`sql:
    SELECT TOP 1 id, status FROM dbo.payments
    WHERE person_id = ${SqlLiteral(request.person_id.Value)} AND code = ${SqlLiteral(paymentCode(request))}`));
}

/**
 * Списать резерв (charged) или вернуть деньги в бюджет (none). Без выплаты или в том же статусе
 * ничего не делает и документ не открывает. Резерв — только через reserve: там проверка лимита.
 */
export function settle(request: RequestDocumentTopElem, money: Exclude<Money, "reserved">): void {
  const status = (money == "charged" ? "close" : "cancel");
  const row = paymentOf(request);

  if (row == undefined || row.status.Value == status) {
    return;
  }

  const payment = OpenDoc<PaymentDocument>(UrlFromDocID(row.id.Value));
  payment.TopElem.status.Value = status;

  if (status == "close") {
    payment.TopElem.pay_date.Value = Date();
  }

  payment.Save();
}

/**
 * Зарезервировать стоимость заявки в бюджете (переход на этап с резервом). Бюджет — центра затрат
 * автора на период года year; стоимость передаётся явно, потому что при её изменении она новая.
 * Если резерв уже есть (заявка переходит между этапами с резервом), ничего не делает.
 *
 * Общей блокировки в HCM нет, поэтому проверка идёт после записи: выплата сохраняется в статусе plan,
 * потом пересчитывается остаток со всеми выплатами бюджета. Если он ушёл в минус, своя выплата
 * отменяется. Так лимит не превышается никогда: из двух одновременных согласований на последний
 * остаток пройдёт одно, а в редком случае точного совпадения откажут оба и одно можно повторить.
 *
 * Повторный вызов для той же заявки не создаёт вторую выплату: она ищется по коду.
 * Возвращает пустую строку или код ошибки, как действия документооборота.
 */
export function reserve(request: RequestDocumentTopElem, cost: number, year: number): "" | "no_budget" | "budget_exceeded" {
  const found = paymentOf(request);

  if (found != undefined && found.status.Value == "plan") {
    return "";
  }

  const personId = request.person_id.Value;
  const periodId = periodOfYear(year);

  if (periodId == undefined) {
    return "no_budget";
  }

  request.budget_period_id.Value = periodId;
  const budget = budgetOf(personId, periodId);

  if (budget == undefined) {
    return "no_budget";
  }

  const budgetId = budget.id.Value;
  // Тип выплаты заводится при настройке стенда; без него выплату не создаём вовсе, чтобы не оставить её недозаполненной.
  const paymentType = ArrayOptFirstElem(XQuery<{ id: XmlElem<number> }>(`sql:
    SELECT TOP 1 id FROM dbo.payment_types WHERE code = 'training'`));

  if (paymentType == undefined) {
    throw "Не найден тип выплаты с кодом training: проверьте настройку стенда";
  }

  let payment: PaymentDocument;

  if (found == undefined) {
    payment = tools.new_doc_by_name<PaymentDocument>("payment", false);
    payment.BindToDb(DefaultDb);
    payment.TopElem.code.Value = paymentCode(request);
    payment.TopElem.person_id.Value = personId;
    tools.common_filling("collaborator", payment.TopElem, personId);
    payment.TopElem.object_id.Value = request.id.Value;
    tools.common_filling("object", payment.TopElem, request.id.Value, request);
  } else {
    payment = OpenDoc<PaymentDocument>(UrlFromDocID(found.id.Value));
  }

  const te = payment.TopElem;
  te.name.Value = "Внешнее обучение, заявка " + request.code.Value;
  te.status.Value = "plan";
  te.sum.Value = cost;
  // Валюта — как у бюджета: лимит и выплаты сравниваются в одной валюте.
  te.currency_type_id.Value = budget.currency.Value;
  te.budget_id.Value = budgetId;
  te.budget_period_id.Value = periodId;
  te.payment_type_id.Value = paymentType.id.Value;
  payment.Save();

  const info = ArrayOptFirstElem(budgetRows(`b.id = ${SqlLiteral(budgetId)}`));

  if (info != undefined && info.available >= 0) {
    return "";
  }

  te.status.Value = "cancel";
  payment.Save();
  return "budget_exceeded";
}
