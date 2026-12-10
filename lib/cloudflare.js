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
  const response = await fetch(`${API}/accounts/${account}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages,
      max_completion_tokens: 1200,
      temperature: 0.7,
      // GLM-4.7 is a reasoning model. Disable hidden reasoning for short Telegram chat replies.
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Cloudflare chat completion failed", {
      status: response.status,
      error: data?.error?.message || data?.message || "No provider error message",
    });
    throw new Error(`Cloudflare chat request failed (${response.status})`);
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

export async function generateImage(prompt) {
  const result = await requestCloudflare(`ai/run/${IMAGE_MODEL}`, {
    prompt,
    num_steps: 4,
  });
  const encoded = result?.image;
  if (typeof encoded !== "string" || !encoded) throw new Error("The image model returned no image");
  return Buffer.from(encoded, "base64");
}

export async function analyzePhoto(imageBytes, prompt = "Describe this image and answer any question about it. Be accurate and mention uncertainty.") {
  const result = await requestCloudflare(`ai/run/${VISION_MODEL}`, {
    image: Buffer.from(imageBytes).toString("base64"),
    prompt,
  });
  const answer = result?.description ?? result?.response ?? result?.result;
  if (typeof answer !== "string" || !answer.trim()) throw new Error("The vision model returned an empty response");
  return answer.trim();
}
