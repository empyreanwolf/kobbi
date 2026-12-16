import 'react-native-url-polyfill/auto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Ev, Family, Member, Settings } from './types';
import { SUPABASE_URL as SB_URL, SUPABASE_KEY as SB_KEY } from './config';

export const cloud = !!(SB_URL && SB_KEY);
export const sb: SupabaseClient | null = cloud
  ? createClient(SB_URL, SB_KEY, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : null;

const LOCAL_KEY = 'kobbi:local:v1';
const SETTINGS_KEY = 'kobbi:settings:v1';
const OUTBOX_KEY = 'kobbi:outbox:v1';

/** RFC4122 v4 id, generated on the device so a log shows instantly and survives being offline. */
export const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const isNetErr = (e: any) => /fetch|network|timeout|offline|Load failed|ECONN/i.test(String(e?.message ?? e));

/** Turn raw database errors into something a tired parent can read. */
function friendly(e: any) {
  const m = String(e?.message ?? e);
  if (/row-level security|permission denied/i.test(m)) return "You don't have permission to do that in this family.";
  if (/Invite code not found/i.test(m)) return 'That invite code was not found. Check the 6 letters and try again.';
  if (/anonymous sign-ins are disabled/i.test(m)) return 'Sign-in is temporarily unavailable. Please try again later.';
  if (isNetErr(e)) return "You're offline — your logs are saved on this phone and will sync when you're back online.";
  return m;
}

type Op =
  | { op: 'insert'; row: Ev }
  | { op: 'update'; id: string; patch: Partial<Ev> }
  | { op: 'delete'; id: string };

interface State {
  ready: boolean;
  family: Family | null;
  members: Member[];
  events: Ev[]; // sorted newest first
  meId: string | null;
  settings: Settings;
  error: string | null;
  pending: number; // writes waiting to sync
}

interface Api extends State {
  me: Member | undefined;
  canLog: boolean;
  createFamily(babyName: string, birth: string, sex: 'male' | 'female', name: string, label: string, color: string): Promise<void>;
  updateMe(p: Partial<Member>): Promise<void>;
  updateFamily(p: Partial<Family>): Promise<void>;
  joinFamily(code: string, name: string, label: string, color: string): Promise<void>;
  addEvent(e: Omit<Ev, 'id' | 'family_id' | 'member_id'>): Promise<Ev | undefined>;
  updateEvent(id: string, patch: Partial<Ev>): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  setDuty(on: boolean): Promise<void>;
  setRole(memberId: string, role: Member['role']): Promise<void>;
  setSettings(p: Partial<Settings>): void;
  resetLocal(): Promise<void>;
  refresh(): Promise<void>;
  clearError(): void;
}

const Ctx = createContext<Api | null>(null);
export const useKobbi = () => useContext(Ctx)!;

const sortEv = (a: Ev[]) => [...a].sort((x, y) => y.started_at.localeCompare(x.started_at));
export const QUICK = ['nursing', 'bottle', 'pump', 'sleep', 'wet', 'dirty', 'both', 'supplement'];
const defaultSettings: Settings = { theme: 'oat', wakeToFeed: true, remindersOn: true, stashOn: false, largeText: false, hidden: [], order: QUICK, emergency: '995', hiddenModules: [] };

/** Fetch every event for the family (Supabase returns at most 1000 rows per request). */
async function fetchAllEvents(familyId: string) {
  const all: Ev[] = [];
  for (let from = 0; ; from += 1000) {
    const r = await sb!.from('events').select('*').eq('family_id', familyId).order('started_at', { ascending: false }).range(from, from + 999);
    if (r.error) throw r.error;
    all.push(...((r.data ?? []) as Ev[]));
    if (!r.data || r.data.length < 1000 || from > 50_000) break;
  }
  return all;
}

export function KobbiProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ ready: false, family: null, members: [], events: [], meId: null, settings: defaultSettings, error: null, pending: 0 });
  const ref = useRef(s);
  ref.current = s;
  const patch = useCallback((p: Partial<State> | ((st: State) => Partial<State>)) => setS((st) => ({ ...st, ...(typeof p === 'function' ? p(st) : p) })), []);
  const fail = useCallback((e: unknown) => patch({ error: friendly(e) }), [patch]);

  // ---------- offline outbox ----------
  const outbox = useRef<Op[]>([]);
  const flushing = useRef(false);
  const saveOutbox = () => {
    AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox.current));
    patch({ pending: outbox.current.length });
  };
  const runOp = async (o: Op) => {
    if (o.op === 'insert') {
      const r = await sb!.from('events').upsert(o.row, { onConflict: 'id', ignoreDuplicates: true });
      if (r.error) throw r.error;
    } else if (o.op === 'update') {
      const r = await sb!.from('events').update(o.patch).eq('id', o.id);
      if (r.error) throw r.error;
    } else {
      const r = await sb!.from('events').delete().eq('id', o.id);
      if (r.error) throw r.error;
    }
  };
  const flush = useCallback(async () => {
    if (!sb || flushing.current || !outbox.current.length) return;
    flushing.current = true;
    try {
      while (outbox.current.length) {
        const o = outbox.current[0];
        try {
          await runOp(o);
        } catch (e) {
          if (isNetErr(e)) break; // still offline: keep it for later
          fail(e); // rejected by the server: drop it so the queue can't jam
        }
        outbox.current.shift();
        saveOutbox();
      }
    } finally {
      flushing.current = false;
    }
  }, [fail]);
  /** Try a write now; if the network is down, queue it. */
  const write = useCallback(async (o: Op) => {
    if (!sb) return;
    if (outbox.current.length) {
      outbox.current.push(o);
      saveOutbox();
      return flush();
    }
    try {
      await runOp(o);
    } catch (e) {
      if (isNetErr(e)) {
        outbox.current.push(o);
        saveOutbox();
        patch({ error: friendly(e) });
      } else throw e;
    }
  }, [flush]);

  // ---------- persistence (local mode) ----------
  useEffect(() => {
    if (cloud || !s.ready) return;
    AsyncStorage.setItem(LOCAL_KEY, JSON.stringify({ family: s.family, members: s.members, events: s.events, meId: s.meId }));
  }, [s.family, s.members, s.events, s.meId, s.ready]);
  useEffect(() => {
    if (s.ready) AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s.settings));
  }, [s.settings, s.ready]);

  // ---------- cloud loading ----------
  const loadFamily = useCallback(async (familyId: string, userId: string) => {
    const [f, m, evs] = await Promise.all([
      sb!.from('families').select('*').eq('id', familyId).single(),
      sb!.from('members').select('*').eq('family_id', familyId),
      fetchAllEvents(familyId),
    ]);
    if (f.error) throw f.error;
    if (m.error) throw m.error;
    const members = (m.data ?? []) as Member[];
    // keep any queued (not yet synced) local changes on top of the server copy
    let events = evs;
    for (const o of outbox.current) {
      if (o.op === 'insert') events = [o.row, ...events.filter((e) => e.id !== o.row.id)];
      else if (o.op === 'update') events = events.map((e) => (e.id === o.id ? { ...e, ...o.patch } : e));
      else events = events.filter((e) => e.id !== o.id);
    }
    patch({ family: f.data as Family, members, events: sortEv(events), meId: members.find((x) => x.user_id === userId)?.id ?? null });
  }, [patch]);

  const ensureSession = async () => {
    const { data } = await sb!.auth.getSession();
    if (data.session) return data.session.user;
    const r = await sb!.auth.signInAnonymously();
    if (r.error) throw r.error;
    return r.data.user!;
  };

  const refresh = useCallback(async () => {
    if (!sb) return;
    try {
      const user = await ensureSession();
      const mine = await sb.from('members').select('family_id').eq('user_id', user.id).limit(1);
      if (mine.error) throw mine.error;
      if (mine.data?.[0]) await loadFamily(mine.data[0].family_id, user.id);
      await flush();
    } catch (e) {
      if (!isNetErr(e)) fail(e);
    }
  }, [loadFamily, flush, fail]);

  useEffect(() => {
    (async () => {
      const [raw, ob] = await Promise.all([AsyncStorage.getItem(SETTINGS_KEY), AsyncStorage.getItem(OUTBOX_KEY)]);
      const settings = raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings;
      outbox.current = ob ? JSON.parse(ob) : [];
      if (!sb) {
        const l = await AsyncStorage.getItem(LOCAL_KEY);
        patch({ ...(l ? JSON.parse(l) : {}), settings, ready: true });
        return;
      }
      patch({ settings, pending: outbox.current.length });
      await refresh();
      patch({ ready: true });
    })();
  }, []);

  // resync when the app comes back to the foreground (realtime may have missed events while asleep)
  useEffect(() => {
    if (!sb) return;
    let last = Date.now();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && Date.now() - last > 15_000) {
        last = Date.now();
        refresh();
      }
    });
    const t = setInterval(() => flush(), 30_000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [refresh, flush]);

  // ---------- realtime sync ----------
  const familyId = s.family?.id;
  useEffect(() => {
    if (!sb || !familyId) return;
    let firstJoin = true;
    const ch = sb
      .channel('fam-' + familyId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `family_id=eq.${familyId}` }, (p) => {
        patch((st) => {
          if (p.eventType === 'DELETE') return { events: st.events.filter((e) => e.id !== (p.old as Ev).id) };
          const row = p.new as Ev;
          return { events: sortEv([row, ...st.events.filter((e) => e.id !== row.id)]) };
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'members', filter: `family_id=eq.${familyId}` }, (p) => {
        patch((st) => {
          if (p.eventType === 'DELETE') return { members: st.members.filter((m) => m.id !== (p.old as Member).id) };
          const row = p.new as Member;
          return { members: [...st.members.filter((m) => m.id !== row.id), row] };
        });
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'families', filter: `id=eq.${familyId}` }, (p) => {
        patch({ family: p.new as Family });
      })
      .subscribe((status) => {
        // after a dropped connection comes back, catch up on anything we missed
        if (status === 'SUBSCRIBED') {
          if (!firstJoin) refresh();
          firstJoin = false;
        }
      });
    return () => {
      sb.removeChannel(ch);
    };
  }, [familyId]);

  // ---------- actions ----------
  const api: Api = useMemo(() => {
    const me = s.members.find((m) => m.id === s.meId);

    const updateEvent: Api['updateEvent'] = async (id, p) => {
      patch((cur) => ({ events: sortEv(cur.events.map((x) => (x.id === id ? { ...x, ...p } : x))) }));
      try {
        await write({ op: 'update', id, patch: p });
      } catch (e) {
        fail(e);
        refresh();
      }
    };

    const addEvent: Api['addEvent'] = async (e) => {
      const st = ref.current;
      if (!st.family) return;
      const row: Ev = { note: null, ended_at: null, ...e, id: uuid(), family_id: st.family.id, member_id: st.meId };
      // auto-stop a running sleep when a feed or diaper is logged
      const running = st.events.find((x) => x.type === 'sleep' && !x.ended_at);
      const stopSleep = running && (e.type === 'feed' || e.type === 'diaper') ? running : undefined;
      // optimistic: show it immediately
      patch((cur) => ({
        events: sortEv([row, ...cur.events.map((x) => (stopSleep && x.id === stopSleep.id ? { ...x, ended_at: e.started_at } : x))]),
      }));
      try {
        await write({ op: 'insert', row });
        if (stopSleep) await write({ op: 'update', id: stopSleep.id, patch: { ended_at: e.started_at } });
        return row;
      } catch (err) {
        patch((cur) => ({ events: cur.events.filter((x) => x.id !== row.id) }));
        fail(err);
      }
    };

    return {
      ...s,
      me,
      canLog: !!me && me.role !== 'view',
      clearError: () => patch({ error: null }),
      setSettings: (p) => patch((st) => ({ settings: { ...st.settings, ...p } })),
      refresh,
      addEvent,
      updateEvent,

      async createFamily(babyName, birth, sex, name, label, color) {
        try {
          if (!sb) {
            const fid = uuid();
            const mid = uuid();
            patch({
              family: { id: fid, baby_name: babyName, baby_birth: birth, baby_sex: sex, invite_code: 'LOCAL' },
              members: [{ id: mid, family_id: fid, name, label, role: 'owner', on_duty: true, color }],
              events: [],
              meId: mid,
            });
            return;
          }
          const user = await ensureSession();
          const r = await sb.rpc('create_family', { p_baby_name: babyName, p_baby_birth: birth, p_name: name, p_label: label, p_color: color });
          if (r.error) throw r.error;
          await sb.from('families').update({ baby_sex: sex }).eq('id', r.data as string);
          await loadFamily(r.data as string, user.id);
        } catch (e) {
          fail(e);
        }
      },

      async joinFamily(code, name, label, color) {
        try {
          if (!sb) throw new Error('Joining a family needs cloud sync.');
          const user = await ensureSession();
          const r = await sb.rpc('join_family', { p_code: code.trim(), p_name: name, p_label: label, p_color: color });
          if (r.error) throw r.error;
          await loadFamily(r.data as string, user.id);
        } catch (e) {
          fail(e);
        }
      },

      async updateMe(p) {
        const st = ref.current;
        if (!st.meId) return;
        patch((cur) => ({ members: cur.members.map((m) => (m.id === st.meId ? { ...m, ...p } : m)) }));
        if (sb) {
          const r = await sb.from('members').update(p).eq('id', st.meId);
          if (r.error) fail(r.error);
        }
      },

      async updateFamily(p) {
        const st = ref.current;
        if (!st.family) return;
        patch((cur) => ({ family: cur.family ? { ...cur.family, ...p } : cur.family }));
        if (sb) {
          const r = await sb.from('families').update(p).eq('id', st.family.id);
          if (r.error) fail(r.error);
        }
      },

      async deleteEvent(id) {
        const before = ref.current.events;
        patch((cur) => ({ events: cur.events.filter((x) => x.id !== id) }));
        try {
          await write({ op: 'delete', id });
        } catch (e) {
          patch({ events: before });
          fail(e);
        }
      },

      async setDuty(on) {
        const st = ref.current;
        const mine = st.members.find((m) => m.id === st.meId);
        if (!mine) return;
        if (mine.role !== 'view') addEvent({ type: 'duty', subtype: on ? 'on' : 'off', started_at: new Date().toISOString() });
        patch((cur) => ({ members: cur.members.map((m) => (m.id === st.meId ? { ...m, on_duty: on } : m)) }));
        if (sb) {
          const r = await sb.from('members').update({ on_duty: on }).eq('id', mine.id);
          if (r.error) fail(r.error);
        }
      },

      async setRole(memberId, role) {
        patch((cur) => ({ members: cur.members.map((m) => (m.id === memberId ? { ...m, role } : m)) }));
        if (sb) {
          const r = await sb.from('members').update({ role }).eq('id', memberId);
          if (r.error) {
            fail(r.error);
            refresh();
          }
        }
      },

      async resetLocal() {
        await AsyncStorage.multiRemove([LOCAL_KEY, OUTBOX_KEY]);
        outbox.current = [];
        if (sb) {
          await sb.auth.signOut();
          try {
            await ensureSession(); // fresh guest account so you can create or join again
          } catch (e) {
            fail(e);
          }
        }
        patch({ family: null, members: [], events: [], meId: null, pending: 0 });
      },
    } as Api;
  }, [s, loadFamily, patch, write, refresh, fail]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
