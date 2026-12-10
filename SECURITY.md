# Security Policy

## Supported deployment

The default branch is the maintained version of this project. Please use a currently supported Node.js LTS release and keep the Vercel runtime current.

## Reporting a vulnerability

Do not publish credentials, exploitable webhook URLs, or a working exploit in a public issue. Contact the repository owner privately through GitHub's security reporting feature when available.

## Credential handling

- Store Telegram and Cloudflare credentials only in Vercel environment variables.
- Never commit .env files, access tokens, bot tokens, webhook secrets, or request logs containing credentials.
- If a credential is exposed, revoke or rotate it immediately and redeploy.
- After rotating TELEGRAM_WEBHOOK_SECRET, register the Telegram webhook again so Telegram uses the new secret.
- Use a Cloudflare API token limited to the Workers AI permissions required by this application.

## Public deployment risks

This project is a starter implementation, not a hardened multi-tenant service. Before promoting it to a large public audience, add durable per-user rate limiting, abuse monitoring, request concurrency controls, and a documented privacy/retention policy. Do not assume in-memory controls are durable across serverless instances.
