// Правила заявки: этапы, статусы и переходы — кто, с какого этапа и на какой переводит заявку.
// У каждого этапа свой статус денег заявки: деньги следуют за этапом, а не за действием.
// Платформенных функций здесь нет, поэтому правила проверяют юнит-тесты в Node, а на сервере их
// подключают через OpenCodeLib. Как деньги и согласующие меняются в документах — в workflow.ts и budget.ts.
import type { AllowedAction, Stage, Status } from "@training/types";

/** Кем пользователь приходится заявке. */
export interface Roles {
  /** Автор заявки. */
  isAuthor: boolean;
  /** Текущий согласующий руководитель заявки (в CurrentUser.isApprover — другое: показывать ли «Согласование»). */
  isCurrentApprover: boolean;
  /** Состоит в группе «Отдел обучения». */
  isTrainingDepartment: boolean;
}

/**
 * Деньги заявки на этапе: reserved — резерв в бюджете (правило 2), charged — списано (правило 4),
 * none — в бюджете не числятся (до согласования руководителем, после отказа и отмены, правило 6).
 */
export type Money = "none" | "reserved" | "charged";

interface StageInfo {
  stage: Stage;
  /** Статус, который по этапу видит сотрудник (четыре статуса из ТЗ). */
  status: Status;
  money: Money;
}

/** Кто выполняет действие: автор, текущий согласующий руководитель или отдел обучения. */
type Performer = "author" | "approver" | "training";

/** Переход документооборота. */
export interface Transition {
  action: AllowedAction;
  performer: Performer;
  /** Этапы, на которых действие доступно. */
  from: Stage[];
  /** Этап после действия. */
  to: Stage;
  /** Нужен комментарий — у отказов. */
  comment: boolean;
}

/**
 * Все этапы документооборота. Функция, а не константа: в библиотеке HCM на верхнем уровне
 * могут быть только функции.
 */
function stageStatuses(): StageInfo[] {
  return [
    { stage: "boss_approval", status: "waiting", money: "none" },
    { stage: "training_approval", status: "waiting", money: "reserved" },
    { stage: "payment", status: "approved", money: "reserved" },
    { stage: "in_training", status: "approved", money: "charged" },
    { stage: "completed", status: "approved", money: "charged" },
    { stage: "rejected", status: "rejected", money: "none" },
    { stage: "cancelled", status: "cancelled", money: "none" },
  ];
}

/**
 * Все переходы, кроме подачи (её выполняет платформа при первом сохранении). Порядок задаёт порядок
 * кнопок. Автор отменяет заявку и меняет стоимость до оплаты; после изменения стоимости заявка
 * снова у руководителя (если она уже у него — там и остаётся).
 */
function transitions(): Transition[] {
  const beforePayment: Stage[] = ["boss_approval", "training_approval", "payment"];
  return [
    { action: "change_cost", performer: "author", from: beforePayment, to: "boss_approval", comment: false },
    { action: "cancel", performer: "author", from: beforePayment, to: "cancelled", comment: false },
    { action: "boss_approve", performer: "approver", from: ["boss_approval"], to: "training_approval", comment: false },
    { action: "boss_reject", performer: "approver", from: ["boss_approval"], to: "rejected", comment: true },
    { action: "training_approve", performer: "training", from: ["training_approval"], to: "payment", comment: false },
    { action: "training_reject", performer: "training", from: ["training_approval"], to: "rejected", comment: true },
    { action: "pay", performer: "training", from: ["payment"], to: "in_training", comment: false },
    { action: "finish", performer: "training", from: ["in_training"], to: "completed", comment: false },
  ];
}

/** Переход по коду действия или undefined (подача и неизвестные коды). */
export function transitionOf(action: string): Transition | undefined {
  const table = transitions();
  let i: number;

  for (i = 0; i < table.length; i++) {
    if (table[i].action == action) {
      return table[i];
    }
  }

  return undefined;
}

