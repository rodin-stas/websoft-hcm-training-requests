// Нагрузочные данные для замера скорости: 9 подразделений по 31 сотруднику и около 50 000 заявок.
// Сотрудников немного: лицензия стенда ограничивает их число (около 300 вместе с тестовыми).
//
// Заявки пишутся прямо документами — так же, как их оставил бы документооборот: этап, согласующие,
// история, комментарий к отказу, выплата в бюджете (резерв, списано или возврат). Действия
// документооборота не запускаются: так быстрее на порядки, а для замера списков важны данные, не путь к ним.
//
// Скрипт можно запускать сколько угодно раз: сотрудники и бюджеты ищутся по коду, заявки досоздаются
// до TARGET. За один запуск работает не дольше TIME_LIMIT секунд и пишет, сколько осталось.
//
// Всё нагрузочное помечено: коды заявок начинаются с L, сотрудников и подразделений — с load_.
// Заявки — старше недели; ждущие решения сразу отмечены как уже напомненные (agent_notified),
// чтобы агент напоминаний не писал по ним письма. Убрать всё — scripts/perf_cleanup.js.
var TARGET = 50000;
var TIME_LIMIT = 100;

var BOSS_TYPE_MAIN = 6148914691236517290;
var BUDGET_TYPE = 7364457328688420928;
var WORKFLOW = 7364459713443756170;
var PERIODS = { "2026": 7364457904204427743, "2027": 7364457902969254213 };
var SUBDIVISIONS = 9;
var EMPLOYEES = 30;

var STAGE_NAMES = {
  boss_approval: "Согласование руководителем",
  training_approval: "Согласование отделом обучения",
  payment: "Оплата",
  in_training: "На обучении",
  completed: "Обучение пройдено",
  rejected: "Отклонена",
  cancelled: "Отменена",
};

// Доли этапов из 20: 2 ждут руководителя, 2 — отдел обучения, 1 — оплату, 2 на обучении,
// 8 пройдено, 3 отклонено, 2 отменено.
var STAGE_BY_20 = [
  "boss_approval",
  "boss_approval",
  "training_approval",
  "training_approval",
  "payment",
  "in_training",
  "in_training",
  "completed",
  "completed",
  "completed",
  "completed",
  "completed",
  "completed",
  "completed",
  "completed",
  "rejected",
  "rejected",
  "rejected",
  "cancelled",
  "cancelled",
];

var LASTNAMES = ["Иванов", "Смирнов", "Кузнецов", "Попов", "Васильев", "Петров", "Соколов", "Михайлов","Новиков", "Фёдоров", "Морозов", "Волков", "Алексеев", "Лебедев", "Семёнов", "Егоров", "Павлов","Козлов", "Степанов", "Николаев", "Орлов", "Андреев", "Макаров", "Никитин", "Захаров"];
var FIRSTNAMES_M = ["Александр", "Дмитрий", "Максим", "Сергей", "Андрей", "Алексей", "Артём", "Илья", "Кирилл", "Михаил"];
var FIRSTNAMES_W = ["Анна", "Мария", "Елена", "Ольга", "Наталья", "Татьяна", "Ирина", "Екатерина", "Дарья", "Юлия"];
var MIDDLENAMES_M = ["Иванович", "Петрович", "Сергеевич", "Андреевич", "Олегович"];
var MIDDLENAMES_W = ["Ивановна", "Петровна", "Сергеевна", "Андреевна", "Олеговна"];
var COURSES = ["Управление проектами", "Английский язык B2", "Kubernetes для разработчиков", "Переговоры","Финансы для нефинансистов", "Продажи B2B", "Тайм-менеджмент", "Анализ данных на Python","Публичные выступления", "Охрана труда", "Архитектура микросервисов", "Лидерство"];
var PROVIDERS = ["Учебный центр «Специалист»", "Нетология", "Skillbox", "Академия управления", "OTUS"];

var started = Date();
var log = [];

function findId(catalog, code) {
  var x = ArrayOptFirstElem(XQuery("for $elem in " + catalog + " where $elem/code = " + XQueryLiteral(code) + " return $elem/Fields('id')"));
  return (x == undefined ? null : x.id.Value);
}

