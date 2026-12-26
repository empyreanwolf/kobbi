import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useKobbi, uuid } from './store';
import { useNav, Page } from './nav';
import {
  BottlePicker, Btn, Card, Chip, Confirm, DateTimeSheet, Empty, Field, Header, Keypad, Link, ListRow, MlInput, Row, Seg, Sheet, T,
  WhenLine, fmtDate, fmtWhen, useTheme, useTick,
} from './ui';
import { Batch, activeBatches, fmtClock, fmtMin, fmtSec, freshness, isToday, memberName, remaining } from './records';
import { ageDays } from './reminders';
import { cancelNudge, nudgeIn } from './notify';
import { usePersonal } from './personal';
import { Ev } from './types';

/* =====================================================================
 * Bottle feeding
 * ===================================================================== */
type Milk = 'ebm' | 'formula' | 'combo';
/** After a feed at night: one tap to start the sleep timer (Master §3 post-feed timer). */
function AskSleep() {
  const k = useKobbi();
  const [done, setDone] = useState(false);
  const h = new Date().getHours();
  const running = k.events.find((e) => e.type === 'sleep' && !e.ended_at);
  if (!(h >= 19 || h < 7) || running || !k.canLog) return done ? <T center>🌙 Sleep timer started</T> : null;
  return (
    <Card>
      <T bold>Did {k.family?.baby_name} fall asleep?</T>
      <Btn testID="ask-sleep" small label="Yes — start sleep timer" onPress={async () => { await k.addEvent({ type: 'sleep', started_at: new Date().toISOString(), data: { kind: 'night' } }); setDone(true); }} />
    </Card>
  );
}

export function BottleScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const edit: Ev | undefined = nav.params?.edit;
  const lastOf = (st: string) => k.events.find((e) => e.type === 'feed' && e.subtype === st)?.ml;
  const age = k.family ? ageDays(k.family.baby_birth) : 30;
  const guess = age < 7 ? 45 : age < 30 ? 80 : age < 90 ? 120 : 150;
  const [milk, setMilk] = useState<Milk>((edit?.subtype as Milk) ?? (k.events.find((e) => e.type === 'feed' && e.subtype !== 'nursing')?.subtype as Milk) ?? 'ebm');
  const [split, setSplit] = useState<'separate' | 'total'>(edit?.data?.split ?? 'separate');
  const [input, setInput] = useState<'scroll' | 'manual'>('scroll');
  const [one, setOne] = useState(edit?.ml ?? lastOf(milk) ?? guess);
  const [bm, setBm] = useState(edit?.data?.breast_ml ?? 60);
  const [fm, setFm] = useState(edit?.data?.formula_ml ?? 60);
  const [when, setWhen] = useState(edit ? new Date(edit.started_at) : new Date());
  const [step, setStep] = useState<'amount' | 'review' | 'saved'>('amount');
  const [note, setNote] = useState(edit?.note ?? '');
  const [batchId, setBatchId] = useState<string | null>(edit?.data?.batch ?? null);
  const [pickBatch, setPickBatch] = useState(false);
  const [time, setTime] = useState(false);
  const [busy, setBusy] = useState(false);
  const separate = milk === 'combo' && split === 'separate';
  const total = separate ? bm + fm : one;
  const batches = activeBatches(k.events).filter((b) => (b.data.state ?? '') !== 'thawing');
  const batch = batches.find((b) => b.id === batchId) as Batch | undefined;
  const Picker = input === 'scroll' ? BottlePicker : MlInput;
  const thawed = !edit && milk !== 'formula' ? batches.find((b) => b.data.state === 'thawed' && !freshness(b).expired && remaining(b) > 0) : undefined;

  const save = async () => {
    setBusy(true);
    const data: any = { split: milk === 'combo' ? split : undefined };
    if (separate) Object.assign(data, { breast_ml: bm, formula_ml: fm });
    if (batch) data.batch = batch.id;
    const fields = { subtype: milk, ml: total, started_at: when.toISOString(), note: note.trim() || null, data };
    let id = edit?.id;
    if (edit) { if (!await k.updateEvent(edit.id, fields)) { setBusy(false); return; } }
    else id = (await k.addEvent({ type: 'feed', ...fields }))?.id;
    // stored milk is reduced once, by the breast-milk part of this feed
    if (batch && id && !(batch.data.used ?? []).some((u) => u.feedId === id)) {
      const use = Math.min(remaining(batch), milk === 'formula' ? 0 : separate ? bm : total);
      if (use > 0)
        await k.updateEvent(batch.id, { data: { ...batch.data, used: [...(batch.data.used ?? []), { ml: use, at: when.toISOString(), by: k.meId, feedId: id }], history: [...(batch.data.history ?? []), { at: new Date().toISOString(), what: `Used ${use} mL for a feed`, by: k.meId }] } });
    }
    setBusy(false);
    if (id) setStep('saved');
  };

  if (step === 'saved')
    return (
      <Page>
        <Header title="Feeding Saved" onBack={() => nav.pop()} />
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Text style={{ fontSize: 44 }}>✅</Text>
          <T bold size={20}>Saved successfully</T>
          <T bold size={28}>{total} mL consumed</T>
          <T sub>{fmtDate(when)} · {fmtClock(when.toISOString())}</T>
        </Card>
        <AskSleep />
        <Btn testID="back-home" label="Back to Home" onPress={() => nav.reset('home')} />
        <Btn label="View Care Log" kind="ghost" onPress={() => nav.reset('log')} />
      </Page>
    );

  if (step === 'review')
    return (
      <Page>
        <Header title="Review Feeding" onBack={() => setStep('amount')} />
        <Card style={{ alignItems: 'center' }}>
          <T sub>Total consumed</T>
          <T bold size={34}>{total} mL</T>
          <T sub>{separate ? `${bm} mL breast milk + ${fm} mL formula` : milk === 'combo' ? 'Breast milk and formula · split not recorded' : milk === 'ebm' ? 'Breast milk' : 'Formula'}</T>
        </Card>
        <ListRow title="Record date & time" sub={`${fmtDate(when)} · ${fmtClock(when.toISOString())}`} onPress={() => setTime(true)} />
        <ListRow title="Baby & caregiver" sub={`${k.family?.baby_name} · ${k.me?.label ?? ''}`} />
        <Field label="Notes (optional)" placeholder="Add a note" value={note} onChangeText={setNote} />
        {k.settings.stashOn && milk !== 'formula' ? (
          <ListRow title="Stored milk (optional)" sub={batch ? `${batch.data.label ?? 'Batch'} · ${remaining(batch)} mL left` : 'Choose a batch'} onPress={() => setPickBatch(true)} />
        ) : null}
        <Btn label="Edit amount" kind="ghost" onPress={() => setStep('amount')} />
        <Btn testID="confirm-feed" label={busy ? 'Saving…' : 'Confirm & save'} disabled={busy || total <= 0} onPress={save} />
        <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
        <Sheet visible={pickBatch} title="Choose a batch" onClose={() => setPickBatch(false)}>
          {batches.length ? batches.map((b) => (
            <ListRow key={b.id} title={`${b.data.label ?? 'Batch'} · ${remaining(b)} mL`} sub={`${b.data.loc === 'freezer' ? 'Frozen' : 'In fridge'} · ${fmtDate(b.data.storedAt ?? b.started_at)}`} onPress={() => { setBatchId(b.id); setPickBatch(false); }} />
          )) : <Empty text="No stored milk available." />}
          <Btn label="No batch" kind="ghost" onPress={() => { setBatchId(null); setPickBatch(false); }} />
        </Sheet>
      </Page>
    );

  return (
    <Page>
      <Header title="Bottle Feeding" onBack={() => nav.pop()} />
      <WhenLine value={when} onChange={setWhen} />
      {thawed ? (
        <Card style={{ borderColor: t.ink, borderWidth: 2 }}>
          <T bold>🧊 Use thawed milk first</T>
          <T sub size={13}>{thawed.data.label ?? 'Batch'} · {remaining(thawed)} mL left · thawed {fmtWhen(thawed.data.thawedAt!)}</T>
          {batchId === thawed.id ? <T size={13}>Linked to this feed ✓</T> : <Btn small kind="soft" label="Use this batch" onPress={() => setBatchId(thawed.id)} />}
        </Card>
      ) : null}
      <T bold>Milk Type</T>
      <Seg options={[['ebm', 'Breast Milk'], ['formula', 'Formula'], ['combo', 'Combo']]} value={milk} onChange={(m) => { setMilk(m); if (!edit) setOne(lastOf(m) ?? one); }} />
      {milk === 'combo' ? (
        <>
          <T bold>Amount Recording</T>
          <Seg options={[['separate', 'Separate amounts'], ['total', 'Total only']]} value={split} onChange={setSplit} />
        </>
      ) : null}
      <T bold>Milk Amount</T>
      <Seg options={[['scroll', 'Scroll Picker'], ['manual', 'Manual Input']]} value={input} onChange={setInput} />
      <Row style={{ alignItems: 'flex-start' }}>
        {separate ? (
          <>
            <Picker label="Breast milk" value={bm} onChange={setBm} />
            <Picker label="Formula" value={fm} onChange={setFm} />
          </>
        ) : (
          <Picker testID="ml-one" label={milk === 'combo' ? 'Combined amount' : milk === 'ebm' ? 'Breast milk' : 'Formula'} value={one} onChange={setOne} />
        )}
      </Row>
      {!separate ? <Row style={{ justifyContent: 'center' }}>{[30, 60, 90, 120].map((v) => <Chip key={v} small label={`${v} mL`} on={one === v} onPress={() => setOne(v)} />)}</Row> : null}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T sub>Total consumed</T>
          <T bold size={22}>{total} mL</T>
        </Row>
      </Card>
      <Btn testID="review-feed" label="Review feeding" disabled={total <= 0} onPress={() => setStep('review')} />
    </Page>
  );
}

