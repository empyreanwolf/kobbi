import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Share, Switch, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { cloud, QUICK, useKobbi } from './store';
import { AVATAR_COLORS, LABELS, THEMES } from './theme';
import { Btn, Card, Chip, Field, Row, T, useTheme, useTick } from './ui';
import { activeSleep, ageDays, fmtDur, fmtRel, fmtTime, isNight, predict } from './reminders';
import { nursingInProgress, SheetKind } from './sheets';
import { AvatarCfg, Ev, Member, ThemeKey } from './types';
import { BUILD } from './version';
import { ART, ART_KEYS, artFor, Baby, defaultAvatar, FACIALS, HAIR_COLORS, HAIRS, OUTFIT_COLORS, OUTFITS, Person, SKINS } from './avatar';
import { badges, blooms, bricks, DECOR, milkJourney, todaysQuests, weightLine } from './game';
import { BubblesCard } from './bubbles';
import { affirmation, contextualTips, estimateLastNight, lowStreak, MOODS } from './wellbeing';
import { isMonthBirthday, monthAge } from './memories';
import { GrowthCard } from './growth';
import { StashCard, ThawedBanner } from './stash';

const today = () => new Date().toDateString();
const isToday = (iso: string) => new Date(iso).toDateString() === today();
const avatarOf = (m: Member, i: number): AvatarCfg => m.avatar ?? { ...defaultAvatar(i), outfitColor: m.color ?? defaultAvatar(i).outfitColor };

