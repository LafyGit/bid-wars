import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { judgeAvailable } from '../ai/judge';
import { ownsPro } from '../store/entitlements';
import { openPrivacyOptions, privacyOptionsRequired } from '../ads/ads';
import { useGame } from '../store/GameContext';
import { colors } from '../theme/tokens';
import { TextLink } from '../ui/Btn';
import { Screen } from '../ui/Screen';
import { ToggleRow } from '../ui/Toggle';
import { Body, Display, FitText } from '../ui/Txt';

function RowBtn({ label, right, color = colors.ink, onPress, hint }: { label: string; right: string; color?: string; onPress: () => void; hint?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => ({ height: 60, borderRadius: 18, backgroundColor: pressed ? colors.surfaceHover : colors.surface, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 })}>
      <Body size={16} weight={700} color={color}>{label}</Body>
      <View style={{ flexShrink: 1 }}><FitText kind="body" text={right} size={14} minSize={10} maxLines={2} fitWidth={200} color={colors.ink4} align="right" /></View>
    </Pressable>
  );
}

export function Settings() {
  const g = useGame();
  const [blocked, setBlocked] = React.useState(false);
  const s = g.state.settings;
  const [n1, n2] = g.names;
  const scoreText = `${n1} ${g.state.score[0]} – ${g.state.score[1]} ${n2}`;
  return (
    <Screen>
      <TextLink label="← BACK" onPress={g.back} />
      <Display size={36} style={{ marginTop: 10 }}>SETTINGS</Display>
      <ScrollView style={{ flex: 1, marginTop: 18 }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
        <ToggleRow label="3-second rule" sub="Going once, going twice, sold. Raise within 3 seconds or lose it" value={s.threeSecondRule} onChange={(v) => g.setSetting('threeSecondRule', v)} />
        <ToggleRow label="Judge's verdict" sub={judgeAvailable() ? 'Claude weighs in on the final collections' : 'A quick opinion on who built the better collection'} value={s.aiJudge} onChange={(v) => g.setSetting('aiJudge', v)} />
        <ToggleRow label="Game-night reminder" sub={blocked ? 'Notifications are off in iPhone Settings › Outbid' : 'Fridays at 7 PM. Skipped if you played that day'} value={s.reminders} onChange={(v) => { g.setReminders(v).then((r) => setBlocked(r === 'denied')); }} />
        <ToggleRow label="Haptics" sub="Subtle taps on bids, passes and wins" value={s.haptics} onChange={(v) => g.setSetting('haptics', v)} />
        <ToggleRow label="Reduced motion" sub="Skips flips, bursts and the topic spin" value={s.reducedMotion} onChange={(v) => g.setSetting('reducedMotion', v)} />
        <RowBtn label="Outbid Pro" right={ownsPro(g.state.owned) ? 'Unlocked ✓' : 'No ads, bonus packs →'} onPress={() => g.openPaywall()} />
        <RowBtn label="Restore purchases" right="Already bought? →" onPress={() => { g.restorePurchases(); g.openPaywall(); }} />
        {privacyOptionsRequired() && <RowBtn label="Privacy choices" right="Ad consent →" onPress={openPrivacyOptions} />}
        <RowBtn label="Change player names" right={`${n1} & ${n2} →`} onPress={g.openSetup} />
        <RowBtn
          label={g.state.confirmReset ? 'Tap again to reset' : 'Reset match score'}
          color={g.state.confirmReset ? colors.danger : colors.ink}
          right={scoreText}
          hint="Tap twice to clear the match score and session stats"
          onPress={g.resetScore}
        />
        <View style={{ paddingHorizontal: 16, paddingVertical: 14, borderRadius: 18, backgroundColor: colors.surface }}>
          <Body size={16} weight={700} color={colors.ink}>About</Body>
          <Body size={13} color={colors.ink3} lh={1.5} style={{ marginTop: 4 }}>Outbid. A two-player open auction party game. All money is fake. All regret is real.</Body>
          <Body size={11} color={colors.ink5} lh={1.5} style={{ marginTop: 8 }}>Outbid is an independent game. Game, brand, team and personal names in topic packs belong to their owners and appear only as plain-text names. Outbid is not affiliated with or endorsed by any of them.</Body>
        </View>
      </ScrollView>
    </Screen>
  );
}
