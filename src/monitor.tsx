import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useKeepAwake } from 'expo-keep-awake';
import { sb, useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Empty, Header, ListRow, Row, T, Toggle, fmtWhen, useTheme, useTick } from './ui';
import { uploadAt } from './photos';
import { autoBackup } from './backup';
import { fmtClock } from './records';

/* Baby monitor using a spare phone as the camera.
 * The camera phone uploads a still every few seconds to the family's private storage; viewers with
 * camera access see the latest still. It is a convenience view, not a safety device. */

export interface Monitor { id: string; family_id: string; name: string; kind: string; last_seen: string | null; privacy: boolean; settings: any }
const framePath = (m: Monitor) => `${m.family_id}/monitor/${m.id}.jpg`;
const STALE = 45_000;

export function useMonitors() {
  const k = useKobbi();
  const [list, setList] = useState<Monitor[] | null>(null);
  const load = async () => {
    if (!sb || !k.family) return setList([]);
    const r = await sb.from('monitors').select('*').eq('family_id', k.family.id).order('created_at');
    if (r.error) { k.fail(r.error); setList([]); return; }
    setList((r.data ?? []) as Monitor[]);
  };
  const familyId = k.family?.id;
  const refresh = React.useEffectEvent(load);
  useEffect(() => {
    void Promise.resolve().then(() => refresh());
    if (!sb || !familyId) return;
    const ch = sb.channel('mon-' + familyId + '-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'monitors', filter: `family_id=eq.${familyId}` }, () => refresh())
      .subscribe();
    return () => {
      sb!.removeChannel(ch);
    };
  }, [familyId]);
  return { list, reload: load };
}

function useFrame(m: Monitor | undefined, every = 5000) {
  const path = m && !m.privacy ? framePath(m) : null;
  const [frame, setFrame] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path || !sb) return;
    let alive = true;
    const get = async () => {
      const r = await sb!.storage.from('photos').createSignedUrl(path, 60);
      if (alive) setFrame(r.data?.signedUrl ? {path, url: r.data.signedUrl} : null);
    };
    get();
    const t = setInterval(get, every);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [path, every, m?.last_seen]);
  return frame?.path === path ? frame.url : null;
}

