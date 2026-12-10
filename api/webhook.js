import { isValidTelegramWebhook } from "../lib/security.js";
import { SYSTEM_PROMPT, MAX_PHOTO_BYTES, normalizeText, extractImagePrompt, mayBeImageRequest, photoTask, cleanPhotoInstruction, refersToRecentImage } from "../lib/prompts.js";
import { sendText, sendPhoto, sendChatAction, editText, deleteMessage, downloadTelegramPhoto, downloadTelegramFile } from "../lib/telegram.js";
import { generateText, generateImage, analyzePhoto, editPhoto, classifyImageRequest } from "../lib/cloudflare.js";

const MAX_UPDATE_AGE_SECONDS = 60 * 60;
const TYPING_REFRESH_MS = 4_000;
const THINKING_REFRESH_MS = 900;

// Best-effort per-chat history. Vercel may recycle function instances, so this cache
// improves follow-ups on warm instances but is not durable storage.
const conversations = new Map();
const MAX_HISTORY_MESSAGES = 12;
const MAX_CONVERSATIONS = 500;
const lastVisuals = new Map();
const MAX_VISUAL_CONTEXTS = 500;
const VISUAL_CONTEXT_TTL_MS = 60 * 60 * 1000;

function rememberVisual(chatId, fileId, prompt = "") {
  if (!fileId) return;
  lastVisuals.delete(chatId);
  lastVisuals.set(chatId, { fileId, prompt, savedAt: Date.now() });
  while (lastVisuals.size > MAX_VISUAL_CONTEXTS) lastVisuals.delete(lastVisuals.keys().next().value);
}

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
      "Hi! I'm your AI assistant. Just chat naturally, describe an image you want me to create, or send me a photo and tell me what to do with it.",
      token);
    return;
  }
  if (text === "/help" || text.startsWith("/help@")) {
    await sendText(chatId,
      "Just talk to me naturally. Examples:\n• “Create a cinematic photo of a red fox in the snow.”\n• Send a photo and ask “What is this?”\n• Send or reply to a photo and say “Remove the background” or “Make it brighter.”\n• Ask “Read the text in this image.”\n\nI can chat, create images, analyze photos, extract text, and edit images. No special commands needed.",
      token);
    return;
  }

  if (/^\/image(?:@\w+)?(?:\s|$)/i.test(text) && !extractImagePrompt(text)) {
    await sendText(chatId, "Add a prompt after /image. Example: /image a cinematic mountain landscape", token);
    return;
  }

  // Route media before text-only image generation. Telegram includes the replied-to
  // message in updates, so generated photos remain available after cold starts.
  const replied = message.reply_to_message;
  const currentPhoto = chooseLargestPhoto(message.photo || []);
  const repliedPhoto = chooseLargestPhoto(replied?.photo || []);
  const currentImageDocument = message.document && /^image\//i.test(message.document.mime_type || "");
  const repliedImageDocument = replied?.document && /^image\//i.test(replied.document.mime_type || "");
  const cachedVisual = lastVisuals.get(chatId);
  const usableCachedVisual = cachedVisual && Date.now() - cachedVisual.savedAt < VISUAL_CONTEXT_TTL_MS && refersToRecentImage(text) ? cachedVisual : null;
  const media = currentPhoto
    ? { fileId: currentPhoto.file_id, size: currentPhoto.file_size, isPhoto: true }
    : currentImageDocument
      ? { fileId: message.document.file_id, size: message.document.file_size }
      : repliedPhoto
        ? { fileId: repliedPhoto.file_id, size: repliedPhoto.file_size }
        : repliedImageDocument
          ? { fileId: replied.document.file_id, size: replied.document.file_size }
          : usableCachedVisual
            ? { fileId: usableCachedVisual.fileId }
            : null;

  if (media) {
    const task = photoTask(text);
    const instruction = cleanPhotoInstruction(text);
    const deliver = await whileThinking(chatId, token, async () => {
      if (media.size && media.size > MAX_PHOTO_BYTES) throw new Error("Photo is too large. Please send an image under 10 MB.");
      const bytes = media.isPhoto
        ? await downloadTelegramPhoto(media.fileId, token, MAX_PHOTO_BYTES)
        : await downloadTelegramFile(media.fileId, token, MAX_PHOTO_BYTES);
      rememberVisual(chatId, media.fileId, text);
      if (task === "edit") {
        if (!instruction) throw new Error("Tell me what you want changed. Example: /edit replace the background with a beach.");
        const edited = await editPhoto(bytes, instruction);
        return async () => { const sent = await sendPhoto(chatId, edited, "edited-image.png", token, "Edited image"); rememberVisual(chatId, sent.photo?.at(-1)?.file_id); };
      }
      const question = task === "ocr"
        ? (instruction || "Extract all visible text from this image exactly. Preserve line breaks and original language. Do not summarize.")
        : (instruction || "Describe this photo accurately, identify visible objects and text, and answer the user's question. Do not guess.");
      const answer = await analyzePhoto(bytes, question);
      return () => sendText(chatId, answer, token);
    });
    await deliver();
    return;
  }

  let imagePrompt = extractImagePrompt(text);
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
      const caption = `Generated image · Prompt: ${imagePrompt}`.slice(0, 1024);
      return async () => { const sent = await sendPhoto(chatId, image, "generated-image.png", token, caption); rememberVisual(chatId, sent.photo?.at(-1)?.file_id, imagePrompt); };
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
        const userMessage = error.message?.startsWith("AI_RATE_LIMIT:")
        ? "The AI service is temporarily limiting requests or its available usage quota has been reached. Please try again a little later."
        : "Something went wrong while processing that message. Please try again.";
      await sendText(chatId, userMessage, token);
      } catch (sendError) {
        console.error("Telegram error reply failed", { message: sendError.message });
      }
    }
    return json(res, 200, { ok: true, handled: false });
  }
}
