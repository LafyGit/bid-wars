import type { Collected, Pair, Player } from '../game/types';

/**
 * The judge reads both collections at the end of a round and picks a winner on how good the items are in the
 * real world: reviews, ratings, fan and critic consensus. Prices paid and money left are never part of it.
 * It never calls a draw. Advice only: the players still tap the winner.
 *
 * Claude runs on the server (supabase/functions/outbid-judge), which holds the Anthropic key. The app only
 * knows the function's address, EXPO_PUBLIC_JUDGE_URL (see .env.example), so no secret ships in the bundle.
 * Without that address, or when the call fails, the built-in judge uses each pack's curated order (catalog
 * items are listed best-first by consensus).
 */
const JUDGE_URL = process.env.EXPO_PUBLIC_JUDGE_URL;
export const judgeAvailable = () => !!JUDGE_URL;

export type JudgeInput = {
  topic: string;
  names: Pair<string>;
  collections: Pair<Collected[]>;
  /** Every item in the pack, best first. */
  ranked: string[];
};

export type Verdict = { winner: Player; headline: string; reasoning: string; roast: string };

const TIMEOUT_MS = 30_000;

export async function judgeCollections(input: JudgeInput): Promise<Verdict> {
  if (!JUDGE_URL) throw new Error('No judge URL');
  // Only names go to the server: never prices, budgets or the pack's ranking.
  const body = {
    topic: input.topic,
    names: input.names,
    collections: [input.collections[0].map((x) => x.name), input.collections[1].map((x) => x.name)],
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(JUDGE_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new Error(ctrl.signal.aborted ? 'timed out' : 'offline');
  } finally {
    clearTimeout(timer);
  }
  const v = (await res.json().catch(() => ({}))) as Partial<Verdict> & { error?: string; winner?: unknown };
  if (!res.ok) throw new Error(v.error || `HTTP ${res.status}`);
  // A draw is not allowed; if the server still has no winner, fall back to the built-in ranking for it.
  const winner: Player = v.winner === 0 || v.winner === 1 ? v.winner : localVerdict(input).winner;
  return { winner, headline: String(v.headline || ''), reasoning: String(v.reasoning || ''), roast: String(v.roast || '') };
}

/** 1 for the pack's best item down to just above 0 for its weakest; unknown names sit in the middle. */
export function quality(name: string, ranked: readonly string[]): number {
  const i = ranked.indexOf(name);
  return i < 0 ? 0.5 : 1 - i / ranked.length;
}

/** How good a collection is: the best pick counts extra on top of every pick's quality. */
export function collectionScore(c: Collected[], ranked: readonly string[]): { total: number; best: number; top: Collected | null } {
  let top: Collected | null = null, best = 0, total = 0;
  for (const x of c) {
    const q = quality(x.name, ranked);
    total += q;
    if (!top || q > best) { top = x; best = q; }
  }
  return { total: total + best * 1.5, best, top };
}

/** Built-in judge: ranks on each pack's consensus order. Never returns a draw; `tiebreak` decides only a perfect tie. */
export function localVerdict(input: JudgeInput, tiebreak: Player = 0): Verdict {
  const [na, nb] = input.names;
  const sa = collectionScore(input.collections[0], input.ranked);
  const sb = collectionScore(input.collections[1], input.ranked);
  let w: Player;
  if (sa.total !== sb.total) w = sa.total > sb.total ? 0 : 1;
  else if (sa.best !== sb.best) w = sa.best > sb.best ? 0 : 1;
  else w = tiebreak;
  const [wn, ln] = w === 0 ? [na, nb] : [nb, na];
  const [ws, ls] = w === 0 ? [sa, sb] : [sb, sa];
  const reasoning = ws.top
    ? `${ws.top.name} is the best-rated pick on the table, and ${wn}'s whole shelf rates higher overall. ${ls.top ? `${ln}'s best was ${ls.top.name}, which reviewers and fans rank lower.` : `${ln} didn't get a single item.`}`
    : `${wn} wins by default: neither collection had much to judge.`;
  return {
    winner: w,
    headline: `${wn} has the better collection`,
    reasoning,
    roast: ws.best - ls.best > 0.4 ? `${ln}, the internet has spoken.` : `${ln}, close, but the reviews don't lie.`,
  };
}
