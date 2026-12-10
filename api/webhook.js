import { isValidTelegramWebhook } from "../lib/security.js";
import { SYSTEM_PROMPT, MAX_PHOTO_BYTES, normalizeText, extractImagePrompt, mayBeImageRequest } from "../lib/prompts.js";
import { sendText, sendPhoto, sendChatAction, editText, deleteMessage, downloadTelegramPhoto } from "../lib/telegram.js";
import { generateText, generateImage, analyzePhoto, classifyImageRequest } from "../lib/cloudflare.js";

const MAX_UPDATE_AGE_SECONDS = 60 * 60;
const TYPING_REFRESH_MS = 4_000;
const THINKING_REFRESH_MS = 900;

// Best-effort per-chat history. Vercel may recycle function instances, so this cache
// improves follow-ups on warm instances but is not durable storage.
const conversations = new Map();
const MAX_HISTORY_MESSAGES = 12;
const MAX_CONVERSATIONS = 500;

function conversationFor(chatId, userText) {
  let history = conversations.get(chatId) || [];
  history.push({ role: "user", content: userText });
  history = history.slice(-MAX_HISTORY_MESSAGES);
  conversations.delete(chatId);
  conversations.set(chatId, history);
  while (conversations.size > MAX_CONVERSATIONS) {
    conversations.delete(conversations.keys().next().value);
  }
  return history;
}

function rememberAssistant(chatId, answer) {
  const history = conversations.get(chatId);
  if (!history) return;
  history.push({ role: "assistant", content: answer });
  conversations.set(chatId, history.slice(-MAX_HISTORY_MESSAGES));
}

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function chooseLargestPhoto(photos = []) {
  const score = (photo) => photo.file_size || (photo.width || 0) * (photo.height || 0);
  return [...photos].sort((a, b) => score(a) - score(b)).at(-1);
}

async function whileThinking(chatId, token, task) {
  let statusMessage;
  try {
    statusMessage = await sendText(chatId, "Thinking", token);
  } catch (error) {
    console.error("Telegram thinking message failed", { message: error.message });
  }

  try {
    await sendChatAction(chatId, "typing", token);
  } catch (error) {
    console.error("Telegram typing status failed", { message: error.message });
  }

  let dots = 0;
  let updateInFlight = Promise.resolve();
  const interval = setInterval(() => {
    updateInFlight = updateInFlight.then(async () => {
      try {
        if (statusMessage?.message_id) {
          dots = (dots + 1) % 4;
          await editText(chatId, statusMessage.message_id, `Thinking${".".repeat(dots)}`, token);
        }
        await sendChatAction(chatId, "typing", token);
      } catch (error) {
        console.error("Telegram thinking animation update failed", { message: error.message });
      }
    });
  }, THINKING_REFRESH_MS);

  try {
    return await task();
  } finally {
    clearInterval(interval);
    await updateInFlight;
    if (statusMessage?.message_id) {
      try {
        await deleteMessage(chatId, statusMessage.message_id, token);
      } catch (error) {
        console.error("Telegram thinking message cleanup failed", { message: error.message });
      }
    }
  }
}

function currentDateReply(text) {
  const value = (text || "").trim().replace(/[؟?!。，,]+$/u, "").replace(/\s+/g, " ");
  const timeZone = process.env.BOT_TIME_ZONE || "Asia/Tehran";
  const isWeekdayQuestion = /^(امروز\s*)?(چه\s*روزیه|چه\s*روزی\s*است|روز\s*چنده|چندشنبه\s*است|چندشنبه\s*ایم)$/u.test(value);
  const isDateQuestion = /^(امروز\s*)?(چندمه|چندم\s*است|تاریخ\s*(امروز\s*)?(چیه|چندمه|چندم\s*است)|امروز\s*چنده)$/u.test(value);
  if (!isWeekdayQuestion && !isDateQuestion) return null;

  const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    timeZone,
    ...(isWeekdayQuestion ? { weekday: "long" } : { day: "numeric", month: "long", year: "numeric" }),
  }).formatToParts(new Date());
  const part = (type) => parts.find((item) => item.type === type)?.value || "";
  if (isWeekdayQuestion) return `امروز ${part("weekday")} است.`;
  return `امروز ${part("day")} ${part("month")} ${part("year")} است.`;
}

