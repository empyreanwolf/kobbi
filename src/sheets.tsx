import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useKobbi } from './store';
import { Btn, Chip, MlPicker, Row, T, useTheme, useTick, WhenPicker } from './ui';
import { fmtDur, fmtTime } from './reminders';
import { cancelNudge, nudgeIn } from './notify';
import { ThawedBanner } from './stash';

export type SheetKind = 'nursing' | 'bottle' | 'pump' | 'supplement' | null;

const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: '#0008' }} onPress={onClose} />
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

function NursingSheet({ onClose }: { onClose: () => void }) {
  useTick(1000);
  const { addEvent } = useKobbi();
  const [side, setSide] = useState<'L' | 'R' | null>(null);
  const [acc, setAcc] = useState({ L: 0, R: 0 });
  const [since, setSince] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [nudge, setNudge] = useState<string | null>(null);
  const [weighed, setWeighed] = useState(false);
  const [wml, setWml] = useState(60);
  const nudgeRef = useRef<string | null>(null);
  nudgeRef.current = nudge;
  useEffect(() => () => void cancelNudge(nudgeRef.current), []);

  const live = (k: 'L' | 'R') => acc[k] + (side === k && since ? Date.now() - since : 0);
  const tap = async (k: 'L' | 'R') => {
    const now = Date.now();
    const next = { ...acc };
    if (side && since) next[side] += now - since;
    setAcc(next);
    await cancelNudge(nudge);
    if (side === k) {
      setSide(null); // pause
      setSince(null);
      return;
    }
    if (!startedAt) setStartedAt(new Date(now).toISOString());
    setSide(k);
    setSince(now);
    setNudge(await nudgeIn(10 * 60, 'Time to switch sides? 🔄', `You've been on the ${k === 'L' ? 'left' : 'right'} side for 10 min.`));
  };
  const save = async () => {
    const L = live('L'), R = live('R');
    await cancelNudge(nudge);
    await addEvent({
      type: 'feed', subtype: 'nursing',
      side: L && R ? 'LR' : L ? 'L' : 'R',
      started_at: startedAt ?? new Date().toISOString(),
      ended_at: new Date().toISOString(),
      note: `L ${fmtDur(L)} · R ${fmtDur(R)}`,
      ml: weighed ? wml : null,
    });
    onClose();
  };
  const t = useTheme();
  return (
    <Sheet title="Nursing" onClose={onClose}>
      <Row style={{ justifyContent: 'center', gap: 16 }}>
        {(['L', 'R'] as const).map((k) => (
          <Pressable key={k} onPress={() => tap(k)} style={{ width: 140, height: 140, borderRadius: 70, alignItems: 'center', justifyContent: 'center', backgroundColor: side === k ? t.accent : t.card, borderWidth: 2, borderColor: t.accent }}>
            <T size={22} bold style={{ color: side === k ? t.accentText : t.text }}>{k === 'L' ? 'Left' : 'Right'}</T>
            <T size={18} style={{ color: side === k ? t.accentText : t.sub }}>{fmtDur(live(k))}</T>
            <T size={12} style={{ color: side === k ? t.accentText : t.sub }}>{side === k ? 'tap to pause' : 'tap to start'}</T>
          </Pressable>
        ))}
      </Row>
      <T sub center>Switch-side nudge after 10 min on one side.</T>
      <Row style={{ justifyContent: 'center' }}><Chip label="Weighed feed (add ml)" on={weighed} onPress={() => setWeighed(!weighed)} /></Row>
      {weighed && <MlPicker value={wml} onChange={setWml} />}
      <Btn big label="Save feed" disabled={!startedAt} onPress={save} />
    </Sheet>
  );
}

function BottleSheet({ onClose }: { onClose: () => void }) {
  const { addEvent, settings } = useKobbi();
  const [kind, setKind] = useState<'formula' | 'ebm' | 'combo'>('formula');
  const [ml, setMl] = useState(60);
  const [when, setWhen] = useState(0);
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
      <Btn big label={`Save ${ml} ml`} disabled={!ml} onPress={async () => { await addEvent({ type: 'feed', subtype: kind, ml, started_at: ago(when) }); onClose(); }} />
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
      <Btn big label={`Save ${ml} ml`} disabled={!ml} onPress={async () => { await addEvent({ type: 'pump', ml, side: split ? 'LR' : null, note: split ? `L ${L} · R ${R} ml` : null, started_at: ago(when) }); onClose(); }} />
    </Sheet>
  );
}

export const SUPPLEMENTS = [
  { k: 'Vitamin D drops', who: 'Baby', icon: '☀️' },
  { k: 'Probiotic', who: 'Baby', icon: '🦠' },
  { k: 'Baby meds', who: 'Baby', icon: '💊' },
  { k: 'Postnatal multi', who: 'Parent', icon: '🌿' },
  { k: 'Iron', who: 'Parent', icon: '🩸' },
  { k: 'Lecithin', who: 'Parent', icon: '🌻' },
  { k: 'Water', who: 'Parent', icon: '💧' },
];

function SupplementSheet({ onClose }: { onClose: () => void }) {
  const { addEvent, events, members } = useKobbi();
  const today = new Date().toDateString();
  const taken = (k: string) => events.find((e) => e.type === 'supplement' && e.subtype === k && new Date(e.started_at).toDateString() === today);
  return (
    <Sheet title="Supplements & drops" onClose={onClose}>
      <T sub>Synced for everyone — a ✓ means someone already gave it today.</T>
      {SUPPLEMENTS.map((x) => {
        const d = taken(x.k);
        const by = d && members.find((m) => m.id === d.member_id)?.label;
        return (
          <Row key={x.k} style={{ justifyContent: 'space-between' }}>
            <T size={16}>{x.icon} {x.k} <T sub size={12}>· {x.who}</T></T>
            {d && x.k !== 'Water' ? (
              <T sub>✓ {by ?? ''} {fmtTime(d.started_at)}</T>
            ) : (
              <Btn label={x.k === 'Water' ? '+1 glass' : 'Given'} onPress={() => addEvent({ type: 'supplement', subtype: x.k, started_at: new Date().toISOString() })} style={{ minHeight: 40, paddingVertical: 8 }} />
            )}
          </Row>
        );
      })}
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
