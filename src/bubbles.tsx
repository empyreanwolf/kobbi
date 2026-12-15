import React from 'react';
import { Pressable, View } from 'react-native';
import { useKobbi } from './store';
import { Card, Row, T, useTheme } from './ui';
import { fmtTime } from './reminders';
import { Ev } from './types';

/** Baby items are shared: once any caregiver gives them, everyone sees ✓ (prevents double-dosing).
 *  Parent items are personal: each caregiver has their own daily bubbles. Counters can be tapped many times. */
export const BABY_ITEMS = [
  { k: 'Vitamin D drops', icon: '☀️' },
  { k: 'Probiotic', icon: '🦠' },
  { k: 'Baby meds', icon: '💊' },
];
export const PARENT_ITEMS = [
  { k: 'Postnatal multi', icon: '🌿' },
  { k: 'Iron', icon: '🩸' },
  { k: 'Lecithin', icon: '🌻' },
  { k: 'Water', icon: '💧', counter: true },
  { k: 'Coffee', icon: '☕', counter: true },
];
export const BABY_KEYS = BABY_ITEMS.map((x) => x.k);

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

function Bubble({ icon, label, done, sub, onPress, disabled }: { icon: string; label: string; done?: boolean; sub?: string; onPress: () => void; disabled?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 84, minHeight: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', padding: 6,
        backgroundColor: done ? t.accent : t.card, borderWidth: 2, borderColor: done ? t.accent : t.border, opacity: pressed ? 0.7 : 1,
      })}
    >
      <T size={22}>{done ? '✓' : icon}</T>
      <T size={10} center bold style={{ color: done ? t.accentText : t.text }}>{label}</T>
      {sub ? <T size={9} center style={{ color: done ? t.accentText : t.sub }}>{sub}</T> : null}
    </Pressable>
  );
}

export function BubblesCard({ compact }: { compact?: boolean }) {
  const { events, members, meId, addEvent, deleteEvent, canLog } = useKobbi();
  const todays = events.filter((e) => e.type === 'supplement' && isToday(e.started_at));
  const now = () => new Date().toISOString();
  const givenBaby = (k: string) => todays.find((e) => e.subtype === k);
  const mine = (k: string) => todays.filter((e) => e.subtype === k && e.member_id === meId);
  const who = (e?: Ev) => (e ? members.find((m) => m.id === e.member_id)?.label ?? '' : '');
  return (
    <Card>
      <T sub size={12} bold>TODAY'S BUBBLES</T>
      <T sub size={11}>For baby — shared, so nobody doubles a dose</T>
      <Row style={{ flexWrap: 'wrap', justifyContent: 'flex-start' }}>
        {BABY_ITEMS.map((x) => {
          const g = givenBaby(x.k);
          return (
            <Bubble key={x.k} icon={x.icon} label={x.k.replace(' drops', '')} done={!!g} sub={g ? `${who(g)} ${fmtTime(g.started_at)}` : undefined}
              disabled={!canLog} onPress={() => (g ? g.member_id === meId && deleteEvent(g.id) : addEvent({ type: 'supplement', subtype: x.k, started_at: now() }))} />
          );
        })}
      </Row>
      <T sub size={11}>For me</T>
      <Row style={{ flexWrap: 'wrap', justifyContent: 'flex-start' }}>
        {PARENT_ITEMS.map((x) => {
          const m = mine(x.k);
          return (
            <Bubble key={x.k} icon={x.icon} label={x.k} done={!x.counter && m.length > 0} sub={x.counter ? `${m.length} today` : m[0] ? fmtTime(m[0].started_at) : undefined}
              disabled={!canLog} onPress={() => (!x.counter && m[0] ? deleteEvent(m[0].id) : addEvent({ type: 'supplement', subtype: x.k, started_at: now() }))} />
          );
        })}
      </Row>
      {!compact && <T sub size={11}>Bubbles reset every day. Tap a ✓ again to undo your own tap.</T>}
    </Card>
  );
}
