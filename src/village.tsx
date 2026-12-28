import {useLabs} from './labs';
import { GUIDES } from './guides';
import { useSavedGuides } from './resources';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { friendly, sb, useKobbi } from './store';
import { useIsTop, useNav, Page } from './nav';
import { Btn, Card, Chip, Confirm, Empty, Field, Header, Link, ListRow, Row, Seg, Sheet, T, Tile, Toggle, fmtWhen, useTheme } from './ui';
import { GalleryPanel } from './gallery';
import { sandboxClient, sandboxOn } from './villageMock';

/** Real community, or the developer sandbox on this phone. */
const vdb = () => (sandboxOn ? (sandboxClient as unknown as NonNullable<typeof sb>) : sb!);

/* ---------------- data ---------------- */
export interface Post { id: string; group_id: string | null; topic: string | null; title: string | null; body: string; author: string; alias: string; sensitive: boolean; hidden: boolean; replies: number; helpful?: number; created_at: string }
interface Reply { id: string; post_id: string; parent_id?: string | null; body: string; author: string; alias: string; hidden: boolean; helpful?: number; created_at: string }
interface RoomMsg { id: string; group_id: string; author: string; alias: string; body: string; kind: 'text' | 'cheer'; hidden: boolean; created_at: string }
type Sort = 'new' | 'top' | 'open';
interface Group { id: string; slug: string; name: string; description: string | null; kind: 'open' | 'approval'; sort: number }
interface Chat { id: string; a: string; b: string; a_alias: string | null; b_alias: string | null; a_reveal: string | null; b_reveal: string | null; last_at: string }
interface Msg { id: string; chat_id: string; sender: string; body: string; created_at: string; hidden: boolean }

export const TOPICS = ['Night shifts', 'Family routines', 'Feeding', 'Sleep', 'New parents', 'Wellbeing', 'Other'];
const MARKET=['Give away','Swap','Sell'];
const listing=(topic:string|null)=>MARKET.includes(topic??'');
const REASONS = ['Spam or advertising', 'Harassment or hate', 'Unsafe or medical misinformation', 'Shares private information', 'Something else'];

/** Remembered between screens so rooms open without waiting for the alias again. */
let aliasCache: { key: string; alias: string } | null = null;
function useProfile() {
  const k = useKobbi();
  const key = `${k.user?.id}:${k.devSandbox}`;
  const [alias, setAlias] = useState<string | null | undefined>(aliasCache?.key === key ? aliasCache.alias : undefined);
  const load = useCallback(async () => {
    if (!vdb() || !k.user) return setAlias(null);
    const r = await vdb().from('profiles').select('alias').eq('user_id', k.user.id).maybeSingle();
    if (r.error && aliasCache?.key === key && aliasCache.alias) return; // keep the remembered alias when offline
    if (r.data?.alias) aliasCache = { key, alias: r.data.alias };
    setAlias(r.data?.alias ?? null);
  }, [k.user, key]);
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    void Promise.resolve().then(() => refreshView());
  }, [key, k.devServer]);
  return { alias, reload: load };
}

function useGroups() {
  const k = useKobbi();
  const [groups, setGroups] = useState<Group[]>([]);
  const [mine, setMine] = useState<Record<string, 'pending' | 'approved'>>({});
  const load = useCallback(async () => {
    if (!vdb() || !k.user) return;
    const [g, m] = await Promise.all([vdb().from('groups').select('*').order('sort'), vdb().from('group_members').select('group_id,status').eq('user_id', k.user.id)]);
    setGroups((g.data ?? []) as Group[]);
    setMine(Object.fromEntries((m.data ?? []).map((x: any) => [x.group_id, x.status])));
  }, [k.user]);
  const top = useIsTop();
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    if (top) void Promise.resolve().then(() => refreshView());
  }, [k.user?.id, k.devSandbox, top]);
  return { groups, mine, reload: load };
}

async function fetchPosts(groupId: string | null, q = '', topic: string | null = null, sort: Sort = 'new') {
  const db = vdb();
  if (!db) throw new Error('The Village needs cloud sync.');
  const build = (bySort: boolean) => {
    let r = db.from('posts').select('*');
    if (bySort && sort === 'top') r = r.order('helpful', { ascending: false });
    r = r.order('created_at', { ascending: false }).limit(60);
    r = groupId ? r.eq('group_id', groupId) : r.is('group_id', null);
    if (topic) r = r.eq('topic', topic);
    if (sort === 'open') r = r.eq('replies', 0);
    const term = q.trim().replace(/[%,()]/g, '');
    if (term) r = r.or(`title.ilike.%${term}%,body.ilike.%${term}%`);
    return r;
  };
  let { data, error } = await build(true);
  if (error && sort === 'top') ({ data, error } = await build(false)); // before the Helpful column exists
  if (error) throw error;
  return (data ?? []) as Post[];
}

/** Guests (no email yet) can read the general forum; posting needs a verified or developer account. */
const canPost = (k: ReturnType<typeof useKobbi>) => !k.user?.anon || k.devSandbox || k.devServer;

/* ---------------- gate: verified account + alias ---------------- */
function VillageGate({ children, browse }: { children: React.ReactNode; browse?: boolean }) {
  const k = useKobbi();
  const nav = useNav();
  const { alias, reload } = useProfile();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!vdb()) return <Empty text="The Village needs cloud sync." />;
  if (!canPost(k) && browse)
    return (
      <>
        <Card>
          <T bold>Browsing as a guest</T>
          <T sub size={13}>Read the general forum freely. Add your email to post, reply, join groups and chat — your family data stays the same.</T>
          <Btn small label="Add my email" onPress={() => nav.push('linkEmail')} />
        </Card>
        {children}
      </>
    );
  if (!canPost(k))
    return (
      <Card>
        <T bold>Join the Parent Village</T>
        <T sub>The Village is for verified accounts, so everyone knows posts come from real parents. Add your email to your account first — your family data stays the same.</T>
        <Btn label="Add my email" onPress={() => nav.push('linkEmail')} />
      </Card>
    );
  if (alias === undefined) return <T sub>Loading…</T>;
  if (!alias)
    return (
      <Card>
        <T bold>Choose a community alias</T>
        <T sub>Shown instead of your name. Don’t use your real name or your baby’s name.</T>
        <Field testID="alias" placeholder="e.g. River" value={name} onChangeText={(x) => { setName(x); setErr(null); }} maxLength={24} />
        {err ? <T sub size={13}>{err}</T> : null}
        <Btn label="Save alias" disabled={name.trim().length < 2} onPress={async () => {
          const r = await vdb().from('profiles').insert({ alias: name.trim() });
          if (r.error) return setErr(/duplicate|unique/i.test(r.error.message) ? 'That alias is taken. Try another.' : friendly(r.error));
          reload();
        }} />
      </Card>
    );
  return (
    <>
      {k.devSandbox ? (
        <Card>
          <T sub size={13}>🛠 Practice Village — sample community on this phone only. Posts aren’t shared. You’re a moderator here.</T>
          {k.devServer ? <Link label="Switch to the real Village" onPress={() => k.setPractice(false)} /> : null}
        </Card>
      ) : k.devServer && k.user?.anon ? (
        <Card>
          <T sub size={13}>🛠 Developer account — this is the real Village, shared with other testers. You’re a moderator.</T>
          <Link label="Show the sample community instead" onPress={() => k.setPractice(true)} />
        </Card>
      ) : null}
      {children}
    </>
  );
}

