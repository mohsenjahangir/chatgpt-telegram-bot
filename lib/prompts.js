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
  const value = (text || "").normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (!value) return "";

  // Explicit command always treats everything after /image as the prompt.
  const command = /^\/image(?:@\w+)?(?:\s+([\s\S]+))?$/i.exec(value);
  if (command) return normalizeText(command[1] || "", MAX_PROMPT_LENGTH);

  const clean = (prompt) => normalizeText(
    prompt
      .replace(/^(?:لطفاً|لطفا|میشه|می‌شه|میتونی|می‌تونی)\s*/u, "")
      .replace(/^(?:برام|برای من)\s*/u, "")
      .replace(/^(?:از|یه عکس از|یک عکس از|عکس از|تصویر از)\s*/u, "")
      .replace(/\s*(?:رو|را)\s*$/u, "")
      .replace(/[.!؟?]+$/u, "")
      .trim(),
    MAX_PROMPT_LENGTH,
  );

  // Persian: accept both "عکس گربه بساز" and "گربه رو برام تصویر کن".
  const persianAction = /(?:بساز|بکش|درست\s*کن|تولید\s*کن|ایجاد\s*کن|بیار|نشون\s*بده|نشان\s*بده|تصویر\s*کن|عکس\s*بگیر|طراحی\s*کن)/u;
  const persianImage = /(?:عکس|تصویر|عکسی|تصویری)/u;
  if (persianAction.test(value) && (persianImage.test(value) || /^(?:از\s+)?[\s\S]+?\s+(?:بساز|بکش|درست\s*کن|تصویر\s*کن)/u.test(value))) {
    let prompt = value
      .replace(/^(?:لطفاً|لطفا|میشه|می‌شه|میتونی|می‌تونی)\s*/u, "")
      .replace(/(?:برام|برای من)\s*/gu, "")
      .replace(/(?:بساز|بکش|درست\s*کن|تولید\s*کن|ایجاد\s*کن|بیار|نشون\s*بده|نشان\s*بده|تصویر\s*کن|عکس\s*بگیر|طراحی\s*کن)[.!؟?]*$/u, "")
      .trim();
    prompt = prompt.replace(/^(?:(?:یه|یک)\s*)?(?:عکس|تصویر|عکسی|تصویری)\s+/u, "");
    return clean(prompt);
  }

  // English: common verbs and shorthand, with or without "of".
  const english = [
    // Imperative requests, including common typos and "make the picture of ...".
    /^(?:please\s*)?(?:generate|genrate|generat|create|make|build|draw)\s+(?:me\s+)?(?:(?:a|an|the)\s+)?(?:(?:very|really|highly|ultra|photorealistic|realistic|photographic|cinematic|funny|cute|beautiful|professional|detailed|3d|digital)\s+)*(?:image|picture|pictur|pic|photo|photograph|illustration)\s+(?:of\s+)?([\s\S]+?)[.!?]?$/i,
    // Natural drawing requests often omit the words "image" and "picture".
    // Natural visual-scene requests often use "create/make" without saying image or picture.
    /^(?:please\s*)?(?:create|generate|make|build)\s+(?:me\s+)?(?:(?:a|an|the)\s+)?((?:(?:very|really|highly|ultra|beautiful|gorgeous|stunning|futuristic|fantasy|sci-fi|realistic|photorealistic|cinematic|colorful|cute|adorable|professional|detailed|3d|digital)\s+)*(?:city|town|village|landscape|portrait|character|creature|animal|robot|spaceship|planet|castle|forest|beach|mountain|island|room|interior|street|scene|artwork|illustration|logo|poster|wallpaper)\b[\s\S]*?)[.!?]?$/i,
    /^(?:please\s*)?draw\s+(?:(?:me|for me)\s+)?(?:(?:a|an|the)\s+)?(?:(?:very|really|highly|ultra|photorealistic|realistic|photographic|cinematic|funny|cute|beautiful|professional|detailed|3d|digital|little|small|big|large|tiny|adorable|fluffy|happy|futuristic)\s+)*([\s\S]+?)[.!?]?$/i,
    /^(?:please\s*)?(?:generate|genrate|generat|create|make|build|draw)\s+(?:me\s+)?(?:an?\s+)?([\s\S]+?)\s+(?:image|picture|pictur|photo|pic)[.!?]?$/i,
    /^(?:please\s*)?(?:show|bring)\s+me\s+(?:(?:a|an|the)\s+)?(?:image|picture|pictur|photo|pic)\s+of\s+([\s\S]+?)[.!?]?$/i,
    // Standalone descriptive prompts often follow a request for an image prompt.
    /^(?:a|an)\s+(?:realistic|photorealistic|funny|cinematic|professional|beautiful|cute|3d|digital)\s+(?:photo|photograph|picture|image|illustration)\s+of\s+([\s\S]+?)[.!?]?$/i,
    /^(?:a|an)\s+(?:photo|photograph|picture|image|illustration)\s+of\s+([\s\S]+?)[.!?]?$/i,
  ];
  for (const pattern of english) {
    const match = pattern.exec(value);
    if (match?.[1]) return clean(match[1]);
  }

  return "";
}

