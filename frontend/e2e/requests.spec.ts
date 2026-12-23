import { expect, test, type Page } from "@playwright/test";
import type { RequestDetails, RequestInput } from "@training/types";
import { apiPost, closeApps, openApp } from "./auth";

// Путь заявки через интерфейс на стенде. Заявки помечены «[autotest]», как в API-тестах;
// незавершённые в конце отменяются. Стоимости маленькие, год 2027 — на него заведены бюджеты.
test.describe.configure({ mode: "serial" });

const created: { id: string; author: string }[] = [];

test.afterEach(closeApps);

test.afterAll(async () => {
  for (const request of created) {
    await apiPost(request.author, "action", { id: request.id, action: "cancel" });
  }
});

function uniqueName(): string {
  return `[autotest] e2e ${Date.now()}`;
}

async function createByApi(author: string, trainingName: string): Promise<RequestDetails> {
  const input: RequestInput = {
    trainingName,
    provider: "Учебный центр",
    cost: 10,
    startDate: "2027-03-01",
    finishDate: "2027-03-05",
  };
  const answer = await apiPost(author, "create", input);
  if (!answer.ok) throw new Error(answer.error.message);
  created.push({ id: answer.data.id, author });
  return answer.data;
}

function panel(page: Page) {
  return page.locator(".v-navigation-drawer");
}

test("сотрудник подаёт заявку, руководитель согласует, отдел обучения оплачивает и закрывает", async ({ browser }) => {
  const name = uniqueName();

  // Сотрудник: форма, после подачи карточка открывается сама.
  const employee = await openApp(browser, "dev1");
  await employee.getByRole("button", { name: "Новая заявка" }).click();
  await employee.getByLabel("Название обучения").fill(name);
  await employee.getByLabel("Провайдер").fill("Учебный центр");
  await employee.getByLabel("Стоимость").fill("10");
  await employee.getByLabel("Начало").fill("2027-03-01");
  await employee.getByLabel("Окончание").fill("2027-03-05");
  await employee.getByRole("button", { name: "Подать заявку" }).click();

  await expect(employee).toHaveURL(/#\/my\/\d+$/);
  const id = employee.url().split("/").pop()!;
  created.push({ id, author: "dev1" });
  await expect(panel(employee)).toContainText("Согласование руководителем");
  await expect(panel(employee)).toContainText("Соколова Анна Игоревна");
  await expect(panel(employee).getByRole("button")).toHaveText(["", "Изменить стоимость", "Отменить заявку"]);

  // Руководитель: заявка в «Ждут решения», карточка по клику на строку.
  const manager = await openApp(browser, "dev_head", "/approvals");
  await manager.getByRole("row").filter({ hasText: name }).click();
  await expect(manager).toHaveURL(new RegExp(`#/approvals/${id}$`));
  await panel(manager).getByRole("button", { name: "Согласовать" }).click();
  await expect(manager.getByText("Готово. Заявка: «Согласование отделом обучения»")).toBeVisible();
  await expect(panel(manager)).toContainText("Согласование отделом обучения");
  await expect(manager.getByRole("row").filter({ hasText: name })).toHaveCount(0);

  // Отдел обучения: согласование, оплата, завершение.
  const training = await openApp(browser, "training1", `/approvals/${id}`);
  for (const [action, stage] of [
    ["Согласовать", "Оплата"],
    ["Оплачено", "На обучении"],
    ["Обучение пройдено", "Согласована"],
  ]) {
    await panel(training).getByRole("button", { name: action }).click();
    await expect(panel(training)).toContainText(stage);
  }
  await expect(panel(training).getByRole("button")).toHaveText([""]);

  // Сотрудник видит всю историю.
  await employee.reload();
  await expect(panel(employee).locator(".v-timeline-item")).toHaveCount(5);
});

test("отказ требует комментарий, сотрудник видит причину", async ({ browser }) => {
  const request = await createByApi("dev1", uniqueName());

  const manager = await openApp(browser, "dev_head", `/approvals/${request.id}`);
  await panel(manager).getByRole("button", { name: "Отклонить" }).click();
  const dialog = manager.getByRole("dialog");
  await dialog.getByRole("button", { name: "Отклонить" }).click();
  await expect(dialog).toContainText("Укажите причину отказа");

  await dialog.getByLabel("Причина отказа").fill("Курс есть во внутреннем каталоге");
  await dialog.getByRole("button", { name: "Отклонить" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel(manager)).toContainText("Отклонена");

  const employee = await openApp(browser, "dev1", `/my/${request.id}`);
  await expect(panel(employee)).toContainText("Курс есть во внутреннем каталоге");
});

test("сотрудник меняет стоимость согласованной заявки и отменяет её", async ({ browser }) => {
  const request = await createByApi("dev1", uniqueName());
  await apiPost("dev_head", "action", { id: request.id, action: "boss_approve" });

  const employee = await openApp(browser, "dev1", `/my/${request.id}`);
  await expect(panel(employee)).toContainText("Согласование отделом обучения");

  await panel(employee).getByRole("button", { name: "Изменить стоимость" }).click();
  const dialog = employee.getByRole("dialog");
  await dialog.getByLabel("Новая стоимость").fill("20");
  await dialog.getByRole("button", { name: "Изменить стоимость" }).click();
  await expect(dialog).toBeHidden();
  // Новая стоимость — новое согласование руководителем.
  await expect(panel(employee)).toContainText("Согласование руководителем");
  await expect(panel(employee)).toContainText("20,00");

  await panel(employee).getByRole("button", { name: "Отменить заявку" }).click();
  await dialog.getByRole("button", { name: "Отменить заявку" }).click();
  await expect(panel(employee)).toContainText("Отменена");
  await expect(panel(employee).getByRole("button")).toHaveText([""]);
});

test("пустая форма подачи — ошибка у каждого поля, заявка не создаётся", async ({ browser }) => {
  const employee = await openApp(browser, "dev1");
  await employee.getByRole("button", { name: "Новая заявка" }).click();
  const dialog = employee.getByRole("dialog");
  await dialog.getByLabel("Название обучения").press("Enter");

  for (const message of [
    "Укажите название обучения",
    "Укажите провайдера",
    "Стоимость должна быть больше нуля",
    "Укажите дату начала",
    "Укажите дату окончания",
  ]) {
    await expect(dialog).toContainText(message);
  }
  await expect(employee).toHaveURL(/#\/my$/);
});
