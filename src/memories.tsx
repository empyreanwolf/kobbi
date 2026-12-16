import React, { useRef, useState } from 'react';
import { Image, Platform, Share, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import Svg, { Circle, Path } from 'react-native-svg';
import { useKobbi } from './store';
import { Btn, Card, Chip, Field, Row, T, useTheme } from './ui';
import { ageDays } from './reminders';
import { milkJourney } from './game';
import { PhotoImage, photoOf, savePhoto } from './photos';

export const FIRSTS = ['First Smile', 'First Roll', 'First Laugh', 'First Solid', 'First Tooth', 'First Crawl', 'First Steps', 'First Word'];

export function monthAge(birth: string, at = new Date()) {
  const b = new Date(birth + 'T00:00:00');
  let m = (at.getFullYear() - b.getFullYear()) * 12 + at.getMonth() - b.getMonth();
  const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  if (at.getDate() < Math.min(b.getDate(), lastDay)) m--;
  return Math.max(0, m);
}
export function isMonthBirthday(birth: string, at = new Date()) {
  const b = new Date(birth + 'T00:00:00');
  // born on the 29th–31st: celebrate on the last day of shorter months
  const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  const day = Math.min(b.getDate(), lastDay);
  if (at.getDate() !== day) return false;
  const m = (at.getFullYear() - b.getFullYear()) * 12 + at.getMonth() - b.getMonth();
  return m >= 1 && m <= 12;
}

const FRAMES = [
  { k: 'linen', label: 'Minimal linen', bg: '#F3ECE2', ink: '#6B5A4B' },
  { k: 'botanical', label: 'Botanical wreath', bg: '#EAF1E6', ink: '#4D6A47' },
  { k: 'seasonal', label: 'Seasonal', bg: '#FCE8D8', ink: '#B05A2E' },
  { k: 'cozy', label: 'Cozy avatar', bg: '#EEE8F7', ink: '#6A5A99' },
] as const;
type FrameK = (typeof FRAMES)[number]['k'];

function Wreath({ size, color }: { size: number; color: string }) {
  const leaves = Array.from({ length: 18 }, (_, i) => (i / 18) * Math.PI * 2);
  return (
    <Svg width={size} height={size} style={{ position: 'absolute' }}>
      {leaves.map((a, i) => {
        const r = size * 0.46, x = size / 2 + Math.cos(a) * r, y = size / 2 + Math.sin(a) * r;
        return <Path key={i} d={`M${x},${y} q6,-10 12,0 q-6,10 -12,0`} fill={color} opacity={0.7} transform={`rotate(${(a * 180) / Math.PI} ${x} ${y})`} />;
      })}
    </Svg>
  );
}

function Portrait({ uri, frame, badge, stats, size }: { uri: string; frame: FrameK; badge: string; stats?: string; size: number }) {
  const f = FRAMES.find((x) => x.k === frame)!;
  return (
    <View style={{ width: size, height: size * 1.25, backgroundColor: f.bg, alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <View style={{ width: size * 0.8, height: size * 0.8, alignItems: 'center', justifyContent: 'center' }}>
        {frame === 'botanical' && <Wreath size={size * 0.86} color={f.ink} />}
        <Image source={{ uri }} style={{ width: size * 0.68, height: size * 0.68, borderRadius: frame === 'linen' ? 12 : size }} />
        {frame === 'seasonal' && <T size={22} style={{ position: 'absolute', top: 0, left: 0 }}>🍂</T>}
        {frame === 'seasonal' && <T size={22} style={{ position: 'absolute', bottom: 0, right: 0 }}>🌸</T>}
        {frame === 'cozy' && (
          <Svg width={size * 0.86} height={size * 0.86} style={{ position: 'absolute' }}>
            {[0, 1, 2, 3, 4, 5].map((i) => <Circle key={i} cx={(size * 0.86) * (0.1 + i * 0.16)} cy={size * 0.04} r={5} fill={f.ink} opacity={0.4} />)}
          </Svg>
        )}
      </View>
      <View style={{ backgroundColor: f.ink, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6, marginTop: 8 }}>
        <T bold size={18} style={{ color: '#fff' }}>{badge}</T>
      </View>
      {stats ? <T size={12} style={{ color: f.ink, marginTop: 4 }}>{stats}</T> : null}
    </View>
  );
}

async function shareView(ref: React.RefObject<any>) {
  if (Platform.OS === 'web') return;
  const uri = await captureRef(ref, { format: 'png', quality: 1 });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
}

export function MemoriesScreen() {
  const { family, events, addEvent, updateEvent, canLog } = useKobbi();
  const t = useTheme();
  const { width } = useWindowDimensions();
  const [pick, setPick] = useState<string | null>(null);
  const [frame, setFrame] = useState<FrameK>('linen');
  const [withStats, setWithStats] = useState(true);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState<string | null>(null); // what is uploading
  const [msg, setMsg] = useState<string | null>(null);
  const studioRef = useRef<any>(null);
  const collageRef = useRef<any>(null);
  if (!family) return null;
  const month = monthAge(family.baby_birth);
  const firsts = events.filter((e) => e.type === 'milestone');
  const portraits = events.filter((e) => e.type === 'photo');
  const latestGrowth = events.find((e) => e.type === 'growth');
  const size = Math.min(width, 560) - 80;
  const badge = month === 0 ? `${Math.floor(ageDays(family.baby_birth) / 7)} Weeks` : `${month} Month${month > 1 ? 's' : ''}`;
  const stats = withStats && latestGrowth ? [latestGrowth.data?.weight && `${latestGrowth.data.weight} kg`, latestGrowth.data?.length && `${latestGrowth.data.length} cm`].filter(Boolean).join(' · ') : undefined;

  const choose = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsEditing: true, aspect: [1, 1] });
    if (!r.canceled) setPick(r.assets[0].uri);
  };
  const byMonth = new Map<number, ReturnType<typeof photoOf>>();
  portraits.forEach((p) => !byMonth.has(p.data?.month) && photoOf(p.data) && byMonth.set(p.data?.month, photoOf(p.data)));
  const j = milkJourney(events);

  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>Memories</T>

      <Card>
        <T sub size={12} bold>BABY'S FIRSTS</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {FIRSTS.map((f) => {
            const done = firsts.find((e) => e.subtype === f);
            return <Chip key={f} label={`${done ? '⭐ ' : ''}${f}`} on={!!done} onPress={() => canLog && !done && addEvent({ type: 'milestone', subtype: f, started_at: new Date().toISOString() })} />;
          })}
        </Row>
        {canLog && (
          <Row>
            <Field placeholder="Another first…" value={custom} onChangeText={setCustom} style={{ flex: 1, minWidth: 0 }} />
            <Btn label="Add" style={{ paddingHorizontal: 14 }} disabled={!custom.trim()} onPress={() => { addEvent({ type: 'milestone', subtype: custom.trim(), started_at: new Date().toISOString() }); setCustom(''); }} />
          </Row>
        )}
        {firsts.map((e) => (
          <Row key={e.id} style={{ justifyContent: 'space-between' }}>
            {photoOf(e.data) ? <PhotoImage photo={photoOf(e.data)} style={{ width: 48, height: 48, borderRadius: 10 }} /> : <T size={28}>⭐</T>}
            <View style={{ flex: 1 }}>
              <T bold size={14}>{e.subtype}</T>
              <T sub size={12}>{new Date(e.started_at).toLocaleDateString()}</T>
            </View>
            {canLog && <Btn kind="ghost" label={busy === e.id ? 'Uploading…' : photoOf(e.data) ? 'Change photo' : '📷 Add photo'} disabled={!!busy} style={{ minHeight: 36, paddingVertical: 4 }} onPress={async () => {
              const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
              if (r.canceled) return;
              setBusy(e.id);
              try {
                const photo = await savePhoto(r.assets[0].uri, family.id);
                const { uri: _old, ...rest } = e.data ?? {};
                await updateEvent(e.id, { data: { ...rest, photo } });
              } catch (err: any) {
                setMsg(`Couldn't save the photo: ${err?.message ?? err}`);
              } finally {
                setBusy(null);
              }
            }} />}
          </Row>
        ))}
      </Card>

      <Card>
        <T sub size={12} bold>MILESTONE PHOTO STUDIO</T>
        <T sub size={12}>Pick a casual photo — we frame it with a {badge} badge.</T>
        <Btn label={pick ? 'Choose another photo' : '📷 Choose photo'} onPress={choose} />
        {pick && (
          <>
            <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              {FRAMES.map((f) => <Chip key={f.k} label={f.label} on={frame === f.k} onPress={() => setFrame(f.k)} />)}
              <Chip label="Growth stats" on={withStats} onPress={() => setWithStats(!withStats)} />
            </Row>
            <View style={{ alignItems: 'center' }}>
              <View ref={studioRef} collapsable={false}>
                <Portrait uri={pick} frame={frame} badge={badge} stats={stats} size={size} />
              </View>
            </View>
            <Row>
              <Btn label={busy === 'portrait' ? 'Saving…' : 'Save as monthly portrait'} disabled={!!busy} style={{ flex: 1 }} onPress={async () => {
                setBusy('portrait');
                try {
                  const photo = await savePhoto(pick, family.id);
                  await addEvent({ type: 'photo', started_at: new Date().toISOString(), data: { photo, month, frame } });
                  setPick(null);
                  setMsg(`Saved to ${badge} in the Year-One collage 💛`);
                } catch (err: any) {
                  setMsg(`Couldn't save the photo: ${err?.message ?? err}`);
                } finally {
                  setBusy(null);
                }
              }} />
              {Platform.OS !== 'web' && <Btn kind="ghost" label="Share" style={{ flex: 1 }} onPress={() => shareView(studioRef)} />}
            </Row>
          </>
        )}
        {msg && <T size={13}>{msg}</T>}
        <T sub size={11}>Photos are private to your family.</T>
      </Card>

      <Card>
        <T sub size={12} bold>YEAR-ONE COLLAGE ({byMonth.size}/12 portraits)</T>
        <View ref={collageRef} collapsable={false} style={{ backgroundColor: t.card, padding: 8, gap: 6 }}>
          <T bold center>{family.baby_name}'s First Year</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <View key={m} style={{ width: (size - 20) / 4, height: (size - 20) / 4, backgroundColor: t.border, alignItems: 'center', justifyContent: 'center', borderRadius: 8, overflow: 'hidden' }}>
                {byMonth.get(m) ? <PhotoImage photo={byMonth.get(m)!} style={{ width: '100%', height: '100%' }} /> : <T sub size={12}>{m} mo</T>}
              </View>
            ))}
          </View>
          <T sub size={12} center>
            {events.filter((e) => e.type === 'feed').length} feeds · {Math.round(j.total / 1000)} L milk · {firsts.length} firsts · {new Set(events.map((e) => e.member_id).filter(Boolean)).size} caregivers
          </T>
        </View>
        {Platform.OS !== 'web' && <Btn kind="ghost" label="Share collage" onPress={() => shareView(collageRef)} />}
        {month >= 12 && <Btn label="🎉 Share Year-One summary" onPress={() => Share.share({ message: `${family.baby_name}'s first year with Kobbi: ${events.filter((e) => e.type === 'feed').length} feeds, ${Math.round(j.total / 1000)} litres of milk, ${firsts.length} firsts. What a team! 💛` })} />}
      </Card>
    </View>
  );
}
