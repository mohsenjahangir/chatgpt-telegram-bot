import sharp from "sharp";

const API = "https://api.cloudflare.com/client/v4";
const CHAT_MODEL = "@cf/zai-org/glm-4.7-flash";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

function credentials() {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  if (!account || !token) throw new Error("Cloudflare AI is not configured");
  return { account, token };
}

async function requestCloudflare(path, payload) {
  const { account, token } = credentials();
  const response = await fetch(`${API}/accounts/${account}/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    const messages = Array.isArray(data.errors) ? data.errors.map((item) => item.message).join("; ") : "";
    console.error("Cloudflare AI request failed", { status: response.status, messages });
    throw new Error(`Cloudflare AI request failed (${response.status})`);
  }
  return data.result ?? data;
}

function extractAssistantText(data) {
  const message = data?.choices?.[0]?.message;
  const content = message?.content;
  if (typeof content === "string" && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text)
      .join("\n")
      .trim();
    if (text) return text;
  }
  // Some compatible model responses expose the user-facing answer in a top-level result.
  const fallback = data?.result?.response ?? data?.response;
  return typeof fallback === "string" && fallback.trim() ? fallback.trim() : "";
}

export async function generateText(messages) {
  const { account, token } = credentials();
  const requestChat = async (model) => {
    const response = await fetch(`${API}/accounts/${account}/ai/v1/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages, max_completion_tokens: 1200, temperature: 0.4, chat_template_kwargs: { enable_thinking: false } }),
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  };
  let { response, data } = await requestChat(CHAT_MODEL);
  if (response.status === 429 || response.status >= 500) {
    console.warn("Primary chat model unavailable; trying fallback", { status: response.status });
    const fallback = await requestChat("@cf/google/gemma-4-26b-a4b-it");
    response = fallback.response;
    data = fallback.data;
  }
  if (!response.ok) {
    const errors = Array.isArray(data?.errors) ? data.errors.map((item) => item.message).filter(Boolean).join("; ") : "";
    const detail = data?.error?.message || data?.message || errors || "No provider error message";
    console.error("Cloudflare chat completion failed", { status: response.status, error: detail });
    if (response.status === 429) throw new Error("AI_RATE_LIMIT: Provider rate limit or usage quota reached.");
    throw new Error(`Cloudflare chat request failed (${response.status}): ${String(detail).slice(0, 240)}`);
  }
  const content = extractAssistantText(data);
  if (!content) {
    console.error("Cloudflare chat response had no user-facing text", {
      model: data?.model,
      finishReason: data?.choices?.[0]?.finish_reason,
      messageKeys: Object.keys(data?.choices?.[0]?.message || {}),
      usage: data?.usage,
    });
    throw new Error("The AI model returned an empty response");
  }
  return content;
}