function sqlId(query) {
  var row = ArrayOptFirstElem(XQuery("sql: " + query));

  if (row == undefined) {
    throw "Не найдено: " + query;
  }

  return row.id.Value;
}

function openOrNew(form, catalog, code) {
  var id = findId(catalog, code);
  var doc;

  if (id != null) {
    return OpenDoc(UrlFromDocID(id));
  }

  doc = OpenNewDoc("x-local://wtv/wtv_" + form + ".xmd");
  doc.BindToDb(DefaultDb);
  doc.TopElem.code = code;
  return doc;
}

/** Сотрудник с должностью в подразделении; если уже заведён, только находится. */
function person(code, index, subdivisionId, isBoss, orgId) {
  var id = findId("collaborators", code);
  var woman = (index % 2 == 1);
  var docColl;
  var docPos;
  var te;

  if (id != null) {
    return id;
  }

  docColl = openOrNew("collaborator", "collaborators", code);
  te = docColl.TopElem;
  te.lastname = LASTNAMES[(index * 7) % ArrayCount(LASTNAMES)] + (woman ? "а" : "");
  te.firstname = (woman ? FIRSTNAMES_W : FIRSTNAMES_M)[(index * 3) % 10];
  te.middlename = (woman ? MIDDLENAMES_W : MIDDLENAMES_M)[index % 5];
  te.sex = (woman ? "w" : "m");
  te.org_id = orgId;

  docColl.Save();

  docPos = openOrNew("position", "positions", "pos_" + code);
  docPos.TopElem.name = (isBoss ? "Руководитель отдела" : "Специалист");
  docPos.TopElem.org_id = orgId;
  docPos.TopElem.parent_object_id = subdivisionId;
  docPos.TopElem.basic_collaborator_id = docColl.DocID;
  docPos.TopElem.is_boss = isBoss;
  docPos.Save();

  te.position_id = docPos.DocID;
  te.position_name = docPos.TopElem.name;
  te.position_parent_id = subdivisionId;
  docColl.Save();
  return docColl.DocID;
}

function setBoss(personId, bossId) {
  var doc = OpenDoc(UrlFromDocID(personId));
  var boss = OpenDoc(UrlFromDocID(bossId)).TopElem;
  var fm;

  if (ArrayCount(doc.TopElem.func_managers) > 0) {
    return;
  }

  fm = doc.TopElem.func_managers.AddChild();
  fm.person_id = bossId;
  fm.person_fullname = boss.fullname;
  fm.person_position_id = boss.position_id;
  fm.person_position_name = boss.position_name;
  fm.person_subdivision_id = boss.position_parent_id;
  fm.boss_type_id = BOSS_TYPE_MAIN;
  fm.is_native = true;
  doc.Save();
}

function budget(costCenterId, ccName, year) {
  var code = "training_load_" + costCenterId + "_" + year;
  var id = findId("budgets", code);
  var doc;

  if (id != null) {
    return id;
  }

  doc = openOrNew("budget", "budgets", code);
  doc.TopElem.name = "Внешнее обучение: " + ccName + ", " + year;
  doc.TopElem.type_id = BUDGET_TYPE;
  doc.TopElem.cost_center_id = costCenterId;
  doc.TopElem.budget_period_id = PERIODS[year];
  doc.TopElem.cost = 1000000000;
  doc.TopElem.currency = "RUR";
  doc.TopElem.state = "active";
  doc.TopElem.is_approved = true;
  doc.Save();
  return doc.DocID;
}

// ---------- Оргструктура: подразделения, центры затрат, бюджеты, сотрудники ----------

var orgId = findId("orgs", "test_org");
var hqId = findId("subdivisions", "hq");
var directorId = findId("collaborators", "director");
var trainers = [findId("collaborators", "training1"), findId("collaborators", "training_head")];
var requestTypeId = sqlId("SELECT TOP 1 id FROM dbo.request_types WHERE code = 'training'");
var paymentTypeId = sqlId("SELECT TOP 1 id FROM dbo.payment_types WHERE code = 'training'");

/** Сотрудники подразделения: [0] — руководитель. people[s][e] = { id, te, boss, budgets } */
var people = [];
var s;
var e;
var docCc;
var docSub;
var ids;
var budgets;

