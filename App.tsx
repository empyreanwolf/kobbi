import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { KobbiProvider, useKobbi } from './src/store';
import { useTheme, T } from './src/ui';
import { Home, Onboarding, Timeline, BabyScreen, MeScreen } from './src/screens';
import { CareScreen } from './src/care';
import { MemoriesScreen } from './src/memories';
import { startActivityTracking } from './src/wellbeing';
import { Sheets, SheetKind } from './src/sheets';
import { useReminderScheduler } from './src/notify';

const TABS = [
  ['home', '🏡', 'Nursery'],
  ['timeline', '📜', 'Timeline'],
  ['baby', '👶', 'Baby'],
  ['memories', '📸', 'Memories'],
  ['care', '🩺', 'Care'],
  ['me', '🧑', 'Me'],
] as const;
type Tab = (typeof TABS)[number][0];

function Shell() {
  const k = useKobbi();
  const t = useTheme();
  const [tab, setTab] = useState<Tab>('home');
  const [sheet, setSheet] = useState<SheetKind>(null);
  useReminderScheduler();
  useEffect(() => startActivityTracking(), []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      {k.error && (
        <Pressable onPress={k.clearError} style={{ backgroundColor: '#C0563F', padding: 10 }}>
          <Text style={{ color: '#fff' }}>⚠️ {k.error} (tap to dismiss)</Text>
        </Pressable>
      )}
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 40, maxWidth: 560, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        {!k.ready ? (
          <T center sub>Loading…</T>
        ) : !k.family ? (
          <Onboarding />
        ) : tab === 'home' ? (
          <Home open={setSheet} go={(x) => setTab(x as Tab)} />
        ) : tab === 'timeline' ? (
          <Timeline />
        ) : tab === 'baby' ? (
          <BabyScreen />
        ) : tab === 'memories' ? (
          <MemoriesScreen />
        ) : tab === 'care' ? (
          <CareScreen />
        ) : (
          <MeScreen />
        )}
      </ScrollView>
      {k.family && (
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: t.card, borderTopWidth: 1, borderColor: t.border }}>
          <View style={{ flexDirection: 'row' }}>
            {TABS.filter(([key]) => !k.settings.hiddenModules.includes(`tab:${key}`)).map(([key, icon, label]) => (
              <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 10 }}>
                <Text style={{ fontSize: 20, opacity: tab === key ? 1 : 0.5 }}>{icon}</Text>
                <Text style={{ fontSize: 11, color: tab === key ? t.text : t.sub, fontWeight: tab === key ? '700' : '400' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </SafeAreaView>
      )}
      <Sheets kind={sheet} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <KobbiProvider>
        <Shell />
      </KobbiProvider>
    </SafeAreaProvider>
  );
}
