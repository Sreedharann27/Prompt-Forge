import { forgePrompt } from "../../lib/prompts.js";
import { json, readBody, runAI, TEXT_MODELS } from "../../lib/ai.js";

export async function onRequestPost({ request, env }) {
  const body = await readBody(request);
  if (!body) return json({ error: "Send a JSON body." }, 400);
  if (!String(body.idea || "").trim() && !(Array.isArray(body.briefs) && body.briefs.length)) {
    return json({ error: "Type a rough prompt or attach a file." }, 400);
  }
  const model = TEXT_MODELS[body.depth] || TEXT_MODELS.default;
  return runAI(env, model, {
    messages: [{ role: "user", content: forgePrompt(body) }],
    max_tokens: body.type === "god" ? 7000 : 4500,
  });
}
