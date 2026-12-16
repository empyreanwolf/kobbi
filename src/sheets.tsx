import React, { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useKobbi } from './store';
import { Btn, Chip, MlPicker, Row, T, useTheme, useTick, WhenPicker } from './ui';
import { fmtDur, fmtTime } from './reminders';
import { cancelNudge, nudgeIn } from './notify';
import { ThawedBanner } from './stash';
import { BubblesCard } from './bubbles';

export type SheetKind = 'nursing' | 'bottle' | 'pump' | 'supplement' | null;

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} accessibilityLabel="Close" />
      <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 36, gap: 16, maxHeight: '88%' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T size={20} bold>{title}</T>
          <Btn label="✕" kind="ghost" onPress={onClose} style={{ minHeight: 40, paddingVertical: 6 }} />
        </Row>
        <ScrollView contentContainerStyle={{ gap: 16 }}>{children}</ScrollView>
      </View>
    </Modal>
  );
}

const NURSE_KEY = 'kobbi:nursing:v1';
type NurseState = { side: 'L' | 'R' | null; acc: { L: number; R: number }; since: number | null; startedAt: string | null; nudge: string | null };
const emptyNurse: NurseState = { side: null, acc: { L: 0, R: 0 }, since: null, startedAt: null, nudge: null };

/** Is a nursing timer running (so the Nursery can show "Nursing…" and reopen it)? */
export async function nursingInProgress() {
  const raw = await AsyncStorage.getItem(NURSE_KEY);
  return raw ? (JSON.parse(raw) as NurseState).startedAt !== null : false;
}

