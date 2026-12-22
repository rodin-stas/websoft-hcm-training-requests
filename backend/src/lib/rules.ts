// Правила заявки: статусы и кто что может сделать. Платформенных функций здесь нет,
// поэтому правила проверяют юнит-тесты в Node, а на сервере их подключают через OpenCodeLib.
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

interface StageInfo {
  stage: Stage;
  /** Статус, который по этапу видит сотрудник (четыре статуса из ТЗ). */
  status: Status;
  /** Оплаты ещё не было: автор может отменить заявку или изменить стоимость. */
  beforePayment: boolean;
}

/**
 * Все этапы документооборота. Функция, а не константа: в библиотеке HCM на верхнем уровне
 * могут быть только функции.
 */
function stageStatuses(): StageInfo[] {
  return [
    { stage: "boss_approval", status: "waiting", beforePayment: true },
    { stage: "training_approval", status: "waiting", beforePayment: true },
    { stage: "payment", status: "approved", beforePayment: true },
    { stage: "in_training", status: "approved", beforePayment: false },
    { stage: "completed", status: "approved", beforePayment: false },
    { stage: "rejected", status: "rejected", beforePayment: false },
    { stage: "cancelled", status: "cancelled", beforePayment: false },
  ];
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
  const actions: AllowedAction[] = [];

  // Свою заявку согласовать нельзя (правило 3), даже руководителю и отделу обучения.
  if (roles.isAuthor) {
    if (stageInfo(stage).beforePayment) {
      actions.push("change_cost");
      actions.push("cancel");
    }

    return actions;
  }

  if (roles.isCurrentApprover && stage == "boss_approval") {
    actions.push("boss_approve");
    actions.push("boss_reject");
  }

  if (roles.isTrainingDepartment) {
    if (stage == "training_approval") {
      actions.push("training_approve");
      actions.push("training_reject");
    } else if (stage == "payment") {
      actions.push("pay");
    } else if (stage == "in_training") {
      actions.push("finish");
    }
  }

  return actions;
}

/** Этапы, на которых у пользователя с такими ролями есть действия: из них список «Ждут моего решения». */
export function stagesWithActions(roles: Roles): Stage[] {
  const table = stageStatuses();
  const stages: Stage[] = [];
  let i: number;

  for (i = 0; i < table.length; i++) {
    if (allowedActions(table[i].stage, roles).length > 0) {
      stages.push(table[i].stage);
    }
  }

  return stages;
}

/**
 * Бывает ли действие на этом этапе у кого-нибудь. Так API отличает «не ваше действие» (forbidden)
 * от «заявка уже на другом этапе» (wrong_stage), а документооборот не выполняет действие на чужом этапе.
 */
export function stageAllowsAction(action: AllowedAction, stage: Stage): boolean {
  // Автор и все согласующие разом: у автора свои действия, у остальных ролей — свои.
  const author: Roles = { isAuthor: true, isCurrentApprover: false, isTrainingDepartment: false };
  const approvers: Roles = { isAuthor: false, isCurrentApprover: true, isTrainingDepartment: true };
  return allowedActions(stage, author).indexOf(action) != -1 || allowedActions(stage, approvers).indexOf(action) != -1;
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

/** Для отказа комментарий обязателен. */
export function isCommentRequired(action: AllowedAction): boolean {
  return action == "boss_reject" || action == "training_reject";
}