/* =====================================================================
 * Nursing (direct breastfeeding): per-side timers, no volume assumed
 * ===================================================================== */
const NURSE_KEY = 'kobbi:nursing:v2';
interface NurseState { left: number; right: number; active: 'L' | 'R' | null; since: number; first: 'L' | 'R' | null; lastSide?: 'L' | 'R' | null; startedAt: string | null; alarm: number; nudge: string | null }
const blankNurse: NurseState = { left: 0, right: 0, active: null, since: 0, first: null, startedAt: null, alarm: 0, nudge: null };
export async function nursingInProgress() {
  const s: NurseState | null = JSON.parse((await AsyncStorage.getItem(NURSE_KEY)) || 'null');
  return !!s && (s.left > 0 || s.right > 0 || !!s.active);
}

function NursingSide({ side, v, on, onPress, suggested }: { side: 'L' | 'R'; v: number; on: boolean; onPress: () => void; suggested: boolean }) {
  const t = useTheme();
  return (
    <Pressable testID={`side-${side}`} accessibilityRole="button" accessibilityLabel={`${side === 'L' ? 'Left' : 'Right'} ${on ? 'running' : ''}`} onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 20, borderRadius: 26, borderWidth: 2, borderColor: on ? t.ink : t.border, backgroundColor: on ? t.soft : t.card }}>
      <T bold>{side === 'L' ? 'Left' : 'Right'}</T>
      <T bold size={36}>{fmtSec(v)}</T>
      <T sub size={12}>{on ? 'Running · tap to pause' : suggested ? 'Suggested start' : 'Tap to start'}</T>
    </Pressable>
  );
}

