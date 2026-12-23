// Убрать нагрузочные данные scripts/perf_seed.js: заявки с кодом L…, их выплаты, затем сотрудников,
// должности, подразделения, центры затрат и бюджеты с кодами load. Работает не дольше TIME_LIMIT
// секунд за запуск — повторять, пока не напишет, что всё убрано.
var TIME_LIMIT = 100;
var started = Date();
var deleted = 0;
var rows;
var i;

function deleteAll(query) {
  rows = ArraySelectAll(XQuery("sql: " + query));

  for (i = 0; i < ArrayCount(rows) && DateDiff(Date(), started) < TIME_LIMIT; i++) {
    DeleteDoc(UrlFromDocID(rows[i].id.Value));
    deleted++;
  }

  return ArrayCount(rows) - i;
}

var left = deleteAll("SELECT TOP 5000 p.id FROM dbo.payments p JOIN dbo.requests r ON p.code = 'training_' + CAST(r.id AS varchar(20)) WHERE r.code LIKE 'L%'");

if (left == 0) {
  left = deleteAll("SELECT TOP 5000 id FROM dbo.requests WHERE code LIKE 'L%'");
}

if (left == 0) {
  left = deleteAll("SELECT id FROM dbo.collaborators WHERE code LIKE 'load[_]%'")
    + deleteAll("SELECT id FROM dbo.positions WHERE code LIKE 'pos[_]load[_]%'")
    + deleteAll("SELECT id FROM dbo.budgets WHERE code LIKE 'training[_]load[_]%'")
    + deleteAll("SELECT id FROM dbo.subdivisions WHERE code LIKE 'load[_]%'")
    + deleteAll("SELECT id FROM dbo.cost_centers WHERE code LIKE 'cc[_]load[_]%'");
}

var total = ArrayOptFirstElem(XQuery("sql: SELECT (SELECT COUNT(*) FROM dbo.requests WHERE code LIKE 'L%') AS requests"));
RESULT = "удалено: " + deleted + ", нагрузочных заявок осталось: " + total.requests + (left == 0 && OptInt(total.requests, 0) == 0 ? ", всё убрано" : ", запустите ещё раз");
