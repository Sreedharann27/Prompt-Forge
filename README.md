# PromptForge on Cloudflare Pages

This branch is the Cloudflare Pages version of PromptForge. It uses Cloudflare's free Workers AI models, so it needs no API key.
The Netlify site builds from `main` and the Vercel site from `vercel`; this branch affects neither.

- `public/` – the website
- `functions/api/` – Pages Functions: `/api/forge`, `/api/analyze`, `/api/scenes`, `/api/caps`
- `lib/prompts.js` – the same prompt builders as the other versions; `lib/ai.js` – model choice and streaming
- `wrangler.toml` – connects the free Workers AI binding (`AI`)

Models: GPT-OSS 120B for Balanced and Maximum, Gemma 4 for Fast and for reading attachments (it sees images and hears audio clips).
The free plan includes 10,000 Neurons a day, reset at 00:00 UTC (5:30 AM India time).

Cloudflare Pages settings: production branch `cloudflare`, no build command, build output directory `public`.
