// Cloudflare Worker entry: /api/* runs PromptForge's functions; everything else is the website in public/.
import * as forge from "./functions/api/forge.js";
import * as analyze from "./functions/api/analyze.js";
import * as scenes from "./functions/api/scenes.js";
import * as caps from "./functions/api/caps.js";

const ROUTES = { "/api/forge": forge, "/api/analyze": analyze, "/api/scenes": scenes, "/api/caps": caps };

export default {
  async fetch(request, env, ctx) {
    const route = ROUTES[new URL(request.url).pathname];
    if (route) {
      const handler = request.method === "GET" ? route.onRequestGet : request.method === "POST" ? route.onRequestPost : null;
      if (!handler) return new Response("Method not allowed", { status: 405 });
      return handler({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  },
};
