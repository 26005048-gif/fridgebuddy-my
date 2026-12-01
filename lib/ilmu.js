// Shared helper for calling the ILMU LLM/Vision API (server-side only).
// The key lives in env vars and is never sent to the browser.

const BASE_URL = process.env.ILMU_API_BASE_URL || 'https://api.ilmu.ai/v1';
const MODEL = process.env.ILMU_MODEL || 'ilmu-v3.1';
const VISION_MODEL = process.env.ILMU_VISION_MODEL || 'ilmu-vision-v1.3';

export async function ilmuChat({ messages, temperature = 0.4, maxTokens = 2000, vision = false }) {
  const apiKey = process.env.ILMU_API_KEY;
  if (!apiKey) {
    throw new Error('ILMU_API_KEY is not configured. Add it to .env.local');
  }

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model: vision ? VISION_MODEL : MODEL, messages, temperature, max_tokens: maxTokens }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`ILMU API error ${res.status}: ${text.slice(0, 500)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('ILMU API returned no content');
  return content;
}

// Extract the first JSON object/array from a model response (handles ```json fences)
export function parseJsonFromLLM(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.search(/[[{]/);
  if (start === -1) throw new Error('No JSON found in LLM response');
  const openChar = candidate[start];
  const closeChar = openChar === '[' ? ']' : '}';
  let depth = 0;
  for (let i = start; i < candidate.length; i++) {
    if (candidate[i] === openChar) depth++;
    else if (candidate[i] === closeChar) {
      depth--;
      if (depth === 0) return JSON.parse(candidate.slice(start, i + 1));
    }
  }
  throw new Error('Unterminated JSON in LLM response');
}