async function prepareImagePrompt(userPrompt) {
  const source = String(userPrompt || "").trim();
  if (!source) throw new Error("Image prompt is empty");

  // Preserve English exactly. A second language-model pass can distort the requested subject.
  const hasLatin = /[A-Za-z]/.test(source);
  const hasNonLatin = /[^\x00-\x7F]/.test(source);
  if (hasLatin || !hasNonLatin) return source.slice(0, 1800);

  // Translate Persian literally; do not creatively expand or reinterpret it.
  const translated = await generateText([
    {
      role: "system",
      content: [
        "Translate the user's image request into concise, literal English for a text-to-image model.",
        "This is translation, not creative writing. Preserve the exact requested subject and every stated attribute.",
        "Do not replace, reinterpret, generalize, or omit the subject.",
        "Do not add people, animals, objects, actions, locations, background elements, text, or style not requested.",
        "If a phrase is ambiguous, translate it as literally as possible instead of guessing.",
        "Return only the English translation, with no introduction or explanation.",
      ].join(" "),
    },
    { role: "user", content: source },
  ]);

  const result = translated
    .replace(/^\x60{3}(?:text)?\s*/i, "")
    .replace(/\s*\x60{3}$/i, "")
    .replace(/^["'“”]+|["'“”]+$/gu, "")
    .trim();
  if (!result || result.length < 3) throw new Error("Could not translate the image prompt");
  return result.slice(0, 1800);
}

function reinforceKnownPublicFigure(prompt) {
  const value = String(prompt || "");
  // Flux Schnell can turn unfamiliar public figures into generic people.
  if (/\b(?:masoud\s+)?pezeshkian\b/i.test(value) || /پزشکیان/u.test(value)) {
    return `${value}. The rider is specifically Masoud Pezeshkian, the Iranian public figure, not a generic man. Preserve a recognizable likeness of his real face, mature Iranian appearance, receding gray hair with gray hair at the sides, and clean-shaven face. Do not substitute another politician or invent a different identity.`;
  }
  return value;
}

export async function generateImage(prompt) {
  const translatedPrompt = await prepareImagePrompt(prompt);
  const imagePrompt = reinforceKnownPublicFigure(translatedPrompt);
  console.log("Generating image from prepared prompt", { promptLength: imagePrompt.length });
  const result = await requestCloudflare(`ai/run/${IMAGE_MODEL}`, {
    prompt: imagePrompt,
  });
  const encoded = result?.image;
  if (typeof encoded !== "string" || !encoded) throw new Error("The image model returned no image");
  return Buffer.from(encoded, "base64");
}

let visionLicenseAccepted = false;

async function ensureVisionLicense() {
  if (visionLicenseAccepted) return;
  await requestCloudflare(`ai/run/${VISION_MODEL}`, { prompt: "agree" });
  visionLicenseAccepted = true;
}

export async function analyzePhoto(imageBytes, prompt = "Describe this image and answer any question about it. Be accurate and mention uncertainty.") {
  await ensureVisionLicense();
  const result = await requestCloudflare(`ai/run/${VISION_MODEL}`, {
    image: Buffer.from(imageBytes).toString("base64"),
    prompt,
  });
  const answer = typeof result === "string"
    ? result
    : result?.description ?? result?.response ?? result?.result ?? result?.text ?? result?.choices?.[0]?.message?.content;
  if (typeof answer !== "string" || !answer.trim()) {
    console.error("Vision model returned an unexpected response shape", { responseType: typeof result, keys: result && typeof result === "object" ? Object.keys(result) : [] });
    throw new Error("The vision model returned no readable answer");
  }
  return answer.trim();
}

export async function classifyImageRequest(userText) {
  const source = String(userText || "").trim().slice(0, 1600);
  if (!source) return null;
  const raw = await generateText([
    {
      role: "system",
      content: [
        "You are an intent router for a Telegram assistant.",
        "Decide whether the user's latest message is asking the assistant to CREATE or GENERATE a new image.",
        'Return exactly one JSON object: {"intent":"image"|"chat","prompt":string,"confidence":number}.',
        "Use intent=image only when the user is requesting image creation now, not when asking a question about images, discussing art, asking how to make an image, or requesting an image prompt as text.",
        "For image requests, prompt must preserve the requested subject, attributes, composition, and style. Translate Persian into concise English if needed. Do not invent details.",
        "For chat, prompt must be an empty string. Confidence is between 0 and 1.",
        "Do not include Markdown or any text outside the JSON object.",
      ].join(" "),
    },
    { role: "user", content: source },
  ]);
  const candidate = raw.match(/\{[\s\S]*\}/)?.[0];
  if (!candidate) return null;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed.intent !== "image" || typeof parsed.prompt !== "string") return null;
    const prompt = parsed.prompt.trim().slice(0, 1000);
    const confidence = Number(parsed.confidence);
    if (!prompt || !Number.isFinite(confidence) || confidence < 0.78) return null;
    return { intent: "image", prompt };
  } catch {
    return null;
  }
}


const IMAGE_EDIT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";

export async function editPhoto(imageBytes, instruction) {
  const prompt = String(instruction || "").trim();
  if (!prompt) throw new Error("Tell me what you want changed in the photo.");
  const preparedImage = await sharp(imageBytes).rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
  const form = new FormData();
  form.set("prompt", prompt.slice(0, 1000));
  form.set("input_image_0", new Blob([preparedImage], { type: "image/jpeg" }), "input.jpg");
  const { account, token } = credentials();
  const response = await fetch(`${API}/accounts/${account}/ai/run/${IMAGE_EDIT_MODEL}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    const details = contentType.includes("json") ? await response.json().catch(() => ({})) : {};
    console.error("Cloudflare image edit failed", { status: response.status, error: details?.errors?.[0]?.message || details?.message || "Provider error" });
    throw new Error(`Image editing failed (${response.status}). The original photo was not changed.`);
  }
  if (contentType.startsWith("image/")) return Buffer.from(await response.arrayBuffer());
  const data = await response.json().catch(() => ({}));
  const result = data?.result ?? data;
  const encoded = result?.image ?? result?.output;
  if (typeof encoded === "string" && encoded) {
    const clean = encoded.replace(/^data:image\/[^;]+;base64,/i, "");
    if (/^https?:\/\//i.test(clean)) {
      const imageResponse = await fetch(clean);
      if (!imageResponse.ok) throw new Error("Edited image could not be downloaded");
      return Buffer.from(await imageResponse.arrayBuffer());
    }
    return Buffer.from(clean, "base64");
  }
  if (Array.isArray(encoded)) return Buffer.from(encoded);
  throw new Error("The image editing model returned no usable image");
}
