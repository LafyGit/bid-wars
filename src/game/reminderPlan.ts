// When the game-night reminder fires: Friday at 7 PM, device time, for the next
// four Fridays. Re-planned on every launch and after every round, so a group that
// stops playing stops hearing from Outbid after a month.

export const NIGHT_WEEKDAY = 5; // Friday (Date#getDay)
export const NIGHT_HOUR = 19;
export const WEEKS = 4;
/** A round played this soon before a reminder makes that reminder pointless. */
export const QUIET_MS = 24 * 60 * 60 * 1000;
export const REMINDER_IDS = Array.from({ length: WEEKS }, (_, i) => `outbid-night-${i}`);

export const LINES: [string, string][] = [
  ['Game night?', 'Grab someone, split $20, and see who blinks first.'],
  ['Friday auction is open', '345 packs, one phone, zero real money. Who outbids who tonight?'],
  ['Got a rival nearby?', 'Ten hidden items, $20 each. Settle it in five minutes.'],
  ['Bidding war, tonight', 'Pick a pack and find out who has the better taste.'],
];

export type Planned = { id: string; title: string; body: string; at: Date };

export function planNights(now: Date, lastPlayedAt = 0): Planned[] {
  const out: Planned[] = [];
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((NIGHT_WEEKDAY - now.getDay() + 7) % 7), NIGHT_HOUR, 0, 0, 0);
  for (let i = 0; i < WEEKS + 1 && out.length < WEEKS; i++) {
    const at = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 7 * i, NIGHT_HOUR, 0, 0, 0);
    if (at <= now || at.getTime() - lastPlayedAt < QUIET_MS) continue;
    const [title, body] = LINES[out.length % LINES.length];
    out.push({ id: REMINDER_IDS[out.length], title, body, at });
  }
  return out;
}
