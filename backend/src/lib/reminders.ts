// Напоминания о заявках без решения (правило 5). Раз в день их рассылает агент agents/reminders.js.
//
// Решения ждут заявки в статусе «ждёт решения» (этапы руководителя и отдела обучения). Срок в рабочих
// днях задаёт параметр агента days. Ожидание считается с прихода на текущий этап — с последней записи
// истории, которая привела на этап (изменение стоимости на этапе руководителя ожидание не сбрасывает).
// Рабочие дни — будни, праздники не учитываются.
//
// Кому письмо: на этапе руководителя — руководителю текущего согласующего, по письму каждому руководителю
// со всеми его заявками. На этапе отдела обучения одного согласующего нет: одно общее письмо группе
// «Отдел обучения», в получателях её сотрудники с email. Если писать некому (нет руководителя, группы
// или email), платформа письмо не создаёт, а заявка ждёт следующего запуска, причина — в журнале.
//
// Повторный запуск ничего не дублирует: после письма в заявке ставится отметка agent_notified
// «этап|дата прихода на этап», а заявки с такой отметкой запрос пропускает. Новый приход на этап —
// новое ожидание и новое письмо по истечении срока. Историю заявки агент не трогает.
import type { Stage } from "@training/types";

type Access = typeof import("./access");
type Log = typeof import("./log");
type Requests = typeof import("./requests");
type Rules = typeof import("./rules");
type Workflow = typeof import("./workflow");

interface OverdueRow {
  id: XmlElem<number>;
  code: XmlElem<string>;
  person_fullname: XmlElem<string>;
  workflow_state: XmlElem<Stage>;
  approver_id: XmlElem<number>;
  approver_fullname: XmlElem<string>;
  training_name: XmlElem<string>;
  notified_key: XmlElem<string>;
  arrived: XmlElem<Date>;
}

/**
 * Письмо одного запуска. Тип уведомления задаёт адресатов по объекту: training_requests_overdue —
 * сотрудник (руководитель), training_requests_overdue_group — сотрудники группы.
 */
interface Letter {
  notification: string;
  objectId: number;
  rows: OverdueRow[];
}

/** Итог запуска для журнала агента. */
export interface RemindersResult {
  /** Заявок ждут решения дольше срока и ещё не напоминались. */
  overdue: number;
  /** Создано писем. */
  letters: number;
  /** Заявок, по которым письмо не создалось: они попадут в следующий запуск. */
  skipped: number;
}

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

/** Момент на days рабочих дней раньше now: кто пришёл на этап раньше него, ждёт дольше срока. */
export function cutoffDate(now: Date, days: number): Date {
  return DateOffset(now, -86400 * lib<Rules>("rules").calendarDaysBack(WeekDay(now), days));
}

/**
 * Заявки, которые ждут решения дольше срока и по которым за это ожидание ещё не было письма.
 * Отсортированы по согласующему: руководителя ищем один раз на согласующего.
 */
function overdueRows(cutoff: Date): OverdueRow[] {
  const requests = lib<Requests>("requests");
  const waiting = requests.stageCondition(lib<Rules>("rules").stagesOfStatus("waiting"));
  // Созданная позже срока заявка не может быть просрочена: её XML не разбираем.
  const where = requests.requestsWhere(`${waiting} AND r.create_date < @cutoff`);
  return ArraySelectAll(XQuery<OverdueRow>(`sql:
    DECLARE @cutoff datetimeoffset = ${SqlLiteral(cutoff)};
    WITH waiting AS (
      SELECT r.id, r.code, r.person_fullname, r.workflow_state,
        r.workflow_main_person_id.value('(/workflow_main_person_id)[1]', 'bigint') AS approver_id,
        d.data.value('(/request/custom_elems/custom_elem[name="training_name"]/value)[1]', 'nvarchar(1000)') AS training_name,
        d.data.value('(/request/custom_elems/custom_elem[name="agent_notified"]/value)[1]', 'nvarchar(100)') AS notified,
        d.data.value('(/request/workflow_log_entrys/workflow_log_entry[
          finish_state = sql:column("r.workflow_state") and not(begin_state = sql:column("r.workflow_state"))
        ]/create_date)[last()]', 'datetime') AS arrived
      FROM dbo.requests r
      JOIN dbo.request d ON d.id = r.id
      WHERE ${where}
    )
    SELECT w.id, w.code, w.person_fullname, w.workflow_state, w.approver_id,
      a.fullname AS approver_fullname, w.training_name, w.arrived, k.notified_key
    FROM waiting w
    CROSS APPLY (SELECT w.workflow_state + '|' + CONVERT(varchar(19), w.arrived, 126) AS notified_key) k
    LEFT JOIN dbo.collaborators a ON a.id = w.approver_id
    WHERE w.arrived < @cutoff AND ISNULL(w.notified, '') <> k.notified_key
    ORDER BY w.workflow_state, w.approver_id, w.arrived`));
}

