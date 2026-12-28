import {useLabs} from './labs';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { sb, useKobbi } from './store';
import { Page, backGuard, useIsTop, useNav } from './nav';
import { Btn, Card, Confirm, Header, Row, T, Tile, useTheme } from './ui';
import { PhotoImage, PhotoRef, photoOf, savePhoto } from './photos';
import { autoBackup, localFile, phoneBackupSupported, phoneName, saveToPhone } from './backup';
import { monthAge } from './gallery';
import { memberName } from './records';
import { StudioFrame, StudioHandle } from './studioFrame';
import { Ev } from './types';

/* Baby Studio: scene portraits and first-year posters, edited on the device.
 * Results are ordinary family photo events: data.studio = 'scene' | 'poster', data.ratio, and for posters
 * data.poster (layout, names, notes and which photo sits in each month) so they can be edited again. */

export const creations = (evs: Ev[]) => evs.filter((e) => e.type === 'photo' && e.data?.studio);
const portrait = (evs: Ev[], m: number) => evs.find((e) => e.type === 'photo' && e.data?.month === m);
const nameOf = (e: Ev) => (e.data?.poster?.family ? 'Family portrait' : e.data?.studio === 'poster' ? 'First-year poster' : e.data?.month ? `Month ${e.data.month} portrait` : 'Studio portrait');
const thisMonth = (birth: string) => Math.min(12, Math.max(1, monthAge(birth)));

export function StudioScreen() {
  const labs=useLabs();
  const k = useKobbi();
  const nav = useNav();
  const list = creations(k.events);
  const filled = Array.from({ length: 12 }, (_, i) => portrait(k.events, i + 1)).filter(Boolean).length;
  return (
    <Page>
      <Header title="Baby Studio" onBack={nav.pop} />
      <T sub>Turn everyday photos into keepsakes. Editing happens on this device, with no watermark.</T>
      {k.canLog ? (
        <Row>
          <Tile icon="🌙" label="Scene portrait" sub="Backgrounds, costumes, stickers" onPress={() => nav.push('studioEdit', { mode: 'scene' })} />
          <Tile icon="🎂" label="First-year poster" sub={`${filled} of 12 months ready`} onPress={() => nav.push('studioEdit', { mode: 'poster' })} />
        </Row>
      ) : null}
      {k.canLog && <Btn testID="studio-keepsakes" label="Milestone studio · 264 designs" kind="soft" onPress={() => nav.push('studioEdit', { mode: 'keepsakes' })} />}
      {k.canLog && <Btn testID="studio-poses" label="Face portraits · 150 poses" kind="soft" onPress={() => nav.push('studioEdit', { mode: 'pose' })} />}
      {k.canLog&&labs.family&&<Btn label="Family portrait · four photos" kind="soft" onPress={()=>nav.push('studioEdit',{mode:'poster',family:true})}/>}
      {k.canLog&&labs.year&&<Btn label="Make my yearbook" kind="soft" onPress={()=>nav.push('studioEdit',{mode:'poster',year:true})}/>}
      {k.canLog&&(labs.motion||labs.align||labs.offline)&&<T sub>Open Scene portrait and add a photo for {[labs.align&&'face alignment',labs.offline&&'offline pack',labs.motion&&'GIF wallpapers'].filter(Boolean).join(', ')}.</T>}
      <T bold>Saved creations</T>
      {list.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {list.map((e) => (
            <Pressable key={e.id} testID={`creation-${e.data.studio}`} accessibilityRole="button" accessibilityLabel={nameOf(e)} onPress={() => nav.push('creation', { id: e.id })} style={{ width: '47%', gap: 4 }}>
              <PhotoImage photo={photoOf(e.data)} style={{ width: '100%', aspectRatio: 1, borderRadius: 14 }} />
              <T size={13} bold>{nameOf(e)}</T>
            </Pressable>
          ))}
        </View>
      ) : (
        <Card><T sub>Nothing here yet. Saved portraits and posters appear here for your whole family.</T></Card>
      )}
    </Page>
  );
}