export function NursingScreen() {
  const k = useKobbi();
  const nav = useNav();
  const tick = useTick(1000);
  const [s, setS] = useState<NurseState>(blankNurse);
  const [loaded, setLoaded] = useState(false);
  const [review, setReview] = useState(false);
  const [measured, setMeasured] = useState(0);
  const [reset, setReset] = useState(false);
  const [alarmSheet, setAlarmSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(NURSE_KEY).then((x) => {
      if (x) setS({ ...blankNurse, ...JSON.parse(x) });
      setLoaded(true);
    });
  }, []);
  const put = (n: NurseState) => {
    setS(n);
    AsyncStorage.setItem(NURSE_KEY, JSON.stringify(n));
  };
  const live = (side: 'L' | 'R', at = tick) => (side === 'L' ? s.left : s.right) + (s.active === side ? Math.max(0, at - s.since) / 1000 : 0);
  const bank = (n: NurseState): NurseState => (n.active ? { ...n, [n.active === 'L' ? 'left' : 'right']: live(n.active, Date.now()), active: null } : n);
  const start = async (side: 'L' | 'R') => {
    const b = bank(s);
    let nudge = s.nudge;
    if (s.alarm) {
      await cancelNudge(nudge);
      nudge = await nudgeIn(s.alarm * 60, 'Time to switch sides? 🤱', `${s.alarm} minutes on this side.`);
    }
    put({ ...b, active: side, since: Date.now(), first: b.first ?? side, lastSide: side, startedAt: b.startedAt ?? new Date().toISOString(), nudge });
  };
  const pause = () => put(bank(s));
  const last = k.events.find((e) => e.type === 'feed' && e.subtype === 'nursing');
  const lastEnd: 'L' | 'R' | null = last?.data?.last ?? (last?.side === 'L' || last?.side === 'R' ? (last.side as 'L' | 'R') : null);
  const suggested = lastEnd === 'L' ? 'R' : lastEnd === 'R' ? 'L' : null;
  const L = live('L'), R = live('R');
  const finish = async () => {
    setBusy(true);
    const b = bank(s);
    const endSide: 'L' | 'R' | null = s.active ?? s.lastSide ?? (b.right > 0 ? 'R' : b.left > 0 ? 'L' : null);
    const start = b.startedAt ?? new Date(Date.now() - (b.left + b.right) * 1000).toISOString();
    const saved = await k.addEvent({
      type: 'feed', subtype: 'nursing', started_at: start, ended_at: new Date().toISOString(),
      side: b.left && b.right ? 'LR' : b.left ? 'L' : 'R', ml: null,
      data: { left_s: Math.round(b.left), right_s: Math.round(b.right), first: b.first, last: endSide, measured_ml: measured || undefined },
    });
    if (!saved) { setBusy(false); return; }
    await cancelNudge(s.nudge);
    await AsyncStorage.removeItem(NURSE_KEY);
    setBusy(false);
    nav.replace('saved', { askSleep: true, title: 'Nursing saved', line: `${fmtMin((b.left + b.right) * 1000)} · L ${Math.round(b.left / 60)} min · R ${Math.round(b.right / 60)} min` });
  };
  if (!loaded) return null;

  if (review)
    return (
      <Page>
        <Header title="Nursing review" onBack={() => setReview(false)} />
        <ListRow title={`Left · ${Math.floor(L / 60)} min ${Math.round(L % 60)} sec`} />
        <ListRow title={`Right · ${Math.floor(R / 60)} min ${Math.round(R % 60)} sec`} />
        <Card style={{ alignItems: 'center' }}>
          <T sub>Active total</T>
          <T bold size={34}>{fmtSec(L + R)}</T>
        </Card>
        <T bold>No milk volume assumed</T>
        <T sub size={13}>Optional measured intake only — e.g. from test weighing.</T>
        <MlInput label="Enter measured intake" value={measured} onChange={setMeasured} />
        <Row>
          <Btn label="Resume" kind="ghost" style={{ flex: 1 }} onPress={() => setReview(false)} />
          <Btn testID="save-nursing" label={busy ? 'Saving…' : 'Save nursing'} style={{ flex: 1 }} disabled={busy || L + R < 1} onPress={finish} />
        </Row>
      </Page>
    );


  return (
    <Page>
      <Header title="Nursing" onBack={() => nav.pop()} />
      <Card>
        <T>{last ? `Last session · ${last.data?.first === 'R' ? 'Right' : 'Left'} first · ${fmtWhen(last.started_at)}` : 'First nursing session'}</T>
        {suggested ? <T sub>Suggested next side · {suggested === 'L' ? 'Left' : 'Right'}</T> : null}
      </Card>
      <Row>
        <NursingSide side="L" v={L} on={s.active === 'L'} suggested={suggested === 'L' && !s.startedAt} onPress={() => s.active === 'L' ? pause() : start('L')} />
        <NursingSide side="R" v={R} on={s.active === 'R'} suggested={suggested === 'R' && !s.startedAt} onPress={() => s.active === 'R' ? pause() : start('R')} />
      </Row>
      <Row>
        <Btn label="Start / resume" style={{ flex: 1 }} disabled={!!s.active} onPress={() => start(s.lastSide ?? suggested ?? 'L')} />
        <Btn label="Pause" kind="ghost" style={{ flex: 1 }} disabled={!s.active} onPress={pause} />
      </Row>
      <ListRow title="Alarm" sub={s.alarm ? `Every ${s.alarm} min on a side` : 'Off · Set interval'} onPress={() => setAlarmSheet(true)} />
      <Row>
        <Btn label="Reset" kind="ghost" style={{ flex: 1 }} disabled={!L && !R} onPress={() => setReset(true)} />
        <Btn label="Switch side" kind="soft" style={{ flex: 1 }} disabled={!s.active} onPress={() => start(s.active === 'L' ? 'R' : 'L')} />
      </Row>
      <Btn testID="finish-nursing" label="Finish session" disabled={L + R < 1} onPress={() => { pause(); setReview(true); }} />
      <Confirm visible={reset} title="Reset both timers?" body="This clears the current session. Nothing has been saved yet." yes="Reset" danger onNo={() => setReset(false)} onYes={async () => { await cancelNudge(s.nudge); put(blankNurse); await AsyncStorage.removeItem(NURSE_KEY); setReset(false); }} />
      <Sheet visible={alarmSheet} title="Alarm" onClose={() => setAlarmSheet(false)}>
        <T sub>A gentle reminder after this many minutes on one side.</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {[0, 5, 10, 15, 20].map((m) => <Chip key={m} label={m ? `${m} min` : 'Off'} on={s.alarm === m} onPress={() => { put({ ...s, alarm: m }); setAlarmSheet(false); }} />)}
        </Row>
      </Sheet>
    </Page>
  );
}

/* =====================================================================
 * Milk pump: step 1 timers, step 2 amount, review, storage
 * ===================================================================== */
const PUMP_KEY = 'kobbi:pump:v1';
interface PumpState { left: number; right: number; lOn: number | null; rOn: number | null; startedAt: string | null }
const blankPump: PumpState = { left: 0, right: 0, lOn: null, rOn: null, startedAt: null };

function PumpSide({ side, v, on, onPress }: { side: 'L' | 'R'; v: number; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 8, paddingVertical: 18, borderRadius: 26, borderWidth: 2, borderColor: on ? t.ink : t.border, backgroundColor: on ? t.soft : t.card }}>
      <T bold>{side === 'L' ? 'LEFT' : 'RIGHT'}</T>
      <T bold size={34}>{fmtSec(v)}</T>
      <T sub size={12}>{on ? 'Running' : v ? 'Paused' : 'Ready'}</T>
      <Btn testID={`pump-${side}`} small label={on ? 'Pause' : v ? 'Resume' : 'Start'} kind={on ? 'ghost' : 'primary'} onPress={onPress} />
    </View>
  );
}

