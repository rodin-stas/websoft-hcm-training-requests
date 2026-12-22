// Операция всех действий документооборота заявки: что делает действие, решает lib/workflow.
// Ошибка возвращается кодом из контракта API в WORKFLOW_ACTION_MESSAGE, а действие прерывается:
// этап не меняется, а при подаче платформа не сохраняет заявку.
WORKFLOW_ACTION_MESSAGE = OpenCodeLib<typeof import("../lib/workflow")>("x-local://wt/web/training_requests/lib/workflow.js")
  .run(curAction.code.Value, _source.TopElem, curUser);
WORKFLOW_ACTION_BREAK = WORKFLOW_ACTION_MESSAGE != "";
WORKFLOW_CREATE_BREAK = WORKFLOW_ACTION_BREAK;
