// Документооборот через шаблон API на стенде: подача, решения, оплата, отмена, изменение стоимости,
// бюджет и история. Тесты меняют данные и считают остатки бюджета, поэтому идут по очереди.
// Заявки тестов помечены «[autotest]» в названии; незавершённые в конце отменяются, чтобы не висели
// в «Ждут решения» и не попадали в напоминания агента. Стоимости маленькие: списанное остаётся в бюджете.
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import type { BudgetInfo, ListScope, RequestDetails, RequestInput, Stage, WorkflowAction } from "@training/types";
import { apiGet, apiPost, expectData, expectError, type TestUser } from "./client.ts";

const YEAR = 2027;
const created: { id: string; author: TestUser }[] = [];

function input(overrides: Partial<RequestInput> = {}): RequestInput {
  return {
    trainingName: "[autotest] Курс",
    provider: "Учебный центр",
    cost: 10,
    startDate: `${YEAR}-03-01`,
    finishDate: `${YEAR}-03-05`,
    ...overrides,
  };
}

async function create(author: TestUser, overrides: Partial<RequestInput> = {}): Promise<RequestDetails> {
  const request = await expectData<"create">(apiPost(author, "create", input(overrides)));
  created.push({ id: request.id, author });
  return request;
}

function act(user: TestUser, id: string, action: WorkflowAction, comment?: string): Promise<Response> {
  return apiPost(user, "action", { id, action, comment });
}

async function actOk(user: TestUser, id: string, action: WorkflowAction, comment?: string): Promise<RequestDetails> {
  return expectData<"action">(act(user, id, action, comment));
}

/** Бюджет «Продажи» на год глазами руководителя продаж. */
async function salesBudget(): Promise<BudgetInfo> {
  const budgets = await expectData<"budget">(apiGet("sales_head", "budget", { year: YEAR }));
  const sales = budgets.find((budget) => budget.costCenter.name === "Продажи");

  assert.ok(sales);
  return sales;
}

/** Есть ли заявка в разделе списка пользователя (первые 100 заявок раздела). */
async function inScope(user: TestUser, scope: ListScope, id: string): Promise<boolean> {
  const list = await expectData<"list">(apiGet(user, "list", { scope, pageSize: 100 }));
  return list.items.some((item) => item.id === id);
}

/** Id пользователя стенда. */
async function userId(user: TestUser): Promise<string> {
  return (await expectData<"me">(apiGet(user, "me"))).id;
}

// Отменить всё, что ещё можно: у завершённых и отклонённых заявок отмена вернёт ошибку, её не смотрим.
after(async () => {
  for (const request of created) {
    await act(request.author, request.id, "cancel");
  }
});

describe("подача", () => {
  test("заявка уходит непосредственному руководителю, год — по дате начала", async () => {
    const request = await create("dev1");

    assert.equal(request.stage, "boss_approval");
    assert.equal(request.status, "waiting");
    assert.equal(request.year, YEAR);
    assert.equal(request.approver?.fullname, "Соколова Анна Игоревна");
    assert.deepEqual(request.allowedActions, ["change_cost", "cancel"]);

    assert.ok(await inScope("dev_head", "pending", request.id));
  });

  test("неполные поля — ошибка по каждому полю", async () => {
    const error = await expectError(apiPost("dev1", "create", { trainingName: " ", cost: 0 }), 400, "validation");

    assert.deepEqual(Object.keys(error.fields ?? {}).sort(), ["cost", "finishDate", "provider", "startDate", "trainingName"]);
  });

  test("без руководителя заявка не создаётся", async () => {
    const before = await expectData<"list">(apiGet("director", "list", { scope: "my" }));

    await expectError(apiPost("director", "create", input()), 409, "no_manager");

    const afterCreate = await expectData<"list">(apiGet("director", "list", { scope: "my" }));
    assert.equal(afterCreate.total, before.total);
  });
});

describe("согласование и оплата", () => {
  test("полный путь: резерв при согласовании, списание при оплате, история", async () => {
    const budget = await salesBudget();
    const request = await create("sales1", { cost: 7 });

    let details = await actOk("sales_head", request.id, "boss_approve");
    assert.equal(details.stage, "training_approval");
    assert.equal((await salesBudget()).reserved, budget.reserved + 7);

    details = await actOk("training_head", request.id, "training_approve");
    assert.equal(details.stage, "payment");
    assert.equal(details.status, "approved");

    details = await actOk("training_head", request.id, "pay");
    assert.equal(details.stage, "in_training");
    const charged = await salesBudget();
    assert.equal(charged.reserved, budget.reserved);
    assert.equal(charged.charged, budget.charged + 7);

    details = await actOk("training_head", request.id, "finish");
    assert.equal(details.stage, "completed");

    const history = await expectData<"history">(apiGet("sales1", "history", { id: request.id }));
    const path: [Stage | null, Stage][] = history.map((entry) => [entry.fromStage, entry.toStage]);
    assert.deepEqual(path, [
      [null, "boss_approval"],
      ["boss_approval", "training_approval"],
      ["training_approval", "payment"],
      ["payment", "in_training"],
      ["in_training", "completed"],
    ]);
    assert.equal(history[0].actor.id, request.employee.id);
    assert.equal(history[0].action, "Подать заявку");
    assert.equal(history[1].actor.id, await userId("sales_head"));
  });

  test("решивший руководитель видит заявку в «Решал я»", async () => {
    const request = await create("dev2");
    await actOk("dev_head", request.id, "boss_approve");

    assert.ok(await inScope("dev_head", "decided", request.id));
  });

  test("отменённая до решения заявка не попадает руководителю в «Решал я»", async () => {
    const request = await create("dev2");
    await actOk("dev2", request.id, "cancel");

    assert.ok(!(await inScope("dev_head", "decided", request.id)));
  });

  test("повторное действие — заявка уже на другом этапе", async () => {
    const request = await create("dev1");
    await actOk("dev_head", request.id, "boss_approve");

    await expectError(act("dev_head", request.id, "boss_approve"), 409, "wrong_stage");
  });

  test("согласование сверх остатка бюджета не проходит, резерв не меняется", async () => {
    const budget = await salesBudget();
    const request = await create("sales1", { cost: budget.available + 1 });

    await expectError(act("sales_head", request.id, "boss_approve"), 409, "budget_exceeded");

    const details = await expectData<"get">(apiGet("sales1", "get", { id: request.id }));
    assert.equal(details.stage, "boss_approval");
    assert.equal((await salesBudget()).reserved, budget.reserved);
  });

  test("на год без бюджета согласовать нельзя", async () => {
    const request = await create("sales1", { startDate: "2031-03-01", finishDate: "2031-03-05" });

    await expectError(act("sales_head", request.id, "boss_approve"), 409, "no_budget");
  });
});

