import test from "node:test";
import assert from "node:assert/strict";
import { safeEqual, isValidTelegramWebhook } from "../lib/security.js";

test("safeEqual accepts identical secrets", () => {
  assert.equal(safeEqual("abc", "abc"), true);
});

test("safeEqual rejects different lengths and values", () => {
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual(undefined, "abc"), false);
});

test("webhook validation requires the Telegram secret header", () => {
  assert.equal(isValidTelegramWebhook({ headers: { "x-telegram-bot-api-secret-token": "secret" } }, "secret"), true);
  assert.equal(isValidTelegramWebhook({ headers: {} }, "secret"), false);
  assert.equal(isValidTelegramWebhook({ headers: { "x-telegram-bot-api-secret-token": "wrong" } }, "secret"), false);
});
