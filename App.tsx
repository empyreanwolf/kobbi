import React, { useEffect, useRef } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { KobbiProvider, useKobbi } from './src/store';
import { NavProvider, RouteProvider, TabKey, useNav } from './src/nav';
import { T, useTheme } from './src/ui';
import { useReminderScheduler } from './src/notify';
import { startActivityTracking } from './src/wellbeing';
import { memberName } from './src/records';
import { LinkEmail, Onboarding, SetupComplete } from './src/onboarding';
import { HomeScreen, NotificationsScreen } from './src/home';
import { BottleScreen, NursingScreen, PumpScreen, QuickRecordScreen, SavedScreen, SupplementsScreen } from './src/flows';
import { AddEntryScreen, BatchScreen, CareLogScreen, EditRecordScreen, MilkSummaryScreen, SleepScreen, StashScreen } from './src/carelog';
import { DetectionScreen, MonitorCameraScreen, MonitorConnectScreen } from './src/monitor';
import { JournalScreen, MyRestScreen, RoutineScreen, SupportScreen } from './src/rest';
import { DecorateScreen, ProgressScreen, QuestsScreen, ShopScreen } from './src/quests';
import { ClinicsScreen, JourneyScreen, MeasureHistoryScreen, MeasureScreen, ReportScreen, TipsScreen, VisitScreen } from './src/journey';
import { ResourcesScreen } from './src/resources';
import { BlockedScreen, ChatScreen, GroupScreen, GuidelinesScreen, ModScreen, NewPostScreen, PantryScreen, PostScreen, ProductScreen, ReadingScreen, SavedScreen as SavedPostsScreen, VillageScreen } from './src/village';
import { finishGoogleReturn } from './src/backup';
import { CreationScreen, StudioEditScreen, StudioScreen } from './src/studio';
import { ExportMemoriesScreen, GalleryScreen, MonthScreen, PortraitScreen } from './src/gallery';
import { AppearanceScreen, AvatarScreen, DevicesScreen, FamilyScreen, FeaturesScreen, HelpScreen, DevScreen, PhotoBackupScreen, InviteScreen, MeScreen, PrivacyScreen, ProfileScreen } from './src/me';

const ROUTES: Record<string, React.ComponentType> = {
  setupComplete: SetupComplete, linkEmail: LinkEmail,
  notifications: NotificationsScreen,
  bottle: BottleScreen, nursing: NursingScreen, pump: PumpScreen, saved: SavedScreen, supplements: SupplementsScreen, quick: QuickRecordScreen,
  milkSummary: MilkSummaryScreen, addEntry: AddEntryScreen, editRecord: EditRecordScreen, stash: StashScreen, batch: BatchScreen, sleep: SleepScreen,
  monitorConnect: MonitorConnectScreen, monitorCamera: MonitorCameraScreen, detection: DetectionScreen,
  myRest: MyRestScreen, journal: JournalScreen, support: SupportScreen, routine: RoutineScreen,
  progress: ProgressScreen, decorate: DecorateScreen, shop: ShopScreen,
  measure: MeasureScreen, measureHistory: MeasureHistoryScreen, visit: VisitScreen, report: ReportScreen, clinics: ClinicsScreen, tips: TipsScreen,
  post: PostScreen, newPost: NewPostScreen, group: GroupScreen, chat: ChatScreen, blocked: BlockedScreen, savedPosts: SavedPostsScreen,
  resources: ResourcesScreen, reading: ReadingScreen, guidelines: GuidelinesScreen, pantry: PantryScreen, product: ProductScreen, mod: ModScreen,
  gallery: GalleryScreen, month: MonthScreen, portrait: PortraitScreen, exportMemories: ExportMemoriesScreen,
  profile: ProfileScreen, avatar: AvatarScreen, family: FamilyScreen, invite: InviteScreen, devices: DevicesScreen, privacy: PrivacyScreen,
  appearance: AppearanceScreen, features: FeaturesScreen, help: HelpScreen, dev: DevScreen, photoBackup: PhotoBackupScreen, studio: StudioScreen, studioEdit: StudioEditScreen, creation: CreationScreen,
};
/** Focused, full-screen tasks hide the tab bar. */
const FULL = new Set(['bottle', 'nursing', 'pump', 'saved', 'monitorCamera', 'portrait', 'studioEdit', 'setupComplete', 'linkEmail', 'quick', 'measure', 'chat', 'newPost']);

const TABS: [TabKey, string, string][] = [
  ['home', '🏡', 'Home'], ['log', '📋', 'Care Log'], ['quests', '🧱', 'Quests'], ['journey', '🌱', 'Journey'], ['village', '🏘️', 'Village'], ['me', '🙂', 'Me'],
];
const ROOT: Record<TabKey, React.ComponentType> = { home: HomeScreen, log: CareLogScreen, quests: QuestsScreen, journey: JourneyScreen, village: VillageScreen, me: MeScreen };

