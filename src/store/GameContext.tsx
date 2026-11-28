import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';
import { TOPICS, randomTopic, topicById, type Topic } from '../content/topics';
import { accentFor, cleanItems, cleanTitle, customTopic, newPackId, packProblem, validPacks, type CustomPack } from '../content/custom';
import * as R from '../game/round';
import type { Pair, Player, RoundState, Session, Settings } from '../game/types';
import { haptic, setHapticsEnabled } from '../fx/haptics';
import { KEYS, load, loadRaw, save } from './storage';
import { canAddCustomPack, playableTopics, showsAds, topicUnlocked } from './entitlements';
import { pickItems, pickTopicId, remember } from '../game/pick';
import * as store from './purchases';
import { initAds, maybeShowInterstitial, setAdsAllowed, showRewarded } from '../ads/ads';
import type { ProductInfo, StoreStatus } from './purchases';

export type Screen =
  | 'splash' | 'home' | 'howto' | 'setup' | 'topics' | 'subtopics' | 'reveal' | 'intro'
  | 'auction' | 'final' | 'winner' | 'awards' | 'browser' | 'settings' | 'paywall' | 'packs' | 'packEdit';

export type AppState = {
  hydrated: boolean;
  osReducedMotion: boolean;
  screen: Screen;
  back: Screen;
  names: Pair<string>;
  draft: Pair<string>;
  score: Pair<number>;
  session: Session;
  settings: Settings;
  categoryId: string;
  topicId: string;
  round: RoundState | null;
  reveal: { idx: number; landed: boolean; reel?: number[] };
  collOpen: boolean;
  menu: boolean;
  confirmReset: boolean;
  roundWinner: Player;
  lastRound: number;
  winnerBurst: number;
  /** Product ids the player owns (cached locally, confirmed by the store). */
  owned: string[];
  /** Item names shown recently (oldest first) and topics played recently, so evenings stay fresh. */
  seen: string[];
  recentTopics: string[];
  products: Record<string, ProductInfo>;
  storeStatus: StoreStatus;
  storeMessage: string | null;
  paywallBack: Screen;
  /** Locked topic that sent the player to the paywall, offered as a one-off rewarded-ad trial. */
  paywallTopic: string | null;
  /** Topic unlocked for this sitting by watching a rewarded ad. */
  trialTopic: string | null;
  /** An interstitial ran on the way to the awards screen, which then offers ad-free Pro. */
  adBreak: boolean;
  /** Packs the players made, newest last. */
  custom: CustomPack[];
  /** Pack open in the editor; null while making a new one. */
  editingPack: string | null;
};

const DEFAULT_SETTINGS: Settings = { haptics: true, reducedMotion: false, threeSecondRule: false, aiJudge: true };

const initial: AppState = {
  hydrated: false,
  osReducedMotion: false,
  screen: 'splash',
  back: 'home',
  names: ['', ''],
  draft: ['', ''],
  score: [0, 0],
  session: R.newSession(),
  settings: DEFAULT_SETTINGS,
  categoryId: TOPICS[0].categoryId,
  topicId: TOPICS[0].id,
  round: null,
  reveal: { idx: 0, landed: false },
  collOpen: false,
  menu: false,
  confirmReset: false,
  roundWinner: 0,
  lastRound: 1,
  winnerBurst: 0,
  owned: [],
  seen: [],
  recentTopics: [],
  products: {},
  storeStatus: 'loading',
  storeMessage: null,
  paywallBack: 'topics',
  paywallTopic: null,
  trialTopic: null,
  adBreak: false,
  custom: [],
  editingPack: null,
};

