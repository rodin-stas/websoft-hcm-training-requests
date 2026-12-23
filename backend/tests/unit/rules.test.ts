import assert from "node:assert/strict";
import type { Stage, Status } from "@training/types";
import { describe, test } from "node:test";
import { allowedActions, calendarDaysBack, isCommentRequired, moneyOf, managerStages, stageAllowsAction, stagesOfStatus, statusOfStage, trainingStages, transitionOf, type Roles } from "../../src/lib/rules.ts";

const author: Roles = { isAuthor: true, isCurrentApprover: false, isTrainingDepartment: false };
const approver: Roles = { isAuthor: false, isCurrentApprover: true, isTrainingDepartment: false };
const training: Roles = { isAuthor: false, isCurrentApprover: false, isTrainingDepartment: true };
const stranger: Roles = { isAuthor: false, isCurrentApprover: false, isTrainingDepartment: false };

describe("статус по этапу", () => {
  test("оба согласования — ждёт решения", () => {
    assert.equal(statusOfStage("boss_approval"), "waiting");
    assert.equal(statusOfStage("training_approval"), "waiting");
  });

  test("после согласования отделом обучения — согласована", () => {
    assert.equal(statusOfStage("payment"), "approved");
    assert.equal(statusOfStage("in_training"), "approved");
    assert.equal(statusOfStage("completed"), "approved");
  });

  test("конечные этапы отказа и отмены", () => {
    assert.equal(statusOfStage("rejected"), "rejected");
    assert.equal(statusOfStage("cancelled"), "cancelled");
  });

  test("фильтр по статусу раскрывается обратно в этапы того же статуса", () => {
    const stages: Stage[] = ["boss_approval", "training_approval", "payment", "in_training", "completed", "rejected", "cancelled"];
    const statuses: Status[] = ["waiting", "approved", "rejected", "cancelled"];

    for (const status of statuses) {
      assert.deepEqual(
        stagesOfStatus(status),
        stages.filter((stage) => statusOfStage(stage) === status),
      );
    }
  });

  test("неизвестный статус в фильтре — ни одного этапа, неизвестный этап — ошибка", () => {
    assert.deepEqual(stagesOfStatus("unknown"), []);
    assert.throws(() => statusOfStage("unknown" as Stage));
  });
});

describe("доступные действия", () => {
  test("руководитель согласует или отклоняет на своём этапе", () => {
    assert.deepEqual(allowedActions("boss_approval", approver), ["boss_approve", "boss_reject"]);
    assert.deepEqual(allowedActions("training_approval", approver), []);
  });

  test("отдел обучения ведёт заявку после руководителя", () => {
    assert.deepEqual(allowedActions("boss_approval", training), []);
    assert.deepEqual(allowedActions("training_approval", training), ["training_approve", "training_reject"]);
    assert.deepEqual(allowedActions("payment", training), ["pay"]);
    assert.deepEqual(allowedActions("in_training", training), ["finish"]);
    assert.deepEqual(allowedActions("completed", training), []);
  });

  test("автор отменяет и меняет стоимость только до оплаты", () => {
    assert.deepEqual(allowedActions("boss_approval", author), ["change_cost", "cancel"]);
    assert.deepEqual(allowedActions("payment", author), ["change_cost", "cancel"]);
    assert.deepEqual(allowedActions("in_training", author), []);
  });

  test("свою заявку согласовать нельзя, даже руководителю и отделу обучения", () => {
    const authorWhoDecides: Roles = { isAuthor: true, isCurrentApprover: true, isTrainingDepartment: true };
    assert.deepEqual(allowedActions("boss_approval", authorWhoDecides), ["change_cost", "cancel"]);
    assert.deepEqual(allowedActions("training_approval", authorWhoDecides), ["change_cost", "cancel"]);
    assert.deepEqual(allowedActions("in_training", authorWhoDecides), []);
  });

  test("посторонний ничего не может", () => {
    assert.deepEqual(allowedActions("boss_approval", stranger), []);
  });

  test("действие на этапе бывает у кого-то — иначе заявка уже на другом этапе", () => {
    assert.equal(stageAllowsAction("boss_approve", "boss_approval"), true);
    assert.equal(stageAllowsAction("cancel", "payment"), true);
    assert.equal(stageAllowsAction("boss_approve", "training_approval"), false);
    assert.equal(stageAllowsAction("cancel", "in_training"), false);
    assert.equal(stageAllowsAction("finish", "completed"), false);
  });

  test("«ждут решения» — этапы, где у роли есть действия", () => {
    assert.deepEqual(managerStages(), ["boss_approval"]);
    assert.deepEqual(trainingStages(), ["training_approval", "payment", "in_training"]);
  });

  test("в конечных этапах действий нет", () => {
    assert.deepEqual(allowedActions("rejected", author), []);
    assert.deepEqual(allowedActions("cancelled", training), []);
  });
});

describe("переходы", () => {
  test("путь согласования: руководитель → отдел обучения → оплата → обучение → завершена", () => {
    assert.equal(transitionOf("boss_approve")?.to, "training_approval");
    assert.equal(transitionOf("training_approve")?.to, "payment");
    assert.equal(transitionOf("pay")?.to, "in_training");
    assert.equal(transitionOf("finish")?.to, "completed");
  });

  test("отказы с комментарием, отмена и изменение стоимости — без", () => {
    assert.equal(isCommentRequired("boss_reject"), true);
    assert.equal(isCommentRequired("training_reject"), true);
    assert.equal(isCommentRequired("cancel"), false);
    assert.equal(isCommentRequired("change_cost"), false);
  });

  test("деньги следуют за этапом: резерв после руководителя, списание после оплаты, иначе не числятся", () => {
    assert.equal(moneyOf("boss_approval"), "none");
    assert.equal(moneyOf("training_approval"), "reserved");
    assert.equal(moneyOf("payment"), "reserved");
    assert.equal(moneyOf("in_training"), "charged");
    assert.equal(moneyOf("completed"), "charged");
    assert.equal(moneyOf("rejected"), "none");
    assert.equal(moneyOf("cancelled"), "none");
  });

  test("подачи в таблице нет: её выполняет платформа", () => {
    assert.equal(transitionOf("submit"), undefined);
    assert.equal(isCommentRequired("submit"), false);
  });
});

describe("рабочие дни для напоминаний", () => {
  // WeekDay платформы: 0 — воскресенье, 6 — суббота.
  test("три рабочих дня назад: выходные пропускаются", () => {
    assert.equal(calendarDaysBack(1, 3), 5); // пн → ср прошлой недели
    assert.equal(calendarDaysBack(3, 3), 5); // ср → пт прошлой недели
    assert.equal(calendarDaysBack(5, 3), 3); // пт → вт
  });

  test("запуск в выходной считается от пятницы", () => {
    assert.equal(calendarDaysBack(6, 3), 3); // сб → ср
    assert.equal(calendarDaysBack(0, 3), 4); // вс → ср
  });

  test("один рабочий день назад с понедельника — пятница", () => {
    assert.equal(calendarDaysBack(1, 1), 3);
  });
});
