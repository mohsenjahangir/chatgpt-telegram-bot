import { timingSafeEqual } from "node:crypto";

export function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isValidTelegramWebhook(req, secret) {
  const supplied = req.headers["x-telegram-bot-api-secret-token"];
  return Boolean(secret && typeof supplied === "string" && safeEqual(supplied, secret));
}
