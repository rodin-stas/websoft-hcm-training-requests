// Каркас библиотеки: подключается через OpenCodeLib из скриптов документооборота и шаблона API.
export function ping(name: string): string {
  return `pong: ${name}`;
}