export function PumpScreen() {
  const k = useKobbi();
  const nav = useNav();
  const tick = useTick(1000);
  const [s, setS] = useState<PumpState>(blankPump);
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState<'timer' | 'amount' | 'review'>('timer');
  const [mode, setMode] = useState<'lr' | 'total'>('lr');
  const [input, setInput] = useState<'scroll' | 'manual'>('scroll');
  const lastPump = k.events.find((e) => e.type === 'pump');
  const [lm, setLm] = useState<number>(lastPump?.data?.left_ml ?? 60);
  const [rm, setRm] = useState<number>(lastPump?.data?.right_ml ?? 60);
  const [tm, setTm] = useState<number>(lastPump?.ml ?? 120);
  const [when, setWhen] = useState(new Date());
  const [note, setNote] = useState('');
  const [store, setStore] = useState<'fridge' | 'freezer' | 'none'>('none');
  const [storeSheet, setStoreSheet] = useState(false);
  const [durSheet, setDurSheet] = useState(false);
  const [time, setTime] = useState(false);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dl, setDl] = useState('');
  const [dr, setDr] = useState('');
  useEffect(() => {
    AsyncStorage.getItem(PUMP_KEY).then((x) => {
      if (x) setS({ ...blankPump, ...JSON.parse(x) });
      setLoaded(true);
    });
  }, []);
  const put = (n: PumpState) => {
    setS(n);
    AsyncStorage.setItem(PUMP_KEY, JSON.stringify(n));
  };
  const L = s.left + (s.lOn ? Math.max(0, tick - s.lOn) / 1000 : 0);
  const R = s.right + (s.rOn ? Math.max(0, tick - s.rOn) / 1000 : 0);
  const now = () => Date.now();
  const elapsed = (start: number | null) => start ? Math.max(0, now() - start) / 1000 : 0;
  const startedAt = (n: PumpState) => n.startedAt ?? new Date().toISOString();
  const toggle = (side: 'L' | 'R') => {
    if (side === 'L') put(s.lOn ? { ...s, left: s.left + elapsed(s.lOn), lOn: null } : { ...s, lOn: now(), startedAt: startedAt(s) });
    else put(s.rOn ? { ...s, right: s.right + elapsed(s.rOn), rOn: null } : { ...s, rOn: now(), startedAt: startedAt(s) });
  };
  const pauseAll = () => put({ ...s, left: s.left + elapsed(s.lOn), right: s.right + elapsed(s.rOn), lOn: null, rOn: null });
  const total = mode === 'lr' ? lm + rm : tm;
  const Picker = input === 'scroll' ? BottlePicker : MlInput;

  const save = async () => {
    setBusy(true);
    const started = s.startedAt ? new Date(s.startedAt) : when;
    const id = uuid();
    const ev = await k.addEvent({
      id, type: 'pump', ml: total, started_at: (s.startedAt ? started : when).toISOString(), ended_at: new Date(Math.max(started.getTime() + (Math.max(L, R) * 1000), started.getTime())).toISOString(),
      side: mode === 'lr' ? (lm && rm ? 'LR' : lm ? 'L' : 'R') : null, note: note.trim() || null,
      data: { left_s: Math.round(L), right_s: Math.round(R), mode, left_ml: mode === 'lr' ? lm || null : null, right_ml: mode === 'lr' ? rm || null : null, storage: store },
    });
    if (!ev) { setBusy(false); return; }
    let stored = false;
    if (store !== 'none') {
      const n = k.events.filter((e) => e.type === 'stash').length + 1;
      stored = !!await k.addEvent({
        type: 'stash', ml: total, started_at: new Date().toISOString(),
        data: { loc: store, state: store === 'freezer' ? 'frozen' : 'fresh', label: `Batch ${String(n).padStart(2, '0')}`, storedAt: new Date().toISOString(), used: [], pumpId: id, history: [{ at: new Date().toISOString(), what: `Stored ${total} mL in the ${store}`, by: k.meId }] },
      });
      if (stored && !k.settings.stashOn) k.setSettings({ stashOn: true });
    }
    await AsyncStorage.removeItem(PUMP_KEY);
    setBusy(false);
    if (ev) nav.replace('saved', { title: 'Pump session saved', line: `${total} mL expressed${stored ? ` · stored in the ${store}` : store !== 'none' ? ' · stash not saved' : ''}`, note: 'Expressed milk is not added to the baby’s intake. Log a feed when it is used.' });
  };
  if (!loaded) return null;

  if (step === 'review')
    return (
      <Page>
        <Header title="Review Pump" onBack={() => setStep('amount')} />
        <Card style={{ alignItems: 'center' }}>
          <T sub>Total expressed</T>
          <T bold size={34}>{total} mL</T>
          {mode === 'lr' ? <T sub>Left {lm} mL + Right {rm} mL</T> : <T sub>Total only</T>}
        </Card>
        <ListRow title="Pumping duration" sub={`Left ${fmtSec(L)} · Right ${fmtSec(R)}`} onPress={() => { setDl(String(Math.round(L / 60))); setDr(String(Math.round(R / 60))); setDurSheet(true); }} />
        <ListRow title="Record date & time" sub={`${fmtDate(s.startedAt ?? when)} · ${fmtClock(s.startedAt ?? when.toISOString())}`} onPress={() => setTime(true)} />
        <ListRow title="Storage (optional)" sub={store === 'none' ? 'Choose storage' : store === 'fridge' ? 'Fridge · One new batch' : 'Freezer · One new batch'} onPress={() => setStoreSheet(true)} />
        <Field label="Notes (optional)" placeholder="Add a note" value={note} onChangeText={setNote} />
        <Btn label="Edit amount" kind="ghost" onPress={() => setStep('amount')} />
        <Btn testID="confirm-pump" label={busy ? 'Saving…' : 'Confirm & save'} disabled={busy || total <= 0} onPress={save} />
        <T sub size={12} center>A separate feeding entry is needed to record milk the baby drinks.</T>
        <DateTimeSheet visible={time} value={s.startedAt ? new Date(s.startedAt) : when} onClose={() => setTime(false)} onPick={(d) => { setWhen(d); put({ ...s, startedAt: d.toISOString() }); }} />
        <Sheet visible={storeSheet} title="Choose storage" onClose={() => setStoreSheet(false)}>
          <Seg options={[['fridge', 'Fridge'], ['freezer', 'Freezer'], ['none', 'None']]} value={store} onChange={setStore} />
          <T>{store === 'none' ? 'Not tracking this milk' : `${store === 'fridge' ? 'Fridge' : 'Freezer'} · One new batch`}</T>
          <T sub size={13}>{store === 'none' ? 'You can still add a batch later in Stash Pantry.' : 'Stored volume follows the pump total. The pantry is private to your family.'}</T>
          <Btn label="Use selection" onPress={() => setStoreSheet(false)} />
        </Sheet>
        <DurationSheet visible={durSheet} l={dl} r={dr} setL={setDl} setR={setDr} onClose={() => setDurSheet(false)} onSave={() => { put({ ...s, left: (Number(dl) || 0) * 60, right: (Number(dr) || 0) * 60, lOn: null, rOn: null }); setDurSheet(false); }} />
      </Page>
    );

  if (step === 'amount')
    return (
      <Page>
        <Header title="Milk Pump" onBack={() => setStep('timer')} sub={<T sub>Step 2 of 2 · Amount</T>} />
        <T bold>Amount recording</T>
        <Seg options={[['lr', 'Left + right'], ['total', 'Total only']]} value={mode} onChange={setMode} />
        <T bold>Expressed milk</T>
        <Seg options={[['scroll', 'Scroll Picker'], ['manual', 'Manual Input']]} value={input} onChange={setInput} />
        <Row style={{ alignItems: 'flex-start' }}>
          {mode === 'lr' ? (
            <>
              <Picker label="Left (L)" value={lm} onChange={setLm} max={600} />
              <Picker label="Right (R)" value={rm} onChange={setRm} max={600} />
            </>
          ) : <Picker label="Combined amount" value={tm} onChange={setTm} max={600} />}
        </Row>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T sub>Total expressed</T>
            <T bold size={22}>{total} mL</T>
          </Row>
        </Card>
        <Btn testID="review-pump" label="Review pump" disabled={total <= 0} onPress={() => setStep('review')} />
      </Page>
    );


  const anyOn = !!s.lOn || !!s.rOn;
  return (
    <Page>
      <Header title="Milk Pump" onBack={() => nav.pop()} sub={<T sub>Step 1 of 2 · Timer</T>} />
      <T bold>Pumping duration</T>
      <T sub>Use one side or both sides.</T>
      <Row>
        <PumpSide side="L" v={L} on={!!s.lOn} onPress={() => toggle('L')} />
        <PumpSide side="R" v={R} on={!!s.rOn} onPress={() => toggle('R')} />
      </Row>
      {anyOn ? <Btn label="Pause both" kind="ghost" onPress={pauseAll} /> : <Btn testID="pump-both" label="Start both" onPress={() => put({ ...s, lOn: now(), rOn: now(), startedAt: startedAt(s) })} />}
      {!L && !R ? <Btn label="Log without timer" kind="soft" onPress={() => setStep('amount')} /> : (
        <Row>
          <Btn label="Edit duration" kind="ghost" style={{ flex: 1 }} onPress={() => { setDl(String(Math.round(L / 60))); setDr(String(Math.round(R / 60))); setDurSheet(true); }} />
          <Btn label="Reset" kind="ghost" style={{ flex: 1 }} onPress={() => setReset(true)} />
        </Row>
      )}
      <T sub size={13} center>Enter measured milk in the next step.</T>
      <Btn testID="finish-pump" label="Finish session" disabled={!L && !R} onPress={() => { pauseAll(); setStep('amount'); }} />
      <Confirm visible={reset} title="Reset both timers?" body="Pausing never saves a record. This clears the draft." yes="Reset" danger onNo={() => setReset(false)} onYes={async () => { put(blankPump); await AsyncStorage.removeItem(PUMP_KEY); setReset(false); }} />
      <DurationSheet visible={durSheet} l={dl} r={dr} setL={setDl} setR={setDr} onClose={() => setDurSheet(false)} onSave={() => { put({ ...s, left: (Number(dl) || 0) * 60, right: (Number(dr) || 0) * 60, lOn: null, rOn: null, startedAt: s.startedAt ?? new Date(Date.now() - Math.max(Number(dl) || 0, Number(dr) || 0) * 60000).toISOString() }); setDurSheet(false); }} />
    </Page>
  );
}

