import React, { useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import Svg, { Circle, Path } from 'react-native-svg';
import { useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Confirm, Empty, Header, ListRow, Row, Seg, Sheet, T, useTheme } from './ui';
import { PhotoImage, photoOf, savePhoto, usePhotoUri } from './photos';
import { autoBackup } from './backup';
import { brickLedger, milkJourney } from './game';
import { memberName } from './records';
import { Ev } from './types';

export function monthAge(birth: string, at = new Date()) {
  const b = new Date(birth + 'T00:00:00');
  let m = (at.getFullYear() - b.getFullYear()) * 12 + at.getMonth() - b.getMonth();
  const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  if (at.getDate() < Math.min(b.getDate(), lastDay)) m--;
  return Math.max(0, m);
}
export function isMonthBirthday(birth: string, at = new Date()) {
  const b = new Date(birth + 'T00:00:00');
  const lastDay = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
  if (at.getDate() !== Math.min(b.getDate(), lastDay)) return false;
  const m = (at.getFullYear() - b.getFullYear()) * 12 + at.getMonth() - b.getMonth();
  return m >= 1 && m <= 12;
}

/** Monthly portraits live as photo events with data.month (1–12). */
const portraitOf = (evs: Ev[], m: number) => evs.find((e) => e.type === 'photo' && e.data?.month === m);
const mm = (m: number) => String(m).padStart(2, '0');

export function GalleryPanel() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  if (!k.family) return null;
  const filled = Array.from({ length: 12 }, (_, i) => portraitOf(k.events, i + 1));
  const now = monthAge(k.family.baby_birth);
  return (
    <>
      <T bold>LittleCam Gallery</T>
      <T sub>{k.family.baby_name}’s first year · Month · {filled.filter(Boolean).length} of 12 saved · Private</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {filled.map((e, i) => (
          <Pressable key={i} testID={`month-${i + 1}`} accessibilityRole="button" accessibilityLabel={`Month ${mm(i + 1)}${e ? ', saved' : ', empty'}`} onPress={() => nav.push('month', { m: i + 1 })} style={{ width: '23%', aspectRatio: 1, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: i + 1 === now ? t.ink : t.border, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center' }}>
            {e ? <PhotoImage photo={photoOf(e.data)} style={{ width: '100%', height: '100%' }} /> : null}
            <Text style={{ position: 'absolute', left: 6, top: 4, color: e ? '#fff' : t.sub, fontWeight: '800', textShadowColor: '#0008', textShadowRadius: e ? 3 : 0 }}>{mm(i + 1)}</Text>
          </Pressable>
        ))}
      </View>
      <T sub size={12}>Empty months aren't missing tasks. Nothing here is shared with the community.</T>
      <Row>
        <Btn label="Year-one collection" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('exportMemories')} />
        <Btn label="Create a portrait" style={{ flex: 1 }} onPress={() => nav.push('portrait', { m: Math.min(12, Math.max(1, now)) })} />
      </Row>
    </>
  );
}

export function GalleryScreen() {
  const nav = useNav();
  return (
    <Page>
      <Header title="LittleCam Gallery" onBack={nav.pop} />
      {Platform.OS === 'web' && (
        <ListRow icon="🎁" title="Birthday keepsakes" sub="Acrylic album, monthly rug, peekaboo and first birthday choice cards"
          onPress={() => window.open('/keepsakes.html', '_blank', 'noopener,noreferrer')} />
      )}
      {Platform.OS === 'web' && (
        <ListRow icon="🎂" title="My first year" sub="12 monthly stickers or magazine covers · Save a poster or a single month"
          onPress={() => window.open('/first-year.html', '_blank', 'noopener,noreferrer')} />
      )}
      <GalleryPanel />
    </Page>
  );
}

export function MonthScreen() {
  const k = useKobbi();
  const nav = useNav();
  const m: number = nav.params?.m ?? 1;
  const e = portraitOf(k.events, m);
  const [del, setDel] = useState(false);
  return (
    <Page>
      <Header title={`Month ${mm(m)}`} onBack={nav.pop} />
      {e ? (
        <>
          <PhotoImage photo={photoOf(e.data)} style={{ width: '100%', aspectRatio: 0.8, borderRadius: 20 }} />
          <T sub>{e.data?.style ? `${e.data.style} portrait · ` : ''}Saved {new Date(e.started_at).toLocaleDateString()} by {memberName(k.members, e.member_id)}</T>
          {k.canLog ? <Btn label="Replace portrait" kind="soft" onPress={() => nav.push('portrait', { m })} /> : null}
          {k.canLog ? <Btn label="Remove from this month" kind="ghost" onPress={() => setDel(true)} /> : null}
        </>
      ) : (
        <Card style={{ alignItems: 'center', paddingVertical: 30 }}>
          <T bold>Empty portrait slot</T>
          <T sub>No portrait yet</T>
          <T sub center>Add a real photo when you’re ready.</T>
        </Card>
      )}
      {!e && k.canLog ? <Btn testID="add-month-photo" label="Add photo" onPress={() => nav.push('portrait', { m })} /> : null}
      <Btn label="Choose another month" kind="ghost" onPress={nav.pop} />
      <Confirm visible={del} title={`Remove the month ${mm(m)} portrait?`} yes="Remove" danger onNo={() => setDel(false)} onYes={async () => { await k.deleteEvent(e!.id); setDel(false); }} />
    </Page>
  );
}

const BGS = [
  { k: 'Linen', bg: '#F3ECE2', ink: '#6B5A4B' },
  { k: 'Botanical', bg: '#EAF1E6', ink: '#4D6A47' },
  { k: 'Kobbi Art', bg: '#FBF0E1', ink: '#C88A4A' },
  { k: 'Festive', bg: '#FCE8E4', ink: '#B54C4C' },
] as const;

function Decor({ kind, size, ink }: { kind: string; size: number; ink: string }) {
  if (kind === 'Botanical') {
    const leaves = Array.from({ length: 18 }, (_, i) => (i / 18) * Math.PI * 2);
    return (
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        {leaves.map((a, i) => {
          const r = size * 0.47, x = size / 2 + Math.cos(a) * r, y = size / 2 + Math.sin(a) * r;
          return <Path key={i} d={`M${x},${y} q6,-10 12,0 q-6,10 -12,0`} fill={ink} opacity={0.7} transform={`rotate(${(a * 180) / Math.PI} ${x} ${y})`} />;
        })}
      </Svg>
    );
  }
  if (kind === 'Kobbi Art') return <Svg width={size} height={size} style={{ position: 'absolute' }}>{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Circle key={i} cx={size * (0.08 + i * 0.12)} cy={size * 0.04} r={6} fill={ink} opacity={0.35} />)}</Svg>;
  if (kind === 'Festive') return <><Text style={{ position: 'absolute', top: 0, left: 4, fontSize: 24 }}>🎉</Text><Text style={{ position: 'absolute', bottom: 0, right: 4, fontSize: 24 }}>🎈</Text></>;
  return null;
}

