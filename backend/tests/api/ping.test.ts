// Тесты шаблона API на стенде: настоящая платформа и тестовые пользователи, без заглушек.
import assert from "node:assert/strict";
import { test } from "node:test";
import { callApi } from "./client.ts";

test("ping отвечает JSON от имени вошедшего пользователя", async () => {
  const response = await callApi("dev1", "ping");

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.action, "ping");
  assert.match(data.user_id, /^\d+$/);
});
