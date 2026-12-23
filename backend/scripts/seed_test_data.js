// Тестовые данные для заявок на внешнее обучение.
// Повторный запуск ничего не задваивает: объекты ищутся по коду.
// Пароль тестовых пользователей в репозитории не хранится: его передают параметром агента password.
// Тот же пароль нужен тестам — TEST_PASSWORD в .env в корне репозитория.
var PASSWORD = Trim(String(Param.GetOptProperty("password", "")));

if (PASSWORD == "") {
  throw "Задайте пароль тестовых пользователей параметром агента password";
}

var BOSS_TYPE_MAIN = 6148914691236517290;
var GROUP_TRAINING = 7364457903808576886;
var BUDGET_TYPE = 7364457328688420928;
var PERIOD_2026 = 7364457904204427743;
var PERIOD_2027 = 7364457902969254213;

var log = [];
var ids = {};

function findId(catalog, code) {
  var x = ArrayOptFirstElem(XQuery("for $elem in " + catalog + " where $elem/code = " + XQueryLiteral(code) + " return $elem/Fields('id')"));
  return (x == undefined ? null : x.id.Value);
}

function openOrNew(form, catalog, code) {
  var id = findId(catalog, code);
  var doc;

  if (id != null) {
    doc = OpenDoc(UrlFromDocID(id));
  } else {
    doc = OpenNewDoc("x-local://wtv/wtv_" + form + ".xmd");
    doc.BindToDb(DefaultDb);
    doc.TopElem.code = code;
  }

  return doc;
}

function saveDoc(doc, key) {
  doc.Save();
  ids[key] = doc.DocID;
  log.push(key + "=" + doc.DocID);
  return doc.DocID;
}

// --- организация
var docOrg = openOrNew("org", "orgs", "test_org");
docOrg.TopElem.name = "ООО «Тест Лаб»";
docOrg.TopElem.disp_name = "Тест Лаб";
saveDoc(docOrg, "org");

// --- центры затрат: [код, название]
var costCenters = [
  ["cc_hq", "Головной офис"],
  ["cc_dev", "Разработка"],
  ["cc_sales", "Продажи"],
];
var i;
var docCc;

for (i = 0; i < ArrayCount(costCenters); i++) {
  docCc = openOrNew("cost_center", "cost_centers", costCenters[i][0]);
  docCc.TopElem.name = costCenters[i][1];
  docCc.TopElem.is_active = true;
  saveDoc(docCc, costCenters[i][0]);
}

// --- подразделения: [код, название, код родителя, код центра затрат]
// У группы фронтенда и отдела обучения центра затрат нет: бюджет берётся у родителя.
var subdivisions = [
  ["hq", "Головной офис", "", "cc_hq"],
  ["dev", "Отдел разработки", "hq", "cc_dev"],
  ["dev_front", "Группа фронтенда", "dev", ""],
  ["sales", "Отдел продаж", "hq", "cc_sales"],
  ["training", "Отдел обучения", "hq", ""],
];
var docSub;

for (i = 0; i < ArrayCount(subdivisions); i++) {
  docSub = openOrNew("subdivision", "subdivisions", subdivisions[i][0]);
  docSub.TopElem.name = subdivisions[i][1];
  docSub.TopElem.org_id = ids["org"];
  docSub.TopElem.parent_object_id = (subdivisions[i][2] == "" ? null : ids[subdivisions[i][2]]);
  docSub.TopElem.cost_center_id = (subdivisions[i][3] == "" ? null : ids[subdivisions[i][3]]);
  saveDoc(docSub, subdivisions[i][0]);
}

// --- сотрудники: [логин, фамилия, имя, отчество, пол, должность, подразделение, руководитель подразделения]
var people = [
  ["director", "Орлов", "Павел", "Сергеевич", "m", "Генеральный директор", "hq", true],
  ["dev_head", "Соколова", "Анна", "Игоревна", "w", "Руководитель разработки", "dev", true],
  ["dev1", "Белов", "Кирилл", "Андреевич", "m", "Разработчик", "dev", false],
  ["dev2", "Зайцева", "Мария", "Олеговна", "w", "Разработчик", "dev", false],
  ["front_lead", "Никитин", "Денис", "Романович", "m", "Ведущий фронтенд-разработчик", "dev_front", true],
  ["front1", "Лебедева", "Ольга", "Викторовна", "w", "Фронтенд-разработчик", "dev_front", false],
  ["sales_head", "Морозов", "Игорь", "Петрович", "m", "Руководитель продаж", "sales", true],
  ["sales1", "Васильева", "Елена", "Дмитриевна", "w", "Менеджер по продажам", "sales", false],
  ["training_head", "Ковалёва", "Светлана", "Юрьевна", "w", "Руководитель отдела обучения", "training", true],
  ["training1", "Фёдоров", "Артём", "Николаевич", "m", "Специалист по обучению", "training", false],
];
var p;
var docPos;
var docColl;
var tePos;
var teColl;
var collId;
var posId;

