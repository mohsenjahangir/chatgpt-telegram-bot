import { timingSafeEqual } from "node:crypto";

function equalSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export default async function handler(req, res) {
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const authorization = req.headers.authorization || "";
  if (!secret || !equalSecret(authorization, `Bearer ${secret}`)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webhookUrl = process.env.WEBHOOK_URL || "https://chatgpt-telegram-bot-sable.vercel.app/api/webhook";
  if (!token || !/^https:\/\//i.test(webhookUrl)) {
    return res.status(500).json({ ok: false, error: "Telegram token or HTTPS webhook URL is not configured" });
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: secret,
        allowed_updates: ["message"],
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      console.error("Telegram setWebhook failed", { status: response.status, description: data.description });
      return res.status(502).json({ ok: false, error: "Telegram webhook registration failed" });
    }
    return res.status(200).json({ ok: true, description: data.description || "Webhook registered" });
  } catch (error) {
    console.error("Webhook setup error", error.message);
    return res.status(502).json({ ok: false, error: "Could not contact Telegram" });
  }
}
