import { Ev, Member } from './types';

const day = (iso: string) => new Date(iso).toDateString();
const today = () => new Date().toDateString();

export interface Quest {
  key: string;
  icon: string;
  title: string;
  manual?: boolean; // completed by tapping "Done"
  done: (evs: Ev[], meId: string | null) => boolean;
}

const mineToday = (evs: Ev[], meId: string | null) => evs.filter((e) => e.member_id === meId && day(e.started_at) === today());

export const QUEST_POOL: Quest[] = [
  {
    key: 'water', icon: '💧', title: 'Drink a glass of water during a feed',
    done: (evs, me) => {
      const mine = mineToday(evs, me);
      return mine.some((w) => w.type === 'supplement' && w.subtype === 'Water' &&
        evs.some((f) => f.type === 'feed' && Math.abs(new Date(f.started_at).getTime() - new Date(w.started_at).getTime()) < 45 * 60_000));
    },
  },
  { key: 'vitamins', icon: '🌿', title: 'Take your vitamins', done: (evs, me) => mineToday(evs, me).some((e) => e.type === 'supplement' && ['Postnatal multi', 'Iron', 'Lecithin'].includes(e.subtype ?? '')) },
  { key: 'mood', icon: '🌤️', title: 'Log a mood check-in', done: (evs, me) => mineToday(evs, me).some((e) => e.type === 'mood') },
  { key: 'baton', icon: '🤝', title: 'Pass the baton to your partner', done: (evs) => evs.some((e) => e.type === 'duty' && day(e.started_at) === today()) },
  { key: 'cuddle', icon: '🫶', title: 'Skin-to-skin cuddle', manual: true, done: (evs, me) => mineToday(evs, me).some((e) => e.type === 'quest' && e.subtype === 'cuddle') },
  { key: 'outside', icon: '🌳', title: 'Step outside for 5 minutes', manual: true, done: (evs, me) => mineToday(evs, me).some((e) => e.type === 'quest' && e.subtype === 'outside') },
  { key: 'song', icon: '🎵', title: 'Sing or read to baby', manual: true, done: (evs, me) => mineToday(evs, me).some((e) => e.type === 'quest' && e.subtype === 'song') },
];

/** 3 quests per day, rotated by date. Pick any 1 or 2 — never punished for missing. */
export function todaysQuests(): Quest[] {
  const d = new Date();
  const seed = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate();
  const out: Quest[] = [];
  for (let i = 0; out.length < 3; i++) {
    const q = QUEST_POOL[(seed * 7 + i * 3) % QUEST_POOL.length];
    if (!out.includes(q)) out.push(q);
  }
  return out;
}

/** Building Bricks: every feed = 1 brick regardless of type/volume (no supply shaming) + quest bonuses. */
export function bricks(evs: Ev[], members: Member[]) {
  const feeds = evs.filter((e) => e.type === 'feed').length;
  // quest bonus: per member per day, 1 quest = +2, 2+ = +5 (computed from logged quest-like activity)
  const days = new Map<string, Set<string>>();
  for (const e of evs) {
    const k = `${e.member_id}|${day(e.started_at)}`;
    let tag: string | null = null;
    if (e.type === 'mood') tag = 'mood';
    else if (e.type === 'quest') tag = e.subtype ?? 'q';
    else if (e.type === 'duty') tag = 'baton';
    else if (e.type === 'supplement' && ['Postnatal multi', 'Iron', 'Lecithin'].includes(e.subtype ?? '')) tag = 'vitamins';
    else if (e.type === 'supplement' && e.subtype === 'Water') tag = 'water';
    if (!tag) continue;
    if (!days.has(k)) days.set(k, new Set());
    days.get(k)!.add(tag);
  }
  let bonus = 0;
  days.forEach((s) => (bonus += s.size >= 2 ? 5 : 2));
  return feeds + bonus;
}

export const DECOR = [
  { at: 0, icon: '🛏️', name: 'Cozy crib' },
  { at: 10, icon: '🪴', name: 'Potted plant' },
  { at: 25, icon: '🧸', name: 'Teddy bear' },
  { at: 45, icon: '🖼️', name: 'Family portrait' },
  { at: 70, icon: '🪟', name: 'Nursery window' },
  { at: 100, icon: '🛋️', name: 'Reading nook' },
  { at: 140, icon: '🌈', name: 'Rainbow mobile' },
  { at: 190, icon: '🏮', name: 'Night lantern' },
  { at: 250, icon: '🐣', name: 'Garden chicks' },
  { at: 320, icon: '🏡', name: 'Garden cottage' },
  { at: 400, icon: '🎠', name: 'Little carousel' },
];

