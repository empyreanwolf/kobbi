import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import { useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Confirm, DateTimeSheet, Empty, Field, Header, Link, ListRow, Row, Sheet, T, Toggle, fmtWhen, shareText, useTheme } from './ui';
import { MOOD_WORDS, localDay, usePersonal } from './personal';
import { estimateLastNight, affirmation } from './wellbeing';

/** Verified Singapore support lines (MOH, KKH). Shown whenever someone looks for support — no mood needed. */
export const SUPPORT_RESOURCES = [
  { name: 'National mindline 1771', detail: '24/7 call, WhatsApp or web chat (MOH)', phone: '1771', whatsapp: '+6566691771', url: 'https://www.mindline.sg' },
  { name: 'KKH Women’s Mental Wellness Service', detail: 'Postnatal depression advice · pnd@kkh.com.sg · Appointments 6294 4050', phone: '62944050', url: 'https://www.kkh.com.sg/symptoms-treatments/postnatal-depression-mental-wellness' },
  { name: 'IMH Mental Health Helpline', detail: '24 hours', phone: '63892222' },
];

async function unlock(k: ReturnType<typeof useKobbi>) {
  if (!k.settings.lockPrivate || Platform.OS === 'web') return true;
  const has = await LocalAuthentication.hasHardwareAsync();
  if (!has) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your private space' });
  return r.success;
}

export function RestPanel() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const mood = usePersonal('mood');
  const rest = usePersonal('rest');
  const [est, setEst] = useState<number | null>(null);
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState('');
  useEffect(() => {
    estimateLastNight(k.events.filter((e) => e.member_id === k.meId)).then(setEst);
  }, [k.events, k.meId]);
  const override = rest.today?.data?.hours as number | undefined;
  const hours = override ?? est;
  const cur = mood.today?.data?.mood;
  return (
    <>
      <Card style={{ alignItems: 'center' }}>
        <T sub>Estimated rest</T>
        <T bold size={32}>{hours === null || hours === undefined ? '—' : `${Math.floor(hours)} h ${Math.round((hours % 1) * 60)} min`}</T>
        <T sub size={12} center>{override !== undefined ? 'Your correction' : 'Estimated from when this phone was quiet overnight · only you see this'}</T>
        <Row>
          <Btn small label="Edit total" kind="ghost" onPress={() => { setVal(hours ? String(hours) : ''); setEdit(true); }} />
        </Row>
      </Card>
      <T sub>{affirmation(hours ?? null, cur)}</T>
      <T bold>How are you feeling?</T>
      <Row>
        {Object.entries(MOOD_WORDS).map(([key, m]) => (
          <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: cur === key }} onPress={() => mood.upsert({ mood: key }, localDay())} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 16, borderWidth: 2, borderColor: cur === key ? t.ink : t.border, backgroundColor: t.card }}>
            <Text style={{ fontSize: 24 }}>{m.icon}</Text>
            <T size={12}>{m.label}</T>
          </Pressable>
        ))}
      </Row>
      <Row>
        <Btn label="My routine" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('routine')} />
        <Btn label="Find support" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('support')} />
      </Row>
      <ListRow title="My journal" sub="Only me · No family or community access" onPress={async () => { if (await unlock(k)) nav.push('journal'); }} />
      <T sub size={12}>A mood is a personal observation. It can’t diagnose anything and never sends an automatic message to your family.</T>
      <Sheet visible={edit} title="Edit total" onClose={() => setEdit(false)}>
        <Field label="Hours of rest last night" keyboardType="decimal-pad" value={val} onChangeText={setVal} placeholder="e.g. 5.5" />
        <Btn label="Save" disabled={!val.trim() || !(Number(val) >= 0 && Number(val) <= 16)} onPress={async () => { if (!await rest.upsert({ hours: Number(val) }, localDay())) return; setEdit(false); }} />
        {override !== undefined ? <Link label="Use the estimate instead" onPress={async () => { if (!await rest.remove(rest.today!.id)) return; setEdit(false); }} /> : null}
      </Sheet>
    </>
  );
}

export function MyRestScreen() {
  const nav = useNav();
  return (
    <Page>
      <Header title="My Rest" onBack={nav.pop} />
      <RestPanel />
    </Page>
  );
}

export function JournalScreen() {
  const nav = useNav();
  const mood = usePersonal('mood');
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [del, setDel] = useState(false);
  const row = mood.rows.find((r) => r.id === open);
  const today = mood.today;
  return (
    <Page>
      <Header title="My journal" onBack={nav.pop} sub={<T sub>Only me · No family or community access</T>} />
      {!today ? <Btn label="Write today's note" kind="soft" onPress={async () => { const r = await mood.upsert({ note: '' }, localDay()); if (r) { setOpen(r.id); setText(''); } }} /> : null}
      {mood.rows.map((r) => (
        <ListRow key={r.id} title={`${r.data?.mood ? MOOD_WORDS[r.data.mood]?.label : 'No mood'} · ${r.day === localDay() ? 'Today' : r.day}`} sub={r.data?.note ? 'Private note saved · Open' : 'No note'} onPress={() => { setOpen(r.id); setText(r.data?.note ?? ''); }} />
      ))}
      {!mood.rows.length ? <Empty text="Entries appear when you check in with a mood or a note." /> : null}
      <Sheet visible={!!row} title={row ? `${row.data?.mood ? MOOD_WORDS[row.data.mood]?.label : 'Note'} · ${row.day}` : ''} onClose={() => setOpen(null)}>
        <Field multiline placeholder="What felt difficult? What helped?" value={text} onChangeText={setText} />
        <Row>
          <Btn label="Delete note" kind="ghost" style={{ flex: 1 }} disabled={!row?.data?.note} onPress={() => setDel(true)} />
          <Btn label="Save note" style={{ flex: 1 }} onPress={async () => { if (!await mood.upsert({ note: text.trim() }, null, row!.id)) return; setOpen(null); }} />
        </Row>
        <Btn label="Ask someone for help" kind="soft" onPress={() => { setOpen(null); nav.push('support'); }} />
        <T sub size={12} center>Asking for help starts a separate message — your journal text is never included.</T>
      </Sheet>
      <Confirm visible={del} title="Delete this note?" body="The note is removed permanently. Your mood for that day stays." yes="Delete note" danger onNo={() => setDel(false)} onYes={async () => { if (!await mood.upsert({ note: '' }, null, row!.id)) return; setDel(false); setOpen(null); }} />
    </Page>
  );
}

