# Prompt-Forge
God Mode Prompt Creation and best for ChatGPT, Gemini, Claude

Lazy prompt in, world-class prompt out. Optional attachments (image, PDF, Word, text, audio, video, voice notes) are analysed by Claude (and Gemini for listening) before the prompt is written.

- `public/` – the website
- `netlify/functions/` – ready-to-run bundled functions (`/api/forge`, `/api/analyze`, `/api/scenes`, `/api/caps`)
- `src/functions/` – TypeScript source of those functions

Rebuild the functions after editing the source:

```
cd src && npm install
for f in forge analyze scenes caps; do npx esbuild functions/$f.mts --bundle --platform=node --format=esm --target=node20 --outfile=../netlify/functions/$f.mjs --banner:js="import { createRequire as __pfCreateRequire } from 'module'; const require = __pfCreateRequire(import.meta.url);"; done
```

Environment variables (Netlify → Project configuration → Environment variables): Claude comes from Netlify AI Gateway or `ANTHROPIC_API_KEY`; audio listening uses `GEMINI_API_KEY`.

## Claude-hosted version

`claude-page/` builds the same tool as a Claude page that runs on each visitor's own Claude account (no server, no time limits):

```
cd claude-page && npx esbuild prompts.mts --bundle --format=iife --global-name=PF --target=es2020 --outfile=prompts.js && cd .. && python3 claude-page/build.py
```

The prompt builders in `prompts.mts` are copied from `src/functions/*.mts` (re-copy after changing them). Audio is measured in the browser (no Gemini listening) and in-page voice recording is hidden.
