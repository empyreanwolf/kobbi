import React, { useState } from 'react';
import { Pressable, Share, Switch, View } from 'react-native';
import { cloud, useKobbi } from './store';
import { AVATAR_COLORS, LABELS, THEMES } from './theme';
import { Avatar, Btn, Card, Chip, Field, Row, T, useTheme, useTick } from './ui';
import { activeSleep, ageDays, fmtDur, fmtRel, fmtTime, isNight, predict } from './reminders';
import { SheetKind } from './sheets';
import { Ev, ThemeKey } from './types';
import { BUILD } from './version';

/* ---------------- Onboarding ---------------- */
export function Onboarding() {
  const { createFamily, joinFamily } = useKobbi();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [baby, setBaby] = useState('');
  const [birth, setBirth] = useState(new Date().toISOString().slice(0, 10));
  const [name, setName] = useState('');
  const [label, setLabel] = useState('Mama');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const color = AVATAR_COLORS[LABELS.indexOf(label) % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
  const ok = name && label && (mode === 'join' ? code.length >= 6 : baby && /^\d{4}-\d{2}-\d{2}$/.test(birth));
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
        <View style={{ alignItems: 'center' }}><Avatar label={label} color={color} size={64} /></View>
      </Card>
      {mode === 'create' ? (
        <Card>
          <T bold>Baby</T>
          <Field placeholder="Baby's name" value={baby} onChangeText={setBaby} />
          <Field placeholder="Birth date YYYY-MM-DD" value={birth} onChangeText={setBirth} />
        </Card>
      ) : (
        <Card>
          <T bold>Invite code</T>
          <Field placeholder="e.g. 7F3A9C" autoCapitalize="characters" value={code} onChangeText={(x) => setCode(x.toUpperCase())} />
          {!cloud && <T sub>Joining needs cloud sync — see README to add Supabase keys.</T>}
        </Card>
      )}
      <Btn big label={busy ? '…' : mode === 'create' ? 'Start' : 'Join family'} disabled={!ok || busy}
        onPress={async () => {
          setBusy(true);
          if (mode === 'create') await createFamily(baby.trim(), birth, name.trim(), label, color);
          else await joinFamily(code, name.trim(), label, color);
          setBusy(false);
        }} />
    </View>
  );
}

/* ---------------- Home ---------------- */
const babyAge = (birth: string) => {
  const d = ageDays(birth);
  if (d < 14) return `${d} days old`;
  if (d < 90) return `${Math.floor(d / 7)} weeks ${d % 7}d`;
  return `${Math.floor(d / 30.4)} months`;
};

