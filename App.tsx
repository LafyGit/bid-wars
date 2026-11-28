import 'react-native-reanimated';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GameProvider } from './src/store/GameContext';
import { Root } from './src/Root';
import { colors, fontAssets } from './src/theme/tokens';

/** Last line of defence: a render error shows a way back instead of a frozen screen. Saved data reloads from storage. */
class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean; key: number }> {
  state = { failed: false, key: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('Outbid render error', error); }
  render() {
    if (!this.state.failed) return <React.Fragment key={this.state.key}>{this.props.children}</React.Fragment>;
    // System font on purpose: the failure may be the custom fonts themselves.
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 20 }}>
        <Text style={{ color: colors.ink, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>Something went wrong.</Text>
        <Pressable accessibilityRole="button" onPress={() => this.setState((s) => ({ failed: false, key: s.key + 1 }))}
          style={{ paddingVertical: 14, paddingHorizontal: 28, borderRadius: 18, backgroundColor: colors.ink }}>
          <Text style={{ color: colors.bg, fontSize: 16, fontWeight: '700' }}>BACK TO THE GAME</Text>
        </Pressable>
      </View>
    );
  }
}

export default function App() {
  // A font that fails to load falls back to the system font instead of a blank screen forever.
  const [loaded, fontError] = useFonts(fontAssets);
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {loaded || fontError ? (
        <Boundary>
        <GameProvider>
          {Platform.OS === 'web' ? (
            // Browser demo: keep the phone layout in a centred column no wider than a large phone.
            <View style={{ flex: 1, backgroundColor: '#060607', alignItems: 'center' }}>
              <View style={{ flex: 1, width: '100%', maxWidth: 430, backgroundColor: colors.bg }}>
                <Root />
              </View>
            </View>
          ) : (
            <Root />
          )}
        </GameProvider>
        </Boundary>
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.bg }} />
      )}
    </SafeAreaProvider>
  );
}
