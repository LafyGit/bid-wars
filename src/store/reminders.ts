import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { planNights, REMINDER_IDS } from '../game/reminderPlan';
import { KEYS, loadRaw, save } from './storage';

// The opt-in game-night reminder: local notifications only, no push token, no server.
// Plan in src/game/reminderPlan.ts. Off until a player turns it on.

export type ReminderResult = 'enabled' | 'denied' | 'unavailable';

async function arm(lastPlayedAt?: number): Promise<void> {
  await Promise.all(REMINDER_IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
  const last = lastPlayedAt ?? (await loadRaw<number>(KEYS.lastPlayed, 0));
  for (const n of planNights(new Date(), last)) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body, sound: 'default' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at },
    });
  }
}

/** Asks iOS the first time. */
export async function enableReminders(): Promise<ReminderResult> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    let p = await Notifications.getPermissionsAsync();
    if (!p.granted && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
    if (!p.granted) return 'denied';
    await arm();
    return 'enabled';
  } catch {
    return 'unavailable';
  }
}

export async function disableReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Promise.all(REMINDER_IDS.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => {})));
}

/** On launch and after a round. Never prompts; false means iOS notifications are off, so the switch should be too. */
export async function rearmReminders(on: boolean, lastPlayedAt?: number): Promise<boolean> {
  if (!on || Platform.OS === 'web') return on;
  try {
    if (!(await Notifications.getPermissionsAsync()).granted) {
      await disableReminders();
      return false;
    }
    await arm(lastPlayedAt);
  } catch {
    /* try again next launch */
  }
  return true;
}

/** Records a finished round and returns its time. */
export function markPlayed(): number {
  const now = Date.now();
  save(KEYS.lastPlayed, now);
  return now;
}

/** Whether iOS would still show its permission prompt or already allows notifications. */
export async function canOfferReminders(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.granted || p.canAskAgain;
  } catch {
    return false;
  }
}
