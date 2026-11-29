# PromptForge on Cloudflare Workers

This branch is the Cloudflare Workers version of PromptForge. It uses Cloudflare's free Workers AI models, so it needs no API key.
The Netlify site builds from `main` and the Vercel site from `vercel`; this branch affects neither.

- `public/` – the website
- `worker.js` – the Worker: routes `/api/forge`, `/api/analyze`, `/api/scenes`, `/api/caps` to `functions/api/`, everything else to `public/`
- `lib/prompts.js` – the same prompt builders as the other versions; `lib/ai.js` – model choice and streaming
- `wrangler.toml` – Worker name, static files (`public/`) and the free Workers AI binding (`AI`)

Models: GPT-OSS 120B for Balanced and Maximum, Gemma 4 for Fast and for reading attachments (it sees images and hears audio clips).
The free plan includes 10,000 Neurons a day, reset at 00:00 UTC (5:30 AM India time).

Cloudflare Worker build settings: production branch `cloudflare`, deploy command `npx wrangler deploy`.