export function Home({ open }: { open: (k: SheetKind) => void }) {
  useTick(30_000);
  const k = useKobbi();
  const t = useTheme();
  const { family, events, members, me, canLog, settings } = k;
  if (!family) return null;
  const sleeping = activeSleep(events);
  const lastFeed = events.find((e) => e.type === 'feed');
  const lastDiaper = events.find((e) => e.type === 'diaper');
  const fedRecently = lastFeed && Date.now() - new Date(lastFeed.started_at).getTime() < 30 * 60_000;
  const preds = predict(events, family.baby_birth, family.baby_name, settings.wakeToFeed);
  const showSleepPrompt = canLog && !sleeping && lastFeed && fedRecently && isNight() && events[0]?.id === lastFeed.id;
  const now = new Date().toISOString();

  const today = new Date().toDateString();
  const todays = events.filter((e) => new Date(e.started_at).toDateString() === today);
  const mlBy = (st: string) => todays.filter((e) => e.type === 'feed' && e.subtype === st).reduce((a, e) => a + (e.ml ?? 0), 0);
  const sleepMs = todays.filter((e) => e.type === 'sleep').reduce((a, e) => a + ((e.ended_at ? new Date(e.ended_at).getTime() : Date.now()) - new Date(e.started_at).getTime()), 0);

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
        <T sub size={12} bold>THE NURSERY</T>
        <Row style={{ justifyContent: 'space-around', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          {members.map((m) => (
            <Avatar key={m.id} label={m.label} color={m.color} badge={m.on_duty ? (sleeping ? '🪑' : '🍼') : '💤'} dim={!m.on_duty} />
          ))}
          <Avatar label={family.baby_name} color="#F4D5C0" size={44} badge={sleeping ? 'Zzz 🌙' : fedRecently ? '😋 full tummy' : '🙂'} />
        </Row>
        {me && (
          <Btn kind={me.on_duty ? 'ghost' : 'primary'} label={me.on_duty ? `${me.label} is on duty · tap to go off duty` : `Take the baton — go on duty`} onPress={() => k.setDuty(!me.on_duty)} />
        )}
      </Card>

      {showSleepPrompt && (
        <Card>
          <T bold>Did {family.baby_name} fall asleep? 😴</T>
          <Btn label="Yes — start sleep timer" onPress={() => k.addEvent({ type: 'sleep', started_at: now })} />
        </Card>
      )}

      {/* Status */}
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

      {/* Quick actions */}
      {canLog ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {[
            ['🤱 Nursing', () => open('nursing')],
            ['🍼 Bottle', () => open('bottle')],
            ['💧 Pump', () => open('pump')],
            [sleeping ? '☀️ Woke up' : '🌙 Sleep', () => (sleeping ? k.updateEvent(sleeping.id, { ended_at: now }) : k.addEvent({ type: 'sleep', started_at: now }))],
            ['💦 Wet', () => k.addEvent({ type: 'diaper', subtype: 'wet', started_at: now })],
            ['💩 Dirty', () => k.addEvent({ type: 'diaper', subtype: 'dirty', started_at: now })],
            ['☀️ Drops & vitamins', () => open('supplement')],
          ].map(([l, fn]) => (
            <Btn key={l as string} big label={l as string} onPress={fn as () => void} style={{ flexBasis: '47%', flexGrow: 1 }} kind={l === '☀️ Drops & vitamins' ? 'ghost' : 'primary'} />
          ))}
        </View>
      ) : (
        <Card><T sub>You have view-only access.</T></Card>
      )}

      {/* Next up */}
      <Card>
        <T sub size={12} bold>COMING UP</T>
        {preds.length === 0 && <T sub>Log a feed or sleep to start smart reminders.</T>}
        {preds.map((p) => (
          <Row key={p.key} style={{ justifyContent: 'space-between' }}>
            <T>{p.key === 'feed' ? '🍼 Next feed' : p.key === 'nap' ? '🌙 Nap sweet-spot' : '💧 Pump'}</T>
            <T sub>{fmtTime(new Date(p.at).toISOString())} · {fmtRel(p.at)}{p.suppressed ? ` (quiet: ${p.suppressed})` : ''}</T>
          </Row>
        ))}
      </Card>

      {/* Today */}
      <Card>
        <T sub size={12} bold>TODAY</T>
        <Row style={{ justifyContent: 'space-between' }}><T>Feeds</T><T bold>{todays.filter((e) => e.type === 'feed').length}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Formula · Breast milk · Combo</T><T bold>{mlBy('formula')} · {mlBy('ebm')} · {mlBy('combo')} ml</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Pumped</T><T bold>{todays.filter((e) => e.type === 'pump').reduce((a, e) => a + (e.ml ?? 0), 0)} ml</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Sleep</T><T bold>{fmtDur(sleepMs)}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>Diapers (wet / dirty)</T><T bold>{todays.filter((e) => e.subtype === 'wet').length} / {todays.filter((e) => e.subtype === 'dirty').length}</T></Row>
      </Card>
    </View>
  );
}

