import { createRequire as __pfCreateRequire } from 'module'; const require = __pfCreateRequire(import.meta.url); globalThis.Netlify ??= { env: { get: (k) => process.env[k] } };

// src/caps.mts
var env = (k) => Netlify.env.get(k) ?? process.env[k];
var caps_default = async () => Response.json(
  {
    ai: !!(env("ANTHROPIC_BASE_URL") || env("ANTHROPIC_API_KEY")),
    listen: !!(env("GOOGLE_GEMINI_BASE_URL") || env("GEMINI_API_KEY"))
  },
  { headers: { "cache-control": "no-store" } }
);

// entries/caps.mjs
function GET(request) {
  return caps_default(request);
}
export {
  GET
};
