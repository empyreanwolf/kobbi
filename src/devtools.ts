import { Ev } from './types';

/** Developer mode switch for the app. Set to false before releasing to the public. */
export { DEV_MODE } from './config';

const H = 3600_000;
const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** About three days of realistic care records so every screen has something to show. */
export function sampleEvents(familyId: string, memberId: string, birth: string): Ev[] {
  const out: Ev[] = [];
  const now = Date.now();
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const add = (e: Partial<Ev> & Pick<Ev, 'type' | 'started_at'>) =>
    out.push({ id: uuid(), family_id: familyId, member_id: memberId, note: null, ended_at: null, subtype: null, ml: null, side: null, data: {}, ...e } as Ev);
  const kinds = ['ebm', 'formula', 'nursing', 'combo'];
  // feeds every ~3 h for 3 days, a diaper after most feeds
  for (let i = 1, k = 0; i * 3 * H < 72 * H; i++, k++) {
    const t = i * 3 * H + ((i * 37) % 40) * 60_000;
    const kind = kinds[k % kinds.length];
    if (kind === 'nursing') {
      const l = 420 + (k % 5) * 60, r = 360 + (k % 4) * 60;
      add({ type: 'feed', subtype: 'nursing', started_at: at(t), ended_at: at(t - (l + r) * 1000), side: 'LR', data: { left_s: l, right_s: r, first: k % 2 ? 'L' : 'R', last: k % 2 ? 'R' : 'L' } });
    } else if (kind === 'combo') {
      add({ type: 'feed', subtype: 'combo', ml: 110, started_at: at(t), data: { split: 'separate', breast_ml: 50, formula_ml: 60 } });
    } else add({ type: 'feed', subtype: kind, ml: 90 + (k % 4) * 10, started_at: at(t) });
    if (k % 4 !== 3) add({ type: 'diaper', subtype: ['wet', 'dirty', 'both'][k % 3], started_at: at(t - 10 * 60_000), data: k % 3 ? { stoolColor: 'Golden yellow', texture: 'Mushy' } : { urine: 'Pale yellow' } });
  }
  // naps and night sleep
  for (let d = 0; d < 3; d++) {
    const dayStart = new Date(now - d * 24 * H);
    dayStart.setHours(0, 0, 0, 0);
    const base = dayStart.getTime();
    const sleeps: [number, number, 'nap' | 'night'][] = [[0.5, 5.5, 'night'], [9.5, 10.75, 'nap'], [13, 14.5, 'nap'], [16.5, 17.25, 'nap'], [20.5, 23.9, 'night']];
    for (const [a, b, kind] of sleeps) {
      const s = base + a * H, e = base + b * H;
      if (e < now - 5 * 60_000) add({ type: 'sleep', started_at: new Date(s).toISOString(), ended_at: new Date(e).toISOString(), data: { kind } });
    }
  }
  // pumping, stored milk (fridge, frozen, thawed)
  const pumps = [8, 20, 32, 44, 56];
  pumps.forEach((h, i) => add({ type: 'pump', ml: 120 + i * 10, side: 'LR', started_at: at(h * H), ended_at: at(h * H - 15 * 60_000), data: { left_s: 900, right_s: 900, mode: 'lr', left_ml: 60 + i * 5, right_ml: 60 + i * 5 } }));
  const batch = (label: string, ml: number, hAgo: number, data: any) =>
    add({ type: 'stash', ml, started_at: at(hAgo * H), data: { label, storedAt: at(hAgo * H), used: [], history: [{ at: at(hAgo * H), what: `Stored ${ml} mL`, by: memberId }], ...data } });
  batch('Batch 01', 150, 60, { loc: 'freezer', state: 'frozen' });
  batch('Batch 02', 120, 20, { loc: 'fridge', state: 'fresh' });
  batch('Batch 03', 140, 40, { loc: 'fridge', state: 'thawed', movedAt: at(14 * H), thawedAt: at(6 * H) });
  // growth (birth + two clinic visits)
  const b = new Date(birth + 'T09:00:00').getTime();
  add({ type: 'growth', started_at: new Date(b).toISOString(), data: { weight: 3.2, length: 50, head: 34.5 }, note: 'Birth' });
  add({ type: 'growth', started_at: new Date(b + 30 * 24 * H).toISOString(), data: { weight: 4.3, length: 54.5, head: 37 } });
  add({ type: 'growth', started_at: at(2 * 24 * H), data: { weight: 5.4, length: 58.5, head: 39.2 } });
  // drops, temperature, solids-free note, milestone, quests
  for (let d = 1; d < 3; d++) add({ type: 'supplement', subtype: 'Vitamin D drops', started_at: at(d * 24 * H + 2 * H), data: { amount: '1 drop' } });
  add({ type: 'temp', started_at: at(26 * H), data: { c: 37.1, method: 'Underarm' } });
  add({ type: 'note', started_at: at(30 * H), note: 'Sample note: clinic visit next Tuesday 10 am.' });
  add({ type: 'milestone', subtype: 'First smile', started_at: at(5 * 24 * H), data: { category: 'social' } });
  for (const [q, h] of [['water', 4], ['thank', 28], ['cuddle', 50]] as const) add({ type: 'quest', subtype: q, started_at: at(h * H) });
  return out;
}

/** A birth date about ten weeks ago (3 days into a baby-week, so weekly progress shows) (age shows months and days; tips for young babies apply). */
export const sampleBirth = () => {
  const d = new Date(Date.now() - 73 * 24 * H);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