function DurationSheet({ visible, l, r, setL, setR, onClose, onSave }: { visible: boolean; l: string; r: string; setL: (x: string) => void; setR: (x: string) => void; onClose: () => void; onSave: () => void }) {
  return (
    <Sheet visible={visible} title="Edit duration" onClose={onClose}>
      <Row>
        <View style={{ flex: 1 }}><Field label="Left (minutes)" keyboardType="number-pad" value={l} onChangeText={(x) => setL(x.replace(/\D/g, '').slice(0, 3))} /></View>
        <View style={{ flex: 1 }}><Field label="Right (minutes)" keyboardType="number-pad" value={r} onChangeText={(x) => setR(x.replace(/\D/g, '').slice(0, 3))} /></View>
      </Row>
      <Btn label="Save duration" onPress={onSave} />
    </Sheet>
  );
}

/** Simple success screen used by several flows. */
export function SavedScreen() {
  const nav = useNav();
  const p = nav.params ?? {};
  return (
    <Page>
      <Header title={p.title ?? 'Saved'} onBack={() => nav.pop()} />
      <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
        <Text style={{ fontSize: 44 }}>✅</Text>
        <T bold size={20}>Saved successfully</T>
        {p.line ? <T center>{p.line}</T> : null}
        {p.note ? <T sub center size={13}>{p.note}</T> : null}
      </Card>
      {p.askSleep ? <AskSleep /> : null}
      <Btn label="Back to Home" onPress={() => nav.reset('home')} />
      <Btn label="View Care Log" kind="ghost" onPress={() => nav.reset('log')} />
    </Page>
  );
}

/* =====================================================================
 * Diaper (bottom sheet, fast path = type + Save)
 * ===================================================================== */
export const URINE = ['Pale yellow', 'Yellow', 'Dark yellow', 'Orange / pink crystals', 'Red or brown'];
export const STOOL = [
  ['Dark green', '#3E5A2E'], ['Yellow-green', '#A8A83A'], ['Golden yellow', '#D9A62B'], ['Ochre', '#B5822E'], ['Yellow-brown', '#9A6B2A'],
  ['Brown', '#6B4423'], ['Red', '#A8322A'], ['Black', '#1D1A18'], ['White', '#EDEAE2'],
] as const;
export const TEXTURE = ['Hard pellets', 'Hard and lumpy', 'Cracked surface', 'Smooth log', 'Soft blobs', 'Mushy', 'Watery'];
const DTYPES: [string, string, string][] = [['wet', 'Wet', 'Pee only'], ['dirty', 'Dirty', 'Poo only'], ['both', 'Mixed', 'One diaper with both pee and poo'], ['dry', 'Dry', 'Checked · dry']];

export function DiaperSheet(props: { visible: boolean; onClose: () => void; edit?: Ev }) {
  return props.visible ? <DiaperSheetForm {...props} /> : null;
}

function DiaperSheetForm({ visible, onClose, edit }: { visible: boolean; onClose: () => void; edit?: Ev }) {
  const k = useKobbi();
  const t = useTheme();
  const [type, setType] = useState<string | null>(edit?.subtype ?? null);
  const [when, setWhen] = useState(edit ? new Date(edit.started_at) : new Date());
  const [urine, setUrine] = useState<string | null>(edit?.data?.urine ?? null);
  const [color, setColor] = useState<string | null>(edit?.data?.stoolColor ?? null);
  const [texture, setTexture] = useState<string | null>(edit?.data?.texture ?? null);
  const [frothy, setFrothy] = useState(!!edit?.data?.frothy);
  const [note, setNote] = useState(edit?.note ?? '');
  const [page, setPage] = useState<'main' | 'urine' | 'stool' | 'texture' | 'review' | 'note'>('main');
  const [time, setTime] = useState(false);
  const [busy, setBusy] = useState(false);
  const wet = type === 'wet' || type === 'both';
  const dirty = type === 'dirty' || type === 'both';
  const age = k.family ? ageDays(k.family.baby_birth) : 30;
  const doctor = (color === 'Red' || color === 'White' || (color === 'Black' && age > 4)) || urine === 'Red or brown';
  const opened = !!(urine || color || texture || note);
  const save = async () => {
    if (!type) return;
    setBusy(true);
    const data = { urine: wet ? urine : null, stoolColor: dirty ? color : null, texture: dirty ? texture : null, frothy: dirty ? frothy || undefined : undefined };
    const fields = { subtype: type, started_at: when.toISOString(), note: note.trim() || null, data };
    const saved = edit ? await k.updateEvent(edit.id, fields) : await k.addEvent({ type: 'diaper', ...fields });
    setBusy(false);
    if (!saved) return;
    k.say(type === 'dry' ? 'Diaper check saved' : 'Diaper change saved');
    onClose();
  };
  const title = page === 'urine' ? 'Urine colour' : page === 'stool' ? 'Stool details' : page === 'texture' ? 'Stool texture' : page === 'review' ? 'Review diaper' : page === 'note' ? 'Add a note' : edit ? 'Edit diaper' : 'Change diaper';
  return (
    <Sheet visible={visible} title={title} onClose={page === 'main' ? onClose : () => setPage('main')}>
      {page === 'main' ? (
        <>
          <Row>
            {DTYPES.map(([key, label]) => (
              <Pressable key={key} testID={`diaper-${key}`} accessibilityRole="button" accessibilityState={{ selected: type === key }} onPress={() => setType(key)} style={{ flex: 1, paddingVertical: 16, borderRadius: 16, alignItems: 'center', borderWidth: 2, borderColor: type === key ? t.ink : t.border, backgroundColor: type === key ? t.soft : t.card }}>
                <Text style={{ fontSize: 22 }}>{key === 'wet' ? '💧' : key === 'dirty' ? '💩' : key === 'both' ? '💧💩' : '✔️'}</Text>
                <T bold size={14}>{label}</T>
              </Pressable>
            ))}
          </Row>
          <ListRow title={type ? `${DTYPES.find((d) => d[0] === type)![1]} · ${fmtClock(when.toISOString())}` : `Choose a type · ${fmtClock(when.toISOString())}`} sub={type ? DTYPES.find((d) => d[0] === type)![2] : 'Then tap Save'} onPress={() => setTime(true)} right={<T sub>Change time ›</T>} />
          {type && type !== 'dry' ? (
            <Row>
              {wet ? <Btn small kind="soft" label={urine ? `Urine · ${urine}` : 'Urine colour'} style={{ flex: 1 }} onPress={() => setPage('urine')} /> : null}
              {dirty ? <Btn small kind="soft" label={color || texture ? 'Stool · added' : 'Stool details'} style={{ flex: 1 }} onPress={() => setPage('stool')} /> : null}
            </Row>
          ) : null}
          <Row>
            <Btn small kind="ghost" label={note ? 'Edit note' : 'Add a note'} style={{ flex: 1 }} onPress={() => setPage('note')} />
            {opened ? <Btn small kind="ghost" label="Review details" style={{ flex: 1 }} onPress={() => setPage('review')} /> : null}
          </Row>
          <Btn testID="save-diaper" label={busy ? 'Saving…' : 'Save change'} disabled={!type || busy} onPress={opened ? () => setPage('review') : save} />
        </>
      ) : page === 'urine' ? (
        <>
          <T sub>Optional · choose the closest or skip.</T>
          {URINE.map((u) => <ListRow key={u} title={u} right={urine === u ? <T bold>✓</T> : undefined} onPress={() => { setUrine(u); setPage('main'); }} />)}
          <Link label="Skip" onPress={() => { setUrine(null); setPage('main'); }} />
        </>
      ) : page === 'stool' ? (
        <>
          <T bold>Stool colour</T>
          <T sub>Optional · Choose a shade or skip. Colours are approximate.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {STOOL.map(([name, hex]) => (
              <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} onPress={() => setColor(name)} style={{ width: '31%', alignItems: 'center', gap: 4, padding: 8, borderRadius: 14, borderWidth: 2, borderColor: color === name ? t.ink : t.border, backgroundColor: t.card }}>
                <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: hex, borderWidth: 1, borderColor: t.border }} />
                <T size={12}>{name}</T>
              </Pressable>
            ))}
          </View>
          {doctor ? <Card style={{ borderColor: t.danger }}><T bold>Check with a doctor</T><T sub size={13}>Red, pale white, or unexpectedly black stool (after the first few days) should be checked by a doctor. Kobbi never diagnoses from a colour.</T></Card> : null}
          <Row>
            <Btn label="Skip" kind="ghost" style={{ flex: 1 }} onPress={() => { setColor(null); setPage('texture'); }} />
            <Btn label={color ? `Use ${color.toLowerCase()}` : 'Next'} style={{ flex: 1 }} onPress={() => setPage('texture')} />
          </Row>
        </>
      ) : page === 'texture' ? (
        <>
          <T sub>Select the closest description. If unsure, skip.</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {TEXTURE.map((x) => <Chip key={x} label={x} on={texture === x} onPress={() => setTexture(texture === x ? null : x)} />)}
            <Chip label="Skip" on={!texture} onPress={() => setTexture(null)} />
          </View>
          <Chip label={`Optional detail · Frothy${frothy ? ' ✓' : ''}`} on={frothy} onPress={() => setFrothy(!frothy)} />
          <Btn label="Use details" onPress={() => setPage('main')} />
        </>
      ) : page === 'note' ? (
        <>
          <Field multiline placeholder="Anything else to remember" value={note} onChangeText={setNote} />
          <Btn label="Done" onPress={() => setPage('main')} />
        </>
      ) : (
        <>
          <T bold>{type ? DTYPES.find((d) => d[0] === type)![1] : ''} · {fmtClock(when.toISOString())}</T>
          <T sub>Logged by {k.me?.label}</T>
          {wet ? <ListRow title="Urine colour" sub={urine ?? 'Not observed'} onPress={() => setPage('urine')} /> : null}
          {dirty ? <ListRow title="Stool colour" sub={color ?? 'Not observed'} onPress={() => setPage('stool')} /> : null}
          {dirty ? <ListRow title="Texture" sub={[texture ?? 'Not observed', frothy ? 'Frothy' : ''].filter(Boolean).join(' · ')} onPress={() => setPage('texture')} /> : null}
          {note ? <ListRow title="Note" sub={note} onPress={() => setPage('note')} /> : null}
          <Row>
            <Btn small kind="ghost" label="Change time" style={{ flex: 1 }} onPress={() => setTime(true)} />
            <Btn small kind="ghost" label="Add note" style={{ flex: 1 }} onPress={() => setPage('note')} />
          </Row>
          <Btn testID="save-one-change" label={busy ? 'Saving…' : 'Save one change'} disabled={busy} onPress={save} />
        </>
      )}
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
    </Sheet>
  );
}