/** Portrait composer: frames and backgrounds applied on the phone (no AI in this version). */
export function PortraitScreen() {
  const k = useKobbi();
  const nav = useNav();
  const ref = useRef<any>(null);
  const [m, setM] = useState<number>(nav.params?.m ?? 1);
  const [uri, setUri] = useState<string | null>(null);
  const [step, setStep] = useState<'photo' | 'style'>('photo');
  const [crop, setCrop] = useState<'full' | 'face'>('full');
  const [bg, setBg] = useState<(typeof BGS)[number]>(BGS[0]);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [monthPick, setMonthPick] = useState(false);
  const [info, setInfo] = useState(false);
  const existing = portraitOf(k.events, m);
  const pick = async (camera: boolean) => {
    const p = camera ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
    if (!p.granted) return k.say('Camera access is off — choose from your phone instead');
    const r = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled) setUri(r.assets[0].uri);
  };
  const save = async () => {
    setBusy(true);
    try {
      let out = uri!;
      if (Platform.OS !== 'web') out = await captureRef(ref, { format: 'jpg', quality: 0.9 });
      const photo = await savePhoto(out, k.family!.id);
      if (existing) await k.deleteEvent(existing.id);
      await k.addEvent({ type: 'photo', started_at: new Date().toISOString(), data: { photo, month: m, style: `${crop === 'face' ? 'Face' : 'Full body'} / ${bg.k}` } });
      k.say(`Saved privately to month ${mm(m)}`);
      autoBackup(k, photo, 'portrait', `month-${mm(m)}.jpg`, out);
      nav.pop();
    } catch (e) {
      k.fail(e);
    } finally {
      setBusy(false);
    }
  };
  const size = 300;
  if (step === 'photo')
    return (
      <Page>
        <Header title="Choose a photo" onBack={nav.pop} />
        <Card style={{ height: 260, alignItems: 'center', justifyContent: 'center', padding: 0, overflow: 'hidden' }}>
          {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <T sub>Photo preview</T>}
        </Card>
        <Row>
          <Btn label="Take a photo" kind="soft" style={{ flex: 1 }} onPress={() => pick(true)} />
          <Btn label="Choose from phone" kind="soft" style={{ flex: 1 }} onPress={() => pick(false)} />
        </Row>
        <ListRow title="Baby's age" sub={`Month ${mm(m)} · Change`} onPress={() => setMonthPick(true)} />
        <ListRow title="Processing" sub="Review use, storage and deletion" onPress={() => setInfo(true)} />
        <ListRow title="Private by default" sub="Only your family can see the result" />
        <Btn testID="continue-styles" label="Continue to styles" disabled={!uri} onPress={() => setStep('style')} />
        <Sheet visible={monthPick} title="Which month?" onClose={() => setMonthPick(false)}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {Array.from({ length: 12 }, (_, i) => <Btn key={i} small kind={m === i + 1 ? 'primary' : 'soft'} label={mm(i + 1)} style={{ width: '23%' }} onPress={() => { setM(i + 1); setMonthPick(false); }} />)}
          </View>
        </Sheet>
        <Sheet visible={info} title="How your photo is used" onClose={() => setInfo(false)}>
          <T>• Styles are frames and backgrounds added on your phone. No AI service is used in this version, and nothing is generated for a later age.</T>
          <T>• The finished portrait is stored in your family's private storage. The original stays in your photo library, untouched.</T>
          <T>• Delete it any time from the month in the gallery.</T>
        </Sheet>
      </Page>
    );
  return (
    <Page>
      <Header title={crop === 'face' ? 'Face portrait' : 'Portrait style'} onBack={() => setStep('photo')} />
      <Seg options={[['full', 'Full body'], ['face', 'Face portrait']]} value={crop} onChange={setCrop} />
      <View style={{ alignItems: 'center' }}>
        <View ref={ref} collapsable={false} style={{ width: size, height: size * 1.2, backgroundColor: bg.bg, alignItems: 'center', justifyContent: 'center', borderRadius: 8 }}>
          <View style={{ width: size * 0.86, height: size * 0.86, alignItems: 'center', justifyContent: 'center' }}>
            <Decor kind={bg.k} size={size * 0.86} ink={bg.ink} />
            <View style={{ width: crop === 'face' ? size * 0.62 : size * 0.72, height: crop === 'face' ? size * 0.62 : size * 0.8, borderRadius: crop === 'face' ? size : 14, overflow: 'hidden', backgroundColor: '#fff' }}>
              {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%', transform: [{ scale: zoom }] }} resizeMode="cover" /> : null}
            </View>
          </View>
          <View style={{ backgroundColor: bg.ink, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6 }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{m === 12 ? 'One year!' : `${m} month${m > 1 ? 's' : ''}`}</Text>
          </View>
        </View>
      </View>
      <T sub center size={12}>Month {mm(m)} · Preview · original photo retained</T>
      <Row>
        <Btn small label="Zoom out" kind="ghost" style={{ flex: 1 }} onPress={() => setZoom(Math.max(1, zoom - 0.15))} />
        <Btn small label="Centre" kind="ghost" style={{ flex: 1 }} onPress={() => setZoom(1)} />
        <Btn small label="Zoom in" kind="ghost" style={{ flex: 1 }} onPress={() => setZoom(Math.min(2.5, zoom + 0.15))} />
      </Row>
      <T bold>Choose a background</T>
      <Row>
        {BGS.map((b) => <Pressable key={b.k} accessibilityRole="button" onPress={() => setBg(b)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: b.bg, borderWidth: 2, borderColor: bg.k === b.k ? b.ink : 'transparent' }} />
          <T size={11}>{b.k}</T>
        </Pressable>)}
      </Row>
      <Row>
        <Btn label="Try again" kind="ghost" style={{ flex: 1 }} onPress={() => setBg(BGS[(BGS.indexOf(bg) + 1) % BGS.length])} />
        <Btn label="Change photo" kind="ghost" style={{ flex: 1 }} onPress={() => setStep('photo')} />
      </Row>
      <Btn testID="save-portrait" label={busy ? 'Saving…' : 'Save privately'} disabled={busy || !k.canLog} onPress={() => (existing ? setReplace(true) : save())} />
      {Platform.OS === 'web' ? <T sub size={12} center>On the web the original photo is saved; frames are added in the phone app.</T> : null}
      <Confirm visible={replace} title={`Month ${mm(m)} already has a portrait`} body="Replace it with this one?" yes="Replace" onNo={() => setReplace(false)} onYes={() => { setReplace(false); save(); }} />
    </Page>
  );
}

