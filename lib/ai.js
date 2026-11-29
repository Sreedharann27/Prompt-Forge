// Runs a Cloudflare Workers AI model and streams its answer straight to the browser (the page reads the stream).
export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// Free-plan models. Text: GPT-OSS 120B (strong writing) and Gemma 4 for Fast. Attachments: Gemma 4 (sees images, hears audio).
export const TEXT_MODELS = {
  quick: "@cf/google/gemma-4-26b-a4b-it",
  default: "@cf/openai/gpt-oss-120b",
  complex: "@cf/openai/gpt-oss-120b",
};
export const MEDIA_MODEL = "@cf/google/gemma-4-26b-a4b-it";

export async function readBody(request) {
  try { return await request.json(); } catch { return null; }
}

export async function runAI(env, model, input) {
  if (!env.AI) return json({ error: "The AI service isn't switched on for this site yet." }, 503);
  try {
    const stream = await env.AI.run(model, { ...input, stream: true });
    return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
  } catch (e) {
    const msg = String((e && e.message) || e);
    console.error("Workers AI error", model, msg);
    if (/4006|neuron|daily free allocation|quota|exceed/i.test(msg)) {
      return json({ error: "Today's free AI allowance is used up. It resets every day at 5:30 AM India time." }, 429);
    }
    return json({ error: `The AI had a problem: ${msg.slice(0, 160)}` }, 502);
  }
}
