// Замер скорости API на стенде: каждый метод под разными ролями. Данные для замера —
// scripts/perf_seed.js (около 50 000 заявок). Запуск: npm run perf.
// Каждый вызов: один прогревочный, потом RUNS замеров; в таблице медиана и худший.
import type { ApiAction, ApiMethods } from "@training/types";
import { apiGet, expectData, type TestUser } from "../api/client.ts";

const RUNS = 5;

type Params<A extends ApiAction> = ApiMethods[A] extends { params: infer P } ? Partial<P> : never;

interface Case<A extends ApiAction = ApiAction> {
  label: string;
  user: TestUser;
  action: A;
  params: Params<A>;
}

function call<A extends ApiAction>(label: string, user: TestUser, action: A, params: Params<A>): Case {
  return { label, user, action, params } as Case;
}

async function time(item: Case): Promise<{ median: number; worst: number; rows: string }> {
  let rows = "";
  const times: number[] = [];

  for (let i = 0; i <= RUNS; i++) {
    const start = performance.now();
    const data: unknown = await expectData(apiGet(item.user, item.action, item.params));
    const ms = performance.now() - start;

    if (i > 0) times.push(ms);

    if (data !== null && typeof data === "object" && "total" in data) rows = String(data.total);
    else if (Array.isArray(data)) rows = String(data.length);
  }

  times.sort((a, b) => a - b);
  return { median: times[Math.floor(times.length / 2)], worst: times[times.length - 1], rows };
}

const sample = await expectData<"list">(apiGet("training1", "list", { scope: "all", status: "rejected", pageSize: 1 }));
const id = sample.items[0].id;
const total = await expectData<"list">(apiGet("training1", "list", { scope: "all", pageSize: 1 }));
const lastPage = Math.ceil(total.total / 20);

const cases: Case[] = [
  call("me: руководитель", "dev_head", "me", {}),
  call("me: сотрудник без ролей", "dev1", "me", {}),
  call("Мои заявки", "dev1", "list", { scope: "my" }),
  call("Ждут решения: руководитель", "dev_head", "list", { scope: "pending" }),
  call("Ждут решения: директор (тысячи)", "director", "list", { scope: "pending" }),
  call("Ждут решения: отдел обучения", "training1", "list", { scope: "pending" }),
  call("Решал я: руководитель", "dev_head", "list", { scope: "decided" }),
  call("Решал я: отдел обучения", "training1", "list", { scope: "decided" }),
  call("Все заявки: руководитель", "dev_head", "list", { scope: "all" }),
  call("Все заявки: отдел обучения", "training1", "list", { scope: "all" }),
  call("Все заявки: статус «согласована»", "training1", "list", { scope: "all", status: "approved" }),
  call("Все заявки: поиск по ФИО", "training1", "list", { scope: "all", search: "Петров" }),
  call("Все заявки: поиск без совпадений", "training1", "list", { scope: "all", search: "Несуществующий" }),
  call("Все заявки: последняя страница", "training1", "list", { scope: "all", page: lastPage }),
  call("Все заявки: 100 строк", "training1", "list", { scope: "all", pageSize: 100 }),
  call("Карточка", "training1", "get", { id }),
  call("История", "training1", "history", { id }),
  call("Бюджет: руководитель", "dev_head", "budget", { year: 2027 }),
  call("Бюджет: отдел обучения", "training1", "budget", { year: 2027 }),
];

console.log(`Заявок в «Все заявки» у отдела обучения: ${total.total}; замеров на вызов: ${RUNS}\n`);
console.log(["Вызов".padEnd(40), "медиана, мс".padStart(12), "худший, мс".padStart(12), "строк".padStart(8)].join(""));

for (const item of cases) {
  const result = await time(item);
  console.log(
    [
      item.label.padEnd(40),
      result.median.toFixed(0).padStart(12),
      result.worst.toFixed(0).padStart(12),
      result.rows.padStart(8),
    ].join(""),
  );
}