/* ---------------- Village tab ---------------- */
export function VillageScreen() {
  const nav = useNav();
  const [tab, setTab] = useState<'forum' | 'chats' | 'groups' | 'gallery'>(nav.params?.tab ?? 'forum');
  return (
    <Page>
      <Header title="Parent Village" />
      <Seg options={[['forum', 'Forum'], ['chats', 'Chats'], ['groups', 'Groups'], ['gallery', 'Gallery']]} value={tab} onChange={setTab} />
      {tab === 'gallery' ? <GalleryPanel /> : tab === 'forum' ? <VillageGate browse><Forum /></VillageGate> : <VillageGate>{tab === 'chats' ? <Chats /> : <Groups />}</VillageGate>}
    </Page>
  );
}

function PostRow({ p, onPress }: { p: Post; onPress: () => void }) {
  return <ListRow title={p.title || p.body.slice(0, 60)} sub={`${p.topic ?? 'General'} · ${p.alias} · ${p.replies} repl${p.replies === 1 ? 'y' : 'ies'}${p.helpful ? ` · ▲ ${p.helpful} helpful` : ''} · ${fmtWhen(p.created_at)}${p.hidden ? ' · hidden' : ''}`} onPress={onPress} />;
}

function Forum() {
  const {market}=useLabs();
  const k = useKobbi();
  const nav = useNav();
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('new');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [recent, setRecent] = useState<Post[]>([]);
  const { groups } = useGroups();
  const top = useIsTop();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!top) return;
    let active = true;
    let request = 0;
    async function load() {
      const current = ++request;
      try {
        const feed = fetchPosts(null, q, topic, sort);
        const latest = !q && !topic && sort !== 'new' ? fetchPosts(null) : feed;
        const [list, overview] = await Promise.all([feed, latest]);
        if (!active || current !== request) return;
        setPosts(market?list:list.filter(p=>!listing(p.topic)));
        if (!q && !topic) setRecent(market?overview:overview.filter(p=>!listing(p.topic)));
        setFailed(false);
      } catch {
        if (active && current === request) setFailed(true);
      }
    }
    const timer = setTimeout(() => {
      setFailed(false);
      setPosts(null);
      void load();
    }, q ? 350 : 0);
    const db = vdb();
    const channel = db?.channel('forum-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, load)
      .subscribe();
    return () => {
      active = false;
      clearTimeout(timer);
      if (channel) db.removeChannel(channel);
    };
  }, [market, q, topic, sort, top, refresh, k.devSandbox, k.user?.id]);
  const owl = groups.find((g) => g.slug === 'night-owl');
  const write = () => (canPost(k) ? nav.push('newPost', topic ? { topic } : undefined) : nav.push('linkEmail'));
  return (
    <>
      <Row>
        <View style={{ flex: 1 }}><Field testID="forum-search" placeholder="Search topics" value={q} onChangeText={setQ} /></View>
        <Btn testID="new-post" label="New post" onPress={write} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip small label="All" on={!topic} onPress={() => setTopic(null)} />
        {TOPICS.map((x) => <Chip small key={x} label={x} on={topic === x} onPress={() => setTopic(topic === x ? null : x)} />)}
      </View>
      {market&&<Card><T bold>Parent marketplace</T>
        <Row>{MARKET.map(x=><Chip key={x} small label={x} on={topic===x} onPress={()=>setTopic(topic===x?null:x)}/>)}</Row>
        <T sub>Choose a category and tap New post. Arrange exchanges in replies without sharing addresses or phone numbers. No in-app payments.</T>
      </Card>}
      {!q && !topic && posts && !failed ? (
        <>
          <T bold>Topics</T>
          {TOPICS.map((x) => {
            const inTopic = recent.filter((p) => p.topic === x);
            return <ListRow key={x} testID={'topic-' + x} title={x} sub={inTopic[0] ? (inTopic[0].title || inTopic[0].body).slice(0, 60) : 'No posts yet — start one'} right={inTopic.length ? <T sub>{inTopic.length}</T> : undefined} onPress={() => setTopic(x)} />;
          })}
        </>
      ) : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold>{q ? 'Search results' : topic ?? 'General community'}</T>
        <Link label={failed ? 'Try again' : 'Refresh'} onPress={() => setRefresh((n) => n + 1)} />
        {topic ? <Link label="All topics" onPress={() => setTopic(null)} /> : null}
      </Row>
      <Seg options={[['new', 'Latest'], ['top', 'Most helpful'], ['open', 'Unanswered']]} value={sort} onChange={setSort} />
      {failed ? <Empty text="Couldn’t load discussions. Check your connection and try again." /> : posts === null ? <T sub>Loading…</T> : posts.length ? posts.filter(p=>market||!listing(p.topic)).map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text={q ? 'No posts match. Start the conversation!' : sort === 'open' ? 'Every question has an answer. 🎉' : 'No posts yet — ask the first question.'} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
        <Tile icon="🦉" label="Night Owl" sub="Live chat · parents awake now" onPress={() => (canPost(k) ? nav.push('group', owl ? { id: owl.id } : { slug: 'night-owl' }) : nav.push('linkEmail'))} />
        <Tile icon="🧺" label="Parent Pantry" onPress={() => nav.push('pantry')} />
        <Tile icon="📜" label="Guidelines" onPress={() => nav.push('guidelines')} />
        <Tile icon="📚" label="Reading room" onPress={() => nav.push('reading')} />
        <Tile icon="🔖" label="Saved" onPress={() => nav.push('savedPosts')} />
        {k.isMod ? <Tile icon="🛡️" label="Moderation" onPress={() => nav.push('mod')} /> : null}
      </View>
    </>
  );
}

function Chats() {
  const k = useKobbi();
  const nav = useNav();
  const [list, setList] = useState<Chat[] | null>(null);
  const top = useIsTop();
  useEffect(() => {
    if (top) vdb().from('chats').select('*').order('last_at', { ascending: false }).then((r) => setList((r.data ?? []) as Chat[]));
  }, [top]);
  const other = (c: Chat) => (c.a === k.user?.id ? c.b_reveal ?? c.b_alias : c.a_reveal ?? c.a_alias) ?? 'Parent';
  return (
    <>
      <T sub size={13}>Private conversations stay out of family records and feeds. Previews are hidden.</T>
      {list === null ? <T sub>Loading…</T> : list.length ? list.map((c) => <ListRow key={c.id} title={other(c)} sub={`Private chat · ${fmtWhen(c.last_at)}`} onPress={() => nav.push('chat', { id: c.id })} />) : <Empty text="Start a private chat from someone's post." />}
    </>
  );
}

function Groups() {
  const k = useKobbi();
  const nav = useNav();
  const { groups, mine, reload } = useGroups();
  const [leave, setLeave] = useState<Group | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const approved = groups.filter((g) => mine[g.id] === 'approved');
  const rest = groups.filter((g) => mine[g.id] !== 'approved');
  return (
    <>
      <Card>
        <T bold>My groups</T>
        <T sub size={13}>Personal account only — family members don’t see your groups.</T>
      </Card>
      {approved.map((g) => <ListRow key={g.id} title={g.name} sub={g.kind === 'approval' ? 'Restricted · Enter privately' : 'Members only'} onPress={() => nav.push('group', { id: g.id })} />)}
      {!approved.length ? <Empty text="Join a group below." /> : null}
      <T bold>More groups</T>
      {rest.map((g) => (
        <ListRow key={g.id} title={g.name} sub={mine[g.id] === 'pending' ? 'Request pending · a moderator reviews it' : g.description ?? ''} right={mine[g.id] === 'pending' ? <T sub>⏳</T> : (
          <Btn small label={g.kind === 'open' ? 'Join' : 'Request'} onPress={async () => {
            const r = await vdb().from('group_members').insert({ group_id: g.id });
            if (r.error) k.fail(r.error);
            else k.say(g.kind === 'open' ? `Joined ${g.name}` : 'Request sent to the moderators');
            reload();
          }} />
        )} />
      ))}
      <Row>
        <Btn label="Privacy settings" kind="ghost" style={{ flex: 1 }} onPress={() => setPrivacy(true)} />
        <Btn label="Leave a group" kind="ghost" style={{ flex: 1 }} disabled={!approved.length} onPress={() => setLeave(approved[0])} />
      </Row>
      <Sheet visible={!!leave} title="Leave a group" onClose={() => setLeave(null)}>
        {approved.map((g) => <Chip key={g.id} label={g.name} on={leave?.id === g.id} onPress={() => setLeave(g)} />)}
        <T sub size={13}>Leaving ends future access. Your posts stay unless you delete them.</T>
        <Btn label={`Leave ${leave?.name ?? ''}`} kind="danger" onPress={async () => { await vdb().from('group_members').delete().eq('group_id', leave!.id); setLeave(null); reload(); }} />
      </Sheet>
      <Sheet visible={privacy} title="Privacy" onClose={() => setPrivacy(false)}>
        <T>• You appear only by your alias.</T>
        <T>• Family admins can’t see your groups, chats or posts.</T>
        <T>• Blocked people can’t see your posts or message you.</T>
        <T>• Screenshots can’t be prevented — share carefully.</T>
        <Btn label="Blocked accounts" kind="soft" onPress={() => { setPrivacy(false); nav.push('blocked'); }} />
      </Sheet>
    </>
  );
}

/* ---------------- report ---------------- */
function ReportSheet(props: { target: { kind: 'post' | 'reply' | 'message' | 'user' | 'room'; id: string } | null; onClose: () => void }) {
  return props.target ? <ReportSheetForm {...props} /> : null;
}

function ReportSheetForm({ target, onClose }: { target: { kind: 'post' | 'reply' | 'message' | 'user' | 'room'; id: string } | null; onClose: () => void }) {
  const k = useKobbi();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  return (
    <Sheet visible={!!target} title="Report a concern" onClose={onClose}>
      {REASONS.map((r) => <Chip key={r} label={r} on={reason === r} onPress={() => setReason(r)} />)}
      <Field placeholder="Anything else moderators should know (optional)" value={note} onChangeText={setNote} multiline />
      <Btn label="Continue" disabled={!reason} onPress={() => setConfirm(true)} />
      <Confirm visible={confirm} title="Send this report?" body="Moderators review it. The person isn't told who reported them. Content reported by several people is hidden until reviewed." yes="Send report" onNo={() => setConfirm(false)} onYes={async () => {
        const r = await vdb().from('reports').insert({ kind: target!.kind, target: target!.id, reason: reason!, note: note.trim() || null });
        setConfirm(false);
        onClose();
        k.say(r.error && !/duplicate/i.test(r.error.message) ? friendly(r.error) : 'Thanks — report sent');
      }} />
    </Sheet>
  );
}

async function openChatWith(k: ReturnType<typeof useKobbi>, nav: ReturnType<typeof useNav>, other: string, otherAlias: string) {
  const me = k.user!.id;
  const ex = await vdb().from('chats').select('id').or(`and(a.eq.${me},b.eq.${other}),and(a.eq.${other},b.eq.${me})`).limit(1);
  if (ex.data?.[0]) return nav.push('chat', { id: ex.data[0].id });
  const myAlias = (await vdb().from('profiles').select('alias').eq('user_id', me).single()).data?.alias;
  const r = await vdb().from('chats').insert({ b: other, a_alias: myAlias, b_alias: otherAlias }).select('id').single();
  if (r.error) return k.fail(r.error);
  nav.push('chat', { id: r.data.id });
}

/* ---------------- post & replies ---------------- */
export function PostScreen() {
  const {market}=useLabs();
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const [p, setP] = useState<Post | null | undefined>(undefined);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);
  const [show, setShow] = useState(false);
  const [report, setReport] = useState<{ kind: 'post' | 'reply' | 'user'; id: string } | null>(null);
  const [del, setDel] = useState(false);
  const [group, setGroup] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Reply | null>(null);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const id = nav.params?.id;
  const top = useIsTop();
  const load = async () => {
    const [a, b, s] = await Promise.all([
      vdb().from('posts').select('*').eq('id', id).maybeSingle(),
      vdb().from('replies').select('*').eq('post_id', id).order('created_at'),
      vdb().from('saves').select('post_id').eq('post_id', id),
    ]);
    setP((a.data as Post) ?? null);
    const reps = (b.data ?? []) as Reply[];
    setReplies(reps);
    setSaved(!!s.data?.length);
    if (k.user && canPost(k)) {
      const v = await vdb().from('votes').select('kind,target').in('target', [id, ...reps.map((r) => r.id)]);
      if (!v.error) setVoted(new Set((v.data ?? []).map((x: any) => `${x.kind}:${x.target}`)));
    }
    if (a.data?.group_id) {
      const g = await vdb().from('groups').select('name').eq('id', a.data.group_id).single();
      setGroup(g.data?.name ?? null);
    }
  };
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    if (top) void Promise.resolve().then(() => refreshView());
  }, [top, id]);
  useEffect(() => {
    const ch = vdb().channel('post-' + id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'replies', filter: `post_id=eq.${id}` }, () => refreshView()).subscribe();
    return () => {
      vdb().removeChannel(ch);
    };
  }, [id]);
  if (p === undefined) return <Page><Header title="Discussion" onBack={nav.pop} /><T sub>Loading…</T></Page>;
  if (!p||(!market&&listing(p.topic))) return <Page><Header title="Discussion" onBack={nav.pop} /><Empty text="This post is no longer available." /></Page>;
  const mine = p.author === k.user?.id;
  const posting = canPost(k);
  /** "Helpful" (one per person, no downvotes). Shows the change straight away. */
  const vote = async (kind: 'post' | 'reply', target: string) => {
    if (!posting) return nav.push('linkEmail');
    const key = `${kind}:${target}`;
    const on = !voted.has(key);
    const bump = (n?: number) => Math.max(0, (n ?? 0) + (on ? 1 : -1));
    setVoted((x) => {
      const y = new Set(x);
      if (on) y.add(key);
      else y.delete(key);
      return y;
    });
    if (kind === 'post') setP((x) => (x ? { ...x, helpful: bump(x.helpful) } : x));
    else setReplies((xs) => xs.map((r) => (r.id === target ? { ...r, helpful: bump(r.helpful) } : r)));
    const r = on ? await vdb().from('votes').insert({ kind, target }) : await vdb().from('votes').delete().eq('kind', kind).eq('target', target);
    if (r.error && !/duplicate/i.test(r.error.message)) {
      if (/votes|does not exist|schema cache/i.test(r.error.message)) k.say('Helpful votes switch on after a server update.');
      else k.fail(r.error);
      load();
    }
  };
  // threads: replies to a reply sit under it (one level, so threads stay readable on a phone)
  const byId = new Map(replies.map((r) => [r.id, r]));
  const rootOf = (r: Reply): Reply => {
    let x = r;
    for (let i = 0; i < 20 && x.parent_id && byId.get(x.parent_id); i++) x = byId.get(x.parent_id)!;
    return x;
  };
  const roots = replies.filter((r) => !r.parent_id || !byId.has(r.parent_id));
  const kids = (root: Reply) => replies.filter((r) => r !== root && rootOf(r).id === root.id);
  const replyCard = (r: Reply, nested: boolean) => (
    <Card key={r.id} style={{ gap: 4, marginLeft: nested ? 22 : 0, borderLeftWidth: nested ? 3 : 1, borderLeftColor: nested ? t.soft : t.border }}>
      <T sub size={13}>{r.alias} · {fmtWhen(r.created_at)}{nested && r.parent_id && byId.get(r.parent_id) && byId.get(r.parent_id)!.parent_id ? ` · ↳ ${byId.get(r.parent_id)!.alias}` : ''}</T>
      <T>{r.body}</T>
      {r.hidden ? <T sub size={12}>Hidden pending moderator review.</T> : null}
      <Row style={{ gap: 16 }}>
        <Pressable testID={'helpful-' + r.id} onPress={() => vote('reply', r.id)} hitSlop={8}><Text style={{ color: voted.has('reply:' + r.id) ? t.text : t.sub, fontSize: 12, fontWeight: voted.has('reply:' + r.id) ? '700' : '400' }}>▲ Helpful{r.helpful ? ` · ${r.helpful}` : ''}</Text></Pressable>
        <Pressable testID={'reply-to-' + r.id} onPress={() => (posting ? setReplyTo(r) : nav.push('linkEmail'))} hitSlop={8}><Text style={{ color: t.sub, fontSize: 12 }}>Reply</Text></Pressable>
        {r.author !== k.user?.id ? <Pressable onPress={() => setReport({ kind: 'reply', id: r.id })} hitSlop={8}><Text style={{ color: t.sub, fontSize: 12 }}>Report</Text></Pressable> : (
          <Pressable onPress={async () => { await vdb().from('replies').delete().eq('id', r.id); load(); }} hitSlop={8}><Text style={{ color: t.sub, fontSize: 12 }}>Delete</Text></Pressable>
        )}
      </Row>
    </Card>
  );
  return (
    <Page>
      <Header title={p.title || 'Discussion'} onBack={nav.pop} />
      <T sub>{group ? `${group} · Approved members only` : `General forum · ${p.topic ?? 'General'} · Visible to community members`}</T>
      <Card>
        <T sub size={13}>{p.alias} · {fmtWhen(p.created_at)}</T>
        {p.sensitive && !show && !mine ? (
          <>
            <T bold>Sensitive content hidden</T>
            <Link center={false} label="Review visibility before opening" onPress={() => setShow(true)} />
          </>
        ) : <T>{p.body}</T>}
        {p.hidden ? <T sub size={12}>Hidden pending moderator review.</T> : null}
      </Card>
      <Row>
        <Btn testID="helpful-post" small label={p.helpful ? `▲ ${p.helpful}` : '▲ Helpful'} kind={voted.has('post:' + p.id) ? 'accent' : 'soft'} style={{ flex: 1 }} onPress={() => vote('post', p.id)} />
        <Btn small label={saved ? 'Saved ✓' : 'Save'} kind="soft" style={{ flex: 1 }} onPress={async () => {
          if (!posting) return nav.push('linkEmail');
          if (saved) await vdb().from('saves').delete().eq('post_id', p.id);
          else await vdb().from('saves').insert({ post_id: p.id });
          setSaved(!saved);
        }} />
        {!mine && posting ? <Btn small label="Message" kind="soft" style={{ flex: 1 }} onPress={() => openChatWith(k, nav, p.author, p.alias)} /> : null}
        {mine || k.isMod ? <Btn small label="Delete" kind="ghost" style={{ flex: 1 }} onPress={() => setDel(true)} /> : <Btn small label="Report" kind="ghost" style={{ flex: 1 }} onPress={() => setReport({ kind: 'post', id: p.id })} />}
      </Row>
      <T bold>Replies{replies.length ? ` · ${replies.length}` : ''}</T>
      {roots.map((r) => (
        <React.Fragment key={r.id}>
          {replyCard(r, false)}
          {kids(r).map((c) => replyCard(c, true))}
        </React.Fragment>
      ))}
      {!replies.length ? <Empty text="No replies yet." /> : null}
      {posting ? (
        <>
          {replyTo ? (
            <Row style={{ justifyContent: 'space-between' }}>
              <T sub size={13}>Replying to {replyTo.alias}</T>
              <Link label="Cancel" onPress={() => setReplyTo(null)} />
            </Row>
          ) : null}
          <Field testID="reply" label={replyTo ? undefined : 'Your reply'} placeholder={replyTo ? `Reply to ${replyTo.alias}…` : 'Write a reply… be kind, no medical diagnoses'} value={text} onChangeText={setText} multiline />
          <Btn testID="post-reply" label="Post reply" disabled={!text.trim()} onPress={async () => {
            const alias = (await vdb().from('profiles').select('alias').eq('user_id', k.user!.id).single()).data?.alias;
            const row: Record<string, unknown> = { post_id: p.id, body: text.trim(), alias };
            if (replyTo) row.parent_id = replyTo.id;
            let r = await vdb().from('replies').insert(row);
            if (r.error && replyTo && /parent_id/.test(r.error.message)) r = await vdb().from('replies').insert({ post_id: p.id, body: `@${replyTo.alias} ${text.trim()}`, alias });
            if (r.error) return k.fail(r.error);
            setText('');
            setReplyTo(null);
            load();
          }} />
        </>
      ) : (
        <Card>
          <T sub size={13}>Add your email to reply, vote and save posts.</T>
          <Btn small label="Add my email" onPress={() => nav.push('linkEmail')} />
        </Card>
      )}
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <Confirm visible={del} title="Delete this post?" body="Replies are deleted too." yes="Delete" danger onNo={() => setDel(false)} onYes={async () => { await vdb().from('posts').delete().eq('id', p.id); setDel(false); nav.pop(); }} />
    </Page>
  );
}

