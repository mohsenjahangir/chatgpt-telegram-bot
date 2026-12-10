export const MAX_TEXT_LENGTH = 4000;
export const MAX_PROMPT_LENGTH = 1000;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const SYSTEM_PROMPT = [
  "You are a helpful, accurate assistant inside Telegram.",
  "Answer clearly and naturally. Use concise formatting that works well on mobile.",
  "If you are uncertain, say so. Do not invent sources, facts, or actions.",
].join(" ");

export function normalizeText(value, maxLength = MAX_TEXT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export function extractImagePrompt(text) {
  const match = /^\/image(?:@\w+)?\s+([\s\S]+)$/i.exec((text || "").trim());
  return match ? normalizeText(match[1], MAX_PROMPT_LENGTH) : "";
}
