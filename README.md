# ChatGPT Telegram Bot

> **Portfolio project — currently paused.** The public Vercel deployment has been paused to reserve shared Cloudflare Workers AI free-tier capacity for the higher-priority AI news publishing project. The source code is preserved here as a demonstration of serverless backend development and third-party AI integration. It is not currently available as a live public bot.

## Portfolio overview

A serverless, AI-powered Telegram assistant built with JavaScript and deployed on Vercel. It integrates Telegram webhooks with Cloudflare Workers AI to support conversational text responses, image generation, photo analysis, OCR, and image editing. The project demonstrates API orchestration, webhook security, serverless architecture, environment-based secret management, input validation, and provider error handling.

**Status:** Source code retained; public production deployment paused. Provider quotas and costs must be reviewed before reactivation or public-scale use.


A serverless Telegram bot that provides text chat, AI image generation, and photo analysis using Cloudflare Workers AI. The webhook is hosted on Vercel.

> **Cost policy:** This project is designed to run within provider free tiers. It does not automatically upgrade plans, enable billing, or fall back to paid providers. Free-tier quotas and provider policies can change; verify current limits before deployment.

## Features

- Telegram webhook with a shared-secret verification header.
- Text chat through Cloudflare's OpenAI-compatible Workers AI endpoint.
- Image generation through `@cf/black-forest-labs/flux-1-schnell`.
- Photo analysis and OCR through `@cf/meta/llama-3.2-11b-vision-instruct`.
- Image-to-image editing through `@cf/black-forest-labs/flux-2-klein-4b`.
- `/start`, `/help`, and `/image <prompt>` commands.
- Server-side credentials only; no secrets committed to the repository.

## Architecture

```text
Telegram user
    │ message / photo
    ▼
Telegram Bot API ── webhook ──► Vercel serverless function
                                  │
                                  ├── text ─────► Cloudflare AI chat completions
                                  ├── /image ───► Cloudflare Workers AI image model
                                  └── photo ────► Telegram file download
                                                  │
                                                  ▼
                                         Cloudflare vision model
    ▲
    └────────────── Telegram sendMessage / sendPhoto
```

## Requirements

- Node.js 20 or newer (the runtime uses native `fetch`; no third-party package is required).
- A Telegram bot token from BotFather.
- A Cloudflare account ID and API token with permission to run Workers AI models.
- A Vercel project with serverless functions enabled.

## Environment variables

Configure these in Vercel **Project → Settings → Environment Variables**. Use Production and Preview scopes as appropriate.

| Variable | Purpose |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Telegram Bot API token. |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret used to authenticate Telegram webhook requests and protect `/api/setup`. |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account identifier. |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token with Workers AI run permission. |

See [`.env.example`](.env.example) for placeholder values. Never commit real credentials or paste them into issue reports.

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import it into Vercel and select the repository root as the project root.
3. Add all four environment variables in Vercel.
4. Deploy the `main` branch.
5. Register the Telegram webhook by sending an authenticated POST request to `/api/setup` with `Authorization: Bearer <TELEGRAM_WEBHOOK_SECRET>`.
6. Confirm the setup endpoint reports success, then send `/start` to the bot.

The webhook URL is `https://YOUR-PROJECT.vercel.app/api/webhook`. The setup endpoint uses the production URL configured in `api/setup.js`; update `WEBHOOK_URL` there if your deployment hostname differs.

## Local checks

```bash
npm test
npm run check
```

The tests cover request validation and utility behavior. A successful local test run does not verify Telegram or Cloudflare credentials; use a staging bot for end-to-end checks.

## Commands

- `/start` — introduction and available features.
- `/help` — usage help.
- `/image <prompt>` — generate an image from a text prompt.
- Send a normal text message — ask the assistant a question.
- Send a photo with an optional caption — analyze the image.

## Operational and security notes

- Keep bot and Cloudflare credentials in Vercel environment variables.
- Rotate any credential that has been exposed. After rotating the webhook secret, redeploy and register the webhook again.
- The webhook verifies Telegram's `X-Telegram-Bot-Api-Secret-Token` header using a constant-time comparison.
- The setup endpoint is protected by the same secret and should only be called by an administrator.
- Telegram photos are downloaded only for the current request and are not persisted by this application.
- This starter does not provide durable conversation history, user accounts, moderation workflows, or a database-backed rate limiter. Add these before operating at significant public scale.
- Public bots can be abused. Restrict access or add durable per-user rate limiting and usage controls before broad promotion.
- Provider free-tier quotas are not guaranteed. The application fails closed on provider errors; it does not switch to a paid service.

## Project structure

```text
api/
  setup.js       Authenticated Telegram webhook registration
  webhook.js     Telegram update handler and AI integrations
lib/
  http.js        HTTP and response helpers
  security.js    Secret comparison and webhook validation
  telegram.js    Telegram API helpers
  cloudflare.js  Cloudflare Workers AI clients
  prompts.js     Assistant prompt and input limits
 test/
  security.test.js
  prompts.test.js
.env.example
.gitignore
package.json
vercel.json
```

## License

MIT. See [LICENSE](LICENSE).