for (i = 0; i < ArrayCount(people); i++) {
  p = people[i];

  docColl = openOrNew("collaborator", "collaborators", p[0]);
  teColl = docColl.TopElem;
  teColl.login = p[0];
  teColl.lastname = p[1];
  teColl.firstname = p[2];
  teColl.middlename = p[3];
  teColl.sex = p[4];
  teColl.email = p[0] + "@test-lab.local";
  teColl.password = tools.make_password(PASSWORD, false);
  teColl.change_password = false;
  teColl.org_id = ids["org"];
  collId = saveDoc(docColl, p[0]);

  docPos = openOrNew("position", "positions", "pos_" + p[0]);
  tePos = docPos.TopElem;
  tePos.name = p[5];
  tePos.org_id = ids["org"];
  tePos.parent_object_id = ids[p[6]];
  tePos.basic_collaborator_id = collId;
  tePos.is_boss = p[7];
  posId = saveDoc(docPos, "pos_" + p[0]);

  docColl = OpenDoc(UrlFromDocID(collId));
  teColl = docColl.TopElem;
  teColl.position_id = posId;
  teColl.position_name = p[5];
  teColl.position_parent_id = ids[p[6]];
  docColl.Save();
}

// --- непосредственные руководители (тип «main») в карточках сотрудников: [сотрудник, руководитель]
// Руководитель отдела подчиняется руководителю уровнем выше, у директора руководителя нет.
var bosses = [
  ["dev_head", "director"],
  ["dev1", "dev_head"],
  ["dev2", "dev_head"],
  ["front_lead", "dev_head"],
  ["front1", "front_lead"],
  ["sales_head", "director"],
  ["sales1", "sales_head"],
  ["training_head", "director"],
  ["training1", "training_head"],
];
var fm;
var teBoss;

for (i = 0; i < ArrayCount(bosses); i++) {
  docColl = OpenDoc(UrlFromDocID(ids[bosses[i][0]]));
  teBoss = OpenDoc(UrlFromDocID(ids[bosses[i][1]])).TopElem;
  docColl.TopElem.func_managers.Clear();
  fm = docColl.TopElem.func_managers.AddChild();
  fm.person_id = ids[bosses[i][1]];
  fm.person_fullname = teBoss.fullname;
  fm.person_position_id = teBoss.position_id;
  fm.person_position_name = teBoss.position_name;
  fm.person_subdivision_id = teBoss.position_parent_id;
  fm.boss_type_id = BOSS_TYPE_MAIN;
  fm.is_native = true;
  docColl.Save();
}

// Руководители задаются только в карточках сотрудников: у подразделений список пустой.
for (i = 0; i < ArrayCount(subdivisions); i++) {
  docSub = OpenDoc(UrlFromDocID(ids[subdivisions[i][0]]));

  if (ArrayCount(docSub.TopElem.func_managers) > 0) {
    docSub.TopElem.func_managers.Clear();
    docSub.Save();
  }
}

// --- группа «Отдел обучения»
var docGroup = OpenDoc(UrlFromDocID(GROUP_TRAINING));
docGroup.TopElem.collaborators.ObtainChildByKey(ids["training_head"], "collaborator_id");
docGroup.TopElem.collaborators.ObtainChildByKey(ids["training1"], "collaborator_id");
docGroup.Save();

// --- бюджеты: [центр затрат, период, код года, лимит]
// У разработки в 2026 году лимит маленький, чтобы упереться в него.
var budgets = [
  ["cc_hq", PERIOD_2026, "2026", 300000],
  ["cc_hq", PERIOD_2027, "2027", 300000],
  ["cc_dev", PERIOD_2026, "2026", 150000],
  ["cc_dev", PERIOD_2027, "2027", 250000],
  ["cc_sales", PERIOD_2026, "2026", 100000],
  ["cc_sales", PERIOD_2027, "2027", 120000],
];
var b;
var docBudget;
var code;

for (i = 0; i < ArrayCount(budgets); i++) {
  b = budgets[i];
  code = "training_" + b[0] + "_" + b[2];
  docBudget = openOrNew("budget", "budgets", code);
  docBudget.TopElem.name = "Внешнее обучение: " + OpenDoc(UrlFromDocID(ids[b[0]])).TopElem.name + ", " + b[2];
  docBudget.TopElem.type_id = BUDGET_TYPE;
  docBudget.TopElem.cost_center_id = ids[b[0]];
  docBudget.TopElem.budget_period_id = b[1];
  docBudget.TopElem.cost = b[3];
  docBudget.TopElem.currency = "RUR";
  docBudget.TopElem.state = "active";
  docBudget.TopElem.is_approved = true;
  saveDoc(docBudget, code);
}

RESULT = log.join("\n");
