import type { DateString, DateTimeString, Stage, Status } from "@training/types";

// Подписи этапов совпадают с названиями этапов в документообороте HCM: так в истории заявки
// и в списке одни и те же слова.

export const STAGE_LABELS: Record<Stage, string> = {
  boss_approval: "Согласование руководителем",
  training_approval: "Согласование отделом обучения",
  payment: "Оплата",
  in_training: "На обучении",
  completed: "Обучение пройдено",
  rejected: "Отклонена",
  cancelled: "Отменена",
};

export const STATUS_LABELS: Record<Status, string> = {
  waiting: "Ожидает решения",
  approved: "Согласована",
  rejected: "Отклонена",
  cancelled: "Отменена",
};

/** Цвета темы Vuetify; у отменённой — нейтральный цвет по умолчанию. Палитру Material (grey и др.) не подключаем. */
export const STATUS_COLORS: Record<Status, string | undefined> = {
  waiting: "warning",
  approved: "success",
  rejected: "error",
  cancelled: undefined,
};

export const STATUS_OPTIONS = (Object.keys(STATUS_LABELS) as Status[]).map((status) => ({
  value: status,
  title: STATUS_LABELS[status],
}));

export const formatMoney = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2 })
  .format;

/** "2026-03-15" → "15.03.2026". Строкой, без Date: у даты без времени нет часового пояса. */
export function formatDate(value: DateString): string {
  const [year, month, day] = value.slice(0, 10).split("-");
  return `${day}.${month}.${year}`;
}

/** "2026-03-15T09:30:00" → "15.03.2026 09:30". Время сервера показываем как есть. */
export function formatDateTime(value: DateTimeString): string {
  return `${formatDate(value)} ${value.slice(11, 16)}`;
}
