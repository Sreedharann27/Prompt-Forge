# PromptForge on Vercel

This branch is the Vercel deployment of PromptForge. The Netlify site is built from the `main` branch and is not affected by this branch.

- `index.html`, `app.js` – the website (same as Netlify)
- `api/*.mjs` – ready-built functions (`/api/forge`, `/api/analyze`, `/api/scenes`, `/api/caps`), up to 300 seconds per request
- `src/*.mts` – their source (same as `main`'s `src/functions`, with longer time limits)

Environment variables in Vercel: `ANTHROPIC_API_KEY` (required), `GEMINI_API_KEY` (optional, for listening to audio).
