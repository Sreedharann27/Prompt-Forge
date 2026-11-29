import { json } from "../../lib/ai.js";

// Tells the page what this site can do: the media model can hear short audio clips.
export function onRequestGet({ env }) {
  return json({ ai: !!env.AI, listen: !!env.AI, clipSeconds: 30 });
}
