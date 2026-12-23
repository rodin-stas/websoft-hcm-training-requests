// Методы чтения шаблона API на стенде: настоящая платформа и тестовые пользователи, без заглушек.
// Данные — из backend/scripts/seed_test_data.js. Тесты только читают, поэтому идут параллельно.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ApiAction } from "@training/types";
import { apiGet, apiPost, expectData, expectError } from "./client.ts";

const parallel = { concurrency: true };

describe("me", parallel, () => {
  test("сотрудник без подчинённых не видит разделов руководителя", async () => {
    const me = await expectData<"me">(apiGet("dev1", "me"));

    assert.match(me.id, /^\d+$/);
    assert.equal(me.fullname, "Белов Кирилл Андреевич");
    assert.equal(me.isManager, false);
    assert.equal(me.isApprover, false);
    assert.equal(me.isTrainingDepartment, false);
  });

  test("руководитель видит «Все заявки» и «Согласование»", async () => {
    const me = await expectData<"me">(apiGet("dev_head", "me"));

    assert.equal(me.isManager, true);
    assert.equal(me.isApprover, true);
    assert.equal(me.isTrainingDepartment, false);
  });

  test("руководитель отдела обучения состоит в отделе обучения", async () => {
    const me = await expectData<"me">(apiGet("training_head", "me"));

    assert.equal(me.isTrainingDepartment, true);
  });

  test("сотрудник отдела обучения без подчинённых видит «Согласование»", async () => {
    const me = await expectData<"me">(apiGet("training1", "me"));

    assert.equal(me.isManager, false);
    assert.equal(me.isApprover, true);
  });
});

describe("list", parallel, () => {
  test("отдаёт страницу с параметрами из запроса", async () => {
    const list = await expectData<"list">(apiGet("dev1", "list", { scope: "my", page: 2, pageSize: 5 }));

    assert.ok(Array.isArray(list.items));
    assert.equal(list.page, 2);
    assert.equal(list.pageSize, 5);
  });

  test("без номера и размера страницы — первая страница по 20", async () => {
    const list = await expectData<"list">(apiGet("dev1", "list", { scope: "my" }));

    assert.equal(list.page, 1);
    assert.equal(list.pageSize, 20);
  });

  test("размер страницы не больше 100", async () => {
    const list = await expectData<"list">(apiGet("dev1", "list", { scope: "my", pageSize: 500 }));

    assert.equal(list.pageSize, 100);
  });

  test("неизвестный раздел — ошибка запроса", async () => {
    await expectError(apiGet("dev1", "list", { scope: "everything" as "my" }), 400, "validation");
  });

  test("неизвестный статус — ошибка запроса", async () => {
    await expectError(apiGet("dev1", "list", { scope: "my", status: "lost" as "waiting" }), 400, "validation");
  });
});

describe("get", parallel, () => {
  test("без id — ошибка запроса", async () => {
    await expectError(apiGet("dev1", "get"), 400, "validation");
  });

  test("несуществующая заявка — not_found", async () => {
    await expectError(apiGet("dev1", "get", { id: "123" }), 404, "not_found");
  });
});

describe("budget", parallel, () => {
  test("руководитель разработки видит бюджет своего центра затрат за год", async () => {
    const budgets = await expectData<"budget">(apiGet("dev_head", "budget", { year: 2026 }));
    const dev = budgets.find((budget) => budget.costCenter.name === "Разработка");

    assert.ok(dev);
    assert.equal(dev.year, 2026);
    assert.equal(dev.limit, 150000);
    assert.equal(dev.available, dev.limit - dev.reserved - dev.charged);
  });

  test("сотруднику без подчинённых и заявок на согласовании бюджеты не видны", async () => {
    const budgets = await expectData<"budget">(apiGet("dev1", "budget", { year: 2026 }));

    assert.deepEqual(budgets, []);
  });
});

describe("вызов", parallel, () => {
  test("неизвестный метод — ошибка запроса", async () => {
    await expectError(apiGet("dev1", "drop_database" as ApiAction), 400, "validation");
  });

  test("метод чтения через POST — ошибка запроса", async () => {
    await expectError(apiPost("dev1", "me", {}), 400, "validation");
  });
});
