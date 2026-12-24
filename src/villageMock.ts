import AsyncStorage from '@react-native-async-storage/async-storage';

/* Developer sandbox for the Parent Village.
 * A small in-memory stand-in for the Supabase query builder, seeded with sample parents, posts, groups,
 * a private chat, reports and a pending group request. It lives on this phone only, so developers can
 * test every Village feature (posting, groups, chat, reveal/report/block, moderation) without an email
 * account and without touching the real community. */

type Row = Record<string, any>;
type Db = Record<string, Row[]>;
const KEY = 'kobbi:village-sandbox:v1';
let db: Db | null = null;
let me = 'dev-me';
const now = () => new Date().toISOString();
const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const id = () => 'sbx-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** True while this phone shows the sandbox instead of the real community. */
export let sandboxOn = false;
export const setSandbox = (on: boolean) => {
  sandboxOn = on;
};

const P = { river: 'sample-river', willow: 'sample-willow', sky: 'sample-sky', juniper: 'sample-juniper' };
const G = (slug: string) => 'grp-' + slug;

function seed(): Db {
  const groups = [
    ['night-owl', 'Night Owl', 'Awake for a feed? Say hi to other parents up right now.', 'open', 0],
    ['newborn', 'New parents · 0–3 months', 'Age-matched group for the first three months.', 'open', 1],
    ['3-6m', 'Parents · 3–6 months', 'Rolling, teething and the four-month sleep shift.', 'open', 2],
    ['6-12m', 'Parents · 6–12 months', 'Solids, crawling and first words.', 'open', 3],
    ['mums-circle', 'Mums’ Private Circle', 'Restricted. Moderators approve each request.', 'approval', 4],
    ['dads-corner', 'Dads’ Corner', 'Restricted. Moderators approve each request.', 'approval', 5],
    ['postpartum', 'Postpartum support', 'Members only. Peer support, not medical advice.', 'approval', 6],
  ].map(([slug, name, description, kind, sort]) => ({ id: G(slug as string), slug, name, description, kind, sort }));
  const post = (pid: string, author: string, alias: string, title: string | null, body: string, topic: string | null, group: string | null, min: number, extra: Row = {}) =>
    ({ id: pid, group_id: group, topic, title, body, author, alias, sensitive: false, hidden: false, replies: 0, created_at: ago(min), ...extra });
  const posts = [
    post('sp-1', P.river, 'River (sample)', 'How do you split the 3 am feed?', 'We take turns but always argue about whose turn it is 😅 What works for you?', 'Night shifts', null, 90),
    post('sp-2', P.willow, 'Willow (sample)', 'Pumping at work — tips?', 'Going back next month. How do you store milk at the office?', 'Feeding', null, 300),
    post('sp-3', P.sky, 'Sky (sample)', 'Four-month sleep regression is real', 'Baby suddenly wakes every 2 hours. Did it pass for you?', 'Sleep', null, 1500),
    post('sp-4', P.juniper, 'Juniper (sample)', 'Pre-loved baby clothes for sale', 'Sample reported post for testing moderation — message me for my shop link.', 'Other', null, 2900),
    post('sp-5', P.willow, 'Willow (sample)', null, '☕ Anyone else up? Third feed tonight.', null, G('night-owl'), 20),
    post('sp-6', P.sky, 'Sky (sample)', 'Feeling flat this week', 'Is it normal to feel this tired and low at 6 weeks?', null, G('mums-circle'), 600, { sensitive: true }),
  ];
  const replies = [
    { id: 'sr-1', post_id: 'sp-1', body: 'We split the night at 2 am — whoever is on duty does everything until then.', author: P.willow, alias: 'Willow (sample)', hidden: false, created_at: ago(70) },
    { id: 'sr-2', post_id: 'sp-1', body: 'Handover notes help us a lot!', author: P.sky, alias: 'Sky (sample)', hidden: false, created_at: ago(50) },
    { id: 'sr-3', post_id: 'sp-3', body: 'It got better after about 2 weeks for us.', author: P.river, alias: 'River (sample)', hidden: false, created_at: ago(1200) },
  ];
  replies.push({ id: 'sr-4', post_id: 'sp-1', parent_id: 'sr-1', body: 'Same! The 2 am split saved our sanity.', author: P.river, alias: 'River (sample)', hidden: false, created_at: ago(40) } as any);
  for (const p of posts) p.replies = replies.filter((r) => r.post_id === p.id).length;
  const votes = [
    { user_id: P.willow, kind: 'post', target: 'sp-1' }, { user_id: P.sky, kind: 'post', target: 'sp-1' }, { user_id: P.river, kind: 'post', target: 'sp-3' },
    { user_id: P.sky, kind: 'reply', target: 'sr-1' }, { user_id: P.river, kind: 'reply', target: 'sr-1' },
  ];
  for (const p of posts as Row[]) p.helpful = votes.filter((v) => v.kind === 'post' && v.target === p.id).length;
  for (const r of replies as Row[]) r.helpful = votes.filter((v) => v.kind === 'reply' && v.target === r.id).length;
  const rm = (gid: string, author: string, alias: string, body: string, min: number, kind = 'text') => ({ id: 'rm-' + gid + min, group_id: G(gid), author, alias, body, kind, hidden: false, created_at: ago(min) });
  const room_messages = [
    rm('night-owl', P.sky, 'Sky (sample)', 'Third wake-up tonight 😴 anyone else?', 55),
    rm('night-owl', P.willow, 'Willow (sample)', '☕ Willow sent a cup of tea to everyone awake', 50, 'cheer'),
    rm('night-owl', P.willow, 'Willow (sample)', 'Here! Feeding now. You’re doing great.', 48),
    rm('night-owl', P.river, 'River (sample)', 'Dad on the night shift checking in 🙌', 12),
    rm('mums-circle', P.sky, 'Sky (sample)', 'Anyone free for a chat?', 30),
  ];
  return {
    groups,
    profiles: [
      { user_id: P.river, alias: 'River (sample)' }, { user_id: P.willow, alias: 'Willow (sample)' },
      { user_id: P.sky, alias: 'Sky (sample)' }, { user_id: P.juniper, alias: 'Juniper (sample)' },
    ],
    posts,
    replies,
    group_members: [
      { group_id: G('night-owl'), user_id: P.willow, status: 'approved', created_at: ago(500) },
      { group_id: G('mums-circle'), user_id: P.sky, status: 'approved', created_at: ago(5000) },
      { group_id: G('dads-corner'), user_id: P.river, status: 'pending', created_at: ago(30) },
    ],
    saves: [],
    blocks: [],
    chats: [{ id: 'sc-1', a: P.willow, b: '__ME__', a_alias: 'Willow (sample)', b_alias: null, a_reveal: null, b_reveal: null, created_at: ago(200), last_at: ago(180) }],
    messages: [
      { id: 'sm-1', chat_id: 'sc-1', sender: P.willow, body: 'Hi! Saw your post — happy to share what worked for us 💛', hidden: false, created_at: ago(200) },
      { id: 'sm-2', chat_id: 'sc-1', sender: P.willow, body: 'We use a shared note for handovers.', hidden: false, created_at: ago(180) },
    ],
    reports: [
      { id: 'srp-1', reporter: P.river, kind: 'post', target: 'sp-4', reason: 'Spam or advertising', note: null, status: 'open', created_at: ago(30) },
      { id: 'srp-2', reporter: P.sky, kind: 'post', target: 'sp-4', reason: 'Spam or advertising', note: 'Shop link', status: 'open', created_at: ago(25) },
    ],
    moderators: [],
    votes,
    room_messages,
  };
}

