import { scenesPrompt } from "../../lib/prompts.js";
import { json, readBody, runAI, TEXT_MODELS } from "../../lib/ai.js";

export async function onRequestPost({ request, env }) {
  const body = await readBody(request);
  if (!body) return json({ error: "Send a JSON body." }, 400);
  if (body.mode === "scene" ? !(body.plan && Array.isArray(body.plan.scenes)) : !String(body.idea || "").trim() && !(Array.isArray(body.briefs) && body.briefs.length)) {
    return json({ error: body.mode === "scene" ? "Missing scene plan." : "Type an idea or attach a file." }, 400);
  }
  const model = TEXT_MODELS[body.depth] || TEXT_MODELS.default;
  return runAI(env, model, {
    messages: [{ role: "user", content: scenesPrompt(body) }],
    max_tokens: body.mode === "scene" ? 4000 : 5000,
  });
}