/* ---------------- Onboarding ---------------- */
export function Onboarding() {
  const { createFamily, joinFamily } = useKobbi();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [baby, setBaby] = useState('');
  const [birth, setBirth] = useState(new Date().toISOString().slice(0, 10));
  const [sex, setSex] = useState<'male' | 'female' | null>(null);
  const [name, setName] = useState('');
  const [label, setLabel] = useState('Mama');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const take = (url?: string | null) => {
      const m = url && /[?&]code=([A-Za-z0-9]{6})/.exec(url);
      if (m) { setMode('join'); setCode(m[1].toUpperCase()); }
    };
    Linking.getInitialURL().then(take);
    const sub = Linking.addEventListener('url', (e) => take(e.url));
    return () => sub.remove();
  }, []);
  const color = AVATAR_COLORS[LABELS.indexOf(label) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
  const bd = /^\d{4}-\d{2}-\d{2}$/.test(birth) ? new Date(birth + 'T00:00:00') : null;
  const birthOk = !!bd && !isNaN(bd.getTime()) && bd.getTime() <= Date.now() && bd.getTime() > Date.now() - 6 * 365 * 86400000
    && bd.getMonth() + 1 === Number(birth.slice(5, 7)); // rejects 2026-02-31 style dates
  const ok = name.trim() && label && (mode === 'join' ? code.trim().length === 6 : baby.trim() && sex && birthOk);
  return (
    <View style={{ gap: 16 }}>
      <T size={30} bold center>Kobbi 🧸</T>
      <T sub center size={12}>{BUILD}</T>
      <T sub center>Your cozy family care companion</T>
      <Row style={{ justifyContent: 'center' }}>
        <Chip label="New baby" on={mode === 'create'} onPress={() => setMode('create')} />
        <Chip label="Join with code" on={mode === 'join'} onPress={() => setMode('join')} />
      </Row>
      <Card>
        <T bold>You</T>
        <Field placeholder="Your name" value={name} onChangeText={setName} />
        <Row style={{ flexWrap: 'wrap' }}>
          {LABELS.map((l) => <Chip key={l} label={l} on={label === l} onPress={() => setLabel(l)} />)}
        </Row>
        <View style={{ alignItems: 'center' }}><Person cfg={{ ...defaultAvatar(LABELS.indexOf(label)), outfitColor: color }} label={label} /></View>
        <T sub size={12} center>You can customise your look later in Me.</T>
      </Card>
      {mode === 'create' ? (
        <Card>
          <T bold>Baby</T>
          <Field placeholder="Baby's name" value={baby} onChangeText={setBaby} />
          <Field placeholder="Birth date YYYY-MM-DD" value={birth} onChangeText={setBirth} />
          {birth.length >= 10 && !birthOk && <T size={12} style={{ color: '#C0563F' }}>Please enter a real birth date (YYYY-MM-DD), not in the future.</T>}
          <T sub size={12}>Growth chart (WHO charts differ for boys and girls)</T>
          <Row><Chip label="Boy chart" on={sex === 'male'} onPress={() => setSex('male')} /><Chip label="Girl chart" on={sex === 'female'} onPress={() => setSex('female')} /></Row>
        </Card>
      ) : (
        <Card>
          <T bold>Invite code</T>
          <Field placeholder="e.g. 7F3A9C" autoCapitalize="characters" autoCorrect={false} maxLength={6} value={code} onChangeText={(x) => setCode(x.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
          {!cloud && <T sub>Joining needs cloud sync — see README to add Supabase keys.</T>}
        </Card>
      )}
      <Btn big label={busy ? '…' : mode === 'create' ? 'Start' : 'Join family'} disabled={!ok || busy}
        onPress={async () => {
          setBusy(true);
          if (mode === 'create') await createFamily(baby.trim(), birth, sex!, name.trim(), label, color);
          else await joinFamily(code, name.trim(), label, color);
          setBusy(false);
        }} />
    </View>
  );
}

/* ---------------- Home / Nursery ---------------- */
const babyAge = (birth: string) => {
  const d = ageDays(birth);
  if (d < 14) return `${d} days old`;
  if (d < 90) return `${Math.floor(d / 7)} weeks ${d % 7}d`;
  return `${monthAge(birth)} months`;
};

const QUICK_LABEL: Record<string, string> = { nursing: '🤱 Nursing', bottle: '🍼 Bottle', pump: '💧 Pump', sleep: '🌙 Sleep', wet: '💦 Wet', dirty: '💩 Dirty', both: '💦💩 Both', supplement: '☀️ Drops & vitamins' };

function MorningCard() {
  const k = useKobbi();
  const { events, meId, addEvent, canLog } = k;
  const [est, setEst] = useState<number | null | undefined>(undefined);
  const mine = events.filter((e) => e.member_id === meId);
  const sleptLogged = mine.find((e) => e.type === 'psleep' && isToday(e.started_at));
  const moodToday = mine.find((e) => e.type === 'mood' && isToday(e.started_at));
  useEffect(() => {
    estimateLastNight(mine).then(setEst);
  }, [events.length]);
  if (!canLog) return null;
  const h = new Date().getHours();
  const hrs = sleptLogged?.data?.hours ?? null;
  return (
    <Card>
      <T sub size={12} bold>GOOD {h < 12 ? 'MORNING' : h < 18 ? 'AFTERNOON' : 'EVENING'}</T>
      <T>{affirmation(hrs, moodToday?.subtype ?? undefined)}</T>
      {!sleptLogged && h >= 5 && (
        <>
          <T sub size={13}>{est ? `Looks like you got ~${est} h of broken sleep last night — tap to confirm.` : 'How much sleep did you get last night?'}</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {(est ? [est, 3, 4, 5, 6, 7] : [3, 4, 5, 6, 7, 8]).filter((v, i, a) => a.indexOf(v) === i).map((v, i) => (
              <Chip key={v} label={`${i === 0 && est ? '✓ ' : ''}${v} h`} on={i === 0 && !!est} onPress={() => addEvent({ type: 'psleep', started_at: new Date().toISOString(), data: { hours: v, estimated: est } })} />
            ))}
          </Row>
        </>
      )}
      {!moodToday && (
        <>
          <T sub size={13}>Today's mood weather</T>
          <Row style={{ justifyContent: 'space-between' }}>
            {MOODS.map((m) => (
              <Pressable key={m.key} onPress={() => addEvent({ type: 'mood', subtype: m.key, started_at: new Date().toISOString() })} style={{ alignItems: 'center', padding: 6 }}>
                <T size={28}>{m.icon}</T><T sub size={11}>{m.label}</T>
              </Pressable>
            ))}
          </Row>
        </>
      )}
    </Card>
  );
}

function QuestsCard() {
  const { events, meId, addEvent, canLog } = useKobbi();
  if (!canLog) return null;
  const qs = todaysQuests();
  const done = qs.filter((q) => q.done(events, meId)).length;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T sub size={12} bold>COZY QUESTS · PICK ANY 1 OR 2</T>
        <T sub size={12}>{done >= 2 ? '+5 🧱' : done === 1 ? '+2 🧱' : ''}</T>
      </Row>
      {qs.map((q) => {
        const ok = q.done(events, meId);
        return (
          <Row key={q.key} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1, opacity: ok ? 0.6 : 1 }}>{ok ? '✅' : q.icon} {q.title}</T>
            {q.manual && !ok && <Btn kind="ghost" label="Done" style={{ minHeight: 36, paddingVertical: 4 }} onPress={() => addEvent({ type: 'quest', subtype: q.key, started_at: new Date().toISOString() })} />}
          </Row>
        );
      })}
      <T sub size={11}>No streaks, no penalties — skipped days are fine.</T>
    </Card>
  );
}

