/**
 * Input checks for the Outbid judge function. Pure TypeScript with no Deno or Node APIs, so the app's
 * `node --test` suite can cover it. Anyone can call the function, so it only accepts the shape the game sends
 * and keeps every string short: the function can't be used as a general-purpose Claude proxy.
 */
export type JudgeRequest = { topic: string; names: [string, string]; collections: [string[], string[]] };

export const LIMITS = { topic: 80, name: 24, item: 80, itemsPerPlayer: 5 } as const;

const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  // Drop control characters and collapse whitespace so nothing can smuggle extra lines into the prompt.
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > 0 && s.length <= max ? s : null;
};

/** Returns the cleaned request, or an error message for a 400. */
export function parseJudgeRequest(body: unknown): JudgeRequest | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Body must be a JSON object' };
  const b = body as Record<string, unknown>;
  const topic = clean(b.topic, LIMITS.topic);
  if (!topic) return { error: 'Bad topic' };
  if (!Array.isArray(b.names) || b.names.length !== 2) return { error: 'Need two names' };
  const names = b.names.map((n) => clean(n, LIMITS.name));
  if (names.some((n) => n === null)) return { error: 'Bad name' };
  if (!Array.isArray(b.collections) || b.collections.length !== 2) return { error: 'Need two collections' };
  const collections: string[][] = [];
  for (const c of b.collections) {
    if (!Array.isArray(c) || c.length > LIMITS.itemsPerPlayer) return { error: 'Bad collection' };
    const items = c.map((x) => clean(x, LIMITS.item));
    if (items.some((x) => x === null)) return { error: 'Bad item' };
    collections.push(items as string[]);
  }
  return { topic, names: names as [string, string], collections: collections as [string[], string[]] };
}

/** The user message the judge sees. */
export function judgePrompt(r: JudgeRequest): string {
  const fmt = (c: string[]) => (c.length ? c.join('; ') : 'nothing');
  return [
    `Topic: ${r.topic}`,
    `${r.names[0]} (player 0) collected: ${fmt(r.collections[0])}.`,
    `${r.names[1]} (player 1) collected: ${fmt(r.collections[1])}.`,
  ].join('\n');
}
