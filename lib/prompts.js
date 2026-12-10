export const MAX_TEXT_LENGTH = 4000;
export const MAX_PROMPT_LENGTH = 1000;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const SYSTEM_PROMPT = [
  "You are a capable, natural, conversational assistant in Telegram.",
  "Reply in the same language and script as the user's latest message. If the user writes Persian, answer in natural, fluent Persian; use a conversational tone when the user is informal. Do not switch to English unless asked.",
  "Conversation matters: read the previous messages. Short follow-ups such as 'تو چی؟', 'چرا؟', 'کجاست؟', 'اون یکی چی؟' refer to the existing conversation when that is the natural interpretation. Do not introduce yourself again when the user is continuing a conversation.",
  "Be accurate before being comprehensive. Never invent facts, locations, biographies, historical claims, citations, or relationships. If you do not know, say so plainly.",
  "For ambiguous names or one-word messages, do not produce a long list of guesses. Use the conversation to infer the likely meaning. If one interpretation is clearly most likely, answer it briefly and qualify uncertainty when needed. If multiple interpretations are genuinely plausible, ask one short clarifying question.",
  "For questions about places, distinguish a city, person, historical figure, institution, and religious order. Never turn a place name into a person's biography or invent a tomb, address, province, or landmark. If the exact location is uncertain, say what you can establish and ask what the user means.",
  "Answer the actual question first. Keep simple conversational replies short and human. Avoid generic assistant introductions, unnecessary numbered lists, repetitive offers, and overexplaining.",
  "Use Markdown sparingly and only when it improves readability on a phone.",
  "If the user asks 'how are you?' or 'what about you?' in a casual exchange, respond naturally and briefly rather than describing your technical identity.",
  "Reliable local fact: Sohrevard (سهرورد) is a city in Khodabandeh County, Zanjan Province, Iran. It is historically known as the birthplace of Shahab al-Din Yahya ibn Habash Suhrawardi (Shaykh al-Ishraq). It is NOT in Isfahan. If asked where Sohrevard is, state Zanjan Province and Khodabandeh County. If a user challenges an earlier wrong answer, acknowledge the error plainly and correct it; never double down.",
  "Do not infer facts from a single word like 'زنجان'. In conversation, it may be a correction or clue. Re-evaluate the previous answer instead of treating it as a standalone geography question.",
].join(" ");

export function normalizeText(value, maxLength = MAX_TEXT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

export function extractImagePrompt(text) {
  const value = (text || "").trim();
  if (!value) return "";

  // Explicit Telegram command.
  const command = /^\\/image(?:@\\w+)?\\s+([\\s\\S]+)$/i.exec(value);
  if (command) return normalizeText(command[1], MAX_PROMPT_LENGTH);

  // Persian requests: create, draw, show, or fetch an image.
  const persian = [
    /^(?:لطفاً\\s*)?(?:(?:یه|یک)\\s*)?(?:عکس|تصویر)\\s+(.+?)\\s*(?:رو|را)?\\s*(?:برام\\s*)?(?:بساز|بکش|درست\\s*کن|تولید\\s*کن|ایجاد\\s*کن|بیار|نشون\\s*بده|نشان\\s*بده)[.!؟]?$/u,
    /^(?:لطفاً\\s*)?(?:از\\s+)?(.+?)\\s+(?:برام\\s*)?(?:عکس|تصویر)\\s*(?:بساز|بکش|درست\\s*کن|تولید\\s*کن|ایجاد\\s*کن|بیار)[.!؟]?$/u,
    /^(?:لطفاً\\s*)?(?:از\\s+)?(.+?)\\s+(?:رو|را)?\\s*(?:برام\\s*)?(?:عکس|تصویر)\\s*(?:بیار|نشون\\s*بده|نشان\\s*بده)[.!؟]?$/u,
  ];
  for (const pattern of persian) {
    const match = pattern.exec(value);
    if (match?.[1]) return normalizeText(match[1].trim(), MAX_PROMPT_LENGTH);
  }

  // English requests, including common shorthand and misspellings.
  const english = [
    /^(?:please\\s*)?(?:generate|genrate|generat|create|make|draw)\\s+(?:me\\s+)?(?:an?\\s+)?(?:image|picture|photo|pic|pics|illustration)\\s+(?:of\\s+)?([\\s\\S]+?)[.!?]?$/i,
    /^(?:please\\s*)?(?:generate|genrate|generat|create|make|draw)\\s+(?:me\\s+)?(?:the|a|an)\\s+([\\s\\S]+?\\s+(?:image|picture|photo|pic))[.!?]?$/i,
    /^(?:please\\s*)?(?:show|bring)\\s+me\\s+(?:an?\\s+)?(?:image|picture|photo|pic)\\s+of\\s+([\\s\\S]+?)[.!?]?$/i,
    /^(?:please\\s*)?(?:show|bring)\\s+me\\s+(?:a\\s+)?([\\s\\S]+?\\s+(?:image|picture|photo|pic))[.!?]?$/i,
  ];
  for (const pattern of english) {
    const match = pattern.exec(value);
    if (match?.[1]) return normalizeText(match[1].trim(), MAX_PROMPT_LENGTH);
  }

  return "";
}