let markReady: () => void = () => {};
const ready = new Promise<void>((r) => (markReady = r));
const save = () => db && AsyncStorage.setItem(KEY, JSON.stringify(db));
export async function loadSandbox(userId: string) {
  if (db && db.owner?.[0]?.id === userId) return markReady();
  me = userId;
  const raw = await AsyncStorage.getItem(KEY);
  const saved = raw ? (JSON.parse(raw) as Db) : null;
  // a new developer account on this phone starts with a fresh sample community
  db = saved && saved.owner?.[0]?.id === userId ? saved : { ...seed(), owner: [{ id: userId }] };
  if (!db.room_messages || !db.votes) {
    const fresh = seed();
    db.room_messages ??= fresh.room_messages;
    db.votes ??= fresh.votes;
  }
  for (const c of db!.chats) {
    if (c.a === '__ME__') c.a = me;
    if (c.b === '__ME__') c.b = me;
  }
  save();
  markReady();
}
export async function resetSandbox() {
  db = { ...seed(), owner: [{ id: me }] };
  for (const c of db.chats) if (c.b === '__ME__') c.b = me;
  await save();
}

/* ---------------- realtime stand-in ---------------- */
type Listener = { table: string; event: string; col?: string; val?: string; cb: (p: any) => void };
const listeners = new Set<Listener>();
function emit(table: string, eventType: string, row: Row) {
  for (const l of listeners) {
    if (l.table !== table || (l.event !== '*' && l.event !== eventType)) continue;
    if (l.col && String(row[l.col]) !== l.val) continue;
    setTimeout(() => l.cb({ eventType, new: row, old: row }), 0);
  }
}
/** Sample parents shown as "awake now" in sandbox rooms. */
const ONLINE: Record<string, [string, string][]> = {
  'room-grp-night-owl': [[P.willow, 'Willow (sample)'], [P.river, 'River (sample)']],
  'room-grp-mums-circle': [[P.sky, 'Sky (sample)']],
};
const CHEER_BACK: [string, string][] = [['💛', 'a heart'], ['🙌', 'a high-five'], ['☕', 'a cup of tea']];
function channel(name = '') {
  const mine: Listener[] = [];
  const presence: (() => void)[] = [];
  const casts: { event: string; cb: (p: any) => void }[] = [];
  let tracked: Row | null = null;
  const ch: any = {
    topic: 'realtime:' + name,
    on(type: string, opt: { event: string; table?: string; filter?: string }, cb: (p: any) => void) {
      if (type === 'presence') presence.push(() => cb({}));
      else if (type === 'broadcast') casts.push({ event: opt.event, cb });
      else {
        const m = opt.filter?.match(/^(\w+)=eq\.(.+)$/);
        mine.push({ table: opt.table!, event: opt.event, col: m?.[1], val: m?.[2], cb });
      }
      return ch;
    },
    subscribe(cb?: (status: string) => void) {
      mine.forEach((l) => listeners.add(l));
      setTimeout(() => {
        cb?.('SUBSCRIBED');
        presence.forEach((f) => f());
      }, 0);
      return ch;
    },
    async track(meta: Row) {
      tracked = meta;
      setTimeout(() => presence.forEach((f) => f()), 0);
      return 'ok';
    },
    presenceState() {
      const st: Record<string, Row[]> = {};
      for (const [uid, alias] of ONLINE[name] ?? []) if (!blockedWith(uid)) st[uid] = [{ alias }];
      if (tracked) st[me] = [tracked];
      return st;
    },
    async send(msg: { event: string; payload: Row }) {
      // a sample parent quietly cheers back, so receiving can be tested too
      const to = msg.payload?.to as string;
      const who = (ONLINE[name] ?? []).find(([uid]) => uid === to);
      if (who) {
        const [icon, what] = CHEER_BACK[Math.floor(Math.random() * CHEER_BACK.length)];
        setTimeout(() => casts.filter((c) => c.event === msg.event).forEach((c) => c.cb({ payload: { to: me, from: who[1], icon, what } })), 1500);
      }
      return 'ok';
    },
    _remove() {
      mine.forEach((l) => listeners.delete(l));
      presence.length = 0;
      casts.length = 0;
    },
  };
  return ch;
}