export function MonitorPanel() {
  const tick = useTick(5000);
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const { list } = useMonitors();
  const m = list?.[0];
  const url = useFrame(k.isAdmin || k.me?.camera ? m : undefined);
  const [full, setFull] = useState(false);
  const allowed = k.isAdmin || k.me?.camera;
  if (!allowed) return <Card><T bold>No camera access</T><T sub>A family admin manages who can see the live view.</T></Card>;
  if (list === null) return <T sub>Loading…</T>;
  if (!m)
    return (
      <>
        <Card style={{ height: 180, alignItems: 'center', justifyContent: 'center', backgroundColor: t.soft }}>
          <T bold>Camera preview / Offline</T>
          <T sub>No camera linked</T>
        </Card>
        <T sub size={13}>Camera linking is optional. Without one, keep using the manual sleep controls.</T>
        <Btn label="Connect a camera" onPress={() => nav.push('monitorConnect')} />
      </>
    );
  const last = m.last_seen ? new Date(m.last_seen).getTime() : 0;
  const live = tick >= last - 5000 && tick - last < STALE && !m.privacy;
  const preview = (big?: boolean) => (
    <View style={{ height: big ? '100%' : 220, borderRadius: big ? 0 : 20, overflow: 'hidden', backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }}>
      {m.privacy ? <Text style={{ color: '#ddd', fontWeight: '700' }}>Paused for privacy</Text> : live && url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : <Text style={{ color: '#ddd', fontWeight: '700' }}>No connection</Text>}
      {live && url ? <Text style={{ position: 'absolute', left: 10, top: 8, color: '#fff', fontSize: 12, fontWeight: '700' }}>● Live view / {m.name}</Text> : null}
    </View>
  );
  return (
    <>
      <Pressable onPress={() => live && setFull(true)}>{preview()}</Pressable>
      <T sub>{m.privacy ? 'Streaming paused' : live ? `Camera connected · updated ${fmtClock(m.last_seen!)}` : `No connection · Last connected ${m.last_seen ? fmtWhen(m.last_seen) : 'never'}`}</T>
      <Row>
        <Btn small label="Full screen" kind="soft" style={{ flex: 1 }} disabled={!live} onPress={() => setFull(true)} />
        <Btn small label={m.privacy ? 'Resume' : 'Privacy'} kind="soft" style={{ flex: 1 }} disabled={!k.canLog} onPress={async () => { const r = await sb!.from('monitors').update({ privacy: !m.privacy, last_seen: null }).eq('id', m.id).select('id').single(); if (r.error) k.fail(r.error); }} />
        <Btn small label="Save moment" kind="soft" style={{ flex: 1 }} disabled={!live || !url || !k.canLog} onPress={async () => {
          const dest = `${m.family_id}/moment-${Date.now()}.jpg`;
          const r = await sb!.storage.from('photos').copy(framePath(m), dest);
          if (r.error) return k.fail(r.error);
          const saved = await k.addEvent({ type: 'photo', started_at: new Date().toISOString(), note: 'Monitor moment', data: { photo: { path: dest }, monitor: true } });
          if (!saved) return;
          k.say('Saved to the family gallery');
          autoBackup(k, { path: dest }, 'monitor', `monitor-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.jpg`);
        }} />
      </Row>
      {!live && !m.privacy ? <Btn label="Reconnect" onPress={() => nav.push('monitorConnect')} /> : null}
      <ListRow title="Detection settings" sub="What this camera can and can't detect" onPress={() => nav.push('detection', { id: m.id })} />
      <ListRow title="Access" sub="Who can see the live view" onPress={() => nav.push('family')} />
      <ListRow title="Connect another camera" onPress={() => nav.push('monitorConnect')} />
      <T sub size={12}>A still image refreshes every few seconds. It is not a medical device or a guarantee of safety — always follow safe-sleep guidance.</T>
      <Modal visible={full} animationType="fade" onRequestClose={() => setFull(false)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {preview(true)}
          <Pressable onPress={() => setFull(false)} style={{ position: 'absolute', right: 16, top: 44, padding: 10, backgroundColor: '#0008', borderRadius: 20 }}><Text style={{ color: '#fff', fontWeight: '700' }}>Close</Text></Pressable>
        </View>
      </Modal>
    </>
  );
}

export function MonitorConnectScreen() {
  const k = useKobbi();
  const nav = useNav();
  const { list } = useMonitors();
  const [busy, setBusy] = useState(false);
  return (
    <Page>
      <Header title="Connect a camera" onBack={nav.pop} />
      <ListRow title="Smart monitor" sub="Link a supported provider · not available yet" />
      <ListRow title="Wi-Fi camera" sub="Compatible RTSP or ONVIF device · needs the App Store / Play version" />
      <Card>
        <T bold>Spare phone</T>
        <T sub>Prop an old phone near the cot, sign in to Kobbi on it with a family account that has camera access, and choose “Use this phone as the camera”. Keep it plugged in.</T>
        <Btn testID="use-as-camera" label={busy ? 'Starting…' : 'Use this phone as the camera'} disabled={busy || !k.canLog || !sb || list === null || !(k.isAdmin || k.me?.camera)} onPress={async () => {
          setBusy(true);
          let m = list?.[0];
          if (!m) {
            const r = await sb!.from('monitors').insert({ family_id: k.family!.id, name: 'Nursery', kind: 'phone' }).select('*').single();
            if (r.error) {
              setBusy(false);
              return k.fail(r.error);
            }
            m = r.data as Monitor;
          }
          setBusy(false);
          nav.replace('monitorCamera', { id: m.id });
        }} />
        <Btn label="Watch from this phone" kind="ghost" onPress={() => nav.replace('sleep', { tab: 'monitor' })} />
      </Card>
      <ListRow title="Review camera permissions" sub="Only admins and members with camera access can watch" onPress={() => nav.push('family')} />
      {!sb ? <T sub>Camera sharing requires a connected family account.</T> : !k.canLog || !(k.isAdmin || k.me?.camera) ? <T sub>Camera setup requires logging and camera access.</T> : null}
    </Page>
  );
}

/** This phone acts as the camera. */
export function MonitorCameraScreen() {
  useKeepAwake();
  const k = useKobbi();
  const nav = useNav();
  const [perm, ask] = useCameraPermissions();
  const cam = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { list } = useMonitors();
  const m = list?.find((x) => x.id === nav.params?.id);
  const busy = useRef(false);
  const allowed = !!sb && k.canLog && !!(k.isAdmin || k.me?.camera);
  const path = m && !m.privacy ? framePath(m) : null;
  const id = m?.id;
  useEffect(() => {
    if (!ready || !id || !allowed || !path) return;
    let active = true;
    const tick = async () => {
      if (!active || busy.current) return;
      busy.current = true;
      try {
        const p = await cam.current?.takePictureAsync({ quality: 0.3, shutterSound: false, skipProcessing: false });
        if (active && p?.uri) {
          await uploadAt(path, p.uri);
          if (!active) return;
          const result = await sb!.from('monitors').update({ last_seen: new Date().toISOString() }).eq('id', id).eq('privacy', false).select('id').single();
          if (!active) return;
          if (result.error) throw result.error;
          setSent(new Date().toISOString());
          setErr(null);
        }
      } catch (e: any) {
        setErr(String(e?.message ?? e));
      } finally {
        busy.current = false;
      }
    };
    tick();
    const t = setInterval(tick, 5000);
    return () => { active = false; clearInterval(t); };
  }, [allowed, ready, id, path]);
  if (!allowed || !m) return <Page><Header title="Camera" onBack={nav.pop} /><T>{allowed && list === null ? 'Connecting…' : 'Camera access unavailable.'}</T></Page>;
  if (!perm) return null;
  if (!perm.granted)
    return (
      <Page>
        <Header title="Camera" onBack={nav.pop} />
        <T>Kobbi needs the camera to share a still image of the cot with your family. Images stay in your family’s private storage.</T>
        <Btn label="Allow camera" onPress={ask} />
      </Page>
    );
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView ref={cam} style={{ flex: 1 }} facing="back" animateShutter={false} onCameraReady={() => setReady(true)} />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, backgroundColor: '#000c', gap: 6 }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{m?.privacy ? 'Paused for privacy' : 'Camera on · sharing with your family'}</Text>
        <Text style={{ color: '#ccc' }}>{err ? `Upload problem: ${err}` : sent ? `Last image sent ${fmtClock(sent)}` : 'Starting…'}</Text>
        <Text style={{ color: '#aaa', fontSize: 12 }}>Keep this screen open and the phone plugged in.</Text>
        <Pressable onPress={nav.pop} style={{ alignSelf: 'flex-start', marginTop: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, backgroundColor: '#fff' }}><Text style={{ fontWeight: '800' }}>Stop camera</Text></Pressable>
      </View>
    </View>
  );
}