const DRAFT = 'kobbi:draft:v1';
export function NewPostScreen() {
  const {market}=useLabs();
  const topics=market?[...TOPICS,...MARKET]:TOPICS;
  const k = useKobbi();
  const nav = useNav();
  const { groups, mine } = useGroups();
  const [audience, setAudience] = useState<string | null>(nav.params?.groupId ?? null);
  const [topic, setTopic] = useState<string>(nav.params?.topic ?? TOPICS[0]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewed, setPreviewed] = useState<string | null | false>(false);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const { alias } = useProfile();
  useEffect(() => {
    AsyncStorage.getItem(DRAFT).then((x) => {
      if (!x || nav.params?.groupId) return;
      const d = JSON.parse(x);
      setTitle(d.title ?? '');
      setBody(d.body ?? '');
      if (!nav.params?.topic && (market||!listing(d.topic))) setTopic(d.topic ?? TOPICS[0]);
    });
  }, [market, nav.params?.groupId, nav.params?.topic]);
  const allowed = groups.filter((g) => mine[g.id] === 'approved');
  const audName = audience ? groups.find((g) => g.id === audience)?.name ?? 'Group' : 'General forum';
  const publish = async () => {
    setBusy(true);
    const r = await vdb().from('posts').insert({ group_id: audience, topic: audience ? null : topic, title: title.trim() || null, body: body.trim(), alias, sensitive });
    setBusy(false);
    if (r.error) return k.fail(r.error);
    await AsyncStorage.removeItem(DRAFT);
    k.say('Posted');
    nav.pop();
  };
  return (
    <Page>
      <Header title="New post" onBack={nav.pop} />
      <ListRow title="Audience" sub={`${audName} · Change`} onPress={() => setPick(true)} />
      <ListRow title="Display name" sub={`${alias ?? '…'} · Community alias`} />
      {!audience ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{topics.map((x) => <Chip small key={x} label={x} on={topic === x} onPress={() => setTopic(x)} />)}</View> : null}
      {!audience&&market&&listing(topic)&&<Card><T bold>{topic} · Listing</T><T sub>Include the item, condition, general area and {topic==='Sell'?'price in S$':topic==='Swap'?'desired exchange':'free collection details'}. The post is public to forum readers. Delete it once claimed.</T></Card>}
      <Field testID="post-title" label="Title" placeholder="What would you like to ask?" value={title} onChangeText={setTitle} maxLength={120} />
      <Field testID="post-body" label="Message" placeholder="Write your question…" value={body} onChangeText={setBody} multiline maxLength={4000} />
      <Toggle title="Sensitive content" sub="Hide the text behind a tap for readers" value={sensitive} onChange={setSensitive} />
      <T sub size={12}>No baby photos, real names, addresses or medical diagnoses. Peer support, not medical advice.</T>
      <Btn label="Preview post" kind="soft" disabled={!body.trim()} onPress={() => { setPreview(true); setPreviewed(audience); }} />
      <Row>
        <Btn label="Save draft" kind="ghost" style={{ flex: 1 }} onPress={async () => { await AsyncStorage.setItem(DRAFT, JSON.stringify({ title, body, topic })); k.say('Draft saved on this phone'); }} />
        <Btn testID="publish" label={busy ? 'Publishing…' : 'Publish'} style={{ flex: 1 }} disabled={!body.trim() || busy || !alias || previewed !== audience} onPress={publish} />
      </Row>
      {previewed !== audience ? <T sub size={12} center>Preview before publishing{previewed !== false ? ' — the audience changed' : ''}.</T> : null}
      <Sheet visible={pick} title="Audience" onClose={() => setPick(false)}>
        <ListRow title="General forum" sub="Visible to community members" onPress={() => { setAudience(null); setPick(false); }} />
        {allowed.map((g) => <ListRow key={g.id} title={g.name} sub="Approved members only" onPress={() => { setAudience(g.id); setPick(false); }} />)}
      </Sheet>
      <Sheet visible={preview} title="Preview" onClose={() => setPreview(false)}>
        <T sub size={13}>{audName} · {alias}</T>
        {title ? <T bold size={17}>{title}</T> : null}
        <T>{sensitive ? '🔒 Sensitive content hidden until opened' : body}</T>
        <Btn label="Looks good" onPress={() => setPreview(false)} />
      </Sheet>
    </Page>
  );
}