/* =====================================================================
 * Sleep: start / wake / past sleep sheets
 * ===================================================================== */
export function StartSleepSheet(props: { visible: boolean; onClose: () => void }) {
  return props.visible ? <StartSleepSheetForm {...props} /> : null;
}

function StartSleepSheetForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useKobbi();
  const [when, setWhen] = useState(new Date());
  const [kind, setKind] = useState<'nap' | 'night'>(() => when.getHours() >= 19 || when.getHours() < 6 ? 'night' : 'nap');
  const [time, setTime] = useState(false);
  const [past, setPast] = useState(false);
  const lastWake = k.events.find((e) => e.type === 'sleep' && e.ended_at);
  const running = k.events.find((e) => e.type === 'sleep' && !e.ended_at);
  return (
    <Sheet visible={visible} title="Start sleep" onClose={onClose}>
      <T bold>{k.family?.baby_name} is awake</T>
      <T sub>{lastWake ? `Last ${lastWake.data?.kind === 'night' ? 'sleep' : 'nap'} ended at ${fmtClock(lastWake.ended_at!)}` : 'No sleep recorded yet'}</T>
      <ListRow title="Start time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
      <ListRow title="Sleep type" sub={kind === 'nap' ? 'Nap' : 'Night sleep'} onPress={() => setKind(kind === 'nap' ? 'night' : 'nap')} right={<T sub>Change ›</T>} />
      <Link label="Add a past sleep" onPress={() => setPast(true)} />
      <Row>
        <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={onClose} />
        <Btn testID="start-sleep" label="Start sleep" style={{ flex: 1 }} disabled={!!running} onPress={async () => { if (await k.addEvent({ type: 'sleep', started_at: when.toISOString(), data: { kind } })) onClose(); }} />
      </Row>
      {running ? <T sub size={13} center>A sleep timer is already running.</T> : null}
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      <PastSleepSheet visible={past} onClose={() => { setPast(false); onClose(); }} />
    </Sheet>
  );
}

export function PastSleepSheet(props: { visible: boolean; onClose: () => void; edit?: Ev }) {
  return props.visible ? <PastSleepSheetForm {...props} /> : null;
}

function PastSleepSheetForm({ visible, onClose, edit }: { visible: boolean; onClose: () => void; edit?: Ev }) {
  const k = useKobbi();
  const [a, setA] = useState(() => edit ? new Date(edit.started_at) : new Date(Date.now() - 3600_000));
  const [b, setB] = useState(() => edit?.ended_at ? new Date(edit.ended_at) : new Date());
  const [kind, setKind] = useState<'nap' | 'night'>(edit?.data?.kind ?? 'nap');
  const [pick, setPick] = useState<'a' | 'b' | null>(null);
  const [del, setDel] = useState(false);
  const bad = b <= a;
  return (
    <Sheet visible={visible} title={edit ? 'Edit sleep' : 'Add a past sleep'} onClose={onClose}>
      <ListRow title="Fell asleep" sub={fmtWhen(a)} onPress={() => setPick('a')} />
      <ListRow title="Woke up" sub={fmtWhen(b)} onPress={() => setPick('b')} />
      <Seg options={[['nap', 'Nap'], ['night', 'Night sleep']]} value={kind} onChange={setKind} />
      <T sub center>{bad ? 'Wake time must be after the start.' : `Duration · ${fmtMin(b.getTime() - a.getTime())}`}</T>
      <Btn label="Save sleep" disabled={bad} onPress={async () => {
        const f = { started_at: a.toISOString(), ended_at: b.toISOString(), data: { ...(edit?.data ?? {}), kind } };
        const saved = edit ? await k.updateEvent(edit.id, f) : await k.addEvent({ type: 'sleep', ...f });
        if (saved) onClose();
      }} />
      {edit ? <Btn label="Delete record" kind="ghost" onPress={() => setDel(true)} /> : null}
      <DateTimeSheet visible={pick !== null} value={pick === 'a' ? a : b} onClose={() => setPick(null)} onPick={(d) => (pick === 'a' ? setA(d) : setB(d))} />
      <Confirm visible={del} title="Delete this sleep?" body="It is removed from everyone's Care Log." yes="Delete" danger onNo={() => setDel(false)} onYes={async () => { await k.deleteEvent(edit!.id); setDel(false); onClose(); }} />
    </Sheet>
  );
}

