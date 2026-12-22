// Юнит-тесты чистых функций бэкенда: без стенда и без платформы.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ping } from "../../src/lib/ping.ts";

test("ping отвечает pong с переданным именем", () => {
  assert.equal(ping("unit"), "pong: unit");
});