/* ---------------- live rooms (group chat; the Night Owl room) ---------------- */
const CHEERS: [string, string, string][] = [['☕', 'Tea', 'a cup of tea'], ['💛', 'Heart', 'a heart'], ['🙌', 'High-five', 'a high-five']];

function LiveRoom({ g, owl }: { g: Group; owl?: boolean }) {
  const k = useKobbi();
  const t = useTheme();
  const { alias } = useProfile();
  const [msgs, setMsgs] = useState<RoomMsg[] | null>(null);
  const [off, setOff] = useState(false);
  const [online, setOnline] = useState<{ id: string; alias: string }[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [cheerTo, setCheerTo] = useState<{ id: string; alias: string } | null>(null);
  const [report, setReport] = useState<{ kind: 'room'; id: string } | null>(null);
  const [mineDel, setMineDel] = useState<RoomMsg | null>(null);
  const ch = useRef<any>(null);
  const box = useRef<any>(null);
  const me = k.user?.id;
  const { say, isMod } = k;
  const load = async () => {
    const r = await vdb().from('room_messages').select('*').eq('group_id', g.id).order('created_at', { ascending: false }).limit(150);
    if (r.error) {
      setOff(/room_messages|does not exist|schema cache/i.test(r.error.message));
      return setMsgs([]);
    }
    // Night Owl keeps the last 24 hours, so every night starts fresh
    const since = owl ? Date.now() - 24 * 3600_000 : 0;
    setMsgs(((r.data ?? []) as RoomMsg[]).filter((m) => new Date(m.created_at).getTime() >= since).reverse());
  };
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    if (!alias || !me) return;
    void Promise.resolve().then(() => refreshView());
    const keep = (m: RoomMsg) => !m.hidden || m.author === me || isMod;
    const name = 'room-' + g.id;
    // one live connection per room on this phone (everyone in the room shares it for "who's here")
    for (const c of (vdb() as any).getChannels?.() ?? []) if (c.topic === 'realtime:' + name) vdb().removeChannel(c);
    const c: any = (vdb() as any).channel(name, { config: { private: true, presence: { key: me }, broadcast: { self: false } } });
    c.on('postgres_changes', { event: '*', schema: 'public', table: 'room_messages', filter: `group_id=eq.${g.id}` }, (p: any) => {
      if (p.eventType === 'INSERT') setMsgs((x) => (x && !x.some((y) => y.id === p.new.id) && keep(p.new) ? [...x, p.new] : x));
      else if (p.eventType === 'UPDATE') setMsgs((x) => x?.map((y) => (y.id === p.new.id ? { ...y, ...p.new } : y)).filter(keep) ?? x);
      else if (p.eventType === 'DELETE') setMsgs((x) => x?.filter((y) => y.id !== p.old?.id) ?? x);
    })
      .on('presence', { event: 'sync' }, () => {
        const st = c.presenceState() as Record<string, { alias?: string }[]>;
        setOnline(Object.entries(st).map(([id, metas]) => ({ id, alias: metas?.[0]?.alias ?? 'Parent' })));
      })
      .on('broadcast', { event: 'changed' }, () => refreshView()) // someone deleted a message
      .on('broadcast', { event: 'cheer' }, ({ payload }: any) => {
        if (payload?.to === me) say(`${payload.icon} ${payload.from} sent you ${payload.what}`);
      })
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') await c.track({ alias, at: Date.now() });
      });
    ch.current = c;
    // hidden or deleted messages aren't always pushed to other phones, so re-check now and then
    const again = setInterval(() => refreshView(), 45_000);
    return () => {
      clearInterval(again);
      vdb().removeChannel(c);
      ch.current = null;
    };
  }, [g.id, alias, me, isMod, say]);

  const send = async (body: string, kind: 'text' | 'cheer' = 'text') => {
    if (!alias) return;
    setBusy(true);
    const r = await vdb().from('room_messages').insert({ group_id: g.id, body, alias, kind }).select('*').single();
    setBusy(false);
    if (r.error) return k.fail(r.error);
    setMsgs((x) => (x && !x.some((y) => y.id === r.data.id) ? [...x, r.data as RoomMsg] : x));
    return true;
  };
  const cheerPerson = async (to: { id: string; alias: string }, icon: string, what: string) => {
    setCheerTo(null);
    await ch.current?.send({ type: 'broadcast', event: 'cheer', payload: { to: to.id, from: alias, icon, what } });
    k.say(`${icon} Sent quietly to ${to.alias}`);
  };
  const others = online.filter((o) => o.id !== me);
  return (
    <>
      {off ? null : <Card>
        <T bold>{owl ? `🦉 ${online.length || 1} parent${(online.length || 1) === 1 ? '' : 's'} awake now` : `🟢 ${online.length || 1} here now`}</T>
        {others.length ? (
          <>
            <T sub size={13}>Tap someone to send silent encouragement — no message needed.</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {others.map((o) => <Chip small key={o.id} label={`● ${o.alias}`} onPress={() => setCheerTo(o)} />)}
            </View>
          </>
        ) : (
          <T sub size={13}>{owl ? 'Nobody else is up right now. Leave a message — the next night owl will see it.' : 'Nobody else is here right now. Messages wait for them.'}</T>
        )}
        {owl ? (
          <Row style={{ flexWrap: 'wrap' }}>
            {CHEERS.map(([icon, label, what]) => (
              <Btn key={icon} testID={'cheer-' + label} small kind="soft" label={`${icon} ${label} to all`} disabled={busy || off} onPress={() => send(`${icon} ${alias} sent ${what} to everyone awake`, 'cheer')} />
            ))}
          </Row>
        ) : null}
      </Card>}
      {off ? (
        <Card>
          <T bold>Live chat is switching on</T>
          <T sub size={13}>The chat room opens after a server update. The rest of the forum works now.</T>
        </Card>
      ) : (
        <View style={{ height: 380, borderWidth: 1, borderColor: t.border, borderRadius: 18, backgroundColor: t.card, overflow: 'hidden' }}>
          <ScrollView ref={box} testID="room-messages" nestedScrollEnabled contentContainerStyle={{ padding: 10, gap: 8 }} onContentSizeChange={() => box.current?.scrollToEnd({ animated: false })}>
            {msgs === null ? <T sub>Loading…</T> : !msgs.length ? <T sub center>{owl ? 'Quiet so far tonight. Say hi 👋' : 'No messages yet. Say hello 👋'}</T> : msgs.map((m) => {
              if (m.kind === 'cheer') return <Text key={m.id} style={{ color: t.sub, fontSize: 12, textAlign: 'center' }}>{m.body} · {fmtWhen(m.created_at)}</Text>;
              const mine = m.author === me;
              return (
                <Pressable key={m.id} onLongPress={() => (mine ? setMineDel(m) : setReport({ kind: 'room', id: m.id }))} delayLongPress={350} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', backgroundColor: mine ? t.ink : t.bg, borderColor: t.border, borderWidth: mine ? 0 : 1, borderRadius: 16, padding: 10 }}>
                  {!mine ? <Text style={{ color: t.sub, fontSize: 11, fontWeight: '700', marginBottom: 2 }}>{m.alias}</Text> : null}
                  <Text style={{ color: mine ? t.inkText : t.text }}>{m.hidden ? '⚠️ Hidden pending review · ' : ''}{m.body}</Text>
                  <Text style={{ color: mine ? t.inkText : t.sub, fontSize: 10, marginTop: 2, opacity: 0.8 }}>{fmtWhen(m.created_at)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
      {!off ? (
        <Row>
          <View style={{ flex: 1 }}><Field testID="room-input" placeholder={owl ? 'Say hi to the night owls…' : `Send to ${g.name}…`} value={text} onChangeText={setText} maxLength={500} onSubmitEditing={async () => { if (text.trim() && (await send(text.trim()))) setText(''); }} /></View>
          <Btn testID="room-send" label="Send" disabled={!text.trim() || busy} onPress={async () => { if (await send(text.trim())) setText(''); }} />
        </Row>
      ) : null}
      <T sub size={12}>{owl ? 'Be gentle — everyone’s tired. Peer support, not medical advice. Messages clear after 24 hours. ' : 'Only approved members see this room. '}Long-press a message to report it.</T>
      <Sheet visible={!!cheerTo} title={`Encourage ${cheerTo?.alias ?? ''}`} onClose={() => setCheerTo(null)}>
        <T sub size={13}>It pops up as a small note on their phone.</T>
        {CHEERS.map(([icon, label, what]) => <Btn key={icon} kind="soft" label={`${icon} Send ${label.toLowerCase()}`} onPress={() => cheerTo && cheerPerson(cheerTo, icon, what)} />)}
      </Sheet>
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <Confirm visible={!!mineDel} title="Delete your message?" body="It's removed for everyone in the room." yes="Delete" danger onNo={() => setMineDel(null)} onYes={async () => {
        const m = mineDel!;
        setMineDel(null);
        const r = await vdb().from('room_messages').delete().eq('id', m.id);
        if (r.error) return k.fail(r.error);
        setMsgs((x) => x?.filter((y) => y.id !== m.id) ?? x);
        ch.current?.send({ type: 'broadcast', event: 'changed', payload: {} });
      }} />
    </>
  );
}

/* ---------------- groups (incl. Night Owl) ---------------- */
export function GroupScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [g, setG] = useState<Group | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  const [view, setView] = useState<'posts' | 'chat'>(nav.params?.view ?? 'posts');
  const id = nav.params?.id;
  const slug = nav.params?.slug;
  const joining = useRef(false);
  const load = async () => {
    const a = await (id ? vdb().from('groups').select('*').eq('id', id) : vdb().from('groups').select('*').eq('slug', slug)).single();
    if (!a.data) return;
    const grp = a.data as Group;
    const m = await vdb().from('group_members').select('status').eq('group_id', grp.id).eq('user_id', k.user!.id).maybeSingle();
    let st = m.data?.status ?? null;
    // Night Owl is open to every verified parent: opening it is joining it (one tap)
    if (!st && grp.slug === 'night-owl' && grp.kind === 'open' && canPost(k) && !joining.current) {
      joining.current = true;
      const j = await vdb().from('group_members').insert({ group_id: grp.id });
      if (!j.error) st = 'approved';
    }
    setG(grp);
    setStatus(st);
    if (grp.slug !== 'night-owl') {
      try {
        setPosts(await fetchPosts(grp.id));
      } catch (error) {
        setPosts(null);
        k.fail(error);
      }
    }
  };
  const top = useIsTop();
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    if (top) void Promise.resolve().then(() => refreshView());
  }, [id, slug, top]);
  useEffect(() => {
    if (!g?.id || g.slug === 'night-owl') return;
    const ch = vdb().channel('grp-' + g.id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `group_id=eq.${g.id}` }, () => refreshView()).subscribe();
    return () => {
      vdb().removeChannel(ch);
    };
  }, [g?.id, g?.slug]);
  if (!g) return <Page><Header title="Group" onBack={nav.pop} /><T sub>Loading…</T></Page>;
  const owl = g.slug === 'night-owl';
  return (
    <Page>
      <Header title={owl ? '🦉 Night Owl' : g.name} onBack={nav.pop} sub={<T sub>{owl ? 'Live chat with parents awake right now' : g.description}</T>} />
      <VillageGate>
        {status !== 'approved' ? (
          <Card>
            <T bold>{status === 'pending' ? 'Request pending' : g.kind === 'open' ? 'Join to read and post' : 'Restricted group'}</T>
            <T sub>{g.kind === 'approval' ? 'A moderator approves each request. Being a family admin doesn’t grant access.' : 'Anyone with a verified account can join.'}</T>
            {status !== 'pending' ? <Btn label={g.kind === 'open' ? 'Join' : 'Request access'} onPress={async () => {
              const r = await vdb().from('group_members').insert({ group_id: g.id });
              if (r.error) k.fail(r.error);
              load();
            }} /> : null}
          </Card>
        ) : owl ? (
          <LiveRoom g={g} owl />
        ) : (
          <>
            <Seg options={[['posts', 'Posts'], ['chat', 'Live chat']]} value={view} onChange={setView} />
            {view === 'chat' ? <LiveRoom g={g} /> : (
              <>
                <Btn label="New post in this group" onPress={() => nav.push('newPost', { groupId: g.id })} />
                {posts === null ? null : posts.length ? posts.map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text="No posts yet." />}
              </>
            )}
          </>
        )}
      </VillageGate>
    </Page>
  );
}

/* ---------------- private chat ---------------- */
export function ChatScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const [c, setC] = useState<Chat | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [report, setReport] = useState<{ kind: 'message' | 'user'; id: string } | null>(null);
  const [block, setBlock] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const id = nav.params?.id;
  const load = async () => {
    const [a, m] = await Promise.all([vdb().from('chats').select('*').eq('id', id).single(), vdb().from('messages').select('*').eq('chat_id', id).order('created_at', { ascending: false }).limit(300)]);
    setC(a.data as Chat);
    setMsgs([...((m.data ?? []) as Msg[])].reverse());
  };
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    void Promise.resolve().then(() => refreshView());
    const ch = vdb().channel('chat-' + id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `chat_id=eq.${id}` }, (p) => setMsgs((x) => (x.some((y) => y.id === (p.new as Msg).id) ? x : [...x, p.new as Msg]))).subscribe();
    return () => {
      vdb().removeChannel(ch);
    };
  }, [id]);
  if (!c) return <Page><Header title="Private chat" onBack={nav.pop} /><T sub>Loading…</T></Page>;
  const iAmA = c.a === k.user?.id;
  const otherId = iAmA ? c.b : c.a;
  const otherName = (iAmA ? c.b_reveal ?? c.b_alias : c.a_reveal ?? c.a_alias) ?? 'Parent';
  const myReveal = iAmA ? c.a_reveal : c.b_reveal;
  return (
    <Page>
      <Header title={otherName} onBack={nav.pop} sub={<T sub>Private chat · only you two · not shared with family</T>} />
      <Row>
        <Btn small label={myReveal ? 'Name shared' : 'Reveal'} kind="soft" style={{ flex: 1 }} disabled={!!myReveal} onPress={() => setReveal(true)} />
        <Btn small label="Report" kind="ghost" style={{ flex: 1 }} onPress={() => setReport({ kind: 'user', id: otherId })} />
        <Btn small label="Block" kind="ghost" style={{ flex: 1 }} onPress={() => setBlock(true)} />
      </Row>
      {!showAll && msgs.length > 0 ? (
        <Card>
          <T bold>Messages hidden</T>
          <T sub size={13}>Previews stay hidden in case someone glances at your phone.</T>
          <Btn small label="Show messages" onPress={() => setShowAll(true)} />
        </Card>
      ) : msgs.map((m) => {
        const mine = m.sender === k.user?.id;
        return (
          <Pressable key={m.id} onLongPress={() => !mine && setReport({ kind: 'message', id: m.id })} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: mine ? t.ink : t.card, borderColor: t.border, borderWidth: mine ? 0 : 1, borderRadius: 16, padding: 10 }}>
            <Text style={{ color: mine ? t.inkText : t.text }}>{m.body}</Text>
            <Text style={{ color: mine ? t.inkText : t.sub, fontSize: 10, marginTop: 2, opacity: 0.8 }}>{fmtWhen(m.created_at)}</Text>
          </Pressable>
        );
      })}
      {!msgs.length ? <Empty text="Say hello. Long-press a message to report it." /> : null}
      <Row>
        <View style={{ flex: 1 }}><Field testID="chat-input" placeholder="Write privately…" value={text} onChangeText={setText} maxLength={2000} /></View>
        <Btn testID="chat-send" label="Send" disabled={!text.trim()} onPress={async () => {
          const r = await vdb().from('messages').insert({ chat_id: c.id, body: text.trim() }).select('*').single();
          if (r.error) return k.fail(r.error);
          setShowAll(true);
          setMsgs((x) => [...x, r.data as Msg]);
          setText('');
        }} />
      </Row>
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <Confirm visible={reveal} title="Share your first name?" body={`${otherName} will see “${k.me?.name ?? ''}” instead of your alias in this chat only. This can't be undone.`} yes="Reveal my name" onNo={() => setReveal(false)} onYes={async () => {
        await vdb().from('chats').update(iAmA ? { a_reveal: k.me?.name ?? 'Parent' } : { b_reveal: k.me?.name ?? 'Parent' }).eq('id', c.id);
        setReveal(false);
        load();
      }} />
      <Confirm visible={block} title={`Block ${otherName}?`} body="They won't be able to message you or see your posts, and you won't see theirs. You can unblock in Village → Groups → Privacy." yes="Block" danger onNo={() => setBlock(false)} onYes={async () => {
        await vdb().from('blocks').insert({ blocked: otherId });
        setBlock(false);
        nav.pop();
      }} />
    </Page>
  );
}