/* ---------------- query builder ---------------- */
const isMod = () => true; // the developer moderates their own sandbox
const blockedWith = (u: string) => db!.blocks.some((b) => (b.blocker === me && b.blocked === u) || (b.blocker === u && b.blocked === me));
const inGroup = (g: string) => db!.group_members.some((m) => m.group_id === g && m.user_id === me && m.status === 'approved');

/** What this user may read, mirroring the real row-level security. */
function visible(table: string, r: Row): boolean {
  switch (table) {
    case 'posts':
      return (!r.hidden || r.author === me || isMod()) && (!r.group_id || inGroup(r.group_id) || isMod()) && !blockedWith(r.author);
    case 'replies':
      return db!.posts.some((p) => p.id === r.post_id && visible('posts', p)) && (!r.hidden || r.author === me || isMod()) && !blockedWith(r.author);
    case 'chats':
      return r.a === me || r.b === me;
    case 'messages':
      return db!.chats.some((c) => c.id === r.chat_id && visible('chats', c)) && (!r.hidden || r.sender === me);
    case 'room_messages':
      return (inGroup(r.group_id) || isMod()) && (!r.hidden || r.author === me || isMod()) && !blockedWith(r.author);
    case 'votes':
      return r.user_id === me;
    case 'saves':
    case 'blocks':
      return (r.user_id ?? r.blocker) === me;
    case 'group_members':
      return r.user_id === me || isMod();
    default:
      return true;
  }
}

