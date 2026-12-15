import 'react-native-url-polyfill/auto';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

interface State {
  ready: boolean;
  family: Family | null;
  members: Member[];
  events: Ev[]; // sorted newest first
  meId: string | null;
  settings: Settings;
  error: string | null;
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
  clearError(): void;
}

const Ctx = createContext<Api | null>(null);
export const useKobbi = () => useContext(Ctx)!;

const sortEv = (a: Ev[]) => [...a].sort((x, y) => y.started_at.localeCompare(x.started_at));
export const QUICK = ['nursing', 'bottle', 'pump', 'sleep', 'wet', 'dirty', 'both', 'supplement'];
const defaultSettings: Settings = { theme: 'oat', wakeToFeed: true, remindersOn: true, stashOn: false, largeText: false, hidden: [], order: QUICK, emergency: '995', hiddenModules: [] };

export function KobbiProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>({ ready: false, family: null, members: [], events: [], meId: null, settings: defaultSettings, error: null });
  const ref = useRef(s);
  ref.current = s;
  const patch = useCallback((p: Partial<State> | ((st: State) => Partial<State>)) => setS((st) => ({ ...st, ...(typeof p === 'function' ? p(st) : p) })), []);
  const fail = (e: unknown) => patch({ error: e instanceof Error ? e.message : String((e as any)?.message ?? e) });

  // ---- persistence (local mode) ----
  useEffect(() => {
    if (cloud || !s.ready) return;
    AsyncStorage.setItem(LOCAL_KEY, JSON.stringify({ family: s.family, members: s.members, events: s.events, meId: s.meId }));
  }, [s.family, s.members, s.events, s.meId, s.ready]);
  useEffect(() => {
    if (s.ready) AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s.settings));
  }, [s.settings, s.ready]);

  // ---- cloud loading ----
  const loadFamily = useCallback(async (familyId: string, userId: string) => {
    const [f, m, e] = await Promise.all([
      sb!.from('families').select('*').eq('id', familyId).single(),
      sb!.from('members').select('*').eq('family_id', familyId),
      sb!.from('events').select('*').eq('family_id', familyId).order('started_at', { ascending: false }).limit(500),
    ]);
    if (f.error) throw f.error;
    const members = (m.data ?? []) as Member[];
    patch({ family: f.data as Family, members, events: (e.data ?? []) as Ev[], meId: members.find((x) => x.user_id === userId)?.id ?? null });
  }, [patch]);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(SETTINGS_KEY);
      const settings = raw ? { ...defaultSettings, ...JSON.parse(raw) } : defaultSettings;
      try {
        if (!sb) {
          const l = await AsyncStorage.getItem(LOCAL_KEY);
          patch({ ...(l ? JSON.parse(l) : {}), settings, ready: true });
          return;
        }
        let { data } = await sb.auth.getSession();
        if (!data.session) {
          const r = await sb.auth.signInAnonymously();
          if (r.error) throw r.error;
        }
        const user = (await sb.auth.getUser()).data.user!;
        const mine = await sb.from('members').select('family_id').eq('user_id', user.id).limit(1);
        if (mine.data?.[0]) await loadFamily(mine.data[0].family_id, user.id);
        patch({ settings, ready: true });
      } catch (e) {
        patch({ settings, ready: true });
        fail(e);
      }
    })();
  }, []);

  // ---- realtime sync ----
  const familyId = s.family?.id;
  useEffect(() => {
    if (!sb || !familyId) return;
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
      .subscribe();
    return () => {
      sb.removeChannel(ch);
    };
  }, [familyId]);

  // ---- actions ----
  const api: Api = useMemo(() => {
    const me = s.members.find((m) => m.id === s.meId);
    return {
      ...s,
      me,
      canLog: !!me && me.role !== 'view',
      clearError: () => patch({ error: null }),
      setSettings: (p) => patch((st) => ({ settings: { ...st.settings, ...p } })),

      async createFamily(babyName, birth, sex, name, label, color) {
        try {
          if (!sb) {
            const fid = uid();
            const mid = uid();
            patch({
              family: { id: fid, baby_name: babyName, baby_birth: birth, baby_sex: sex, invite_code: 'LOCAL' },
              members: [{ id: mid, family_id: fid, name, label, role: 'owner', on_duty: true, color }],
              events: [],
              meId: mid,
            });
            return;
          }
          const r = await sb.rpc('create_family', { p_baby_name: babyName, p_baby_birth: birth, p_name: name, p_label: label, p_color: color });
          if (r.error) throw r.error;
          await sb.from('families').update({ baby_sex: sex }).eq('id', r.data as string);
          await loadFamily(r.data as string, (await sb.auth.getUser()).data.user!.id);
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

      async joinFamily(code, name, label, color) {
        try {
          if (!sb) throw new Error('Joining a family needs cloud sync (add Supabase keys).');
          const r = await sb.rpc('join_family', { p_code: code, p_name: name, p_label: label, p_color: color });
          if (r.error) throw r.error;
          await loadFamily(r.data as string, (await sb.auth.getUser()).data.user!.id);
        } catch (e) {
          fail(e);
        }
      },

      async addEvent(e) {
        const st = ref.current;
        if (!st.family) return;
        const row: Ev = { ...e, id: uid(), family_id: st.family.id, member_id: st.meId };
        // auto-stop running sleep when a feed or diaper is logged
        const running = st.events.find((x) => x.type === 'sleep' && !x.ended_at);
        const stopSleep = running && (e.type === 'feed' || e.type === 'diaper') ? running : undefined;
        if (!sb) {
          patch((cur) => ({
            events: sortEv([row, ...cur.events.map((x) => (stopSleep && x.id === stopSleep.id ? { ...x, ended_at: e.started_at } : x))]),
          }));
          return row;
        }
        try {
          const { id: _tmp, ...ins } = row;
          const r = await sb.from('events').insert(ins).select().single();
          if (r.error) throw r.error;
          patch((cur) => ({ events: sortEv([r.data as Ev, ...cur.events.filter((x) => x.id !== (r.data as Ev).id)]) }));
          if (stopSleep) await api.updateEvent(stopSleep.id, { ended_at: e.started_at });
          return r.data as Ev;
        } catch (err) {
          fail(err);
        }
      },

      async updateEvent(id, p) {
        patch((cur) => ({ events: sortEv(cur.events.map((x) => (x.id === id ? { ...x, ...p } : x))) }));
        if (sb) {
          const r = await sb.from('events').update(p).eq('id', id);
          if (r.error) fail(r.error);
        }
      },

      async deleteEvent(id) {
        patch((cur) => ({ events: cur.events.filter((x) => x.id !== id) }));
        if (sb) {
          const r = await sb.from('events').delete().eq('id', id);
          if (r.error) fail(r.error);
        }
      },

      async setDuty(on) {
        const st = ref.current;
        if (!st.meId) return;
        if (st.members.find((m) => m.id === st.meId)?.role !== 'view') api.addEvent({ type: 'duty', subtype: on ? 'on' : 'off', started_at: new Date().toISOString() });
        patch((cur) => ({ members: cur.members.map((m) => (m.id === st.meId ? { ...m, on_duty: on } : m)) }));
        if (sb) {
          const r = await sb.from('members').update({ on_duty: on }).eq('id', st.meId);
          if (r.error) fail(r.error);
        }
      },

      async setRole(memberId, role) {
        patch((cur) => ({ members: cur.members.map((m) => (m.id === memberId ? { ...m, role } : m)) }));
        if (sb) {
          const r = await sb.from('members').update({ role }).eq('id', memberId);
          if (r.error) fail(r.error);
        }
      },

      async resetLocal() {
        await AsyncStorage.removeItem(LOCAL_KEY);
        if (sb) await sb.auth.signOut();
        patch({ family: null, members: [], events: [], meId: null });
      },
    } as Api;
  }, [s, loadFamily, patch]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