/** Local alert when someone asks this person to take over (while the app is running). */
function useHandoverAlerts() {
  const k = useKobbi();
  const seen = useRef(new Set<string>());
  useEffect(() => {
    for (const h of k.handovers) {
      if (h.status !== 'pending' || h.to_member !== k.meId || seen.current.has(h.id)) continue;
      seen.current.add(h.id);
      if (Date.now() - new Date(h.created_at).getTime() > 10 * 60_000) continue;
      const from = memberName(k.members, h.from_member);
      if (Platform.OS !== 'web') Notifications.scheduleNotificationAsync({ content: { title: 'Handover request', body: `${from} asks you to take over. Open Kobbi to accept or decline.` }, trigger: null }).catch(() => {});
      else k.say(`${from} asks you to take over`);
    }
  }, [k.handovers]);
}

/** Web: finish connecting Google Photos after Google sends the page back. */
function useGooglePhotosReturn() {
  const k = useKobbi();
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !k.ready || !k.user) return;
    done.current = true;
    finishGoogleReturn()
      .then((r) => {
        if (r === true) {
          k.setSettings({ backupGoogle: true });
          k.say('Google Photos connected · new photos go to the "Kobbi" album');
        } else if (r === false) k.say("Google didn't give photo access. Try Connect Google Photos again.");
      })
      .catch((e) => k.say(String(e?.message ?? e)));
  }, [k.ready, k.user?.id]);
}

function Shell() {
  const k = useKobbi();
  const t = useTheme();
  const nav = useNav();
  useReminderScheduler();
  useHandoverAlerts();
  useGooglePhotosReturn();
  useEffect(() => startActivityTracking(), []);
  useEffect(() => {
    if (!k.family) nav.reset();
  }, [!!k.family]);
  const top = nav.stack[nav.stack.length - 1];
  const Root = ROOT[nav.tab];
  const ready = k.ready && k.family;
  const showTabs = ready && !(top && FULL.has(top.name));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      {k.error ? (
        <Pressable accessibilityRole="alert" onPress={k.clearError} style={{ backgroundColor: t.danger, padding: 10 }}>
          <Text style={{ color: '#fff' }}>⚠️ {k.error} (tap to dismiss)</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        {!k.ready ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><T sub>Loading…</T></View>
        ) : !k.family ? (
          <Onboarding />
        ) : (
          <>
            {/* screens underneath stay mounted (hidden) so going back keeps their state */}
            <View style={{ flex: 1, display: top ? 'none' : 'flex' }}>
              <RouteProvider value={null}>
                <Root key={nav.tab} />
              </RouteProvider>
            </View>
            {nav.stack.map((r, i) => {
              const C = ROUTES[r.name];
              return (
                <View key={r.key} style={{ flex: 1, display: i === nav.stack.length - 1 ? 'flex' : 'none' }}>
                  <RouteProvider value={r}>{C ? <C /> : null}</RouteProvider>
                </View>
              );
            })}
          </>
        )}
      </View>
      {k.toast ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 20, right: 20, bottom: showTabs ? 96 : 40, alignItems: 'center' }}>
          <View pointerEvents={k.toastUndo ? 'auto' : 'none'} style={{ backgroundColor: t.ink, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Text testID="toast" style={{ color: t.inkText, fontWeight: '600', flexShrink: 1 }}>{k.toast}</Text>
            {k.toastUndo ? (
              <Pressable testID="toast-undo" accessibilityRole="button" hitSlop={14} onPress={k.toastUndo}>
                <Text style={{ color: t.inkText, fontWeight: '800', textDecorationLine: 'underline' }}>Undo</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
      {showTabs ? (
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: t.card, borderTopWidth: 1, borderColor: t.border }}>
          <View style={{ flexDirection: 'row' }} accessibilityRole="tablist">
            {TABS.map(([key, icon, label]) => {
              const on = nav.tab === key && !top;
              return (
                <Pressable key={key} testID={`tab-${key}`} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} accessibilityLabel={label} onPress={() => nav.setTab(key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}>
                  <Text style={{ fontSize: 19, opacity: nav.tab === key ? 1 : 0.5 }}>{icon}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 10, color: nav.tab === key ? t.text : t.sub, fontWeight: on ? '800' : nav.tab === key ? '700' : '400' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      ) : null}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <KobbiProvider>
        <NavProvider>
          <Shell />
        </NavProvider>
      </KobbiProvider>
    </SafeAreaProvider>
  );
}