function parseOr(expr: string): (r: Row) => boolean {
  // supports "a.eq.x,b.ilike.%y%" and "and(a.eq.x,b.eq.y),and(...)"
  const parts: string[] = [];
  let depth = 0, cur = '';
  for (const ch of expr) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) parts.push(cur);
  const one = (cond: string) => {
    const [col, op, ...rest] = cond.split('.');
    const val = rest.join('.');
    if (op === 'eq') return (r: Row) => String(r[col]) === val;
    if (op === 'ilike') {
      const needle = val.replace(/%/g, '').toLowerCase();
      return (r: Row) => String(r[col] ?? '').toLowerCase().includes(needle);
    }
    return () => false;
  };
  const tests = parts.map((p) => {
    const m = p.match(/^and\((.*)\)$/);
    if (m) {
      const subs = m[1].split(',').map(one);
      return (r: Row) => subs.every((f) => f(r));
    }
    return one(p);
  });
  return (r) => tests.some((f) => f(r));
}

class Query {
  private filters: ((r: Row) => boolean)[] = [];
  private op: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private payload: any;
  private cols = '*';
  private returning = false;
  private sorts: [string, boolean][] = [];
  private max: number | null = null;
  private one: 'single' | 'maybe' | null = null;
  constructor(private table: string) {}
  select(cols = '*') {
    if (this.op === 'select') this.cols = cols;
    else this.returning = true;
    return this;
  }
  insert(v: any) { this.op = 'insert'; this.payload = v; return this; }
  update(v: any) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  is(c: string, v: any) { this.filters.push((r) => (r[c] ?? null) === v); return this; }
  or(expr: string) { this.filters.push(parseOr(expr)); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.sorts.push([c, o?.ascending !== false]); return this; }
  in(c: string, vs: any[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this; }
  limit(n: number) { this.max = n; return this; }
  range(a: number, b: number) { this.max = b - a + 1; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  then(res: (v: any) => any, rej?: (e: any) => any) {
    return ready.then(() => this.run()).then(res, rej);
  }

  private withJoins(r: Row) {
    if (this.cols.includes('posts(')) return { ...r, posts: db!.posts.find((p) => p.id === r.post_id && visible('posts', p)) ?? null };
    if (this.cols.includes('groups(')) return { ...r, groups: db!.groups.find((g) => g.id === r.group_id) ?? null };
    return { ...r };
  }

  private defaults(r: Row): Row | string {
    const t = this.table;
    const base = { id: r.id ?? id(), created_at: now(), ...r };
    if (t === 'posts') {
      if (!r.body) return 'Write a message first';
      return { group_id: null, topic: null, title: null, sensitive: false, hidden: false, replies: 0, helpful: 0, author: me, ...base, id: base.id };
    }
    if (t === 'replies') return { hidden: false, author: me, parent_id: null, helpful: 0, ...base };
    if (t === 'votes') {
      if (db!.votes.some((v) => v.user_id === me && v.kind === r.kind && v.target === r.target)) return 'duplicate key value violates unique constraint';
      return { user_id: me, created_at: now(), ...r };
    }
    if (t === 'room_messages') {
      if (!inGroup(r.group_id)) return 'new row violates row-level security policy for table "room_messages"';
      return { author: me, kind: 'text', hidden: false, ...base };
    }
    if (t === 'profiles') {
      if (db!.profiles.some((p) => p.alias.toLowerCase() === String(r.alias).toLowerCase())) return 'duplicate key value violates unique constraint';
      return { user_id: me, alias: r.alias, created_at: now() };
    }
    if (t === 'group_members') {
      const g = db!.groups.find((x) => x.id === r.group_id);
      return { user_id: me, created_at: now(), ...r, status: g?.kind === 'open' ? 'approved' : 'pending' };
    }
    if (t === 'saves') return { user_id: me, ...r };
    if (t === 'blocks') return { blocker: me, created_at: now(), ...r };
    if (t === 'chats') return { a: me, a_reveal: null, b_reveal: null, last_at: now(), ...base };
    if (t === 'messages') {
      const c = db!.chats.find((x) => x.id === r.chat_id);
      if (!c) return 'permission denied';
      if (blockedWith(c.a === me ? c.b : c.a)) return 'permission denied for table messages';
      return { sender: me, hidden: false, ...base };
    }
    if (t === 'reports') {
      if (db!.reports.some((x) => x.reporter === me && x.kind === r.kind && x.target === r.target)) return 'duplicate key value violates unique constraint';
      return { reporter: me, status: 'open', note: null, ...base };
    }
    return base;
  }

  private after(t: string, row: Row) {
    if (t === 'replies') {
      const p = db!.posts.find((x) => x.id === row.post_id);
      if (p) p.replies = db!.replies.filter((x) => x.post_id === p.id && !x.hidden).length;
    }
    if (t === 'messages') {
      const c = db!.chats.find((x) => x.id === row.chat_id);
      if (c) c.last_at = now();
      // a sample parent answers after a moment, so live chat updates can be tested
      const other = c ? (String(c.a).startsWith('sample-') ? c.a : String(c.b).startsWith('sample-') ? c.b : null) : null;
      if (c && other && row.sender === me) {
        setTimeout(() => {
          if (!db || blockedWith(other)) return;
          const reply = { id: id(), chat_id: c.id, sender: other, body: 'Thanks for your message! (sample reply)', hidden: false, created_at: now() };
          db.messages.push(reply);
          c.last_at = now();
          save();
          emit('messages', 'INSERT', reply);
        }, 1500);
      }
    }
    if (t === 'votes') {
      const list = row.kind === 'post' ? db!.posts : db!.replies;
      const x = list.find((y) => y.id === row.target);
      if (x) x.helpful = db!.votes.filter((v) => v.kind === row.kind && v.target === row.target).length;
    }
    if (t === 'room_messages' && row.author === me && row.group_id === G('night-owl') && row.kind === 'text') {
      setTimeout(() => {
        if (!db || blockedWith(P.willow)) return;
        const m = { id: id(), group_id: row.group_id, author: P.willow, alias: 'Willow (sample)', body: 'Hi! Still up here too ☕ (sample reply)', kind: 'text', hidden: false, created_at: now() };
        db.room_messages.push(m);
        save();
        emit('room_messages', 'INSERT', m);
      }, 1800);
    }
    if (t === 'reports') {
      const open = db!.reports.filter((x) => x.kind === row.kind && x.target === row.target && x.status === 'open');
      if (open.length >= 3) {
        const target = (row.kind === 'post' ? db!.posts : row.kind === 'reply' ? db!.replies : row.kind === 'message' ? db!.messages : row.kind === 'room' ? db!.room_messages : []).find((x) => x.id === row.target);
        if (target) target.hidden = true;
      }
    }
  }

  private run(): { data: any; error: any } {
    if (!db) return { data: null, error: { message: 'Sandbox not ready' } };
    const t = this.table;
    const rows = (db[t] ??= []);
    const match = (r: Row) => this.filters.every((f) => f(r));
    const fail = (message: string) => ({ data: null, error: { message } });
    let out: Row[] = [];
    if (this.op === 'insert') {
      for (const r of Array.isArray(this.payload) ? this.payload : [this.payload]) {
        const row = this.defaults(r);
        if (typeof row === 'string') return fail(row);
        if (t === 'chats' && rows.some((c) => c.a === row.a && c.b === row.b)) return fail('duplicate key value violates unique constraint');
        rows.push(row);
        this.after(t, row);
        emit(t, 'INSERT', row);
        out.push(row);
      }
    } else if (this.op === 'update') {
      for (const r of rows.filter((x) => visible(t, x) && match(x))) {
        const patch = { ...this.payload };
        if (t === 'chats') {
          // each person may only reveal their own name
          if (me === r.a) delete patch.b_reveal;
          if (me === r.b) delete patch.a_reveal;
        }
        Object.assign(r, patch);
        if (t === 'replies') this.after(t, r);
        emit(t, 'UPDATE', r);
        out.push(r);
      }
    } else if (this.op === 'delete') {
      const del = rows.filter((x) => visible(t, x) && match(x) && (t !== 'posts' || x.author === me || isMod()));
      db[t] = rows.filter((x) => !del.includes(x));
      if (t === 'posts') db.replies = db.replies.filter((r) => !del.some((p) => p.id === r.post_id));
      if (t === 'replies') del.forEach((r) => this.after(t, r));
      if (t === 'votes') del.forEach((r) => this.after(t, r));
      del.forEach((r) => emit(t, 'DELETE', r));
      out = del;
    } else {
      out = rows.filter((x) => visible(t, x) && match(x));
    }
    if (this.op !== 'select') save();
    if (this.sorts.length) {
      out = [...out].sort((x, y) => {
        for (const [c, asc] of this.sorts) {
          if (x[c] === y[c]) continue;
          return ((x[c] ?? '') > (y[c] ?? '') ? 1 : -1) * (asc ? 1 : -1);
        }
        return 0;
      });
    }
    if (this.max !== null) out = out.slice(0, this.max);
    const data = (this.op === 'select' || this.returning ? out : out).map((r) => this.withJoins(r));
    if (this.one === 'single') return data.length === 1 ? { data: data[0], error: null } : fail('JSON object requested, multiple (or no) rows returned');
    if (this.one === 'maybe') return { data: data[0] ?? null, error: null };
    return { data, error: null };
  }
}

export const sandboxClient = {
  from: (table: string) => new Query(table),
  channel: (name: string, _opts?: any) => channel(name),
  removeChannel: (ch: any) => ch?._remove?.(),
  getChannels: () => [] as any[],
};
