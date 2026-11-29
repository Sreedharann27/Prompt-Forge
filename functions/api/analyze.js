import { analyzePromptHearing } from "../../lib/prompts.js";
import { json, readBody, runAI, MEDIA_MODEL } from "../../lib/ai.js";

const IMG_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export async function onRequestPost({ request, env }) {
  const b = await readBody(request);
  if (!b) return json({ error: "Send a JSON body." }, 400);
  const images = (Array.isArray(b.images) ? b.images : [])
    .filter(i => i && IMG_TYPES.includes(i.media_type) && typeof i.data === "string" && i.data.length > 0)
    .slice(0, 10);
  const clip = typeof b.audioClip === "string" && b.audioClip.length > 0 ? b.audioClip : null;
  if (!images.length && !clip && !b.text && !b.facts) return json({ error: "Nothing readable was sent for this file." }, 400);

  const content = [{ type: "text", text: analyzePromptHearing(b, images.length, !!clip) }];
  for (const i of images) content.push({ type: "image_url", image_url: { url: `data:${i.media_type};base64,${i.data}` } });
  if (clip) content.push({ type: "input_audio", input_audio: { data: clip, format: "wav" } });

  return runAI(env, MEDIA_MODEL, { messages: [{ role: "user", content }], max_tokens: 2500 });
}