export function WakeSheet(props: { visible: boolean; onClose: () => void }) {
  return props.visible ? <WakeSheetForm {...props} /> : null;
}

function WakeSheetForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useKobbi();
  const tick = useTick(30_000);
  const running = k.events.find((e) => e.type === 'sleep' && !e.ended_at);
  const [when, setWhen] = useState(new Date());
  const [time, setTime] = useState(false);
  if (!running) return null;
  const bad = when.getTime() <= new Date(running.started_at).getTime();
  return (
    <Sheet visible={visible} title="Wake up" onClose={onClose}>
      <T bold>{k.family?.baby_name} has been asleep {fmtMin(tick - new Date(running.started_at).getTime())}</T>
      <T sub>Started {fmtWhen(running.started_at)} · {running.data?.kind === 'night' ? 'Night sleep' : 'Nap'}</T>
      <ListRow title="End time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
      {bad ? <T sub size={13}>End time must be after the start.</T> : null}
      <Row>
        <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={onClose} />
        <Btn testID="save-wake" label="Save wake up" style={{ flex: 1 }} disabled={bad} onPress={async () => { if (await k.updateEvent(running.id, { ended_at: when.toISOString() })) onClose(); }} />
      </Row>
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
    </Sheet>
  );
}

/* =====================================================================
 * Supplements: baby's drops (shared) and my supplements (private)
 * ===================================================================== */
export const BABY_DROPS = ['Vitamin D drops', 'Probiotic', 'Iron drops', 'Baby meds'];
const MY_SUPPS = ['Postnatal multi', 'Iron', 'Lecithin', 'Omega-3', 'Water', 'Coffee'];

export function SupplementsScreen() {
  const k = useKobbi();
  const nav = useNav();
  const mine = usePersonal('supp');
  const [tab, setTab] = useState<'baby' | 'mine'>(nav.params?.tab ?? 'baby');
  const [sel, setSel] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const [custom, setCustom] = useState('');
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState(new Date());
  const [time, setTime] = useState(false);
  const extra: string[] = (k.family?.prefs as any)?.drops ?? [];
  const babyList = [...BABY_DROPS, ...extra.filter((x) => !BABY_DROPS.includes(x))];
  const logs = k.events.filter((e) => e.type === 'supplement' && babyList.includes(e.subtype ?? ''));
  const todayOf = (n: string) => logs.find((e) => e.subtype === n && isToday(e.started_at));
  const myToday = (n: string) => mine.rows.filter((r) => r.data?.name === n && isToday(r.created_at));
  const pick = (n: string) => {
    setSel(n);
    setAmount('');
    setWhen(new Date());
  };
  const selLog = sel ? todayOf(sel) : undefined;
  return (
    <Page>
      <Header title="Supplements" onBack={() => nav.pop()} />
      <Seg options={[['baby', "Baby's drops"], ['mine', 'My supplements']]} value={tab} onChange={setTab} />
      {tab === 'baby' ? (
        <>
          {babyList.map((n) => {
            const l = todayOf(n);
            return <ListRow key={n} testID={`drop-${n}`} title={`${n}${l ? ' · Logged' : ''}`} sub={l ? `Today at ${fmtClock(l.started_at)} by ${memberName(k.members, l.member_id)}` : 'Not logged today'} onPress={() => pick(n)} right={l ? <T bold>✓</T> : undefined} />;
          })}
          <T bold>Recent records</T>
          {logs.slice(0, 6).map((e) => <ListRow key={e.id} title={e.subtype ?? ''} sub={`${fmtWhen(e.started_at)} · ${memberName(k.members, e.member_id)}${e.data?.amount ? ` · ${e.data.amount}` : ''}`} onPress={() => nav.push('editRecord', { id: e.id })} />)}
          {!logs.length ? <Empty text="No drops logged yet." /> : null}
          <Btn label="Manage reminders" kind="ghost" onPress={() => nav.push('routine', { preset: 'Baby drops' })} />
          {k.canLog ? <Btn label="Add supplement" kind="soft" onPress={() => setAdd(true)} /> : null}
        </>
      ) : (
        <>
          <T sub size={13}>Only you see these. They never appear in the baby’s shared timeline.</T>
          {MY_SUPPS.map((n) => {
            const today = myToday(n);
            const counter = n === 'Water' || n === 'Coffee';
            return (
              <ListRow key={n} title={`${n === 'Water' ? '💧 ' : n === 'Coffee' ? '☕ ' : ''}${n}`} sub={today.length ? (counter ? `${today.length} today` : `Taken at ${fmtClock(today[0].created_at)}`) : 'Not yet today'}
                right={counter || !today.length ? <Btn small label={counter ? '+1' : 'Took it'} onPress={() => mine.upsert({ name: n })} /> : <T bold>✓</T>}
                onPress={today.length && !counter ? () => mine.remove(today[0].id) : undefined} />
            );
          })}
          <Btn label="Remind me daily" kind="ghost" onPress={() => nav.push('routine', { preset: 'My vitamins' })} />
        </>
      )}
      <Sheet visible={!!sel} title={sel ?? ''} onClose={() => setSel(null)}>
        {selLog ? <Card><T bold>Already logged today</T><T sub>{fmtClock(selLog.started_at)} by {memberName(k.members, selLog.member_id)}{selLog.data?.amount ? ` · ${selLog.data.amount}` : ''}</T><T sub size={13}>Check before giving another dose.</T></Card> : null}
        <Field label="Amount (optional)" placeholder="e.g. 1 drop, 0.5 mL" value={amount} onChangeText={setAmount} />
        <ListRow title="Time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
        {k.canLog ? <Btn testID="log-drop" label={selLog ? 'Log another dose' : 'Log dose'} onPress={async () => {
          if (!await k.addEvent({ type: 'supplement', subtype: sel!, started_at: when.toISOString(), data: amount.trim() ? { amount: amount.trim() } : {} })) return;
          k.say(`${sel} logged`);
          setSel(null);
        }} /> : <T sub>View only · you can’t log.</T>}
        {selLog ? <Btn label="Review today's entry" kind="ghost" onPress={() => { setSel(null); nav.push('editRecord', { id: selLog.id }); }} /> : null}
        <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      </Sheet>
      <Sheet visible={add} title="Add supplement" onClose={() => setAdd(false)}>
        <Field label="Name" placeholder="e.g. Fluoride drops" value={custom} onChangeText={setCustom} />
        <Btn label="Add" disabled={!custom.trim()} onPress={async () => {
          await k.updatePrefs({ ...(k.family?.prefs ?? {}), drops: [...extra, custom.trim()] } as any);
          setCustom('');
          setAdd(false);
        }} />
      </Sheet>
    </Page>
  );
}