/** Share sheet on phones, a download on the web. */
async function shareImage(uri: string, name: string) {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } else if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: name.endsWith('.gif')?'image/gif':'image/jpeg' });
}

/** The editor hands back a data URL; phones need a real file for uploads and sharing. */
function toFile(data: string, name: string): string {
  if (Platform.OS === 'web') return data;
  const dir = new Directory(Paths.cache, 'studio');
  if (!dir.exists) dir.create({ intermediates: true });
  const f = new File(dir, name);
  if (f.exists) f.delete();
  f.create();
  f.write(data.slice(data.indexOf(',') + 1), { encoding: 'base64' });
  return f.uri;
}

export function CreationScreen() {
  const labs=useLabs();
  const k = useKobbi();
  const nav = useNav();
  const e = k.events.find((x) => x.id === nav.params?.id);
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!e) return <Page><Header title="Baby Studio" onBack={nav.pop} /><T sub>This picture was removed.</T></Page>;
  const ref = photoOf(e.data);
  const file = `kobbi-${e.data.studio}-${e.started_at.slice(0, 10)}.jpg`;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (x) {
      k.fail(x);
    } finally {
      setBusy(false);
    }
  };
  const share = () => run(async () => {
    if (Platform.OS !== 'web') return shareImage(await localFile(ref!), file);
    const { data, error } = ref?.path ? await sb!.storage.from('photos').createSignedUrl(ref.path, 600) : { data: { signedUrl: ref!.uri! }, error: null };
    if (error || !data) throw error ?? new Error('Photo not found');
    await shareImage(data.signedUrl, file);
  });
  return (
    <Page>
      <Header title={nameOf(e)} onBack={nav.pop} />
      <PhotoImage photo={ref} style={{ width: '100%', aspectRatio: e.data.ratio || 0.8, borderRadius: 14 }} />
      <T sub size={13}>Saved {new Date(e.started_at).toLocaleDateString()} by {memberName(k.members, e.member_id)} · Only your family can see it</T>
      {e.data.studio === 'poster' && (!e.data.poster?.family||labs.family) && k.canLog ? <Btn testID="edit-poster" label="Edit poster" onPress={() => nav.push('studioEdit', { mode: 'poster', id: e.id })} /> : null}
      <Row>
        <Btn label={Platform.OS === 'web' ? 'Download' : 'Share or print'} kind="soft" disabled={busy} style={{ flex: 1 }} onPress={share} />
        {phoneBackupSupported ? <Btn label={`Save to ${phoneName}`} kind="soft" disabled={busy} style={{ flex: 1 }} onPress={() => run(async () => { await saveToPhone(ref!); k.say(`Saved to ${phoneName}`); })} /> : null}
      </Row>
      {k.canLog ? <Btn label="Delete" kind="ghost" onPress={() => setDel(true)} /> : null}
      <Confirm visible={del} title="Delete this picture?" body={e.data.month ? `It's also removed from month ${e.data.month} in the gallery.` : 'It’s removed for your whole family.'} yes="Delete" danger onNo={() => setDel(false)} onYes={async () => { setDel(false); await k.deleteEvent(e.id); nav.pop(); }} />
    </Page>
  );
}