type Action =
  | { type: 'hydrate'; names: Pair<string>; score: Pair<number>; session: Session; settings: Settings }
  | { type: 'osReducedMotion'; on: boolean }
  | { type: 'go'; screen: Screen; back?: Screen }
  | { type: 'draft'; i: Player; value: string }
  | { type: 'draftReset' }
  | { type: 'names'; names: Pair<string> }
  | { type: 'setting'; key: keyof Settings; value: boolean }
  | { type: 'resetConfirm'; on: boolean }
  | { type: 'resetScore' }
  | { type: 'category'; id: string }
  | { type: 'spin'; topicId: string; idx: number; landed: boolean; reel?: number[] }
  | { type: 'spinTick'; idx: number; landed: boolean }
  | { type: 'round'; round: RoundState | null }
  | { type: 'coll'; open: boolean }
  | { type: 'menu'; open: boolean }
  | { type: 'roundWon'; w: Player; score: Pair<number>; session: Session }
  | { type: 'owned'; ids: string[]; replace?: boolean }
  | { type: 'history'; seen: string[]; recentTopics: string[] }
  | { type: 'products'; products: Record<string, ProductInfo> }
  | { type: 'storeStatus'; status: StoreStatus }
  | { type: 'storeMessage'; message: string | null }
  | { type: 'paywall'; back: Screen; topic?: string | null }
  | { type: 'trial'; topic: string | null }
  | { type: 'adBreak'; shown: boolean }
  | { type: 'custom'; packs: CustomPack[] }
  | { type: 'editPack'; id: string | null };

function reducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'hydrate': return { ...s, hydrated: true, names: a.names, draft: a.names, score: a.score, session: a.session, settings: a.settings };
    case 'osReducedMotion': return { ...s, osReducedMotion: a.on };
    case 'go': return { ...s, screen: a.screen, back: a.back ?? s.back, menu: false, collOpen: false, confirmReset: false };
    case 'draft': { const d: Pair<string> = [s.draft[0], s.draft[1]]; d[a.i] = a.value; return { ...s, draft: d }; }
    case 'draftReset': return { ...s, draft: [s.names[0], s.names[1]] };
    case 'names': return { ...s, names: a.names };
    case 'setting': return { ...s, settings: { ...s.settings, [a.key]: a.value } };
    case 'resetConfirm': return { ...s, confirmReset: a.on };
    case 'resetScore': return { ...s, score: [0, 0], session: R.newSession(), confirmReset: false };
    case 'category': return { ...s, categoryId: a.id, screen: 'subtopics', menu: false, collOpen: false };
    case 'spin': return { ...s, topicId: a.topicId, reveal: { idx: a.idx, landed: a.landed, reel: a.reel }, screen: 'reveal', menu: false, collOpen: false };
    case 'spinTick': return { ...s, reveal: { ...s.reveal, idx: a.idx, landed: a.landed } };
    case 'round': return { ...s, round: a.round };
    case 'coll': return { ...s, collOpen: a.open };
    case 'menu': return { ...s, menu: a.open };
    case 'history': return { ...s, seen: a.seen, recentTopics: a.recentTopics };
    case 'owned': return { ...s, owned: a.replace ? a.ids : Array.from(new Set([...s.owned, ...a.ids])) };
    case 'products': return { ...s, products: a.products };
    case 'storeStatus': return { ...s, storeStatus: a.status };
    case 'storeMessage': return { ...s, storeMessage: a.message };
    case 'paywall': return { ...s, screen: 'paywall', paywallBack: a.back, paywallTopic: a.topic ?? null, storeMessage: null, menu: false, collOpen: false };
    case 'trial': return { ...s, trialTopic: a.topic };
    case 'adBreak': return { ...s, adBreak: a.shown };
    case 'custom': return { ...s, custom: a.packs };
    case 'editPack': return { ...s, editingPack: a.id, screen: 'packEdit', menu: false, collOpen: false };
    case 'roundWon': return { ...s, roundWinner: a.w, score: a.score, session: a.session, lastRound: a.session.rounds, screen: 'winner', winnerBurst: s.winnerBurst + 1, menu: false, collOpen: false };
  }
}