for (s = 0; s < SUBDIVISIONS; s++) {
  docCc = openOrNew("cost_center", "cost_centers", "cc_load_" + s);
  docCc.TopElem.name = "Нагрузка " + (s + 1);
  docCc.TopElem.is_active = true;
  docCc.Save();
  budgets = { "2026": budget(docCc.DocID, docCc.TopElem.name, "2026"), "2027": budget(docCc.DocID, docCc.TopElem.name, "2027") };

  docSub = openOrNew("subdivision", "subdivisions", "load_" + s);
  docSub.TopElem.name = "Нагрузочный отдел " + (s + 1);
  docSub.TopElem.org_id = orgId;
  docSub.TopElem.parent_object_id = hqId;
  docSub.TopElem.cost_center_id = docCc.DocID;
  docSub.Save();

  ids = [];

  for (e = 0; e <= EMPLOYEES; e++) {
    ids.push(person("load_" + s + "_" + e, s * 100 + e, docSub.DocID, e == 0, orgId));
  }

  people.push([]);

  for (e = 0; e <= EMPLOYEES; e++) {
    setBoss(ids[e], (e == 0 ? directorId : ids[0]));
    people[s].push({
      id: ids[e],
      te: OpenDoc(UrlFromDocID(ids[e])).TopElem,
      boss: (e == 0 ? directorId : ids[0]),
      budgets: budgets,
    });
  }
}

var names = {};
names[directorId] = String(OpenDoc(UrlFromDocID(directorId)).TopElem.fullname);
names[trainers[0]] = String(OpenDoc(UrlFromDocID(trainers[0])).TopElem.fullname);
names[trainers[1]] = String(OpenDoc(UrlFromDocID(trainers[1])).TopElem.fullname);

for (s = 0; s < SUBDIVISIONS; s++) {
  names[people[s][0].id] = String(people[s][0].te.fullname);
}

// ---------- Заявки ----------

/** Шаги истории до этапа: [действие, кто (author, boss, trainer), этап до, этап после]. */
function path(stage, n) {
  var result = [["submit", "author", "", "boss_approval"]];
  var approved = (stage == "training_approval" || stage == "payment" || stage == "in_training" || stage == "completed");

  if (approved || (stage == "rejected" && n % 2 == 1) || (stage == "cancelled" && n % 2 == 1)) {
    result.push(["boss_approve", "boss", "boss_approval", "training_approval"]);
  }

  if (stage == "payment" || stage == "in_training" || stage == "completed") {
    result.push(["training_approve", "trainer", "training_approval", "payment"]);
  }

  if (stage == "in_training" || stage == "completed") {
    result.push(["pay", "trainer", "payment", "in_training"]);
  }

  if (stage == "completed") {
    result.push(["finish", "trainer", "in_training", "completed"]);
  }

  if (stage == "rejected") {
    result.push((n % 2 == 1
      ? ["training_reject", "trainer", "training_approval", "rejected"]
      : ["boss_reject", "boss", "boss_approval", "rejected"]));
  }

  if (stage == "cancelled") {
    result.push(["cancel", "author", result[ArrayCount(result) - 1][3], "cancelled"]);
  }

  return result;
}

/** Выплата заявки: резерв (plan), списано (close) или возвращено (cancel); null — денег не было. */
function paymentStatus(stage, steps) {
  if (stage == "training_approval" || stage == "payment") {
    return "plan";
  }

  if (stage == "in_training" || stage == "completed") {
    return "close";
  }

  // Отказ отдела обучения и отмена после согласования руководителем вернули резерв.
  return (ArrayCount(steps) > 2 ? "cancel" : null);
}

function setCustom(te, name, value) {
  te.custom_elems.ObtainChildByKey(name).value = String(value);
}

