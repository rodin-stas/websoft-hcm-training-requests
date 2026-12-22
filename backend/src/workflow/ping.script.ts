// Каркас скрипта действия документооборота. Платформа выполняет его через tools.safe_execution.
declare let WORKFLOW_ACTION_MESSAGE: string;

// Тип библиотеки берём из её исходника: вызовы проверяются при сборке, а в итоговый код import не попадает.
const lib = OpenCodeLib<typeof import("../lib/ping")>("x-local://wt/web/training_requests/lib/ping.js");
WORKFLOW_ACTION_MESSAGE = lib.ping("workflow");
