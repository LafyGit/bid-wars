// Outbid's AI judge, run as a Supabase Edge Function so the Anthropic key stays on the server.
// Secret: ANTHROPIC_API_KEY (set with `supabase secrets set`). The app only knows this function's URL.
import Anthropic from 'npm:@anthropic-ai/sdk@^0.128.0';
import { judgePrompt, parseJudgeRequest } from './validate.ts';

const SYSTEM = `You are the judge of Outbid, a two-player party game played on one phone. Two friends bid fake money on hidden items from one topic and each ended up with five. Now both collections are on the table and they are arguing about who has the better one.

Decide who has the better collection purely on how good the items are in the real world: online reviews and ratings, critic and fan consensus, popularity, prestige and how iconic each one is within the topic. Weigh each player's best pick most, then the overall quality of all five. Money is irrelevant: you are not told what anyone paid or has left, and it must not matter.

You must pick a winner. A draw is not allowed. If it is close, decide on the best single pick.

Keep it short and spoken, like a friend at the table. No markdown, no lists, no emojis. Use the players' names.

Reply with JSON only, matching exactly:
{"winner": 0 or 1, "headline": "max 8 words", "reasoning": "2 to 3 sentences that name the specific picks that decided it and why they rate higher", "roast": "one playful sentence aimed at the loser"}`;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Best-effort limit per caller IP, per function instance: 20 verdicts in 10 minutes. A game round takes several
// minutes, so real players never reach it. The Console spend limit is the hard cap.
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 20;
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const client = apiKey ? new Anthropic({ apiKey }) : null;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!client) return json({ error: 'Judge is not configured' }, 503);
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (limited(ip)) return json({ error: 'Too many verdicts, try again later' }, 429);

  let body: unknown;
  try { body = await req.json(); } catch { return json({ error: 'Body must be JSON' }, 400); }
  const parsed = parseJudgeRequest(body);
  if ('error' in parsed) return json({ error: parsed.error }, 400);

  try {
    const response = await client.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 600,
      output_config: { effort: 'low' },
      system: SYSTEM,
      messages: [{ role: 'user', content: judgePrompt(parsed) }],
    });
    if (response.stop_reason === 'refusal') return json({ error: 'The judge declined to rule on this one.' }, 422);
    const text = response.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    const v = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return json({
      winner: v.winner === 0 || v.winner === 1 ? v.winner : null,
      headline: String(v.headline || ''),
      reasoning: String(v.reasoning || ''),
      roast: String(v.roast || ''),
    });
  } catch (e) {
    // Log the kind of failure only; never the key or the request headers.
    console.error('judge failed', e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : (e as Error)?.name);
    return json({ error: 'Judge unavailable' }, 502);
  }
});
