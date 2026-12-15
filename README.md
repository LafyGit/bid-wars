# Outbid (formerly Bid Wars)

A two-player, one-phone auction party game. Each round: $20 of fake money each, 10 hidden items from one subtopic, and open back-and-forth bidding: raise by at least $1 or pass. A player can win at most 5 items. After ten items the players compare collections, hear the judge's opinion, and decide the winner themselves.

Built with React Native + Expo (TypeScript) from the V1 design handoff.

## Run it

```bash
npm install
npx expo start --ios      # or --android, or scan the QR code with Expo Go
```

Unit tests for the game rules (ties, $0/$0, coin toss, budget caps, tie minimums, awards, session stats):

```bash
npm test
```

Type check:

```bash
npm run typecheck
```

## Project layout

```
App.tsx                     Fonts, safe area, providers
src/Root.tsx                One screen at a time, no tab bar
src/store/GameContext.tsx   App state + timers + persistence + sound/haptics around the pure reducer
src/game/round.ts           Pure round logic: startRound, revealItem, startBidding, placeBid, pass, goingTick,
                            nextItem, chooseWinner, awardsList, quip
src/ai/judge.ts             AI judge client (calls the outbid-judge function) with an offline fallback
src/game/types.ts           RoundState, Session, Settings, Award
src/game/__tests__/         node:test specs for the rules
src/content/catalog.ts      Groups → categories → subtopics → items (9 sections, 39 categories, 345 packs); topics.ts derives the flat list
src/theme/tokens.ts         Colors, radii, font families
src/ui/                     Txt (Display / Mono / Body), Btn, Motion (Reanimated entrances, Burst, Flash),
                            Sheet, Toggle, CountingNumber, PlayerMark
src/screens/                One file per screen; src/screens/auction/ holds the auction phases
src/fx/                     Haptics and the audio event bus
assets/fonts/               Archivo static instances (cut from the variable font) + IBM Plex Mono
```

## Design notes

- **Fonts.** React Native can't drive variable font axes, so `assets/fonts` holds static Archivo instances cut with
  fontTools: Expanded (wdth 125), SemiExpanded (115), default (100), SemiCondensed (88), Condensed (75) at the
  weights the design uses. Each instance carries a unique family / PostScript name; without that iOS merges them
  into one face.
- **Auto-fit text.** The handoff formulas assumed browser glyph metrics. On device Archivo Expanded Black caps
  average 0.93em and Condensed Black 0.59em, so `nameSize` uses 0.9 and `itemSize` uses 0.6 per character, with
  `adjustsFontSizeToFit` as a guard.
- **Open bidding.** Both players share the screen. The reducer enforces turn order, the $1 minimum raise, the
  budget cap and the 5-item cap; a pass concedes the item to the leader. Nobody bid? It goes free to the player with fewer items (the opener on a tie), and once a shelf is full the rest go to the other player, so both always end with 5.
  The optional 3-second rule (Settings) counts "going once, going twice, sold" after every bid.
- **Judging.** The judge always picks a winner (no draws) and ranks on how good the picks are, best pick first, never on money. Without the AI judge the built-in judge uses each pack's order: catalog items are listed best-first by reviews and popularity, so keep new items in that order. With the AI judge Claude judges the items themselves.
- **AI judge.** Claude runs in a Supabase Edge Function (`supabase/functions/outbid-judge`) that holds the
  Anthropic key as a server secret. Set `EXPO_PUBLIC_JUDGE_URL` in `.env` (see `.env.example`) to the function's
  address and the final screen asks it for a verdict; only the topic, player names and item names are sent.
  Without the address, or if the call fails, the built-in judge rules. Never put an Anthropic key in `.env`.
  Deploy: `supabase secrets set ANTHROPIC_API_KEY=...` then `supabase functions deploy outbid-judge --no-verify-jwt`.
  The function only accepts the game's request shape with short strings, limits each IP to 20 verdicts per
  10 minutes, and should sit under a monthly spend limit in the Anthropic Console.
- **Privacy.** The item name is not rendered until the card flip begins. Progress segments show position only.
- **Reduced motion.** The in-app toggle and the OS setting both collapse every entrance to a short fade, skip the
  countdown and topic spin, and drop the burst, flash and shake.
- **Persistence.** Names, match score, session stats and settings are stored with AsyncStorage under the
  `bidwars.*` keys from the handoff.
- **Content.** Add a subtopic by appending to its category in `catalog.ts`; anything with fewer than 10 items is
  skipped automatically. Every category must be listed in exactly one entry of `GROUPS` (the catalog test
  enforces this, plus 10+ unique items per subtopic).
- **Sound.** `src/fx/sound.ts` is an event bus (`reveal`, `lock`, `countdown_tick`, `win`, `tie`, `final_result`,
  `topic_spin_tick`, `topic_land`) wired to placeholder tones. Respects the Sound toggle and the silent switch.

## Fonts license

Archivo and IBM Plex Mono are used under the SIL Open Font License (see `assets/fonts/OFL-Archivo.txt`).