export function StudioEditScreen() {
  const labs=useLabs();
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const top = useIsTop();
  const frame = useRef<StudioHandle>(null);
  const dirty = useRef(false);
  const working = useRef(false);
  const [leave, setLeave] = useState(false);
  const mode: 'scene' | 'poster' | 'pose' | 'keepsakes' = nav.params?.mode ?? 'scene';
  const editing = nav.params?.id ? k.events.find((e) => e.id === nav.params.id) : undefined;
  const f = k.family!;

  const familyMode=labs.family&&!!(nav.params?.family||editing?.data?.poster?.family);
  const back = () => {
    if (working.current) return k.say('Still saving…');
    if (dirty.current) setLeave(true);
    else nav.pop();
  };
  // Android's back button also asks before throwing the edit away
  useEffect(() => {
    if (!top) return;
    backGuard.current = () => {
      back();
      return true;
    };
    return () => {
      backGuard.current = null;
    };
  });

  const sign = async (refs: (PhotoRef | null)[]): Promise<(string | null)[]> => {
    const paths = refs.map((r) => r?.path).filter((x): x is string => !!x);
    if (!paths.length || !sb) return refs.map((r) => r?.uri ?? null);
    const { data } = await sb.storage.from('photos').createSignedUrls(paths, 3600);
    const map = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
    return refs.map((r) => (r?.path ? map.get(r.path) ?? null : r?.uri ?? null));
  };

  const init = async () => {
    const months = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, e: portrait(k.events, i + 1) })).filter((x) => x.e).map((x) => ({ m: x.m, ref: photoOf(x.e!.data) }));
    const year=labs.year&&nav.params?.year;
    if(year){
      // Prefer explicitly assigned portraits. Fill gaps with the closest photo to each milestone.
      const used=new Set(months.map(x=>x.m));
      const choices=new Map<number,{distance:number;ref:PhotoRef}>();
      const birth=new Date(f.baby_birth+'T00:00:00');
      for(const e of k.events){
        if(e.type!=='photo'||e.data?.studio||e.data?.month)continue;
        const ref=photoOf(e.data),at=new Date(e.started_at);
        if(!ref||!(at>=birth))continue;
        const m=monthAge(f.baby_birth,at);
        if(m<1||m>12||used.has(m))continue;
        const last=new Date(birth.getFullYear(),birth.getMonth()+m+1,0).getDate();
        const milestone=new Date(birth.getFullYear(),birth.getMonth()+m,Math.min(last,birth.getDate()));
        const distance=at.getTime()-milestone.getTime();
        if(distance<(choices.get(m)?.distance??Infinity))choices.set(m,{distance,ref});
      }
      choices.forEach(({ref},m)=>months.push({m,ref}));
    }
    const state = editing?.data?.poster ?? null;
    const refs: (PhotoRef | null)[] = state ? state.slots.map((s: any) => s.ref) : Array.from({ length: 12 }, (_, i) => months.find((x) => x.m === i + 1)?.ref ?? null);
    frame.current?.send({
      t: 'init', mode, labs, year, familyMode, name: familyMode?'Our family':f.baby_name, month: nav.params?.m ?? thisMonth(f.baby_birth), months:familyMode?[]:months, state,
      urls: mode === 'poster' && (!familyMode||state) ? await sign(refs) : [],
      base: Platform.OS === 'web' ? '/' : 'https://kobbi-five.vercel.app/',
      pad: Platform.OS === 'ios' ? 18 : 0,
      theme: { bg: t.bg, card: t.card, soft: t.soft, text: t.text, sub: t.sub, ink: t.ink, inkText: t.inkText, border: t.border },
    });
  };

  const pick = async (camera: boolean, multi: boolean) => {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return k.say('Camera access is off — choose from your phone instead');
    const r = camera
      ? await ImagePicker.launchCameraAsync({ quality: 0.9 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: multi, selectionLimit: multi ? (familyMode?4:12) : 1 });
    if (r.canceled) return;
    for (let i = 0; i < r.assets.length; i++) {
      const a = r.assets[i];
      const png = /png/i.test(a.mimeType ?? '') || /\.png$/i.test(a.uri);
      const ctx = ImageManipulator.manipulate(a.uri);
      if (Math.max(a.width, a.height) > 1400) ctx.resize(a.width >= a.height ? { width: 1400 } : { height: 1400 });
      const out = await (await ctx.renderAsync()).saveAsync({ base64: true, compress: 0.88, format: png ? SaveFormat.PNG : SaveFormat.JPEG });
      const data = out.base64!.startsWith('data:') ? out.base64! : `data:image/${png ? 'png' : 'jpeg'};base64,${out.base64}`;
      frame.current?.send({ t: 'photo', data, i });
    }
  };

  const save = async (m: any) => {
    working.current = true;
    try {
      const local = toFile(m.image, `kobbi-${mode}-${Date.now()}.jpg`);
      const photo = await savePhoto(local, f.id);
      if (mode === 'poster') {
        const state = m.state;
        for (const u of m.uploads as { i: number; data: string }[]) {
          const png = u.data.startsWith('data:image/png');
          state.slots[u.i].ref = await savePhoto(toFile(u.data, `kobbi-month-${u.i}-${Date.now()}.${png ? 'png' : 'jpg'}`), f.id);
        }
        const data = { photo, studio: 'poster', ratio: m.ratio, poster: state };
        if (editing) {
          if (!await k.updateEvent(editing.id, { data })) throw new Error("Poster changes could not be saved. Please retry.");
        }
        else if (!(await k.addEvent({ type: 'photo', started_at: new Date().toISOString(), note: familyMode?'Family portrait':'First-year poster', data }))) throw new Error("The poster didn't save. Try again.");
        autoBackup(k, photo, 'portrait', 'first-year-poster.jpg', local);
      } else {
        const old = m.month ? portrait(k.events, m.month) : undefined;
        const ev = await k.addEvent({ type: 'photo', started_at: new Date().toISOString(), data: { photo, studio: 'scene', ratio: m.ratio, ...(m.month ? { month: m.month, style: 'Baby Studio' } : {}) } });
        if (!ev) throw new Error("The portrait didn't save. Try again.");
        if (old) await k.deleteEvent(old.id);
        autoBackup(k, photo, 'portrait', m.month ? `month-${String(m.month).padStart(2, '0')}.jpg` : 'studio-portrait.jpg', local);
      }
      dirty.current = false;
      k.say(m.month ? `Saved privately to month ${m.month}` : 'Saved in Baby Studio');
      nav.pop();
    } finally {
      working.current = false;
    }
  };

  const onMessage = async (m: any) => {
    try {
      if (working.current) return;
      if (m.t === 'ready') await init();
      else if (m.t === 'dirty') dirty.current = true;
      else if (m.t === 'pick') await pick(m.camera, m.multi);
      else if (m.t === 'save') await save(m);
      else if(m.t==='gif'&&labs.motion&&m.image?.startsWith('data:image/gif;base64,')){
        await shareImage(toFile(m.image,'kobbi-wallpaper.gif'),'kobbi-wallpaper.gif');
        frame.current?.send({t:'done',text:Platform.OS==='web'?'Downloaded':''});
      }
      else if (m.t === 'share') {
        await shareImage(toFile(m.image, `kobbi-${mode}.jpg`), `kobbi-${mode}.jpg`);
        frame.current?.send({ t: 'done', text: Platform.OS === 'web' ? 'Downloaded' : '' });
      }
    } catch (e) {
      frame.current?.send({ t: 'done' });
      k.fail(e);
    }
  };

  return (
    <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 4 }}>
        <Pressable testID="studio-back" accessibilityRole="button" accessibilityLabel="Back" onPress={back} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 30, color: t.text }}>‹</Text>
        </Pressable>
        <T bold size={18}>{mode === 'keepsakes' ? 'Milestone studio' : mode === 'pose' ? 'Face portraits' : familyMode?'Family portrait':mode === 'poster' ? 'First-year poster' : 'Scene portrait'}</T>
      </View>
      <StudioFrame ref={frame} onMessage={onMessage} color={t.bg} />
      <Confirm visible={leave} title="Leave without saving?" body="Your changes will be lost." yes="Leave" danger onNo={() => setLeave(false)} onYes={() => { setLeave(false); nav.pop(); }} />
    </View>
  );
}
