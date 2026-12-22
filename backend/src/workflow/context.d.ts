// Переменные, которые платформа объявляет в операции действия документооборота (eval_str).
// Скрипт выполняется через tools.safe_execution, поэтому они видны ему как глобальные.

/** Заявка, над которой выполняется действие. */
declare const _source: RequestDocument;
/** Выполняемое действие из карточки документооборота. */
declare const curAction: WorkflowDocumentAction;
// curUser (кто выполняет действие) уже объявлен в типах платформы. Он бывает null, если действие запустил не пользователь.
/** true — прервать действие: этап не меняется, документ не сохраняется. */
declare let WORKFLOW_ACTION_BREAK: boolean;
/** Сообщение о результате действия. */
declare let WORKFLOW_ACTION_MESSAGE: string;
/** true в действии по умолчанию — отменить первое сохранение документа. */
declare let WORKFLOW_CREATE_BREAK: boolean;