export function SupportScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [to, setTo] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const others = k.members.filter((m) => m.id !== k.meId && m.status === 'active');
  const compose = (name: string) => {
    setTo(name);
    setMsg(`Hi ${name}, I'm having a hard time today. Could you check in with me or take the next shift? Thank you 💛`);
  };
  return (
    <Page>
      <Header title="Choose support" onBack={nav.pop} />
      <T sub>Choose someone only if it feels safe. Choosing isn’t sending — you’ll see the exact message first.</T>
      {others.map((m) => <ListRow key={m.id} title={m.label} sub="Send a separate request" onPress={() => compose(m.label)} />)}
      <ListRow title="Choose another trusted person" sub="Friend, family, anyone" onPress={() => compose('there')} />
      <T bold>Professional support</T>
      <T sub size={13}>Available any time, independent of family approval.</T>
      {SUPPORT_RESOURCES.map((r) => (
        <Card key={r.name}>
          <T bold>{r.name}</T>
          <T sub size={13}>{r.detail}</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {r.phone ? <Btn small label={`Call ${r.phone}`} onPress={() => Linking.openURL(`tel:${r.phone}`)} /> : null}
            {r.whatsapp ? <Btn small kind="soft" label="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${r.whatsapp.replace('+', '')}`)} /> : null}
            {r.url ? <Btn small kind="ghost" label="Website" onPress={() => Linking.openURL(r.url!)} /> : null}
          </Row>
        </Card>
      ))}
      <T sub size={12}>In an emergency, call {k.settings.emergency}.</T>
      <Btn label="Cancel" kind="ghost" onPress={nav.pop} />
      <Sheet visible={!!to} title="Preview message" onClose={() => setTo(null)}>
        <T sub size={13}>This is exactly what they will read. Edit it if you like.</T>
        <Field multiline value={msg} onChangeText={setMsg} />
        <Btn label="Send with…" onPress={async () => { await shareText(msg, k.say); setTo(null); }} />
      </Sheet>
    </Page>
  );
}

const ROUTINE_ID = 'kobbi-routine-';
async function scheduleRoutine(id: string, label: string, time: string, on: boolean) {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(ROUTINE_ID + id).catch(() => {});
  if (!on) return;
  const p = await Notifications.getPermissionsAsync();
  if (!p.granted && !(await Notifications.requestPermissionsAsync()).granted) return;
  const [h, m] = time.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    identifier: ROUTINE_ID + id,
    content: { title: label, body: 'Your personal reminder from Kobbi', sound: true },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
  });
}

export function RoutineScreen() {
  const nav = useNav();
  const r = usePersonal('routine');
  const [label, setLabel] = useState(nav.params?.preset ?? '');
  const [time, setTime] = useState(() => {
    const d = new Date();
    d.setHours(10, 0, 0, 0);
    return d;
  });
  const [pick, setPick] = useState(false);
  const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const pretty = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  };
  return (
    <Page>
      <Header title="My routine" onBack={nav.pop} sub={<T sub>Personal · Only this account sees the routine</T>} />
      {r.rows.map((x) => (
        <Toggle key={x.id} title={`${x.data.label}`} sub={`${pretty(x.data.time)} · reminder ${x.data.on ? 'on' : 'off'}`} value={!!x.data.on} onChange={async (on) => { if (!await r.upsert({ on }, null, x.id)) return; await scheduleRoutine(x.id, x.data.label, x.data.time, on); }} />
      ))}
      {!r.rows.length ? <Empty text="e.g. Drink water at 10:00 am" /> : null}
      <Card>
        <Field label="Task" placeholder="Enter a label" value={label} onChangeText={setLabel} />
        <ListRow title="Reminder time" sub={time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).toLowerCase()} onPress={() => setPick(true)} />
        <Btn label="Save routine" disabled={!label.trim()} onPress={async () => {
          const row = await r.upsert({ label: label.trim(), time: hhmm(time), on: true });
          if (!row) return;
          await scheduleRoutine(row.id, label.trim(), hhmm(time), true);
          setLabel('');
        }} />
      </Card>
      {r.rows.length ? <T sub size={12}>Turn a reminder off with its switch. Reminders don’t add anything to baby records.</T> : null}
      {Platform.OS === 'web' ? <T sub size={12}>Phone reminders work in the app on iPhone and Android.</T> : null}
      {r.rows.map((x) => <Link key={'d' + x.id} label={`Delete “${x.data.label}”`} onPress={async () => { if (await r.remove(x.id)) await scheduleRoutine(x.id, '', '00:00', false); }} />)}
      <DateTimeSheet visible={pick} value={time} allowFuture title="Reminder time" onClose={() => setPick(false)} onPick={setTime} />
    </Page>
  );
}

export { fmtWhen };
