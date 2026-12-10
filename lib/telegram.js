const TELEGRAM_API = "https://api.telegram.org";
const TELEGRAM_FILES = "https://api.telegram.org/file/bot";

export async function telegram(method, payload, token) {
  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) {
    throw new Error(data.description || `Telegram API ${method} failed (${response.status})`);
  }
  return data.result;
}

export async function sendChatAction(chatId, action, token) {
  return telegram("sendChatAction", { chat_id: chatId, action }, token);
}

export async function sendText(chatId, text, token, extra = {}) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text: String(text).slice(0, 4096),
    disable_web_page_preview: true,
    ...extra,
  }, token);
}

export async function editText(chatId, messageId, text, token) {
  return telegram("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: String(text).slice(0, 4096),
    disable_web_page_preview: true,
  }, token);
}

export async function deleteMessage(chatId, messageId, token) {
  return telegram("deleteMessage", { chat_id: chatId, message_id: messageId }, token);
}

export async function sendPhoto(chatId, bytes, filename, token, caption = "") {
  const form = new FormData();
  form.set("chat_id", String(chatId));
  form.set("photo", new Blob([bytes], { type: "image/png" }), filename);
  if (caption) form.set("caption", caption.slice(0, 1024));
  const response = await fetch(`${TELEGRAM_API}/bot${token}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw new Error(data.description || "Telegram sendPhoto failed");
  return data.result;
}

export async function downloadTelegramPhoto(fileId, token, maxBytes) {
  const file = await telegram("getFile", { file_id: fileId }, token);
  if (!file?.file_path) throw new Error("Telegram did not return a photo file path");
  const response = await fetch(`${TELEGRAM_FILES}${token}/${file.file_path}`);
  if (!response.ok) throw new Error(`Telegram photo download failed (${response.status})`);
  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) throw new Error("Photo is too large. Please send an image under 10 MB.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new Error("Photo is too large. Please send an image under 10 MB.");
  return bytes;
}


export async function downloadTelegramFile(fileId, token, maxBytes) {
  const file = await telegram("getFile", { file_id: fileId }, token);
  if (!file?.file_path) throw new Error("Telegram did not return a file path");
  const response = await fetch(`${TELEGRAM_FILES}${token}/${file.file_path}`);
  if (!response.ok) throw new Error(`Telegram file download failed (${response.status})`);
  const declaredLength = Number(response.headers.get("content-length") || 0);
  if (declaredLength > maxBytes) throw new Error("File is too large. Please send an image under 10 MB.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.byteLength || bytes.byteLength > maxBytes) throw new Error("File is empty or too large.");
  return bytes;
}