function NursingSheet({ onClose }: { onClose: () => void }) {
  useTick(1000);
  const { addEvent } = useKobbi();
  const [st, setSt] = useState<NurseState>(emptyNurse);
  const [loaded, setLoaded] = useState(false);
  const [weighed, setWeighed] = useState(false);
  const [wml, setWml] = useState(60);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const t = useTheme();

  // the session lives in storage, so closing the sheet or the app never loses a running timer
  useEffect(() => {
    AsyncStorage.getItem(NURSE_KEY).then((raw) => {
      if (raw) setSt(JSON.parse(raw));
      setLoaded(true);
    });
  }, []);
  const update = (n: NurseState) => {
    setSt(n);
    AsyncStorage.setItem(NURSE_KEY, JSON.stringify(n));
  };

  const live = (k: 'L' | 'R') => st.acc[k] + (st.side === k && st.since ? Date.now() - st.since : 0);
  const tap = async (k: 'L' | 'R') => {
    const now = Date.now();
    const acc = { ...st.acc };
    if (st.side && st.since) acc[st.side] += now - st.since;
    await cancelNudge(st.nudge);
    if (st.side === k) return update({ ...st, acc, side: null, since: null, nudge: null }); // pause
    const nudge = await nudgeIn(10 * 60, 'Time to switch sides? 🔄', `You've been on the ${k === 'L' ? 'left' : 'right'} side for 10 min.`);
    update({ side: k, acc, since: now, startedAt: st.startedAt ?? new Date(now).toISOString(), nudge });
  };
  const finish = async () => {
    await cancelNudge(st.nudge);
    await AsyncStorage.removeItem(NURSE_KEY);
  };
  const save = async () => {
    if (saving) return;
    setSaving(true);
    const L = live('L'), R = live('R');
    await finish();
    await addEvent({
      type: 'feed', subtype: 'nursing',
      side: L && R ? 'LR' : L ? 'L' : 'R',
      started_at: st.startedAt ?? new Date().toISOString(),
      ended_at: new Date().toISOString(),
      note: `L ${fmtDur(L)} · R ${fmtDur(R)}`,
      ml: weighed ? wml : null,
    });
    onClose();
  };
  const running = !!st.startedAt;
  return (
    <Sheet title="Nursing" onClose={onClose}>
      {!loaded ? null : (
        <>
          {running && <T sub center size={12}>Timer keeps running if you close this — tap Nursing again to come back.</T>}
          <Row style={{ justifyContent: 'center', gap: 16 }}>
            {(['L', 'R'] as const).map((k) => (
              <Pressable key={k} onPress={() => tap(k)} accessibilityRole="button" accessibilityLabel={`${k === 'L' ? 'Left' : 'Right'} side, ${fmtDur(live(k))}`}
                style={{ width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center', backgroundColor: st.side === k ? t.accent : t.card, borderWidth: 2, borderColor: t.accent }}>
                <T size={22} bold style={{ color: st.side === k ? t.accentText : t.text }}>{k === 'L' ? 'Left' : 'Right'}</T>
                <T size={18} style={{ color: st.side === k ? t.accentText : t.sub }}>{fmtDur(live(k))}</T>
                <T size={12} style={{ color: st.side === k ? t.accentText : t.sub }}>{st.side === k ? 'tap to pause' : 'tap to start'}</T>
              </Pressable>
            ))}
          </Row>
          <T sub center>Switch-side nudge after 10 min on one side.</T>
          <Row style={{ justifyContent: 'center' }}><Chip label="Weighed feed (add ml)" on={weighed} onPress={() => setWeighed(!weighed)} /></Row>
          {weighed && <MlPicker value={wml} onChange={setWml} />}
          <Btn big label={saving ? 'Saving…' : 'Save feed'} disabled={!running || saving} onPress={save} />
          {running && (confirmDiscard ? (
            <Row>
              <Btn kind="danger" label="Yes, discard this feed" style={{ flex: 1 }} onPress={async () => { await finish(); setSt(emptyNurse); setConfirmDiscard(false); onClose(); }} />
              <Btn kind="ghost" label="Keep timing" style={{ flex: 1 }} onPress={() => setConfirmDiscard(false)} />
            </Row>
          ) : <Btn kind="ghost" label="Discard" onPress={() => setConfirmDiscard(true)} />)}
        </>
      )}
    </Sheet>
  );
}

function BottleSheet({ onClose }: { onClose: () => void }) {
  const { addEvent, settings } = useKobbi();
  const [kind, setKind] = useState<'formula' | 'ebm' | 'combo'>('formula');
  const [ml, setMl] = useState(60);
  const [when, setWhen] = useState(0);
  const [saving, setSaving] = useState(false);
  return (
    <Sheet title="Bottle" onClose={onClose}>
      {settings.stashOn && <ThawedBanner />}
      <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        <Chip label="Formula" on={kind === 'formula'} onPress={() => setKind('formula')} />
        <Chip label="Breast milk" on={kind === 'ebm'} onPress={() => setKind('ebm')} />
        <Chip label="Combo" on={kind === 'combo'} onPress={() => setKind('combo')} />
      </Row>
      <MlPicker value={ml} onChange={setMl} />
      <WhenPicker value={when} onChange={setWhen} />
      <Btn big label={`Save ${ml} ml`} disabled={!ml || saving} onPress={async () => { setSaving(true); await addEvent({ type: 'feed', subtype: kind, ml, started_at: ago(when) }); onClose(); }} />
    </Sheet>
  );
}

function PumpSheet({ onClose }: { onClose: () => void }) {
  const { addEvent } = useKobbi();
  const [split, setSplit] = useState(false);
  const [L, setL] = useState(60);
  const [R, setR] = useState(60);
  const [total, setTotal] = useState(120);
  const [when, setWhen] = useState(0);
  const ml = split ? L + R : total;
  const [saving, setSaving] = useState(false);
  return (
    <Sheet title="Pumping" onClose={onClose}>
      <Row style={{ justifyContent: 'center' }}>
        <Chip label="Total" on={!split} onPress={() => setSplit(false)} />
        <Chip label="Left / Right" on={split} onPress={() => setSplit(true)} />
      </Row>
      {split ? (
        <>
          <T sub center>Left</T>
          <MlPicker value={L} onChange={setL} presets={[30, 60, 90]} />
          <T sub center>Right</T>
          <MlPicker value={R} onChange={setR} presets={[30, 60, 90]} />
        </>
      ) : (
        <MlPicker value={total} onChange={setTotal} presets={[60, 120, 180, 240]} />
      )}
      <WhenPicker value={when} onChange={setWhen} />
      <Btn big label={`Save ${ml} ml`} disabled={!ml || saving} onPress={async () => { setSaving(true); await addEvent({ type: 'pump', ml, side: split ? 'LR' : null, note: split ? `L ${L} · R ${R} ml` : null, started_at: ago(when) }); onClose(); }} />
    </Sheet>
  );
}

function SupplementSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Drops, vitamins & drinks" onClose={onClose}>
      <BubblesCard />
    </Sheet>
  );
}

export function Sheets({ kind, onClose }: { kind: SheetKind; onClose: () => void }) {
  if (kind === 'nursing') return <NursingSheet onClose={onClose} />;
  if (kind === 'bottle') return <BottleSheet onClose={onClose} />;
  if (kind === 'pump') return <PumpSheet onClose={onClose} />;
  if (kind === 'supplement') return <SupplementSheet onClose={onClose} />;
  return null;
}