/** Weekly blooms: 5 of 7 care days blooms a flower (no broken streaks). O(events + weeks). */
export function blooms(evs: Ev[], birth: string) {
  const careDays = new Set<number>();
  const start = new Date(birth + 'T00:00:00').getTime();
  for (const e of evs) {
    if (e.type !== 'feed' && e.type !== 'diaper' && e.type !== 'sleep' && e.type !== 'supplement') continue;
    const d = new Date(e.started_at);
    careDays.add(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
  }
  const now = Date.now();
  let total = 0;
  let thisWeek = 0;
  for (let w = start; w <= now; w += 7 * 86400000) {
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(w + i * 86400000 + 12 * 3600000); // midday avoids DST edge cases
      if (d.getTime() > now + 12 * 3600000) break;
      if (careDays.has(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime())) n++;
    }
    if (n >= 5) total++;
    if (now - w < 7 * 86400000) thisWeek = n;
  }
  return { total, thisWeek };
}

export interface Badge { key: string; icon: string; name: string; desc: string; earned: boolean }

export function badges(evs: Ev[], meId: string | null): Badge[] {
  const daysWith = (f: (e: Ev) => boolean) => new Set(evs.filter(f).map((e) => day(e.started_at))).size;
  const loggersByDay = new Map<string, Set<string>>();
  evs.forEach((e) => {
    const d = day(e.started_at);
    if (!loggersByDay.has(d)) loggersByDay.set(d, new Set());
    if (e.member_id) loggersByDay.get(d)!.add(e.member_id);
  });
  const dream = [...loggersByDay.values()].some((s) => s.size >= 2);
  const midnight = evs.some((e) => e.type === 'feed' && e.member_id === meId && new Date(e.started_at).getHours() < 4);
  const feeds = evs.filter((e) => e.type === 'feed').length;
  return [
    { key: 'first', icon: '🍼', name: 'First Feed', desc: 'Logged the very first feed', earned: feeds >= 1 },
    { key: 'hydrated', icon: '💧', name: 'Hydrated Hero', desc: 'Logged water on 7 days', earned: daysWith((e) => e.subtype === 'Water') >= 7 },
    { key: 'dream', icon: '🤝', name: 'Dream Team', desc: 'Two caregivers logged on the same day', earned: dream },
    { key: 'midnight', icon: '🌙', name: 'Midnight Warrior', desc: 'Did a feed between midnight and 4 AM', earned: midnight },
    { key: 'sunshine', icon: '☀️', name: 'Sunshine Crew', desc: "Baby's drops on 7 days", earned: daysWith((e) => e.subtype === 'Vitamin D drops') >= 7 },
    { key: 'baton', icon: '🏃', name: 'Baton Pros', desc: 'Passed the baton 10 times', earned: evs.filter((e) => e.type === 'duty').length >= 10 },
    { key: 'f100', icon: '💯', name: 'First 100 Feeds', desc: '100 feeds logged', earned: feeds >= 100 },
    { key: 'f500', icon: '🏆', name: '500 Feeds', desc: '500 feeds logged', earned: feeds >= 500 },
  ];
}

/** "As heavy as…" from the latest logged weight (kg). */
export function weightLine(kg: number) {
  const items: [number, string][] = [
    [9, 'a big watermelon 🍉'], [6.5, 'a pumpkin 🎃'], [4.5, 'a bowling ball 🎳'], [3.5, 'a honeydew melon 🍈'],
    [2.5, 'a bag of rice 🍚'], [1.5, 'a pineapple 🍍'], [0, 'a coconut 🥥'],
  ];
  return `${kg} kg — as heavy as ${items.find(([w]) => kg >= w)![1]}`;
}

/** Cumulative milk since birth, with cozy comparisons. */
export function milkJourney(evs: Ev[]) {
  const by = { formula: 0, ebm: 0, combo: 0, nursing: 0 };
  evs.forEach((e) => {
    if (e.type === 'feed' && e.ml && e.subtype && e.subtype in by) by[e.subtype as keyof typeof by] += e.ml;
  });
  const total = by.formula + by.ebm + by.combo + by.nursing;
  const bathtubs = total / 30000; // ~30 L baby bath
  const kg = total / 1000;
  const fruit = kg >= 9 ? 'a watermelon 🍉' : kg >= 3 ? 'a pineapple 🍍' : kg >= 1 ? 'a coconut 🥥' : kg >= 0.2 ? 'an apple 🍎' : 'a strawberry 🍓';
  return { by, total, line: bathtubs >= 1 ? `enough milk to fill ${bathtubs.toFixed(1)} baby bathtubs! 🛁` : `as much milk as ${fruit} weighs` };
}
