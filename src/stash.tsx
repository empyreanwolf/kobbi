import React, { useState } from 'react';
import { View } from 'react-native';
import { useKobbi } from './store';
import { Btn, Card, Chip, MlPicker, Row, T, useTick } from './ui';
import { fmtDur } from './reminders';
import { STORAGE_SHEET } from './wellbeing';
import { Ev } from './types';

const H = 3600_000, D = 24 * H;
export type StashItem = Ev & { data: { loc: 'fridge' | 'freezer'; bags: number; thawedAt?: string; usedAt?: string; label?: string } };

export const activeStash = (evs: Ev[]) => evs.filter((e) => e.type === 'stash' && !e.data?.usedAt) as StashItem[];
export const thawed = (evs: Ev[]) => activeStash(evs).filter((e) => e.data.thawedAt && Date.now() - new Date(e.data.thawedAt).getTime() < D);

/** When it must be used by, and a friendly status. */
export function expiry(e: StashItem) {
  const made = new Date(e.started_at).getTime();
  if (e.data.thawedAt) return { at: new Date(e.data.thawedAt).getTime() + D, kind: 'thawed' };
  if (e.data.loc === 'fridge') return { at: made + 4 * D, kind: 'fresh' };
  return { at: made + 182 * D, kind: 'frozen' }; // best within ~6 months
}

export function StashCard() {
  useTick(60_000);
  const { events, addEvent, updateEvent, canLog } = useKobbi();
  const [adding, setAdding] = useState(false);
  const [loc, setLoc] = useState<'fridge' | 'freezer'>('freezer');
  const [ml, setMl] = useState(120);
  const [bags, setBags] = useState(1);
  const [sheet, setSheet] = useState(false);
  const items = activeStash(events);
  const total = (l: string) => items.filter((e) => e.data.loc === l).reduce((a, e) => a + (e.ml ?? 0), 0);
  const sorted = [...items].sort((a, b) => expiry(a).at - expiry(b).at);
  return (
    <Card>
      <T sub size={12} bold>STASH PANTRY (PRIVATE · OPT-IN)</T>
      <Row style={{ justifyContent: 'space-around' }}>
        <View style={{ alignItems: 'center' }}><T sub size={12}>🧊 Freezer</T><T bold>{total('freezer')} ml</T></View>
        <View style={{ alignItems: 'center' }}><T sub size={12}>🥛 Fridge</T><T bold>{total('fridge')} ml</T></View>
      </Row>
      {sorted.map((e) => {
        const x = expiry(e);
        const left = x.at - Date.now();
        return (
          <Card key={e.id} style={{ padding: 12, gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T bold>{e.data.loc === 'freezer' ? '🧱 Milk brick' : x.kind === 'thawed' ? '💧 Thawed' : '🥛 Fresh'} · {e.ml} ml{e.data.bags > 1 ? ` · ${e.data.bags} bags` : ''}</T>
              <T sub size={12}>{new Date(e.started_at).toLocaleDateString()}</T>
            </Row>
            <T sub size={12}>{left > 0 ? `${x.kind === 'frozen' ? 'Best within' : 'Use within'} ${left > 2 * D ? `${Math.round(left / D)} days` : fmtDur(left)}` : '⚠️ Past recommended time'}</T>
            {canLog && (
              <Row>
                {e.data.loc === 'freezer' && <Btn label="Move to fridge (thaw)" style={{ flex: 1, minHeight: 40 }} onPress={() => updateEvent(e.id, { data: { ...e.data, loc: 'fridge', thawedAt: new Date().toISOString() } })} />}
                <Btn kind="ghost" label="Used" style={{ flex: 1, minHeight: 40 }} onPress={() => updateEvent(e.id, { data: { ...e.data, usedAt: new Date().toISOString() } })} />
              </Row>
            )}
          </Card>
        );
      })}
      {canLog && (adding ? (
        <View style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'center' }}>
            <Chip label="🧊 Freezer" on={loc === 'freezer'} onPress={() => setLoc('freezer')} />
            <Chip label="🥛 Fridge" on={loc === 'fridge'} onPress={() => setLoc('fridge')} />
          </Row>
          <MlPicker value={ml} onChange={setMl} presets={[60, 90, 120, 150, 180]} />
          <Row style={{ justifyContent: 'center' }}>
            {[1, 2, 3, 4, 5].map((b) => <Chip key={b} label={`${b} bag${b > 1 ? 's' : ''}`} on={bags === b} onPress={() => setBags(b)} />)}
          </Row>
          <Btn label={`Add ${loc === 'freezer' && bags > 1 ? 'milk brick' : 'bag'} (${ml} ml)`} onPress={async () => {
            await addEvent({ type: 'stash', ml, started_at: new Date().toISOString(), data: { loc, bags } });
            setAdding(false);
          }} />
        </View>
      ) : <Btn kind="ghost" label="+ Add to stash" onPress={() => setAdding(true)} />)}
      <Btn kind="ghost" label={sheet ? 'Hide storage cheat sheet' : '📋 Storage cheat sheet'} onPress={() => setSheet(!sheet)} />
      {sheet && (
        <View style={{ gap: 6 }}>
          {STORAGE_SHEET.map(([a, b]) => (
            <Row key={a} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><T size={13} style={{ flex: 1 }}>{a}</T><T bold size={13} style={{ flex: 1, textAlign: 'right' }}>{b}</T></Row>
          ))}
          <T sub size={11}>Based on US CDC guidance for healthy full-term babies. Ask your care team if your baby was premature or is unwell.</T>
        </View>
      )}
    </Card>
  );
}

export function ThawedBanner() {
  const { events } = useKobbi();
  const th = thawed(events);
  if (!th.length) return null;
  const first = th.sort((a, b) => new Date(a.data.thawedAt!).getTime() - new Date(b.data.thawedAt!).getTime())[0];
  const left = new Date(first.data.thawedAt!).getTime() + D - Date.now();
  return (
    <Card style={{ borderWidth: 2 }}>
      <T bold>🧊➡️💧 Use thawed bag first!</T>
      <T sub size={12}>{first.ml} ml thawed · use within {fmtDur(left)}</T>
    </Card>
  );
}
