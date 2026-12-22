// Агент «Напоминания о заявках без решения» (правило 5): запускается раз в день, логика — в lib/reminders.
// Параметры: days — срок ожидания решения в рабочих днях (по ТЗ 3, пусто — 3);
// now — момент «как будто сейчас» для проверки (например 2027-01-15T09:00:00), пусто — текущий момент.
// Итог и ошибки — в журнале приложения training_requests.

/** Библиотека приложения из lib/ по имени файла. */
function lib<T>(name: string): T {
  return OpenCodeLib<T>("x-local://wt/web/training_requests/lib/" + name + ".js");
}

const log = lib<typeof import("../lib/log")>("log");
const nowParam = Trim(String(Param.GetOptProperty("now", "")));
const now = (IsEmptyValue(nowParam) ? Date() : OptDate(nowParam));
const daysParam = Trim(String(Param.GetOptProperty("days", "")));
const days = (IsEmptyValue(daysParam) ? 3 : OptInt(daysParam, 0));

if (now == undefined || days < 1) {
  log.error("Напоминания: неверные параметры агента", { now: nowParam, days: daysParam });
} else {
  try {
    const result = lib<typeof import("../lib/reminders")>("reminders").sendReminders(now, days);
    log.info("Напоминания о заявках без решения", {
      now: StrXmlDate(now),
      days: days,
      overdue: result.overdue,
      letters: result.letters,
      skipped: result.skipped,
    });
  } catch (err) {
    log.error("Напоминания: ошибка агента", { error: String(err) });
  }
}
