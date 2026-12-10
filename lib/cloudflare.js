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

export async function generateText(messages) {
  const { account, token } = credentials();
  const response = await fetch(`${API}/accounts/${account}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: CHAT_MODEL,
      messages,
      max_tokens: 700,
      temperature: 0.7,
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Cloudflare chat completion failed", { status: response.status });
    throw new Error(`Cloudflare chat request failed (${response.status})`);
  }
  const content = data?.choices?.[0]?.message?.content ?? data?.result?.response ?? data?.response;
  if (typeof content !== "string" || !content.trim()) throw new Error("The AI model returned an empty response");
  return content.trim();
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