async function handleMessage(message, token) {
  const chatId = message.chat?.id;
  if (!chatId) return;

  const text = normalizeText(message.text || message.caption || "");
  const dateReply = currentDateReply(text);
  if (dateReply) {
    await sendText(chatId, dateReply, token);
    return;
  }
  if (text === "/start" || text.startsWith("/start@")) {
    await sendText(chatId,
      "Hi! I'm an AI assistant. Send me a message to chat, use /image followed by a prompt to create an image, or send me a photo to analyze it.\n\nUse /help to see the commands.",
      token);
    return;
  }
  if (text === "/help" || text.startsWith("/help@")) {
    await sendText(chatId,
      "How to use me:\n• Send a text message to chat.\n• Use /image a cinematic mountain landscape to generate an image.\n• Send a photo with an optional question to analyze it.\n\nCommands: /start, /help, /image <prompt>.",
      token);
    return;
  }

  if (/^\/image(?:@\w+)?(?:\s|$)/i.test(text) && !extractImagePrompt(text)) {
    await sendText(chatId, "Add a prompt after /image. Example: /image a cinematic mountain landscape", token);
    return;
  }

  let imagePrompt = extractImagePrompt(text);
  // Use the language model only for likely visual requests that the deterministic
  // parser did not understand. Ordinary chat avoids an extra inference call.
  if (!imagePrompt && text && mayBeImageRequest(text)) {
    try {
      const routed = await classifyImageRequest(text);
      if (routed?.intent === "image") imagePrompt = routed.prompt;
    } catch (error) {
      console.error("Image intent classification failed; falling back to chat", { message: error.message });
    }
  }
  if (imagePrompt) {
    const deliver = await whileThinking(chatId, token, async () => {
      const image = await generateImage(imagePrompt);
      return () => sendPhoto(chatId, image, "generated-image.png", token);
    });
    await deliver();
    return;
  }

  if (message.photo?.length) {
    const deliver = await whileThinking(chatId, token, async () => {
      const photo = chooseLargestPhoto(message.photo);
      if (!photo?.file_id) throw new Error("Telegram photo attachment is unavailable");
      const bytes = await downloadTelegramPhoto(photo.file_id, token, MAX_PHOTO_BYTES);
      const question = text || "Describe this photo and point out its main details.";
      const answer = await analyzePhoto(bytes, question);
      return () => sendText(chatId, answer, token);
    });
    await deliver();
    return;
  }

  if (text) {
    const deliver = await whileThinking(chatId, token, async () => {
      const history = conversationFor(chatId, text);
      const answer = await generateText([
        { role: "system", content: SYSTEM_PROMPT },
        ...history,
      ]);
      rememberAssistant(chatId, answer);
      return () => sendText(chatId, answer, token);
    });
    await deliver();
    return;
  }

  await sendText(chatId, "I can help with text, images, and photo analysis. Send /help for instructions.", token);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("allow", "POST");
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!isValidTelegramWebhook(req, secret)) {
    return json(res, 401, { ok: false, error: "Unauthorized" });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return json(res, 500, { ok: false, error: "Bot is not configured" });

  try {
    const update = req.body || {};
    if (update.message?.date && Math.floor(Date.now() / 1000) - update.message.date > MAX_UPDATE_AGE_SECONDS) {
      return json(res, 200, { ok: true, ignored: "stale_update" });
    }
    if (update.message) await handleMessage(update.message, token);
    return json(res, 200, { ok: true });
  } catch (error) {
    console.error("Telegram update failed", { message: error.message });
    const chatId = req.body?.message?.chat?.id;
    if (chatId) {
      try {
        await sendText(chatId, "I couldn't complete that request. Please try again later.", token);
      } catch (sendError) {
        console.error("Telegram error reply failed", { message: sendError.message });
      }
    }
    return json(res, 200, { ok: true, handled: false });
  }
}