export function BlockedScreen() {
  const nav = useNav();
  const [list, setList] = useState<{ blocked: string }[]>([]);
  const load = () => vdb().from('blocks').select('blocked').then((r) => setList((r.data ?? []) as any));
  useEffect(() => {
    load();
  }, []);
  return (
    <Page>
      <Header title="Blocked accounts" onBack={nav.pop} />
      {list.map((b, i) => <ListRow key={b.blocked} title={`Blocked account ${i + 1}`} right={<Link label="Unblock" onPress={async () => { await vdb().from('blocks').delete().eq('blocked', b.blocked); load(); }} />} />)}
      {!list.length ? <Empty text="You haven't blocked anyone." /> : null}
    </Page>
  );
}

export function SavedScreen() {
  const {market}=useLabs();
  const nav = useNav();
  const { saved, toggle } = useSavedGuides();
  const [posts, setPosts] = useState<Post[] | null>(null);
  useEffect(() => {
    vdb().from('saves').select('post_id, posts(*)').then((r) => setPosts(((r.data ?? []) as any[]).map((x) => x.posts).filter(Boolean)));
  }, []);
  return (
    <Page>
      <Header title="Saved for later" onBack={nav.pop} />
      {posts === null ? <T sub>Loading…</T> : posts.length ? posts.filter(p=>market||!listing(p.topic)).map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text="Save a post to find it here." />}
      {saved.length ? <T bold>Saved guides</T> : null}
      {GUIDES.filter((g) => saved.includes(g.title)).map((g) => <ListRow key={g.title} title={g.title} sub={`Guide · ${g.src}`} onPress={() => Linking.openURL(g.url)} right={<Pressable hitSlop={10} onPress={() => toggle(g.title)}><Text style={{ fontSize: 18 }}>🔖</Text></Pressable>} />)}
    </Page>
  );
}

