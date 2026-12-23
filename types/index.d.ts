/**
 * Контракт шаблона API заявок на внешнее обучение.
 * Общий для бэкенда и фронта: только типы, кода во время выполнения здесь нет.
 *
 * Вызов: /custom_web_template.html?object_code=training_requests_api&action=<ApiAction>
 * Чтение — GET, параметры в строке запроса. Изменение — POST, тело в JSON.
 */

/** Id объекта HCM. Строкой: 64-битные id HCM не помещаются в number JavaScript без потери точности. */
export type Id = string;

/** Дата без времени, "YYYY-MM-DD". */
export type DateString = string;

/** Дата и время, ISO 8601: "YYYY-MM-DDTHH:mm:ss". */
export type DateTimeString = string;

// ---------- Этапы и статусы ----------

/** Этап документооборота (точное положение заявки). */
export type Stage =
  | "boss_approval"
  | "training_approval"
  | "payment"
  | "in_training"
  | "completed"
  | "rejected"
  | "cancelled";

/** Статус для сотрудника, четыре значения из ТЗ. Этапы сводятся к статусам на сервере. */
export type Status = "waiting" | "approved" | "rejected" | "cancelled";

/** Действия документооборота. Изменение стоимости идёт отдельным методом update. */
export type WorkflowAction =
  | "boss_approve"
  | "boss_reject"
  | "training_approve"
  | "training_reject"
  | "pay"
  | "finish"
  | "cancel";

/** Что текущий пользователь может сделать с заявкой; сервер считает это сам, фронт только показывает кнопки. */
export type AllowedAction = WorkflowAction | "change_cost";

// ---------- Ответ ----------

export type ErrorCode =
  | "validation" // неверные или неполные данные; подробности в fields
  | "forbidden" // у пользователя нет прав на это действие
  | "not_found" // заявки нет или она не видна пользователю
  | "wrong_stage" // действие недоступно на текущем этапе (заявку уже кто-то сдвинул)
  | "budget_exceeded" // согласование превысит лимит бюджета на год
  | "no_budget" // на подразделение и год бюджет не заведён
  | "no_manager" // у сотрудника нет непосредственного руководителя
  | "internal"; // ошибка сервера

/** Ошибки по полям формы заявки: поле → текст для пользователя. */
export type FieldErrors = Partial<Record<keyof RequestInput, string>>;

export interface ApiError {
  code: ErrorCode;
  /** Текст для пользователя. */
  message: string;
  /** Ошибки по полям формы, для code = "validation". */
  fields?: FieldErrors;
}

/** Любой ответ API. HTTP-статус дублирует результат: 200, 400, 403, 404, 409, 500. */
export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: ApiError };

// ---------- Заявка ----------

export interface Person {
  id: Id;
  fullname: string;
}

/** Поля, которые заполняет сотрудник при подаче. */
export interface RequestInput {
  trainingName: string;
  provider: string;
  /** Рубли, больше нуля. */
  cost: number;
  startDate: DateString;
  /** Не раньше startDate. */
  finishDate: DateString;
}

/** Строка списка. */
export interface RequestItem extends RequestInput {
  id: Id;
  /** Номер заявки HCM для людей. */
  code: string;
  createdAt: DateTimeString;
  employee: Person;
  subdivision: { id: Id; name: string };
  /** Год бюджета: год даты начала (правило 1). */
  year: number;
  stage: Stage;
  status: Status;
  /** Кто сейчас должен решать: руководитель на его этапе, null на этапах отдела обучения и в конечных. */
  approver: Person | null;
}

/** Карточка заявки. */
export interface RequestDetails extends RequestItem {
  allowedActions: AllowedAction[];
}

// ---------- История ----------

export interface HistoryEntry {
  date: DateTimeString;
  actor: Person;
  /** Что сделали, текстом из документооборота: «Согласовать», «Отклонить»… Подача заявки — первая запись. */
  action: string;
  fromStage: Stage | null;
  toStage: Stage;
  /** Комментарий к отказу. */
  comment: string | null;
}

// ---------- Бюджет ----------

export interface BudgetInfo {
  id: Id;
  /** Центр затрат, к которому привязан бюджет: на нём может жить несколько подразделений. */
  costCenter: { id: Id; name: string };
  year: number;
  /** Лимит на год. */
  limit: number;
  /** Согласовано руководителем, но ещё не на обучении. */
  reserved: number;
  /** Списано при переходе на обучение. */
  charged: number;
  /** limit − reserved − charged. */
  available: number;
}

// ---------- Методы ----------

/**
 * Какой список:
 * - my — заявки текущего пользователя;
 * - pending — ждут его решения: руководителю — заявки, где он текущий согласующий,
 *   отделу обучения — заявки на этапах согласования отделом, оплаты и обучения; свои — никогда;
 * - decided — заявки, которые он раньше согласовал или отклонил;
 * - all — «Все заявки» за все годы: руководителю — прямых подчинённых, отделу обучения — все.
 */
export type ListScope = "my" | "pending" | "decided" | "all";

export interface ListParams {
  scope: ListScope;
  /** Поиск по ФИО сотрудника, часть слова. */
  search?: string;
  status?: Status;
  /** С 1. */
  page?: number;
  /** По умолчанию 20, не больше 100. */
  pageSize?: number;
}

export interface ListResult {
  items: RequestItem[];
  /** Сколько всего строк подходит под фильтр. */
  total: number;
  page: number;
  pageSize: number;
}

/** Кто вошёл и какие разделы ему показывать. */
export interface CurrentUser extends Person {
  /** Есть прямые подчинённые: показываем «Все заявки». */
  isManager: boolean;
  /**
   * Есть подчинённые, состоит в отделе обучения или согласующий хотя бы одной заявки, сейчас или раньше:
   * показываем «Согласование».
   * Отдельно от isManager: согласующим бывает и заместитель или руководитель по должности без подчинённых в карточке.
   */
  isApprover: boolean;
  /** Состоит в группе «Отдел обучения». */
  isTrainingDepartment: boolean;
}

/**
 * Все методы API: имя действия → параметры и ответ.
 * GET-методы получают params в строке запроса, POST-методы — body в JSON.
 */
export interface ApiMethods {
  me: { method: "GET"; params: Record<string, never>; result: CurrentUser };
  list: { method: "GET"; params: ListParams; result: ListResult };
  get: { method: "GET"; params: { id: Id }; result: RequestDetails };
  history: { method: "GET"; params: { id: Id }; result: HistoryEntry[] };
  /**
   * Бюджеты, из которых согласует пользователь: руководитель — бюджеты прямых подчинённых и авторов заявок,
   * которые ждут его решения; отдел обучения — все.
   */
  budget: { method: "GET"; params: { year?: number }; result: BudgetInfo[] };
  create: { method: "POST"; body: RequestInput; result: RequestDetails };
  /** Изменить заявку. По ТЗ меняется только стоимость и только до оплаты. */
  update: { method: "POST"; body: { id: Id; cost: number }; result: RequestDetails };
  action: { method: "POST"; body: { id: Id; action: WorkflowAction; comment?: string }; result: RequestDetails };
}

export type ApiAction = keyof ApiMethods;