export type Game = {
  state: AppState;
  topic: Topic;
  /** Effective display names ("Player 1" fallback). */
  names: Pair<string>;
  rm: boolean;
  go: (screen: Screen, back?: Screen) => void;
  /** Where each screen's ← BACK link goes (the swipe-back gesture uses it too). */
  back: () => void;
  play: () => void;
  openSetup: () => void;
  setDraft: (i: Player, v: string) => void;
  setupDone: () => void;
  setSetting: (k: keyof Settings, v: boolean) => void;
  resetScore: () => void;
  openCategory: (id: string) => void;
  startRandom: () => void;
  landSpin: () => void;
  chooseTopic: (id: string) => void;
  startRound: () => void;
  tapCard: () => void;
  startBidding: () => void;
  bid: (p: Player, amount: number) => void;
  pass: (p: Player) => void;
  next: () => void;
  chooseWinner: (w: Player) => void;
  toggleColl: () => void;
  toggleMenu: () => void;
  quitRound: () => void;
  /** Leave the winner screen for the awards, showing a between-rounds ad first when one is due. */
  finishRound: () => void;
  /** Rewarded ad on the paywall: watch it to play the locked topic that opened the paywall. */
  watchAdForTopic: () => void;
  openPaywall: () => void;
  buyProduct: (id: string) => void;
  restorePurchases: () => void;
  isUnlocked: (topic: Topic) => boolean;
  /** Open the editor for a new pack, or the paywall when the free slot is taken. */
  newPack: () => void;
  editPack: (id: string) => void;
  /** Save the editor's draft. Returns what is still missing, or null once saved. */
  savePack: (title: string, itemsText: string) => string | null;
  deletePack: (id: string) => void;
};

const Ctx = createContext<Game | null>(null);