/* =====================================================================
 * Temperature · Solids · Note (one screen with tabs, like the guide)
 * ===================================================================== */
const METHODS = ['Underarm', 'Ear', 'Forehead', 'Oral', 'Rectal'];
const FOODS = ['Rice cereal', 'Oat porridge', 'Banana', 'Avocado', 'Sweet potato', 'Pumpkin', 'Carrot', 'Apple', 'Pear', 'Egg', 'Fish', 'Chicken', 'Tofu', 'Yoghurt', 'Peanut'];

export function QuickRecordScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const [tab, setTab] = useState<'temp' | 'solid' | 'note'>(nav.params?.tab ?? 'temp');
  const [val, setVal] = useState('');
  const [method, setMethod] = useState('Underarm');
  const [when, setWhen] = useState(new Date());
  const [mSheet, setMSheet] = useState(false);
  const [time, setTime] = useState(false);
  const [food, setFood] = useState('');
  const [amt, setAmt] = useState('');
  const [obs, setObs] = useState('');
  const [note, setNote] = useState('');
  const [allergy, setAllergy] = useState(false);
  const [newAllergen, setNewAllergen] = useState('');
  const [alert, setAlert] = useState<null | { c: number }>(null);
  const allergens: string[] = k.family?.prefs?.allergens ?? [];
  const hit = allergens.find((a) => food && food.toLowerCase().includes(a.toLowerCase()));
  const c = Number(val);
  const validT = val !== '' && !val.endsWith('.') && c >= 34 && c <= 43;
  const age = k.family ? ageDays(k.family.baby_birth) : 365;
  const reset = () => { setVal(''); setFood(''); setAmt(''); setObs(''); setNote(''); setWhen(new Date()); };
  return (
    <Page>
      <Header title={tab === 'temp' ? 'Temperature' : tab === 'solid' ? 'Solid food' : 'Note'} onBack={() => nav.pop()} />
      <Seg options={[['temp', 'Temperature'], ['solid', 'Solids'], ['note', 'Note']]} value={tab} onChange={setTab} />
      {tab === 'temp' ? (
        <>
          <Card style={{ alignItems: 'center' }}>
            <T sub>Measured value</T>
            <Text testID="temp-value" style={{ color: t.text, fontSize: 46, fontWeight: '800' }}>{val || '—'} °C</Text>
            {val && !validT && !val.endsWith('.') && val.length >= 2 ? <T sub size={13}>Enter a reading between 34 and 43 °C</T> : null}
          </Card>
          <Keypad value={val} onChange={setVal} maxLen={4} decimals={1} />
          <ListRow title="Method and time" sub={`${method} · ${fmtClock(when.toISOString())}`} onPress={() => setMSheet(true)} />
          <Btn testID="save-temp" label="Save temperature" disabled={!validT || !k.canLog} onPress={async () => {
            if (!await k.addEvent({ type: 'temp', started_at: when.toISOString(), data: { c, method } })) { if (c >= 38) setAlert({ c }); return; }
            if (c >= 38) setAlert({ c });
            else k.say('Temperature saved');
            reset();
          }} />
          <T sub size={12} center>A record only — not a diagnosis.</T>
        </>
      ) : tab === 'solid' ? (
        <>
          <Field label="Food" placeholder="Choose or type a food" value={food} onChangeText={setFood} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {FOODS.map((f) => <Chip small key={f} label={f} on={food === f} onPress={() => setFood(f)} />)}
          </View>
          {hit ? <Card style={{ borderColor: t.danger }}><T bold>Saved allergen label: {hit}</T><T sub size={13}>This is your family’s reminder only — it can’t tell you whether a food is safe.</T></Card> : null}
          <Field label="Amount · Optional" placeholder="Quantity and unit, e.g. 2 tbsp" value={amt} onChangeText={setAmt} />
          <ListRow title="Date and time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
          <Field label="Observation" placeholder="Add a note, e.g. liked it, rash, refused" value={obs} onChangeText={setObs} />
          <Btn label="Review saved allergens" kind="ghost" onPress={() => setAllergy(true)} />
          <Btn testID="save-meal" label="Save meal" disabled={!food.trim() || !k.canLog} onPress={async () => {
            if (!await k.addEvent({ type: 'solid', subtype: food.trim(), started_at: when.toISOString(), note: obs.trim() || null, data: { amount: amt.trim() || null } })) return;
            k.say('Meal saved');
            reset();
          }} />
        </>
      ) : (
        <>
          <Field multiline label="Note" placeholder="Anything the family should know" value={note} onChangeText={setNote} />
          <ListRow title="Date and time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
          <Btn testID="save-note" label="Save note" disabled={!note.trim() || !k.canLog} onPress={async () => {
            if (!await k.addEvent({ type: 'note', started_at: when.toISOString(), note: note.trim() })) return;
            k.say('Note saved');
            reset();
          }} />
        </>
      )}
      <Sheet visible={mSheet} title="Method and time" onClose={() => setMSheet(false)}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {METHODS.map((m) => <Chip key={m} label={m} on={method === m} onPress={() => setMethod(m)} />)}
        </View>
        <ListRow title="Time" sub={fmtWhen(when)} onPress={() => setTime(true)} />
        <Btn label="Done" onPress={() => setMSheet(false)} />
      </Sheet>
      <DateTimeSheet visible={time} value={when} onClose={() => setTime(false)} onPick={setWhen} />
      <Sheet visible={allergy} title="Saved allergens" onClose={() => setAllergy(false)}>
        <T sub size={13}>Labels your family wants reminding about. They can’t establish whether a food is safe.</T>
        {allergens.map((a) => <ListRow key={a} title={a} right={<Link label="Remove" onPress={() => k.updatePrefs({ allergens: allergens.filter((x) => x !== a) })} />} />)}
        {!allergens.length ? <Empty text="No labels saved." /> : null}
        <Field placeholder="Add a label, e.g. Egg" value={newAllergen} onChangeText={setNewAllergen} />
        <Btn label="Add label" disabled={!newAllergen.trim()} onPress={() => { k.updatePrefs({ allergens: [...allergens, newAllergen.trim()] }); setNewAllergen(''); }} />
      </Sheet>
      <Sheet visible={!!alert} title={`${alert?.c} °C`} onClose={() => setAlert(null)}>
        {age < 90 ? (
          <Card style={{ borderColor: t.danger }}>
            <T bold>Babies under 3 months with a temperature of 38 °C or higher should be seen by a doctor straight away.</T>
            <T sub size={13}>Call your doctor or go to a children’s emergency department now. If your baby is hard to wake, struggling to breathe or has a seizure, call {k.settings.emergency}.</T>
          </Card>
        ) : (
          <Card>
            <T bold>This is a fever.</T>
            <T sub size={13}>Keep an eye on feeding, wet diapers and alertness. Contact your doctor if you’re worried, the fever lasts more than a day or two, or your baby seems unwell. If your baby is hard to wake or struggling to breathe, call {k.settings.emergency}.</T>
          </Card>
        )}
        <Btn label="Find nearby care" onPress={() => { setAlert(null); nav.push('clinics'); }} />
        <Btn label="Close" kind="ghost" onPress={() => setAlert(null)} />
      </Sheet>
    </Page>
  );
}