/* ---------------- reading room ---------------- */
export function ReadingScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [cat, setCat] = useState<'All' | 'New parents' | 'Sleep' | 'Feeding'>('All');
  const [top, setTop] = useState<Post[]>([]);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Post[] | null>(null);
  const { saved, toggle } = useSavedGuides();
  useEffect(() => {
    vdb().from('posts').select('*').is('group_id', null).order('replies', { ascending: false }).limit(8).then((r) => setTop((r.data ?? []) as Post[]));
  }, []);
  const fail = k.fail;
  useEffect(() => {
    if (!q.trim()) return;
    let active = true;
    const t = setTimeout(async () => {
      try {
        const results = await fetchPosts(null, q);
        if (active) setFound(results);
      } catch (error) {
        if (active) fail(error);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [q, fail]);
  const inCat = (p: Post) => cat === 'All' || p.topic === cat;
  return (
    <Page>
      <Header title="Reading room" onBack={nav.pop} />
      <ListRow icon="📚" title="Parent resources" sub="Browse all guides for mums, dads and partners" onPress={() => nav.push('resources')} />
      <Field testID="reading-search" placeholder="Search posts" value={q} onChangeText={text => { setFound(null); setQ(text); }} />
      {found ? (
        <>
          <T bold>Search results</T>
          {found.length ? found.map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text="Nothing yet — ask the community below." />}
        </>
      ) : null}
      <Seg options={[['All', 'All'], ['New parents', 'New parents'], ['Sleep', 'Sleep'], ['Feeding', 'Feeding']]} value={cat} onChange={setCat} />
      <T bold>From the community</T>
      {top.filter(inCat).map((p) => <ListRow key={p.id} title={p.title || p.body.slice(0, 50)} sub={`Discussion · ${p.replies} repl${p.replies === 1 ? 'y' : 'ies'}${p.helpful ? ` · ▲ ${p.helpful}` : ''}`} onPress={() => nav.push('post', { id: p.id })} />)}
      {!top.filter(inCat).length ? <Empty text="Popular discussions appear here." /> : null}
      <T bold>Selected parent guides</T>
      {GUIDES.filter((g) => cat === 'All' || (cat === 'New parents' ? g.cat === 'First days' : cat === 'Sleep' ? g.cat === 'Sleep & crying' : g.cat === 'Feeding')).slice(0, 4).map((g) => (
        <ListRow key={g.title} title={g.title} sub={`Guide · ${g.src}`} onPress={() => Linking.openURL(g.url)} right={
          <Pressable hitSlop={10} onPress={() => toggle(g.title)}><Text style={{ fontSize: 18 }}>{saved.includes(g.title) ? '🔖' : '📑'}</Text></Pressable>
        } />
      ))}
      <Row>
        <Btn label="Saved for later" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('savedPosts')} />
        <Btn label="Ask the community" style={{ flex: 1 }} onPress={() => nav.push(canPost(k) ? 'newPost' : 'linkEmail')} />
      </Row>
      <T sub size={12}>No AI answers are posted. Peer stories are separate from reviewed guides.</T>
    </Page>
  );
}

export function GuidelinesScreen() {
  const nav = useNav();
  const rules = [
    ['Be kind', 'Everyone here is tired and doing their best. No judging feeding choices.'],
    ['Stay anonymous', 'Use your alias. Never post names, addresses, schools or identifiable photos of children.'],
    ['Not medical advice', 'Share experiences, not diagnoses. For anything urgent, contact a doctor or call emergency services.'],
    ['No selling or spam', 'Commercial links belong in Parent Pantry, never in private chats.'],
    ['Report, don’t argue', 'Use Report. Content reported by several people is hidden until a moderator reviews it.'],
  ];
  return (
    <Page>
      <Header title="Community guidelines" onBack={nav.pop} />
      {rules.map(([a, b]) => <Card key={a}><T bold>{a}</T><T sub>{b}</T></Card>)}
    </Page>
  );
}

/* ---------------- Parent Pantry (affiliate disclosure first) ---------------- */
const PRODUCTS = [
  { key: 'brush', name: 'Bottle brush set', cat: 'Feeding', check: ['Check the bottle opening width.', 'Look for a handle that is easy to grip.', 'A small detail brush helps with teats and valves.'] },
  { key: 'labels', name: 'Milk storage labels', cat: 'Milk storage', check: ['Write the date milk was expressed.', 'Pick labels that survive the freezer.'] },
  { key: 'mat', name: 'Foldable changing mat', cat: 'On the go', check: ['Wipe-clean surface.', 'Folds small enough for your bag.'] },
];
export function PantryScreen() {
  const nav = useNav();
  const [how, setHow] = useState(false);
  return (
    <Page>
      <Header title="Parent Pantry" onBack={nav.pop} />
      <Card>
        <T bold>Affiliate links</T>
        <T sub>If you buy through these links, Kobbi may earn a small commission at no extra cost to you. This helps keep core tracking free.</T>
        <Link center={false} label="How affiliate links work" onPress={() => setHow(true)} />
      </Card>
      <T bold>Everyday picks</T>
      {PRODUCTS.map((p) => <ListRow key={p.key} title={p.name} sub={`${p.cat} · Example item`} onPress={() => nav.push('product', { key: p.key })} />)}
      <Btn label="Return to Village" kind="ghost" onPress={nav.pop} />
      <Sheet visible={how} title="How affiliate links work" onClose={() => setHow(false)}>
        <T>Opening this page sends nothing to any shop. A shop only knows you came from Kobbi if you tap through and buy. Prices and availability are set by the seller. Shopping never changes your brick balance.</T>
      </Sheet>
    </Page>
  );
}
export function ProductScreen() {
  const nav = useNav();
  const p = PRODUCTS.find((x) => x.key === nav.params?.key)!;
  const [go, setGo] = useState(false);
  return (
    <Page>
      <Header title={p.name} onBack={nav.pop} sub={<T sub>{p.cat} / Affiliate link</T>} />
      <T bold>Before you choose</T>
      {p.check.map((c) => <T key={c}>• {c}</T>)}
      <Card><T bold>Affiliate disclosure</T><T sub>Kobbi may earn a commission if you buy through this link, at no extra cost to you.</T></Card>
      <Btn label="View at Example Store" onPress={() => setGo(true)} />
      <Btn label="Back to Pantry" kind="ghost" onPress={nav.pop} />
      <Sheet visible={go} title="Leaving Kobbi" onClose={() => setGo(false)}>
        <T>Shop partners aren’t confirmed yet, so this is an example only. No link is opened.</T>
        <Btn label="OK" onPress={() => setGo(false)} />
      </Sheet>
    </Page>
  );
}

/* ---------------- moderation ---------------- */
export function ModScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [reports, setReports] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const load = async () => {
    const [r, g] = await Promise.all([
      vdb().from('reports').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(100),
      vdb().from('group_members').select('*, groups(name)').eq('status', 'pending'),
    ]);
    setReports(r.data ?? []);
    setRequests(g.data ?? []);
  };
  const refreshView = React.useEffectEvent(load);
  useEffect(() => {
    if (k.isMod) void Promise.resolve().then(() => refreshView());
  }, [k.isMod]);
  if (!k.isMod) return <Page><Header title="Moderation" onBack={nav.pop} /><Empty text="Moderators only." /></Page>;
  const act = async (r: any, hide: boolean) => {
    const table = r.kind === 'post' ? 'posts' : r.kind === 'reply' ? 'replies' : r.kind === 'message' ? 'messages' : r.kind === 'room' ? 'room_messages' : null;
    if (table) await vdb().from(table).update({ hidden: hide }).eq('id', r.target);
    await vdb().from('reports').update({ status: hide ? 'actioned' : 'dismissed' }).eq('kind', r.kind).eq('target', r.target);
    load();
  };
  return (
    <Page>
      <Header title="Moderation" onBack={nav.pop} />
      <T bold>Group requests</T>
      {requests.map((r) => (
        <ListRow key={r.group_id + r.user_id} title={r.groups?.name ?? 'Group'} sub={`Request ${fmtWhen(r.created_at)}`} right={
          <Row style={{ gap: 6 }}>
            <Btn small label="Approve" onPress={async () => { await vdb().from('group_members').update({ status: 'approved' }).eq('group_id', r.group_id).eq('user_id', r.user_id); load(); }} />
            <Btn small kind="ghost" label="Decline" onPress={async () => { await vdb().from('group_members').delete().eq('group_id', r.group_id).eq('user_id', r.user_id); load(); }} />
          </Row>
        } />
      ))}
      {!requests.length ? <Empty text="No pending requests." /> : null}
      <T bold>Open reports</T>
      {reports.map((r) => (
        <Card key={r.id}>
          <T bold>{r.kind === 'room' ? 'live chat message' : r.kind} · {r.reason}</T>
          {r.note ? <T sub>{r.note}</T> : null}
          <T sub size={12}>{fmtWhen(r.created_at)}</T>
          <Row>
            {r.kind === 'post' ? <Btn small kind="soft" label="Open" onPress={() => nav.push('post', { id: r.target })} /> : null}
            <Btn small label="Hide" onPress={() => act(r, true)} />
            <Btn small kind="ghost" label="Keep / dismiss" onPress={() => act(r, false)} />
          </Row>
        </Card>
      ))}
      {!reports.length ? <Empty text="No open reports." /> : null}
    </Page>
  );
}
