import { createRequire as __pfCreateRequire } from 'module'; const require = __pfCreateRequire(import.meta.url);

// netlify/functions/caps.mts
var env = (k) => Netlify.env.get(k) ?? process.env[k];
var caps_default = async () => Response.json(
  {
    ai: !!(env("ANTHROPIC_BASE_URL") || env("ANTHROPIC_API_KEY")),
    listen: !!(env("GOOGLE_GEMINI_BASE_URL") || env("GEMINI_API_KEY"))
  },
  { headers: { "cache-control": "no-store" } }
);
var config = { path: "/api/caps", method: "GET" };
export {
  config,
  caps_default as default
};