function createRequest(n, now) {
  var stage = STAGE_BY_20[n % 20];
  var author = people[n % SUBDIVISIONS][(n * 7) % (EMPLOYEES + 1)];
  var trainer = trainers[n % 2];
  var steps = path(stage, n);
  var doc = tools.new_doc_by_name("request", false);
  var te = doc.TopElem;
  // Подана от недели до двух лет назад, каждый шаг — через сутки.
  var created = DateOffset(now, -(7 * 86400 + n * 1250));
  var start = DateOffset(created, 45 * 86400);
  var year = Year(start);
  var cost = 10000 + (n % 50) * 1000;
  var i;
  var step;
  var actors = { author: author.id, boss: author.boss, trainer: trainer };
  var actorId;
  var entry;
  var date;
  var matching;
  var status;
  var payment;

  if (year < 2026) {
    start = DateOffset(Date("2026-01-12"), (n % 300) * 86400);
    year = 2026;
  }

  if (year > 2027) {
    year = 2027;
    start = Date("2027-12-01");
  }

  te.code = "L" + StrInt(n, 6);
  te.create_date = created;
  tools.common_filling("request_type", te, requestTypeId);
  te.person_id = author.id;
  tools.common_filling("collaborator", te, author.id, author.te);
  te.workflow_id = WORKFLOW;
  te.is_workflow_init = true;
  te.workflow_state = stage;
  te.workflow_state_name = STAGE_NAMES[stage];
  setCustom(te, "training_name", "[load] " + COURSES[n % ArrayCount(COURSES)]);
  setCustom(te, "provider", PROVIDERS[n % ArrayCount(PROVIDERS)]);
  setCustom(te, "cost", cost);
  setCustom(te, "start_date", StrXmlDate(start, false));
  setCustom(te, "finish_date", StrXmlDate(DateOffset(start, 4 * 86400), false));

  for (i = 0; i < ArrayCount(steps); i++) {
    step = steps[i];
    actorId = actors[step[1]];
    date = DateOffset(created, i * 86400);
    entry = te.workflow_log_entrys.AddChild();
    entry.create_date = date;
    entry.action_id = step[0];
    entry.person_id = actorId;
    entry.person_fullname = (step[1] == "author" ? String(author.te.fullname) : names[actorId]);
    entry.begin_state = step[2];
    entry.finish_state = step[3];

    // Кто решал — в согласующих (попадает в «Решал я»).
    if (step[1] != "author") {
      te.workflow_matchings.ObtainChildByKey(actorId, "person_id");
    }
  }

  // Ждёт руководителя — он текущий согласующий.
  if (stage == "boss_approval") {
    matching = te.workflow_matchings.ObtainChildByKey(author.boss, "person_id");
    matching.is_main = true;
  }

  if (stage == "rejected") {
    te.workflow_fields.ObtainChildByKey("reject_comment").value = "Нет в плане обучения на год";
  }

  // Ждёт решения: агент уже «напомнил» про текущее ожидание (ключ как в lib/reminders).
  if (stage == "boss_approval" || stage == "training_approval" || stage == "payment") {
    setCustom(te, "agent_notified", stage + "|" + StrLeftRange(StrXmlDate(date), 19));
  }

  status = paymentStatus(stage, steps);

  if (status != null) {
    te.budget_period_id = PERIODS[String(year)];
  }

  doc.BindToDb(DefaultDb);
  doc.Save();

  if (status == null) {
    return;
  }

  payment = tools.new_doc_by_name("payment", false);
  payment.BindToDb(DefaultDb);
  payment.TopElem.code = "training_" + doc.DocID;
  payment.TopElem.person_id = author.id;
  tools.common_filling("collaborator", payment.TopElem, author.id, author.te);
  payment.TopElem.object_id = doc.DocID;
  tools.common_filling("object", payment.TopElem, doc.DocID, te);
  payment.TopElem.name = "Внешнее обучение, заявка " + te.code;
  payment.TopElem.status = status;
  payment.TopElem.sum = cost;
  payment.TopElem.currency_type_id = "RUR";
  payment.TopElem.budget_id = author.budgets[String(year)];
  payment.TopElem.budget_period_id = PERIODS[String(year)];
  payment.TopElem.payment_type_id = paymentTypeId;

  if (status == "close") {
    payment.TopElem.pay_date = DateOffset(created, 2 * 86400);
  }

  payment.Save();
}

var existing = ArrayOptFirstElem(XQuery("sql: SELECT COUNT(*) AS total FROM dbo.requests WHERE code LIKE 'L%'"));
var n = OptInt(existing.total, 0);
var from = n;
var now = Date();

while (n < TARGET && DateDiff(Date(), started) < TIME_LIMIT) {
  createRequest(n, now);
  n++;
}

log.push("заявок создано: " + (n - from) + ", всего нагрузочных: " + n + " из " + TARGET + ", секунд: " + DateDiff(Date(), started));
RESULT = log.join("\n");