describe("отказ", () => {
  test("без комментария нельзя, комментарий попадает в историю", async () => {
    const request = await create("dev1");

    await expectError(act("dev_head", request.id, "boss_reject"), 400, "validation");
    await expectError(act("dev_head", request.id, "boss_reject", "   "), 400, "validation");

    const details = await actOk("dev_head", request.id, "boss_reject", "Нет в плане обучения");
    assert.equal(details.stage, "rejected");
    assert.equal(details.status, "rejected");

    const history = await expectData<"history">(apiGet("dev1", "history", { id: request.id }));
    assert.equal(history.at(-1)?.comment, "Нет в плане обучения");
    assert.equal(history[0].comment, null);
  });

  test("отказ отдела обучения возвращает резерв в бюджет", async () => {
    const budget = await salesBudget();
    const request = await create("sales1", { cost: 5 });
    await actOk("sales_head", request.id, "boss_approve");

    const details = await actOk("training_head", request.id, "training_reject", "Курс не подходит");
    assert.equal(details.stage, "rejected");
    assert.equal((await salesBudget()).reserved, budget.reserved);
  });
});

describe("автор", () => {
  test("отмена согласованной заявки возвращает деньги", async () => {
    const budget = await salesBudget();
    const request = await create("sales1", { cost: 3 });
    await actOk("sales_head", request.id, "boss_approve");
    await actOk("training_head", request.id, "training_approve");

    const details = await actOk("sales1", request.id, "cancel");
    assert.equal(details.stage, "cancelled");
    assert.equal(details.status, "cancelled");
    assert.equal((await salesBudget()).reserved, budget.reserved);
  });

  test("изменение стоимости до решения руководителя: этап тот же", async () => {
    const request = await create("dev1");

    const details = await expectData<"update">(apiPost("dev1", "update", { id: request.id, cost: 15 }));
    assert.equal(details.cost, 15);
    assert.equal(details.stage, "boss_approval");
  });

  test("изменение стоимости после согласования: резерв возвращается, заявка снова у руководителя", async () => {
    const budget = await salesBudget();
    const request = await create("sales1", { cost: 4 });
    await actOk("sales_head", request.id, "boss_approve");

    const details = await expectData<"update">(apiPost("sales1", "update", { id: request.id, cost: 6 }));
    assert.equal(details.cost, 6);
    assert.equal(details.stage, "boss_approval");
    assert.equal(details.approver?.id, await userId("sales_head"));
    assert.equal((await salesBudget()).reserved, budget.reserved);

    await actOk("sales_head", request.id, "boss_approve");
    assert.equal((await salesBudget()).reserved, budget.reserved + 6);
  });

  test("стоимость должна быть больше нуля", async () => {
    const request = await create("dev1");

    await expectError(apiPost("dev1", "update", { id: request.id, cost: 0 }), 400, "validation");
  });
});

describe("права", () => {
  test("свою заявку не согласовать, чужую не изменить", async () => {
    const request = await create("dev1");

    await expectError(act("dev1", request.id, "boss_approve"), 403, "forbidden");
    await expectError(apiPost("dev_head", "update", { id: request.id, cost: 20 }), 403, "forbidden");
    await expectError(act("dev_head", request.id, "cancel"), 403, "forbidden");
  });

  test("чужая заявка не видна: ни действия, ни истории", async () => {
    const request = await create("dev1");

    await expectError(act("dev2", request.id, "cancel"), 404, "not_found");
    await expectError(act("sales_head", request.id, "boss_approve"), 404, "not_found");
    await expectError(apiGet("dev2", "history", { id: request.id }), 404, "not_found");
  });

  test("действие не в JSON отклоняется: так чужой сайт не вызовет его от имени пользователя", async () => {
    const request = await create("dev1");

    await expectError(apiPost("dev_head", "action", { id: request.id, action: "boss_approve" }, "text/plain"), 400, "validation");
    const details = await expectData<"get">(apiGet("dev1", "get", { id: request.id }));
    assert.equal(details.stage, "boss_approval");
  });

  test("неизвестное действие — ошибка запроса", async () => {
    const request = await create("dev1");

    await expectError(act("dev_head", request.id, "approve_all" as WorkflowAction), 400, "validation");
  });
});