// Detect likely visual-creation requests that the phrase parser cannot confidently extract.
// This is deliberately a broad gate; the AI classifier makes the final decision.
export function mayBeImageRequest(text) {
  const value = (text || "").normalize("NFKC").trim();
  if (!value) return false;
  return /\b(?:create|make|generate|draw|paint|render|illustrate|design|visuali[sz]e|produce|turn\s+.+\s+into|give\s+me)\b/i.test(value)
    || /\b(?:image|picture|photo|photograph|illustration|wallpaper|avatar|logo|poster)\b/i.test(value)
    || /(?:عکس|تصویر|عکسی|تصویری)/u.test(value)
    || /(?:بساز|بکش|درست\s*کن|تولید\s*کن|ایجاد\s*کن|تصویر\s*کن|طراحی\s*کن|عکس\s*بساز|تصویر\s*بساز)/u.test(value);
}


export function photoTask(text) {
  const value = String(text || "").normalize("NFKC").trim().toLowerCase();
  if (!value) return "analyze";
  if (/^\/(?:ocr|text)(?:@\w+)?(?:\s|$)/i.test(value)
    || /(?:extract|read|recognize|copy|transcribe).{0,35}(?:text|writing|words|letters)|(?:text|writing|words).{0,35}(?:in|from|inside).{0,20}(?:image|photo|picture)|(?:convert|turn).{0,30}(?:image|photo|picture).{0,20}(?:to|into).{0,10}text|ocr/i.test(value)
    || /(?:متن|نوشته|نوشته‌های).{0,30}(?:عکس|تصویر)|(?:عکس|تصویر).{0,30}(?:به متن|متن داخل|نوشته‌ها)|(?:متن|نوشته).{0,20}(?:استخراج|بخوان|در بیار|درآور)/u.test(value)) return "ocr";
  if (/^\/edit(?:@\w+)?(?:\s|$)/i.test(value)
    || /(?:edit|change|modify|alter|remove|replace|add|retouch|restore|enhance|colori[sz]e|brighten|sharpen|blur|crop|resize|make|turn|put|swap|fix).{0,65}(?:photo|image|picture|it|this|background|sky|hair|shirt|color)|(?:photo|image|picture).{0,65}(?:edit|change|modify|remove|replace|add|retouch|restore|enhance|brighten|sharpen)|(?:remove|replace|change).{0,30}background|\bmake it\b|\bturn it into\b|\bput .{1,35} in (?:the )?background\b/i.test(value)
    || /(?:عکس|تصویر).{0,50}(?:ویرایش|تغییر|حذف|اضافه|عوض|روشن|تیره|بزرگ|کوچک)|(?:ویرایش|تغییر|حذف|اضافه|عوض|روشن|تیره).{0,45}(?:عکس|تصویر|ش کن)|پس.?زمینه.{0,30}(?:عوض|حذف|تغییر)|(?:ویرایشش|تغییرش|عوضش|حذفش|اضافه کن|روشنش کن|تیره‌ش کن)/u.test(value)) return "edit";
  return "analyze";
}

export function cleanPhotoInstruction(text) {
  return String(text || "").replace(/^\/(?:edit|ocr|text)(?:@\w+)?\s*/i, "").trim().slice(0, MAX_PROMPT_LENGTH);
}


export function refersToRecentImage(text) {
  const value = String(text || "").normalize("NFKC").trim().toLowerCase();
  return /\b(?:this|that|it|the same|above|previous)\s+(?:image|photo|picture)\b|\b(?:what|describe|explain|edit|change|modify|ocr|read|make|turn|put|remove|replace|add|brighten|darken|crop|blur|sharpen)\s+(?:is in |about )?(?:it|this|that)\b|\bthe (?:image|photo|picture) you (?:made|generated|created)\b|\bmake it\b|\bturn it into\b|\bchange its\b/i.test(value)
    || /(?:این|همین|اون|آن).{0,25}(?:عکس|تصویر)|(?:عکس|تصویر).{0,35}(?:ساختی|درست کردی|تولید کردی)|(?:در مورد|درباره).{0,15}(?:عکس|تصویر)|(?:توش چیه|داخلش چیه|چی توشه)|(?:عوضش کن|روشنش کن|تغییرش بده|پس.?زمینه.?ش)/u.test(value);
}