/** Выполняет ли пользователь с такими ролями действия этого исполнителя. Свою заявку не согласуешь (правило 3). */
function performs(performer: Performer, roles: Roles): boolean {
  if (roles.isAuthor) {
    return performer == "author";
  }

  return (performer == "approver" && roles.isCurrentApprover) || (performer == "training" && roles.isTrainingDepartment);
}

/** Описание этапа. Неизвестный этап — ошибка данных. */
function stageInfo(stage: Stage): StageInfo {
  const table = stageStatuses();
  let i: number;

  for (i = 0; i < table.length; i++) {
    if (table[i].stage == stage) {
      return table[i];
    }
  }

  throw "Неизвестный этап заявки: " + stage;
}

/** Статус для сотрудника по этапу. Неизвестный этап — ошибка данных. */
export function statusOfStage(stage: Stage): Status {
  return stageInfo(stage).status;
}

/** Деньги заявки на этапе. Неизвестный этап — ошибка данных. */
export function moneyOf(stage: Stage): Money {
  return stageInfo(stage).money;
}

/** Этапы, которые сводятся к статусу: для фильтра списка. Неизвестный статус — пустой список. */
export function stagesOfStatus(status: string): Stage[] {
  const table = stageStatuses();
  const stages: Stage[] = [];
  let i: number;

  for (i = 0; i < table.length; i++) {
    if (table[i].status == status) {
      stages.push(table[i].stage);
    }
  }

  return stages;
}

/** Что пользователь может сделать с заявкой на этом этапе. */
export function allowedActions(stage: Stage, roles: Roles): AllowedAction[] {
  const table = transitions();
  const actions: AllowedAction[] = [];
  let i: number;

  for (i = 0; i < table.length; i++) {
    if (table[i].from.indexOf(stage) != -1 && performs(table[i].performer, roles)) {
      actions.push(table[i].action);
    }
  }

  return actions;
}

/** Этапы, на которых у исполнителя есть действия, в порядке таблицы. */
function stagesOf(performer: Performer): Stage[] {
  const table = transitions();
  const stages: Stage[] = [];
  let i: number;
  let j: number;

  for (i = 0; i < table.length; i++) {
    for (j = 0; j < table[i].from.length; j++) {
      if (table[i].performer == performer && stages.indexOf(table[i].from[j]) == -1) {
        stages.push(table[i].from[j]);
      }
    }
  }

  return stages;
}

/** Этапы, на которых решает текущий согласующий руководитель: «Ждут моего решения» и адресат напоминания. */
export function managerStages(): Stage[] {
  return stagesOf("approver");
}

/** Этапы, на которых действует отдел обучения: его «Ждут моего решения». */
export function trainingStages(): Stage[] {
  return stagesOf("training");
}

/**
 * Бывает ли действие на этом этапе у кого-нибудь. Так API отличает «не ваше действие» (forbidden)
 * от «заявка уже на другом этапе» (wrong_stage), а документооборот не выполняет действие на чужом этапе.
 */
export function stageAllowsAction(action: AllowedAction, stage: Stage): boolean {
  const transition = transitionOf(action);
  return transition != undefined && transition.from.indexOf(stage) != -1;
}

/**
 * Сколько календарных дней назад было workingDays рабочих дней до дня недели weekDay
 * (0 — воскресенье, 6 — суббота, как WeekDay платформы). Выходные пропускаются, праздники нет.
 */
export function calendarDaysBack(weekDay: number, workingDays: number): number {
  let day = weekDay;
  let left = workingDays;
  let back = 0;

  while (left > 0) {
    back++;
    day = (day + 6) % 7;

    if (day != 0 && day != 6) {
      left--;
    }
  }

  return back;
}

/** Нужен ли действию комментарий (отказы). Код не из таблицы (подача) — не нужен. */
export function isCommentRequired(action: string): boolean {
  const transition = transitionOf(action);
  return transition != undefined && transition.comment;
}
