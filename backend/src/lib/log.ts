// Журнал приложения: Logs/training_requests_<дата>.log на сервере HCM.
// Одна строка — одно событие: «[УРОВЕНЬ] текст {подробности в JSON}». Время и id соединения
// платформа добавляет к строке сама, по id соединения находятся все записи одного запроса.

type Level = "INFO" | "WARNING" | "ERROR";

function write(level: Level, message: string, details?: object): void {
  let line = "[" + level + "] " + message;

  try {
    if (details != undefined) {
      line += " " + tools.object_to_text(details, "json");
    }

    EnableLog("training_requests", true);
    LogEvent("training_requests", line);
  } catch (err) {
    // Журнал — только диагностика: из-за него запрос или агент падать не должен. Запись не теряем:
    // alert пишет её в журнал платформы (xhttp у шаблона, журнал агента у агента).
    alert("training_requests: не удалось записать в журнал (" + err + "): " + line);
  }
}

/** Ход работы: кого уведомил агент, что сделал документооборот. */
export function info(message: string, details?: object): void {
  write("INFO", message, details);
}

/** Не ошибка, но стоит разобраться: например, у сотрудника нет руководителя. */
export function warning(message: string, details?: object): void {
  write("WARNING", message, details);
}

/** Ошибка: исключение в шаблоне API, скрипте документооборота или агенте. */
export function error(message: string, details?: object): void {
  write("ERROR", message, details);
}