export function Home({ open, go }: { open: (k: SheetKind) => void; go: (tab: string) => void }) {
  useTick(30_000);
  const k = useKobbi();
  const t = useTheme();
  const { family, events, members, me, canLog, settings } = k;
  // heavy, history-wide stats only recompute when the data changes (not on every 30 s tick)
  const stats = useMemo(() => (family ? { b: bricks(events, members), bl: blooms(events, family.baby_birth), j: milkJourney(events) } : null), [events, members, family?.baby_birth]);
  const lastTap = useRef<Record<string, number>>({});
  const [nursing, setNursing] = useState(false);
  useEffect(() => {
    nursingInProgress().then(setNursing);
  }); // cheap AsyncStorage read; keeps the button honest after the sheet closes
  if (!family || !stats) return null;
  const sleeping = activeSleep(events);
  const lastFeed = events.find((e) => e.type === 'feed');
  const lastDiaper = events.find((e) => e.type === 'diaper');
  const fedRecently = lastFeed && Date.now() - new Date(lastFeed.started_at).getTime() < 30 * 60_000;
  const nourished = events.some((e) => e.type === 'supplement' && ['Vitamin D drops', 'Probiotic'].includes(e.subtype ?? '') && isToday(e.started_at));
  const preds = predict(events, family.baby_birth, family.baby_name, settings.wakeToFeed);
  const showSleepPrompt = canLog && !sleeping && lastFeed && fedRecently && isNight() && events[0]?.id === lastFeed.id;
  const now = new Date().toISOString();
  const { b, bl, j } = stats;
  const unlocked = DECOR.filter((d) => b >= d.at);
  const next = DECOR.find((d) => b < d.at);
  const celebrate = isMonthBirthday(family.baby_birth);
  const tips = contextualTips(events, family.baby_birth);
  const roughNight = (m: Member) => {
    const s = events.find((e) => e.type === 'psleep' && e.member_id === m.id && isToday(e.started_at));
    return s && s.data?.hours < 5;
  };
  const needsWarmth = members.filter((m) => m.id !== me?.id && (roughNight(m) || lowStreak(events, m.id) >= 2));

  const todays = events.filter((e) => isToday(e.started_at));
  const mlBy = (st: string) => todays.filter((e) => e.type === 'feed' && e.subtype === st).reduce((a, e) => a + (e.ml ?? 0), 0);
  const sleepMs = todays.filter((e) => e.type === 'sleep').reduce((a, e) => a + ((e.ended_at ? new Date(e.ended_at).getTime() : Date.now()) - new Date(e.started_at).getTime()), 0);
  const show = (m: string) => !settings.hiddenModules.includes(m);
  const lastW = events.find((e) => e.type === 'growth' && e.data?.weight);

  const act: Record<string, () => void> = {
    nursing: () => open('nursing'),
    bottle: () => open('bottle'),
    pump: () => open('pump'),
    sleep: () => (sleeping ? k.updateEvent(sleeping.id, { ended_at: now }) : k.addEvent({ type: 'sleep', started_at: now })),
    wet: () => k.addEvent({ type: 'diaper', subtype: 'wet', started_at: now }),
    dirty: () => k.addEvent({ type: 'diaper', subtype: 'dirty', started_at: now }),
    both: () => k.addEvent({ type: 'diaper', subtype: 'both', started_at: now }),
    supplement: () => open('supplement'),
  };
  const order = [...settings.order.filter((x) => QUICK.includes(x)), ...QUICK.filter((x) => !settings.order.includes(x))].filter((x) => !settings.hidden.includes(x));

  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <T size={26} bold>{family.baby_name}</T>
          <T sub>{babyAge(family.baby_birth)}  ·  {BUILD}</T>
        </View>
        <Pressable onPress={() => k.setSettings({ theme: settings.theme === 'amber' ? 'oat' : 'amber' })} style={{ padding: 10 }}>
          <T size={24}>{settings.theme === 'amber' ? '☀️' : '🌙'}</T>
        </Pressable>
      </Row>

      {/* Nursery */}
      <Card style={{ backgroundColor: t.dark ? t.card : t.border + '55' }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T sub size={12} bold>THE NURSERY</T>
          <T sub size={12}>🧱 {b}  ·  🌸 {bl.total}</T>
        </Row>
        {celebrate && (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <T center bold size={18}>Happy {monthAge(family.baby_birth)}-month birthday, {family.baby_name}!</T>
            <Btn label="📸 Capture the moment" onPress={() => go('memories')} />
          </View>
        )}
        {/* the room: wall, window with this week's blooms, shelf decor, floor */}
        <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: t.dark ? '#1E1208' : '#FBF4EA', borderWidth: 1, borderColor: t.border }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 12, paddingTop: 10 }}>
            <View style={{ width: 74, height: 56, borderRadius: 10, borderWidth: 3, borderColor: t.dark ? '#3A2210' : '#E8D9C3', backgroundColor: t.dark ? '#0B1630' : sleeping ? '#C9D7EE' : '#DDEFFA', alignItems: 'center', justifyContent: 'flex-end' }}>
              <T size={13}>{sleeping || isNight() ? '🌙' : '☀️'}</T>
              <T size={12}>{'🌸'.repeat(Math.min(4, bl.thisWeek >= 5 ? 1 + Math.floor(bl.total / 2) : bl.total ? 1 : 0)) || '🌱'}</T>
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <T size={18}>{unlocked.slice(1).map((d) => d.icon).join(' ')}</T>
              <View style={{ height: 3, width: '80%', backgroundColor: t.dark ? '#3A2210' : '#E8D9C3', borderRadius: 2, marginTop: 2 }} />
            </View>
          </Row>
          {celebrate && <T center size={26}>🎈 🎉 🎂 🎉 🎈</T>}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', flexWrap: 'wrap', paddingHorizontal: 6, paddingTop: 4, zIndex: 1 }}>
            {members.map((m, i) => (
              <View key={m.id} style={{ alignItems: 'center', marginBottom: -6 }}>
                <Person cfg={avatarOf(m, i)} label={m.label} asleep={!m.on_duty} tired={!!roughNight(m)} dim={!m.on_duty} size={members.length > 3 ? 52 : 64} />
              </View>
            ))}
            <View style={{ alignItems: 'center', marginBottom: -6 }}>
              <Baby sleeping={!!sleeping} full={!!fedRecently} glow={nourished} label={family.baby_name} size={58} />
            </View>
          </View>
          <View style={{ minHeight: 26, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: t.dark ? '#2A1808' : '#EAD7BE', alignItems: 'center', justifyContent: 'center' }}>
            <T size={11} sub center>{members.map((m) => `${m.label}: ${m.on_duty ? (sleeping ? 'rocking 🪑' : 'on duty 🍼') : 'resting 💤'}`).join('  ·  ')}  ·  {family.baby_name}: {sleeping ? 'Zzz 🌙' : fedRecently ? 'full tummy 😋' : nourished ? 'nourished glow ✨' : 'awake 🙂'}</T>
          </View>
        </View>
        {next && <T sub size={11} center>{next.at - b} more 🧱 to unlock {next.icon} {next.name} · this week {bl.thisWeek}/7 care days (5 blooms a flower)</T>}
        {me && <Btn kind={me.on_duty ? 'ghost' : 'primary'} label={me.on_duty ? `${me.label} is on duty · tap to go off duty` : `Take the baton — go on duty`} onPress={() => k.setDuty(!me.on_duty)} />}
        {needsWarmth.map((m) => <T key={m.id} sub size={12} center>☕ {m.label} had a rough one — send some extra warmth today.</T>)}
      </Card>

      {settings.stashOn && <ThawedBanner />}

      {showSleepPrompt && (
        <Card>
          <T bold>Did {family.baby_name} fall asleep? 😴</T>
          <Btn label="Yes — start sleep timer" onPress={() => k.addEvent({ type: 'sleep', started_at: now })} />
        </Card>
      )}

      <Row>
        <Card style={{ flex: 1 }}>
          <T sub size={12}>Last feed</T>
          <T bold>{lastFeed ? fmtRel(new Date(lastFeed.started_at).getTime()) : '—'}</T>
          {lastFeed && <T sub size={12}>{lastFeed.ml ? `${lastFeed.ml} ml ` : ''}{lastFeed.subtype}</T>}
        </Card>
        <Card style={{ flex: 1 }}>
          <T sub size={12}>{sleeping ? 'Sleeping for' : 'Last diaper'}</T>
          <T bold>{sleeping ? fmtDur(Date.now() - new Date(sleeping.started_at).getTime()) : lastDiaper ? fmtRel(new Date(lastDiaper.started_at).getTime()) : '—'}</T>
        </Card>
      </Row>

      {canLog ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {order.map((key) => (
            <Btn key={key} big label={key === 'sleep' && sleeping ? '☀️ Woke up' : key === 'nursing' && nursing ? '🤱 Nursing… (timer on)' : QUICK_LABEL[key]} onPress={() => {
              const t0 = Date.now();
              if (t0 - (lastTap.current[key] ?? 0) < 1500) return; // ignore an accidental double tap
              lastTap.current[key] = t0;
              act[key]();
            }} style={{ flexBasis: '47%', flexGrow: 1 }} kind={key === 'supplement' ? 'ghost' : 'primary'} />
          ))}
        </View>
      ) : (
        <Card><T sub>You have view-only access.</T></Card>
      )}

      {show('morning') && <MorningCard />}

      {show('bubbles') && <BubblesCard compact />}

      {show('tips') && tips[0] && (
        <Card>
          <T bold>{tips[0].icon} {tips[0].title}</T>
          <T sub size={13}>{tips[0].body}</T>
        </Card>
      )}

      {show('coming') && <Card>
        <T sub size={12} bold>COMING UP</T>
        {preds.length === 0 && <T sub>Log a feed or sleep to start smart reminders.</T>}
        {preds.map((p) => (
          <Row key={p.key} style={{ justifyContent: 'space-between' }}>
            <T>{p.key === 'feed' ? '🍼 Next feed' : p.key === 'nap' ? '🌙 Nap sweet-spot' : '💧 Pump'}</T>
            <T sub>{fmtTime(new Date(p.at).toISOString())} · {fmtRel(p.at)}{p.suppressed ? ` (quiet: ${p.suppressed})` : ''}</T>
          </Row>
        ))}
      </Card>}

      {show('quests') && <QuestsCard />}

      {show('today') && <Card>
        <T sub size={12} bold>TODAY</T>
        <Row style={{ justifyContent: 'space-between' }}><T>Feeds</T><T bold>{todays.filter((e) => e.type === 'feed').length}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Formula · Breast milk · Combo</T><T bold>{mlBy('formula')} · {mlBy('ebm')} · {mlBy('combo')} ml</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Pumped</T><T bold>{todays.filter((e) => e.type === 'pump').reduce((a, e) => a + (e.ml ?? 0), 0)} ml</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Sleep</T><T bold>{fmtDur(sleepMs)}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Diapers (wet / dirty)</T><T bold>{todays.filter((e) => e.type === 'diaper' && e.subtype !== 'dirty').length} / {todays.filter((e) => e.type === 'diaper' && e.subtype !== 'wet').length}</T></Row>
      </Card>}

      {show('journey') && (j.total > 0 || lastW) && (
        <Card>
          <T sub size={12} bold>BABY'S JOURNEY</T>
          {j.total > 0 && <T>{family.baby_name} has had {(j.total / 1000).toFixed(1)} L of milk — {j.line}</T>}
          {lastW && <T>{family.baby_name} is {weightLine(Number(lastW.data.weight))}</T>}
        </Card>
      )}
    </View>
  );
}