function Thumb({ e, size }: { e?: Ev; size: number }) {
  const t = useTheme();
  const uri = usePhotoUri(e ? photoOf(e.data) : null);
  return (
    <View style={{ width: size, height: size, backgroundColor: t.soft, alignItems: 'center', justifyContent: 'center' }}>
      {uri ? <Image source={{ uri }} style={{ width: size, height: size }} /> : <Text style={{ color: t.sub }}>·</Text>}
    </View>
  );
}

export function ExportMemoriesScreen() {
  const k = useKobbi();
  const nav = useNav();
  const ref = useRef<any>(null);
  const [out, setOut] = useState<'collage' | 'video' | 'summary'>('collage');
  const [busy, setBusy] = useState(false);
  const f = k.family!;
  const months = Array.from({ length: 12 }, (_, i) => portraitOf(k.events, i + 1));
  const stats = useMemo(() => {
    const j = milkJourney(k.events);
    const b = brickLedger(k.events);
    return { feeds: k.events.filter((e) => e.type === 'feed').length, ml: j.total, line: j.line, bricks: b.earned, helpers: new Set(k.events.map((e) => e.member_id)).size };
  }, [k.events]);
  const run = async () => {
    setBusy(true);
    try {
      if (out === 'collage') {
        if (Platform.OS === 'web') return k.say('Collage export works in the phone app');
        const uri = await captureRef(ref, { format: 'png', quality: 1 });
        if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri);
      } else if (out === 'summary') {
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:-apple-system,Helvetica,Arial;color:#3F3127;padding:28px}h1{margin:0}.big{font-size:28px;font-weight:800}</style></head><body>
          <h1>${f.baby_name.replace(/[<>&]/g, '')}'s first year</h1><p>Made with Kobbi</p>
          <p class="big">${stats.feeds} feeds</p><p>${stats.ml ? `${(stats.ml / 1000).toFixed(1)} litres of milk by bottle — ${stats.line}` : ''}</p>
          <p class="big">${stats.bricks} family bricks</p><p>${stats.helpers} caregivers shared the care.</p></body></html>`;
        if (Platform.OS === 'web') await Print.printAsync({ html });
        else {
          const { uri } = await Print.printToFileAsync({ html });
          if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf' });
        }
      }
    } catch (e) {
      k.fail(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page>
      <Header title="Export memories" onBack={nav.pop} />
      <T bold>Choose an output</T>
      <ListRow title={`Digital collage${out === 'collage' ? ' · Selected' : ''}`} sub={`${months.filter(Boolean).length} portraits · No watermark`} onPress={() => setOut('collage')} />
      <ListRow title={`Highlight video${out === 'video' ? ' · Selected' : ''}`} sub="30 seconds · Photos and firsts · coming later" onPress={() => setOut('video')} />
      <ListRow title={`Year-one summary${out === 'summary' ? ' · Selected' : ''}`} sub="Feeds, intake and family teamwork" onPress={() => setOut('summary')} />
      {out === 'collage' ? (
        <View ref={ref} collapsable={false} style={{ alignSelf: 'center', backgroundColor: '#FBF4EA', padding: 10, gap: 6 }}>
          <Text style={{ textAlign: 'center', fontWeight: '800', color: '#3F3127' }}>{f.baby_name}'s first year</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: 3 * 92 + 12, gap: 6 }}>
            {months.map((e, i) => <Thumb key={i} e={e} size={92} />)}
          </View>
        </View>
      ) : out === 'video' ? <Empty text="Highlight videos are coming in a later version." /> : (
        <Card><T bold>{stats.feeds} feeds · {stats.bricks} family bricks</T><T sub>{stats.line}</T></Card>
      )}
      <ListRow title="Destination" sub="Save to this device or share — you choose next" />
      <Btn label={busy ? 'Preparing…' : 'Export selected'} disabled={busy || out === 'video'} onPress={run} />
      <T sub size={12} center>Nothing is posted anywhere automatically. Feeding details are only in the summary if you choose it.</T>
    </Page>
  );
}