/** Pause before the verdict lands on the result screen. */
const VERDICT_DELAY = 420;
/** 3-second rule: one tick per second after the last bid. */
const GOING_TICK = 1000;

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const stateRef = useRef(state);
  stateRef.current = state;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const goingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rm = state.settings.reducedMotion || state.osReducedMotion;
  const rmRef = useRef(rm);
  rmRef.current = rm;

  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(fn, rmRef.current ? Math.min(ms, 60) : ms);
    timers.current.push(t);
    return t;
  }, []);
  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout); timers.current = [];
    if (goingTimer.current) { clearTimeout(goingTimer.current); goingTimer.current = null; }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [names, score, session, settings, owned, seen, recentTopics, custom] = await Promise.all([
        loadRaw<Pair<string>>(KEYS.names, ['', '']),
        loadRaw<Pair<number>>(KEYS.score, [0, 0]),
        load<Session>(KEYS.session, R.newSession()),
        load<Settings>(KEYS.settings, DEFAULT_SETTINGS),
        loadRaw<string[]>(KEYS.owned, []),
        loadRaw<string[]>(KEYS.seen, []),
        loadRaw<string[]>(KEYS.recent, []),
        loadRaw<unknown>(KEYS.custom, []),
      ]);
      if (!alive) return;
      dispatch({ type: 'owned', ids: owned, replace: true });
      dispatch({ type: 'history', seen, recentTopics });
      dispatch({ type: 'custom', packs: validPacks(custom) });
      store.startStore({
        onOwned: (ids) => alive && dispatch({ type: 'owned', ids }),
        onProducts: (products) => alive && dispatch({ type: 'products', products }),
        onStatus: (status) => alive && dispatch({ type: 'storeStatus', status }),
        onMessage: (message) => alive && dispatch({ type: 'storeMessage', message }),
      });
      setHapticsEnabled(settings.haptics);
      dispatch({ type: 'hydrate', names, score, session, settings });
    })();
    AccessibilityInfo.isReduceMotionEnabled().then((on) => alive && dispatch({ type: 'osReducedMotion', on })).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => dispatch({ type: 'osReducedMotion', on }));
    const t = setTimeout(() => { if (stateRef.current.screen === 'splash') dispatch({ type: 'go', screen: 'home' }); }, 1000);
    return () => { alive = false; sub.remove(); clearTimeout(t); clearTimers(); };
  }, [clearTimers]);

  // Any purchase turns ads off. Ads start a moment after launch so the consent and tracking prompts never block the splash.
  useEffect(() => { setAdsAllowed(showsAds(state.owned)); }, [state.owned]);
  useEffect(() => {
    // Players who bought anything never see ads, so they never get the consent or tracking prompts either.
    if (!state.hydrated || !showsAds(state.owned)) return;
    const t = setTimeout(() => { initAds(); }, 2500);
    return () => clearTimeout(t);
  }, [state.hydrated, state.owned.length]);

  // A store that failed at launch (offline, StoreKit hiccup) gets another try whenever the paywall opens.
  useEffect(() => {
    if (state.screen === 'paywall' && stateRef.current.storeStatus === 'unavailable') store.retryStore();
  }, [state.screen]);

  // Remember purchases locally so the game still unlocks offline.
  const firstOwned = useRef(true);
  useEffect(() => {
    if (firstOwned.current) { firstOwned.current = false; return; }
    save(KEYS.owned, state.owned);
  }, [state.owned]);

  const setRound = useCallback((fn: (r: RoundState) => RoundState) => {
    const r = stateRef.current.round;
    if (!r) return null;
    const nr = fn(r);
    if (nr !== r) {
      stateRef.current = { ...stateRef.current, round: nr };
      dispatch({ type: 'round', round: nr });
    }
    return nr;
  }, []);

  const api = useMemo<Omit<Game, 'state' | 'topic' | 'names' | 'rm'>>(() => {
    const go = (screen: Screen, back?: Screen) => dispatch({ type: 'go', screen, back });
    const findTopic = (id: string) => findIn(stateRef.current.custom, id);
    const setPacks = (packs: CustomPack[]) => {
      stateRef.current = { ...stateRef.current, custom: packs };
      save(KEYS.custom, packs);
      dispatch({ type: 'custom', packs });
    };

    const stopGoing = () => { if (goingTimer.current) { clearTimeout(goingTimer.current); goingTimer.current = null; } };

    /** After an item resolves: haptic, then the verdict beat. */
    const afterResolve = (r: RoundState) => {
      stopGoing();
      haptic('win');
      later(() => setRound(R.showVerdict), VERDICT_DELAY);
    };

    /** 3-second rule: going once, twice, sold. Restarts on every bid. */
    const armGoing = () => {
      stopGoing();
      if (!stateRef.current.settings.threeSecondRule) return;
      const tick = () => {
        const r = stateRef.current.round;
        if (!r || r.phase !== 'auction' || r.leader === -1) return;
        if (paused()) { pauseGoing(); return; }
        const nr = setRound(R.goingTick);
        if (!nr) return;
        if (nr.phase === 'result') { afterResolve(nr); return; }
        haptic('tick');
        goingTimer.current = setTimeout(tick, GOING_TICK);
      };
      goingTimer.current = setTimeout(tick, GOING_TICK);
    };
    /** The pause menu and Settings stop the 3-second count; it restarts from zero when play resumes. */
    const paused = () => stateRef.current.menu || stateRef.current.screen !== 'auction';
    const pauseGoing = () => { stopGoing(); setRound(R.holdGoing); };
    const resumeGoing = () => {
      const r = stateRef.current.round;
      if (r?.phase === 'auction' && r.leader !== -1) armGoing();
    };

    return {
      go,
      back: () => {
        const s = stateRef.current;
        switch (s.screen) {
          case 'howto': case 'setup': case 'browser': return go('home');
          case 'topics': return api.openSetup();
          case 'subtopics': case 'packs': return go('topics');
          case 'packEdit': return go('packs');
          case 'paywall': return go(s.paywallBack === 'paywall' ? 'topics' : s.paywallBack);
          case 'settings':
            if (s.back === 'auction' && s.round) { go('auction'); resumeGoing(); return; }
            return go('home');
        }
      },
      play: () => { dispatch({ type: 'draftReset' }); go('setup'); },
      openSetup: () => { dispatch({ type: 'draftReset' }); go('setup'); },
      setDraft: (i, v) => dispatch({ type: 'draft', i, value: v.slice(0, 12) }),
      setupDone: () => {
        const d = stateRef.current.draft;
        const names: Pair<string> = [d[0].trim(), d[1].trim()];
        save(KEYS.names, names);
        dispatch({ type: 'names', names });
        go('topics');
      },
      setSetting: (k, v) => {
        const settings = { ...stateRef.current.settings, [k]: v };
        save(KEYS.settings, settings);
        if (k === 'haptics') setHapticsEnabled(v);
        dispatch({ type: 'setting', key: k, value: v });
      },
      resetScore: () => {
        if (!stateRef.current.confirmReset) return dispatch({ type: 'resetConfirm', on: true });
        save(KEYS.score, [0, 0]); save(KEYS.session, R.newSession());
        dispatch({ type: 'resetScore' });
      },
      openCategory: (id) => { haptic('nav'); dispatch({ type: 'category', id }); },
      startRandom: () => {
        clearTimers();
        const pool = playableTopics(TOPICS, stateRef.current.owned);
        const targetId = pool.length ? pickTopicId(pool.map((t) => t.id), stateRef.current.recentTopics) : randomTopic().id;
        const target = TOPICS.find((t) => t.id === targetId) ?? randomTopic();
        const targetIdx = TOPICS.indexOf(target);
        const poolIdx = pool.map((t) => TOPICS.indexOf(t));
        if (rmRef.current) {
          dispatch({ type: 'spin', topicId: target.id, idx: targetIdx, landed: true });
          haptic('land');
          return;
        }
        // A shuffled strip of categories ending on the target; the reveal screen scrolls it like a slot reel.
        const titleOf = (i: number) => TOPICS[i]?.categoryTitle;
        const bag = [...new Set(poolIdx)].sort(() => Math.random() - 0.5);
        const reel: number[] = [];
        for (let k = 0; reel.length < 26; k++) {
          const cand = bag[k % Math.max(1, bag.length)] ?? targetIdx;
          if (titleOf(cand) !== titleOf(reel[reel.length - 1]) && cand !== targetIdx) reel.push(cand);
          if (k > 400) break;
        }
        reel.push(targetIdx);
        dispatch({ type: 'spin', topicId: target.id, idx: reel[0] ?? targetIdx, landed: false, reel });
      },
      landSpin: () => {
        const s = stateRef.current;
        if (s.reveal.landed) return;
        const idx = TOPICS.findIndex((t) => t.id === s.topicId);
        dispatch({ type: 'spinTick', idx, landed: true });
        haptic('land');
      },
      chooseTopic: (id) => {
        clearTimers();
        const wanted = findTopic(id);
        if (!topicUnlocked(wanted, stateRef.current.owned) && stateRef.current.trialTopic !== id) {
          haptic('nav');
          dispatch({ type: 'paywall', back: stateRef.current.screen, topic: id });
          return;
        }
        dispatch({ type: 'spin', topicId: id, idx: TOPICS.findIndex((t) => t.id === id), landed: true });
              },
      startRound: () => {
        clearTimers();
        const s = stateRef.current;
        const topic = findTopic(s.topicId);
        const picked = pickItems(topic.items, R.ITEMS, s.seen);
        const items = picked.items;
        const recentTopics = remember(s.recentTopics, topic.id);
        dispatch({ type: 'history', seen: picked.seen, recentTopics });
        save(KEYS.seen, picked.seen); save(KEYS.recent, recentTopics);
        const opener: Player = (s.session.rounds % 2) as Player;
        dispatch({ type: 'round', round: R.startRound(topic.id, items, opener) });
        go('auction', 'auction');
      },
      tapCard: () => {
        const r = stateRef.current.round;
        if (!r || r.phase !== 'hidden') return;
        setRound(R.revealItem);
        haptic('reveal');
      },
      startBidding: () => {
        haptic('nav');
        const nr = setRound(R.startBidding);
        if (nr?.phase === 'result') afterResolve(nr);
      },
      bid: (p, amount) => {
        const before = stateRef.current.round;
        if (!before || !R.canBid(before, p)) return;
        const nr = setRound((r) => R.placeBid(r, p, amount));
        if (!nr || nr === before) return;
        haptic('lock');
        if (nr.phase === 'result') afterResolve(nr);
        else armGoing();
      },
      pass: (p) => {
        const before = stateRef.current.round;
        if (!before || before.phase !== 'auction' || before.turn !== p) return;
        const nr = setRound((r) => R.pass(r, p));
        if (!nr || nr === before) return;
        haptic('adjust');
        if (nr.phase === 'result') afterResolve(nr);
        else stopGoing();
      },
      next: () => {
        const r = stateRef.current.round;
        if (!r) return;
        if (R.isLastItem(r)) {
          haptic('final');
          go('final');
          return;
        }
        setRound(R.nextItem);
      },
      chooseWinner: (w) => {
        const s = stateRef.current;
        if (!s.round) return;
        const { score, session } = R.chooseWinner(s.round, s.score, s.session, w);
        save(KEYS.score, score); save(KEYS.session, session);
        dispatch({ type: 'roundWon', w, score, session });
        haptic('final');
      },
      toggleColl: () => dispatch({ type: 'coll', open: !stateRef.current.collOpen }),
      toggleMenu: () => {
        const open = !stateRef.current.menu;
        if (open) pauseGoing(); else resumeGoing();
        dispatch({ type: 'menu', open });
      },
      openPaywall: () => { haptic('nav'); dispatch({ type: 'paywall', back: stateRef.current.screen === 'paywall' ? stateRef.current.paywallBack : stateRef.current.screen }); },
      buyProduct: (id) => { haptic('lock'); store.buy(id); },
      restorePurchases: () => { store.restore(); },
      isUnlocked: (t) => topicUnlocked(t, stateRef.current.owned),
      newPack: () => {
        const s = stateRef.current;
        if (!canAddCustomPack(s.owned, s.custom.length)) { haptic('nav'); dispatch({ type: 'paywall', back: s.screen }); return; }
        dispatch({ type: 'editPack', id: null });
      },
      editPack: (id) => dispatch({ type: 'editPack', id }),
      savePack: (title, itemsText) => {
        const s = stateRef.current;
        const items = cleanItems(itemsText);
        const problem = packProblem(title, items);
        if (problem) return problem;
        const old = s.custom.find((p) => p.id === s.editingPack);
        // Re-check the limit here too: a Pro refund between opening and saving must not add a pack.
        if (!old && !canAddCustomPack(s.owned, s.custom.length)) { dispatch({ type: 'paywall', back: 'packs' }); return 'Pro needed'; }
        const pack: CustomPack = old
          ? { ...old, title: cleanTitle(title), items }
          : { id: newPackId(), title: cleanTitle(title), items, accent: accentFor(s.custom.length) };
        setPacks(old ? s.custom.map((p) => (p.id === old.id ? pack : p)) : [...s.custom, pack]);
        haptic('lock');
        go('packs');
        return null;
      },
      deletePack: (id) => {
        setPacks(stateRef.current.custom.filter((p) => p.id !== id));
        haptic('adjust');
        go('packs');
      },
      quitRound: () => { clearTimers(); dispatch({ type: 'round', round: null }); go('home', 'home'); },
      finishRound: () => { maybeShowInterstitial().then((shown) => { dispatch({ type: 'adBreak', shown }); go('awards'); }); },
      watchAdForTopic: () => {
        const id = stateRef.current.paywallTopic;
        if (!id) return;
        showRewarded().then((earned) => {
          if (!earned) return;
          stateRef.current = { ...stateRef.current, trialTopic: id };
          dispatch({ type: 'trial', topic: id });
          api.chooseTopic(id);
        });
      },
    };
  }, [later, clearTimers, setRound]);

  const names: Pair<string> = [state.names[0].trim() || 'Player 1', state.names[1].trim() || 'Player 2'];
  const topic = findIn(state.custom, state.topicId);
  const value = useMemo<Game>(() => ({ ...api, state, topic, names, rm }), [api, state, topic, names[0], names[1], rm]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** A custom pack by id, else the catalog pack (topicById falls back to the first pack). */
function findIn(custom: readonly CustomPack[], id: string): Topic {
  const c = custom.find((p) => p.id === id);
  return c ? customTopic(c) : topicById(id);
}

export function useGame(): Game {
  const g = useContext(Ctx);
  if (!g) throw new Error('useGame must be used inside GameProvider');
  return g;
}
