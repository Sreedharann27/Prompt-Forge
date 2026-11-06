import type { Config } from "@netlify/functions";

const env = (k: string) => Netlify.env.get(k) ?? process.env[k];

// Tells the page which optional services are switched on, so it only prepares an audio clip when something can listen to it.
export default async () =>
  Response.json(
    {
      ai: !!(env("ANTHROPIC_BASE_URL") || env("ANTHROPIC_API_KEY")),
      listen: !!(env("GOOGLE_GEMINI_BASE_URL") || env("GEMINI_API_KEY")),
    },
    { headers: { "cache-control": "no-store" } },
  );

export const config: Config = { path: "/api/caps", method: "GET" };