export function DetectionScreen() {
  const k = useKobbi();
  const nav = useNav();
  const { list } = useMonitors();
  const m = list?.find((x) => x.id === nav.params?.id);
  const [draft, setOffline] = useState<boolean | null>(null);
  const offline = draft ?? m?.settings?.offlineAlert ?? true;
  return (
    <Page>
      <Header title="Detection settings" onBack={nav.pop} />
      <ListRow title="Connected device" sub={m ? `${m.name} · spare phone` : 'None'} />
      <T bold>Supported on this device</T>
      <Toggle title="Camera offline" sub="Shown in Notifications · Monitor when the feed stops" value={offline} onChange={setOffline} />
      <T bold>Not available on a spare phone</T>
      <Toggle title="Movement and restlessness" sub="Unavailable on this device" value={false} onChange={() => {}} disabled />
      <Toggle title="Crying" sub="Unavailable on this device" value={false} onChange={() => {}} disabled />
      <Toggle title="Baby not detected" sub="Unavailable on this device" value={false} onChange={() => {}} disabled />
      <Toggle title="Possible face covering" sub="Unavailable on this device" value={false} onChange={() => {}} disabled />
      <Toggle title="No movement" sub="Unavailable on this device" value={false} onChange={() => {}} disabled />
      <T sub size={12}>No movement, out of view and an offline feed are different states. These preferences are not a medical assessment or a guarantee of safety.</T>
      <Btn label="Save preferences" disabled={!m || !k.canLog} onPress={async () => {
        const result = await sb!.from('monitors').update({ settings: { ...(m!.settings ?? {}), offlineAlert: offline } }).eq('id', m!.id).select('id').single();
        if (result.error) return k.fail(result.error);
        k.say('Preferences saved');
        nav.pop();
      }} />
      {!m ? <Empty text="Connect a camera first." /> : null}
    </Page>
  );
}