/* ---------------- Timeline ---------------- */
const ICON: Record<string, string> = { feed: '🍼', pump: '💧', sleep: '🌙', diaper: '🧷', supplement: '☀️' };
function describe(e: Ev) {
  if (e.type === 'feed') return e.subtype === 'nursing' ? `Nursing ${e.note ?? ''}` : `${e.ml} ml ${e.subtype === 'ebm' ? 'breast milk' : e.subtype}`;
  if (e.type === 'pump') return `Pumped ${e.ml} ml${e.note ? ` (${e.note})` : ''}`;
  if (e.type === 'sleep') return e.ended_at ? `Slept ${fmtDur(new Date(e.ended_at).getTime() - new Date(e.started_at).getTime())}` : 'Sleeping now…';
  if (e.type === 'diaper') return `${e.subtype === 'wet' ? 'Wet' : e.subtype === 'dirty' ? 'Dirty' : 'Wet + dirty'} diaper`;
  return e.subtype ?? 'Supplement';
}

export function Timeline() {
  const { events, members, canLog, deleteEvent } = useKobbi();
  const [confirm, setConfirm] = useState<string | null>(null);
  let day = '';
  return (
    <View style={{ gap: 8 }}>
      <T size={24} bold>Timeline</T>
      <T sub>Live for every caregiver. Long-press an entry to delete.</T>
      {events.length === 0 && <Card><T sub>Nothing logged yet.</T></Card>}
      {events.slice(0, 200).map((e) => {
        const d = new Date(e.started_at).toDateString();
        const header = d !== day ? (day = d) : null;
        const who = members.find((m) => m.id === e.member_id)?.label ?? '';
        return (
          <View key={e.id}>
            {header && <T sub bold style={{ marginTop: 10 }}>{header}</T>}
            <Pressable onLongPress={() => canLog && setConfirm(e.id)}>
              <Card style={{ paddingVertical: 12 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T>{ICON[e.type]} {describe(e)}</T>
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
    </View>
  );
}

/* ---------------- Family ---------------- */
export function FamilyScreen() {
  const { family, members, me, setRole } = useKobbi();
  if (!family) return null;
  const owner = me?.role === 'owner';
  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>Family & caregivers</T>
      <Card>
        <T sub size={12} bold>INVITE (FREE, NO SEAT LIMIT)</T>
        {cloud ? (
          <>
            <T size={34} bold center style={{ letterSpacing: 6 }}>{family.invite_code}</T>
            <Btn label="Share invite" onPress={() => Share.share({ message: `Join ${family.baby_name}'s care team on Kobbi 🧸\nInvite code: ${family.invite_code}\nkobbi://join?code=${family.invite_code}` })} />
          </>
        ) : (
          <T sub>Local mode — add Supabase keys (see README) to invite partners, grandparents or a nanny.</T>
        )}
      </Card>
      {members.map((m) => (
        <Card key={m.id}>
          <Row>
            <Avatar label={m.label} color={m.color} size={44} />
            <View style={{ flex: 1 }}>
              <T bold>{m.name}{m.id === me?.id ? ' (you)' : ''}</T>
              <T sub size={12}>{m.role === 'owner' ? 'Owner' : m.role === 'full' ? 'Can log' : 'View only'} · {m.on_duty ? 'On duty' : 'Off duty'}</T>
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

/* ---------------- Settings ---------------- */
export function SettingsScreen() {
  const { settings, setSettings, resetLocal } = useKobbi();
  const t = useTheme();
  const [sure, setSure] = useState(false);
  return (
    <View style={{ gap: 14 }}>
      <T size={24} bold>Settings</T>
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
      </Card>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T>Smart reminders</T>
          <Switch value={settings.remindersOn} onValueChange={(v) => setSettings({ remindersOn: v })} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T>Newborn wake-to-feed</T>
            <T sub size={12}>Under 1 month: feed reminders still fire during naps.</T>
          </View>
          <Switch value={settings.wakeToFeed} onValueChange={(v) => setSettings({ wakeToFeed: v })} />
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
