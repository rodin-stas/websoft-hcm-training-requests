// Замер списков руководителя нагрузочного отдела на сервере, без HTTP: у load_0_0 тысячи заявок
// подчинённых, а войти на портал под ним нельзя — лицензия стенда не даёт сохранить сотрудника с паролем.
// Вызывает те же функции библиотек, что шаблон API. Запуск — разовым агентом (run_code) после perf_seed.js.
var RUNS = 5;
var LIB = "x-local://wt/web/training_requests/lib/";
var requests = OpenCodeLib(LIB + "requests.js");
var budget = OpenCodeLib(LIB + "budget.js");
var access = OpenCodeLib(LIB + "access.js");
var boss = ArrayOptFirstElem(XQuery("sql: SELECT id FROM dbo.collaborators WHERE code = 'load_0_0'"));
var viewer = access.viewerOf(boss.id.Value);
var log = ["руководитель load_0_0, подчинённых: " + ArrayCount(viewer.subordinates) + "; замеров на вызов: " + RUNS];

/** Список (query) или бюджет за 2027 год (query == null): медиана и худший из RUNS вызовов после прогревочного, мс. */
function measure(label, query) {
  var times = [];
  var i;
  var start;
  var result;

  for (i = 0; i <= RUNS; i++) {
    start = GetCurTicks();
    result = (query == null ? budget.budgetsForUser(viewer, 2027) : requests.list(query, viewer));

    if (i > 0) {
      times.push(GetCurTicks() - start);
    }
  }

  times = ArraySort(times, "This", "+");
  log.push(
    label + ": медиана " + times[Int(RUNS / 2)] + ", худший " + times[RUNS - 1]
    + ", строк " + (query == null ? ArrayCount(result) : result.total)
  );
}

/** Параметры списка как у шаблона API. */
function listQuery(scope, status, search, page) {
  return { scope: scope, status: status, search: search, page: page, pageSize: 20 };
}

measure("Ждут решения", listQuery("pending", "", "", 1));
measure("Решал я", listQuery("decided", "", "", 1));
measure("Все заявки", listQuery("all", "", "", 1));
measure("Все заявки: статус «согласована»", listQuery("all", "approved", "", 1));
measure("Все заявки: поиск по ФИО", listQuery("all", "", "Петров", 1));
measure("Все заявки: последняя страница", listQuery("all", "", "", 1000));
measure("Бюджет 2027", null);
RESULT = log.join("\n");