/** Добавить заявку в письмо тому же адресату или завести новое письмо. */
function addToLetters(letters: Letter[], notification: string, objectId: number, row: OverdueRow): void {
  const letter = ArrayOptFindByKey(letters, objectId, "objectId");

  if (letter == undefined) {
    letters.push({ notification: notification, objectId: objectId, rows: [row] });
  } else {
    letter.rows.push(row);
  }
}

/** Строка письма о заявке: номер, сотрудник, обучение, у кого и с какого дня ждёт. */
function letterLine(row: OverdueRow): string {
  const waitingFor = (
    row.workflow_state.Value == "boss_approval"
      ? "согласования руководителем " + row.approver_fullname.Value
      : "согласования отделом обучения"
  );
  return "<li>Заявка № " + HtmlEncode(row.code.Value) + ", " + HtmlEncode(row.person_fullname.Value)
    + ": «" + HtmlEncode(row.training_name.Value) + "». Ждёт " + HtmlEncode(waitingFor)
    + " с " + StrDate(row.arrived.Value, false) + ".</li>";
}

/** Текст письма (HTML): шаблон уведомления выводит его как есть. */
function letterText(rows: OverdueRow[], days: number): string {
  let lines = "";
  let i: number;

  for (i = 0; i < rows.length; i++) {
    lines += letterLine(rows[i]);
  }

  return "<p>Эти заявки на внешнее обучение ждут решения больше " + days + " "
    + IntModSelector(days, "рабочих дней|рабочего дня|рабочих дней") + ":</p>"
    + "<ul>" + lines + "</ul>"
    + "<p>Решение принимается в приложении «Заявки на внешнее обучение», раздел «Согласование».</p>";
}

/** Отметить заявки письма: по этому ожиданию письмо уже было. */
function markNotified(rows: OverdueRow[]): void {
  const workflow = lib<Workflow>("workflow");
  let doc: RequestDocument;
  let i: number;

  for (i = 0; i < rows.length; i++) {
    doc = OpenDoc<RequestDocument>(UrlFromDocID(rows[i].id.Value));
    workflow.setCustomValue(doc.TopElem, "agent_notified", rows[i].notified_key.Value);
    doc.Save();
  }
}

/** Разослать напоминания: now — момент запуска, days — срок ожидания в рабочих днях. */
export function sendReminders(now: Date, days: number): RemindersResult {
  const access = lib<Access>("access");
  const log = lib<Log>("log");
  const rows = overdueRows(cutoffDate(now, days));
  const groupId = access.trainingDepartmentId();
  const letters: Letter[] = [];
  const noRecipient: number[] = [];
  let approverId: number | undefined;
  let managerId: number | undefined;
  let marked = 0;
  let sent = 0;
  let i: number;

  for (i = 0; i < rows.length; i++) {
    if (rows[i].workflow_state.Value == "boss_approval") {
      // Строки отсортированы по согласующему: руководителя ищем, только когда согласующий сменился.
      if (i == 0 || rows[i].approver_id.Value != approverId) {
        approverId = rows[i].approver_id.Value;
        managerId = (rows[i].approver_id.HasValue ? access.managerOf(rows[i].approver_id.Value) : undefined);
      }

      if (managerId == undefined) {
        noRecipient.push(rows[i].id.Value);
      } else {
        addToLetters(letters, "training_requests_overdue", managerId, rows[i]);
      }
    } else if (groupId == undefined) {
      noRecipient.push(rows[i].id.Value);
    } else {
      addToLetters(letters, "training_requests_overdue_group", groupId, rows[i]);
    }
  }

  if (noRecipient.length > 0) {
    log.warning("Некому напомнить о заявках: нет руководителя согласующего или группы отдела обучения", {
      requests: noRecipient.join(", "),
    });
  }

  for (i = 0; i < letters.length; i++) {
    if (tools.create_notification(letters[i].notification, letters[i].objectId, letterText(letters[i].rows, days))) {
      markNotified(letters[i].rows);
      marked += letters[i].rows.length;
      sent++;
    } else {
      // Платформа не создаёт письмо без адресатов с email; подробности — в её журнале email.
      log.warning("Письмо-напоминание не создано", { notification: letters[i].notification, object: String(letters[i].objectId) });
    }
  }

  return { overdue: rows.length, letters: sent, skipped: rows.length - marked };
}