/* ---------------- Baby (growth, stash, journey) ---------------- */
export function BabyScreen() {
  const { family, events, settings } = useKobbi();
  if (!family) return null;
  const j = milkJourney(events);
  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>{family.baby_name}</T>
      <Card>
        <T sub size={12} bold>BABY'S JOURNEY — MILK SINCE BIRTH</T>
        <Row style={{ justifyContent: 'space-between' }}><T>Formula</T><T bold>{(j.by.formula / 1000).toFixed(2)} L</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Breast milk (bottle)</T><T bold>{(j.by.ebm / 1000).toFixed(2)} L</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Combo</T><T bold>{(j.by.combo / 1000).toFixed(2)} L</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Nursing (weighed feeds)</T><T bold>{(j.by.nursing / 1000).toFixed(2)} L</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T bold>Total</T><T bold>{(j.total / 1000).toFixed(2)} L</T></Row>
        {j.total > 0 && <T sub>That's {j.line}</T>}
        {(() => { const w = events.find((e) => e.type === 'growth' && e.data?.weight); return w ? <T bold>⚖️ {family.baby_name} is {weightLine(Number(w.data.weight))}</T> : null; })()}
      </Card>
      <GrowthCard />
      {settings.stashOn ? <StashCard /> : <Card><T sub size={13}>🧊 Stash Pantry is hidden. Turn it on in Me → Settings if you'd like to track fridge & freezer milk.</T></Card>}
    </View>
  );
}

/* ---------------- Timeline ---------------- */
const ICON: Record<string, string> = { feed: '🍼', pump: '💧', sleep: '🌙', diaper: '🧷', supplement: '☀️', growth: '📏', mood: '🌤️', psleep: '😴', milestone: '⭐', photo: '📷', stash: '🧊', duty: '🤝', quest: '🫶', temp: '🌡️' };
function describe(e: Ev) {
  if (e.type === 'feed') return e.subtype === 'nursing' ? `Nursing ${e.note ?? ''}${e.ml ? ` · ${e.ml} ml` : ''}` : `${e.ml} ml ${e.subtype === 'ebm' ? 'breast milk' : e.subtype}`;
  if (e.type === 'pump') return `Pumped ${e.ml} ml${e.note ? ` (${e.note})` : ''}`;
  if (e.type === 'sleep') return e.ended_at ? `Slept ${fmtDur(new Date(e.ended_at).getTime() - new Date(e.started_at).getTime())}` : 'Sleeping now…';
  if (e.type === 'diaper') return `${e.subtype === 'wet' ? 'Wet' : e.subtype === 'dirty' ? 'Dirty' : 'Wet + dirty'} diaper`;
  if (e.type === 'growth') return [e.data?.weight && `${e.data.weight} kg`, e.data?.length && `${e.data.length} cm`, e.data?.head && `head ${e.data.head} cm`].filter(Boolean).join(' · ');
  if (e.type === 'mood') return `Mood: ${MOODS.find((m) => m.key === e.subtype)?.icon ?? ''} ${e.subtype}`;
  if (e.type === 'psleep') return `Parent slept ~${e.data?.hours} h`;
  if (e.type === 'milestone') return e.subtype ?? 'Milestone';
  if (e.type === 'photo') return `Monthly portrait (${e.data?.month} mo)`;
  if (e.type === 'stash') return `Stash: ${e.ml} ml to ${e.data?.loc}${e.data?.usedAt ? ' (used)' : e.data?.thawedAt ? ' (thawed)' : ''}`;
  if (e.type === 'duty') return e.subtype === 'on' ? 'Took the baton' : 'Went off duty';
  if (e.type === 'quest') return `Quest: ${e.subtype}`;
  if (e.type === 'temp') return `Temperature ${e.data?.c} °C`;
  return e.subtype ?? 'Supplement';
}

export function Timeline() {
  const { events, members, canLog, deleteEvent } = useKobbi();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [limit, setLimit] = useState(150);
  const shown = events.filter((e) => all || ['feed', 'pump', 'sleep', 'diaper', 'supplement', 'growth', 'temp', 'milestone'].includes(e.type));
  let day = '';
  return (
    <View style={{ gap: 8 }}>
      <T size={24} bold>Timeline</T>
      <Row style={{ justifyContent: 'space-between' }}>
        <T sub style={{ flex: 1 }}>Live for every caregiver. Long-press to delete.</T>
        <Chip label={all ? 'All' : 'Care only'} on={all} onPress={() => setAll(!all)} />
      </Row>
      {shown.length === 0 && <Card><T sub>Nothing logged yet.</T></Card>}
      {shown.slice(0, limit).map((e) => {
        const d = new Date(e.started_at).toDateString();
        const header = d !== day ? (day = d) : null;
        const who = members.find((m) => m.id === e.member_id)?.label ?? '';
        return (
          <View key={e.id}>
            {header && <T sub bold style={{ marginTop: 10 }}>{header}</T>}
            <Pressable onLongPress={() => canLog && setConfirm(e.id)}>
              <Card style={{ paddingVertical: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T style={{ flex: 1 }}>{ICON[e.type]} {describe(e)}</T>
                  <T sub size={12}>{fmtTime(e.started_at)} · {who}</T>
                </Row>
                {confirm === e.id && (
                  <Row>
                    <Btn kind="danger" label="Delete" onPress={() => { deleteEvent(e.id); setConfirm(null); }} style={{ flex: 1 }} />
                    <Btn kind="ghost" label="Keep" onPress={() => setConfirm(null)} style={{ flex: 1 }} />
                  </Row>
                )}
              </Card>
            </Pressable>
          </View>
        );
      })}
      {shown.length > limit && <Btn kind="ghost" label={`Show older (${shown.length - limit} more)`} onPress={() => setLimit(limit + 200)} />}
    </View>
  );
}

/* ---------------- Me: avatar, scrapbook, family, settings ---------------- */
function AvatarEditor() {
  const { me, members, updateMe } = useKobbi();
  if (!me) return null;
  const cfg = avatarOf(me, members.indexOf(me));
  const set = (p: Partial<AvatarCfg>) => updateMe({ avatar: { ...cfg, ...p } });
  const Swatches = ({ list, val, k }: { list: string[]; val: string; k: keyof AvatarCfg }) => (
    <Row style={{ flexWrap: 'wrap' }}>
      {list.map((c) => <Pressable key={c} onPress={() => set({ [k]: c } as Partial<AvatarCfg>)} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: c, borderWidth: val === c ? 3 : 1, borderColor: '#0006' }} />)}
    </Row>
  );
  return (
    <Card>
      <T sub size={12} bold>MY AVATAR</T>
      <View style={{ alignItems: 'center' }}><Person cfg={cfg} size={110} label={me.label} /></View>
      <T sub size={12}>Label</T>
      <Row style={{ flexWrap: 'wrap' }}>{LABELS.map((l) => <Chip key={l} label={l} on={me.label === l} onPress={() => updateMe({ label: l })} />)}</Row>
      <T sub size={12}>Look</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {ART_KEYS.map((a) => <Chip key={a} label={`🎨 ${ART[a].label}`} on={artFor(cfg, me.label) === a} onPress={() => set({ style: 'art', art: a })} />)}
        <Chip label="✏️ Build my own" on={!artFor(cfg, me.label)} onPress={() => set({ style: 'custom' })} />
      </Row>
      {!artFor(cfg, me.label) && <>
      <T sub size={12}>Skin tone</T><Swatches list={SKINS} val={cfg.skin} k="skin" />
      <T sub size={12}>Hair</T>
      <Row style={{ flexWrap: 'wrap' }}>{HAIRS.map((h) => <Chip key={h} label={h} on={cfg.hair === h} onPress={() => set({ hair: h })} />)}</Row>
      <Swatches list={HAIR_COLORS} val={cfg.hairColor} k="hairColor" />
      <T sub size={12}>Facial hair & glasses</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {FACIALS.map((f) => <Chip key={f} label={f} on={cfg.facial === f} onPress={() => set({ facial: f })} />)}
        <Chip label="👓 glasses" on={cfg.glasses} onPress={() => set({ glasses: !cfg.glasses })} />
      </Row>
      <T sub size={12}>Outfit</T>
      <Row style={{ flexWrap: 'wrap' }}>{OUTFITS.map((o) => <Chip key={o} label={o} on={cfg.outfit === o} onPress={() => set({ outfit: o })} />)}</Row>
      <Swatches list={OUTFIT_COLORS} val={cfg.outfitColor} k="outfitColor" />
      </>}
    </Card>
  );
}

function Scrapbook() {
  const { events, meId } = useKobbi();
  const list = badges(events, meId);
  return (
    <Card>
      <T sub size={12} bold>MEMORY SCRAPBOOK · {list.filter((b) => b.earned).length}/{list.length} BADGES</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((b) => (
          <View key={b.key} style={{ width: '30%', flexGrow: 1, alignItems: 'center', padding: 8, opacity: b.earned ? 1 : 0.35 }}>
            <T size={30}>{b.earned ? b.icon : '🔒'}</T>
            <T bold size={12} center>{b.name}</T>
            <T sub size={10} center>{b.desc}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}

export function FamilyScreen() {
  const { family, members, me, setRole } = useKobbi();
  if (!family) return null;
  const owner = me?.role === 'owner';
  return (
    <View style={{ gap: 14 }}>
      <Card>
        <T sub size={12} bold>INVITE (FREE, NO SEAT LIMIT)</T>
        {cloud ? (
          <>
            <View style={{ alignItems: 'center', padding: 10, backgroundColor: '#fff', borderRadius: 16, alignSelf: 'center' }}>
              <QRCode value={`kobbi://join?code=${family.invite_code}`} size={160} />
            </View>
            <T sub size={12} center>Scan with the Kobbi app, or type the code:</T>
            <T size={34} bold center style={{ letterSpacing: 6 }}>{family.invite_code}</T>
            <Btn label="Share invite" onPress={() => Share.share({ message: `Join ${family.baby_name}'s care team on Kobbi 🧸\nInvite code: ${family.invite_code}\nkobbi://join?code=${family.invite_code}` })} />
          </>
        ) : (
          <T sub>Local mode — add Supabase keys (see README) to invite partners, grandparents or a nanny.</T>
        )}
      </Card>
      {members.map((m, i) => (
        <Card key={m.id}>
          <Row>
            <Person cfg={avatarOf(m, i)} size={44} />
            <View style={{ flex: 1 }}>
              <T bold>{m.name}{m.id === me?.id ? ' (you)' : ''}</T>
              <T sub size={12}>{m.label} · {m.role === 'owner' ? 'Owner' : m.role === 'full' ? 'Can log' : 'View only'} · {m.on_duty ? 'On duty' : 'Off duty'}</T>
            </View>
          </Row>
          {owner && m.role !== 'owner' && (
            <Row>
              <Chip label="Can log" on={m.role === 'full'} onPress={() => setRole(m.id, 'full')} />
              <Chip label="View only" on={m.role === 'view'} onPress={() => setRole(m.id, 'view')} />
            </Row>
          )}
        </Card>
      ))}
    </View>
  );
}

export const MODULES: [string, string][] = [
  ['bubbles', "Today's bubbles (drops & vitamins)"], ['morning', 'Morning check-in (sleep & mood)'], ['tips', 'Right-now tips'],
  ['coming', 'Coming up (reminders)'], ['quests', 'Cozy quests'], ['today', 'Today totals'], ['journey', "Baby's journey"],
  ['tab:baby', 'Baby tab'], ['tab:memories', 'Memories tab'], ['tab:care', 'Care tab'],
];

export function SettingsScreen() {
  const { settings, setSettings, resetLocal } = useKobbi();
  const t = useTheme();
  const [sure, setSure] = useState(false);
  const order = [...settings.order.filter((x) => QUICK.includes(x)), ...QUICK.filter((x) => !settings.order.includes(x))];
  const move = (k: string, d: number) => {
    const a = [...order];
    const i = a.indexOf(k), j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    setSettings({ order: a });
  };
  return (
    <View style={{ gap: 14 }}>
      <Card>
        <T sub size={12} bold>MY THEME (THIS DEVICE ONLY)</T>
        {(Object.keys(THEMES) as ThemeKey[]).map((k) => (
          <Pressable key={k} onPress={() => setSettings({ theme: k })}>
            <Row>
              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: THEMES[k].accent, borderWidth: settings.theme === k ? 3 : 0, borderColor: t.text }} />
              <T bold={settings.theme === k}>{THEMES[k].name}</T>
            </Row>
          </Pressable>
        ))}
        <Row style={{ justifyContent: 'space-between' }}><T>Larger, high-contrast text</T><Switch value={settings.largeText} onValueChange={(v) => setSettings({ largeText: v })} /></Row>
      </Card>
      <Card>
        <T sub size={12} bold>MY QUICK BUTTONS</T>
        {order.map((k) => (
          <Row key={k} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1, opacity: settings.hidden.includes(k) ? 0.4 : 1 }}>{QUICK_LABEL[k]}</T>
            <Btn kind="ghost" label="↑" style={{ minHeight: 36, paddingVertical: 4 }} onPress={() => move(k, -1)} />
            <Btn kind="ghost" label="↓" style={{ minHeight: 36, paddingVertical: 4 }} onPress={() => move(k, 1)} />
            <Switch value={!settings.hidden.includes(k)} onValueChange={(v) => setSettings({ hidden: v ? settings.hidden.filter((x) => x !== k) : [...settings.hidden, k] })} />
          </Row>
        ))}
      </Card>
      <Card>
        <T sub size={12} bold>SHOW ON MY SCREEN</T>
        {MODULES.map(([k, label]) => (
          <Row key={k} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1 }}>{label}</T>
            <Switch value={!settings.hiddenModules.includes(k)} onValueChange={(v) => setSettings({ hiddenModules: v ? settings.hiddenModules.filter((x) => x !== k) : [...settings.hiddenModules, k] })} />
          </Row>
        ))}
      </Card>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}><T>Smart reminders</T><Switch value={settings.remindersOn} onValueChange={(v) => setSettings({ remindersOn: v })} /></Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><T>Newborn wake-to-feed</T><T sub size={12}>Under 1 month: feed reminders still fire during naps.</T></View>
          <Switch value={settings.wakeToFeed} onValueChange={(v) => setSettings({ wakeToFeed: v })} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><T>Stash Pantry</T><T sub size={12}>Private, off by default. Tracks fridge/freezer milk.</T></View>
          <Switch value={settings.stashOn} onValueChange={(v) => setSettings({ stashOn: v })} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ flex: 1 }}>Emergency number</T>
          <Field value={settings.emergency} keyboardType="phone-pad" onChangeText={(v) => setSettings({ emergency: v.replace(/[^\d+]/g, '') })} style={{ width: 90, textAlign: 'center' }} />
        </Row>
        <T sub size={12}>Reminders go only to on-duty caregivers, and cancel themselves when anyone logs early.</T>
      </Card>
      <Card>
        <T sub size={12}>Kobbi {BUILD}</T>
        <T sub size={12}>Sync: {cloud ? 'Cloud (Supabase) — live across devices' : 'Local only on this device'}</T>
        {sure ? (
          <Row>
            <Btn kind="danger" label="Yes, sign out / wipe" onPress={resetLocal} style={{ flex: 1 }} />
            <Btn kind="ghost" label="Cancel" onPress={() => setSure(false)} style={{ flex: 1 }} />
          </Row>
        ) : (
          <Btn kind="ghost" label={cloud ? 'Sign out of this device' : 'Reset all local data'} onPress={() => setSure(true)} />
        )}
      </Card>
    </View>
  );
}

export function MeScreen() {
  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>Me & family</T>
      <AvatarEditor />
      <Scrapbook />
      <FamilyScreen />
      <SettingsScreen />
    </View>
  );
}
