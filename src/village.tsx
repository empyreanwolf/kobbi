import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { friendly, sb, useKobbi } from './store';
import { useIsTop, useNav, Page } from './nav';
import { Btn, Card, Chip, Confirm, Empty, Field, Header, Link, ListRow, Row, Seg, Sheet, T, Tile, Toggle, fmtWhen, useTheme } from './ui';
import { GalleryPanel } from './gallery';
import { sandboxClient, sandboxOn } from './villageMock';

/** Real community, or the developer sandbox on this phone. */
const vdb = () => (sandboxOn ? (sandboxClient as unknown as NonNullable<typeof sb>) : sb!);

/* ---------------- data ---------------- */
export interface Post { id: string; group_id: string | null; topic: string | null; title: string | null; body: string; author: string; alias: string; sensitive: boolean; hidden: boolean; replies: number; created_at: string }
interface Reply { id: string; post_id: string; body: string; author: string; alias: string; hidden: boolean; created_at: string }
interface Group { id: string; slug: string; name: string; description: string | null; kind: 'open' | 'approval'; sort: number }
interface Chat { id: string; a: string; b: string; a_alias: string | null; b_alias: string | null; a_reveal: string | null; b_reveal: string | null; last_at: string }
interface Msg { id: string; chat_id: string; sender: string; body: string; created_at: string; hidden: boolean }

export const TOPICS = ['Night shifts', 'Family routines', 'Feeding', 'Sleep', 'New parents', 'Wellbeing', 'Other'];
const REASONS = ['Spam or advertising', 'Harassment or hate', 'Unsafe or medical misinformation', 'Shares private information', 'Something else'];

function useProfile() {
  const k = useKobbi();
  const [alias, setAlias] = useState<string | null | undefined>(undefined);
  const load = useCallback(async () => {
    if (!vdb() || !k.user) return setAlias(null);
    const r = await vdb().from('profiles').select('alias').eq('user_id', k.user.id).maybeSingle();
    setAlias(r.data?.alias ?? null);
  }, [k.user?.id, k.devSandbox, k.devServer]);
  useEffect(() => {
    load();
  }, [load]);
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
  }, [k.user?.id]);
  const top = useIsTop();
  useEffect(() => {
    if (top) load();
  }, [load, top]);
  return { groups, mine, reload: load };
}

async function fetchPosts(groupId: string | null, q = '', topic: string | null = null) {
  const db = vdb();
  if (!db) throw new Error('The Village needs cloud sync.');
  let r = db.from('posts').select('*').order('created_at', { ascending: false }).limit(60);
  r = groupId ? r.eq('group_id', groupId) : r.is('group_id', null);
  if (topic) r = r.eq('topic', topic);
  if (q.trim()) r = r.or(`title.ilike.%${q.trim().replace(/[%,()]/g, '')}%,body.ilike.%${q.trim().replace(/[%,()]/g, '')}%`);
  const { data, error } = await r;
  if (error) throw error;
  return (data ?? []) as Post[];
}

/* ---------------- gate: verified account + alias ---------------- */
function VillageGate({ children }: { children: React.ReactNode }) {
  const k = useKobbi();
  const nav = useNav();
  const { alias, reload } = useProfile();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!vdb()) return <Empty text="The Village needs cloud sync." />;
  if (k.user?.anon && !k.devSandbox && !k.devServer)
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
        <T sub>Shown instead of your name. Don't use your real name or your baby's name.</T>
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
          <T sub size={13}>🛠 Practice Village — sample community on this phone only. Posts aren't shared. You're a moderator here.</T>
          {k.devServer ? <Link label="Switch to the real Village" onPress={() => k.setPractice(false)} /> : null}
        </Card>
      ) : k.devServer && k.user?.anon ? (
        <Card>
          <T sub size={13}>🛠 Developer account — this is the real Village, shared with other testers. You're a moderator.</T>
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
      {tab === 'gallery' ? <GalleryPanel /> : <VillageGate>{tab === 'forum' ? <Forum /> : tab === 'chats' ? <Chats /> : <Groups />}</VillageGate>}
    </Page>
  );
}

function PostRow({ p, onPress }: { p: Post; onPress: () => void }) {
  return <ListRow title={p.title || p.body.slice(0, 60)} sub={`${p.topic ?? 'General'} · ${p.alias} · ${p.replies} repl${p.replies === 1 ? 'y' : 'ies'} · ${fmtWhen(p.created_at)}${p.hidden ? ' · hidden' : ''}`} onPress={onPress} />;
}

function Forum() {
  const k = useKobbi();
  const nav = useNav();
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const { groups } = useGroups();
  const top = useIsTop();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!top) return;
    let active = true;
    setFailed(false);
    setPosts(null);
    const timer = setTimeout(async () => {
      try {
        const results = await fetchPosts(null, q, topic);
        if (active) setPosts(results);
      } catch {
        if (active) setFailed(true);
      }
    }, q ? 350 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, topic, top, refresh, k.devSandbox, k.user?.id]);
  const owl = groups.find((g) => g.slug === 'night-owl');
  return (
    <>
      <Row>
        <View style={{ flex: 1 }}><Field placeholder="Search topics" value={q} onChangeText={setQ} /></View>
        <Btn testID="new-post" label="New post" onPress={() => nav.push('newPost')} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip small label="All" on={!topic} onPress={() => setTopic(null)} />
        {TOPICS.map((x) => <Chip small key={x} label={x} on={topic === x} onPress={() => setTopic(topic === x ? null : x)} />)}
      </View>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold>General forum</T>
        <Link label={failed ? 'Try again' : 'Refresh'} onPress={() => setRefresh((n) => n + 1)} />
      </Row>
      {failed ? <Empty text="Couldn’t load discussions. Check your connection and try again." /> : posts === null ? <T sub>Loading…</T> : posts.length ? posts.map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text={q ? 'No posts match. Start the conversation!' : 'No posts yet — ask the first question.'} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
        <Tile icon="🦉" label="Night Owl" sub="Parents awake now" onPress={() => nav.push('group', owl ? { id: owl.id } : { slug: 'night-owl' })} />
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
        <T sub size={13}>Personal account only — family members don't see your groups.</T>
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
        <T>• Family admins can't see your groups, chats or posts.</T>
        <T>• Blocked people can't see your posts or message you.</T>
        <T>• Screenshots can't be prevented — share carefully.</T>
        <Btn label="Blocked accounts" kind="soft" onPress={() => { setPrivacy(false); nav.push('blocked'); }} />
      </Sheet>
    </>
  );
}

/* ---------------- report ---------------- */
function ReportSheet({ target, onClose }: { target: { kind: 'post' | 'reply' | 'message' | 'user'; id: string } | null; onClose: () => void }) {
  const k = useKobbi();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (target) {
      setReason(null);
      setNote('');
    }
  }, [target?.id]);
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
  const id = nav.params?.id;
  const top = useIsTop();
  useEffect(() => {
    if (top && p !== undefined) load();
  }, [top]);
  const load = async () => {
    const [a, b, s] = await Promise.all([
      vdb().from('posts').select('*').eq('id', id).maybeSingle(),
      vdb().from('replies').select('*').eq('post_id', id).order('created_at'),
      vdb().from('saves').select('post_id').eq('post_id', id),
    ]);
    setP((a.data as Post) ?? null);
    setReplies((b.data ?? []) as Reply[]);
    setSaved(!!s.data?.length);
    if (a.data?.group_id) {
      const g = await vdb().from('groups').select('name').eq('id', a.data.group_id).single();
      setGroup(g.data?.name ?? null);
    }
  };
  useEffect(() => {
    load();
    const ch = vdb().channel('post-' + id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'replies', filter: `post_id=eq.${id}` }, () => load()).subscribe();
    return () => {
      vdb().removeChannel(ch);
    };
  }, [id]);
  if (p === undefined) return <Page><Header title="Discussion" onBack={nav.pop} /><T sub>Loading…</T></Page>;
  if (!p) return <Page><Header title="Discussion" onBack={nav.pop} /><Empty text="This post is no longer available." /></Page>;
  const mine = p.author === k.user?.id;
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
        <Btn small label={saved ? 'Saved ✓' : 'Save'} kind="soft" style={{ flex: 1 }} onPress={async () => {
          if (saved) await vdb().from('saves').delete().eq('post_id', p.id);
          else await vdb().from('saves').insert({ post_id: p.id });
          setSaved(!saved);
        }} />
        {!mine ? <Btn small label="Message" kind="soft" style={{ flex: 1 }} onPress={() => openChatWith(k, nav, p.author, p.alias)} /> : null}
        {mine || k.isMod ? <Btn small label="Delete" kind="ghost" style={{ flex: 1 }} onPress={() => setDel(true)} /> : <Btn small label="Report" kind="ghost" style={{ flex: 1 }} onPress={() => setReport({ kind: 'post', id: p.id })} />}
      </Row>
      <T bold>Replies</T>
      {replies.map((r) => (
        <Card key={r.id} style={{ gap: 4 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T sub size={13}>{r.alias} · {fmtWhen(r.created_at)}</T>
            {r.author !== k.user?.id ? <Pressable onPress={() => setReport({ kind: 'reply', id: r.id })} hitSlop={8}><Text style={{ color: t.sub, fontSize: 12 }}>Report</Text></Pressable> : (
              <Pressable onPress={async () => { await vdb().from('replies').delete().eq('id', r.id); load(); }} hitSlop={8}><Text style={{ color: t.sub, fontSize: 12 }}>Delete</Text></Pressable>
            )}
          </Row>
          <T>{r.body}</T>
        </Card>
      ))}
      {!replies.length ? <Empty text="No replies yet." /> : null}
      <Field testID="reply" label="Your reply" placeholder="Write a reply… be kind, no medical diagnoses" value={text} onChangeText={setText} multiline />
      <Btn testID="post-reply" label="Post reply" disabled={!text.trim()} onPress={async () => {
        const alias = (await vdb().from('profiles').select('alias').eq('user_id', k.user!.id).single()).data?.alias;
        const r = await vdb().from('replies').insert({ post_id: p.id, body: text.trim(), alias });
        if (r.error) return k.fail(r.error);
        setText('');
        load();
      }} />
      <ReportSheet target={report} onClose={() => setReport(null)} />
      <Confirm visible={del} title="Delete this post?" body="Replies are deleted too." yes="Delete" danger onNo={() => setDel(false)} onYes={async () => { await vdb().from('posts').delete().eq('id', p.id); setDel(false); nav.pop(); }} />
    </Page>
  );
}

const DRAFT = 'kobbi:draft:v1';
export function NewPostScreen() {
  const k = useKobbi();
  const nav = useNav();
  const { groups, mine } = useGroups();
  const [audience, setAudience] = useState<string | null>(nav.params?.groupId ?? null);
  const [topic, setTopic] = useState(TOPICS[0]);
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
      setTopic(d.topic ?? TOPICS[0]);
    });
  }, []);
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
      {!audience ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{TOPICS.map((x) => <Chip small key={x} label={x} on={topic === x} onPress={() => setTopic(x)} />)}</View> : null}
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

/* ---------------- groups (incl. Night Owl) ---------------- */
export function GroupScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [g, setG] = useState<Group | null>(null);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [status, setStatus] = useState<string | null | undefined>(undefined);
  const [msg, setMsg] = useState('');
  const id = nav.params?.id;
  const slug = nav.params?.slug;
  const load = async () => {
    const a = await (id ? vdb().from('groups').select('*').eq('id', id) : vdb().from('groups').select('*').eq('slug', slug)).single();
    if (!a.data) return;
    const gid = (a.data as Group).id;
    const m = await vdb().from('group_members').select('status').eq('group_id', gid).eq('user_id', k.user!.id).maybeSingle();
    setG(a.data as Group);
    setStatus(m.data?.status ?? null);
    try {
      setPosts(await fetchPosts(gid));
    } catch (error) {
      setPosts(null);
      k.fail(error);
    }
  };
  const top = useIsTop();
  useEffect(() => {
    if (top) load();
  }, [id, slug, top]);
  useEffect(() => {
    if (!g) return;
    const ch = vdb().channel('grp-' + g.id + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `group_id=eq.${g.id}` }, () => load()).subscribe();
    return () => {
      vdb().removeChannel(ch);
    };
  }, [g?.id]);
  if (!g) return <Page><Header title="Group" onBack={nav.pop} /><T sub>Loading…</T></Page>;
  const owl = g.slug === 'night-owl';
  return (
    <Page>
      <Header title={g.name} onBack={nav.pop} sub={<T sub>{g.description}</T>} />
      <VillageGate>
        {status !== 'approved' ? (
          <Card>
            <T bold>{status === 'pending' ? 'Request pending' : g.kind === 'open' ? 'Join to read and post' : 'Restricted group'}</T>
            <T sub>{g.kind === 'approval' ? 'A moderator approves each request. Being a family admin doesn’t grant access.' : 'Anyone with a verified account can join.'}</T>
            {status !== 'pending' ? <Btn label={g.kind === 'open' ? 'Join' : 'Request access'} onPress={async () => { await vdb().from('group_members').insert({ group_id: g.id }); load(); }} /> : null}
          </Card>
        ) : owl ? (
          <>
            <T sub size={13}>Short messages from parents awake right now. Be gentle — everyone's tired.</T>
            <Row style={{ flexWrap: 'wrap' }}>
              {[['☕', 'Sending a cup of tea to everyone up right now'], ['💛', 'Sending a heart to the night shift'], ['🙌', 'High-five, night owls — you’ve got this']].map(([icon, text]) => (
                <Btn key={icon} small kind="soft" label={`${icon} Send`} onPress={async () => {
                  const alias = (await vdb().from('profiles').select('alias').eq('user_id', k.user!.id).single()).data?.alias;
                  const r = await vdb().from('posts').insert({ group_id: g.id, body: `${icon} ${text}`, alias });
                  if (r.error) return k.fail(r.error);
                  k.say('Sent');
                  load();
                }} />
              ))}
            </Row>
            <Row>
              <View style={{ flex: 1 }}><Field placeholder="Say hi to the night owls…" value={msg} onChangeText={setMsg} maxLength={500} /></View>
              <Btn label="Send" disabled={!msg.trim()} onPress={async () => {
                const alias = (await vdb().from('profiles').select('alias').eq('user_id', k.user!.id).single()).data?.alias;
                const r = await vdb().from('posts').insert({ group_id: g.id, body: msg.trim(), alias });
                if (r.error) return k.fail(r.error);
                setMsg('');
                load();
              }} />
            </Row>
            {(posts ?? []).map((p) => <ListRow key={p.id} title={p.body} sub={`${p.alias} · ${fmtWhen(p.created_at)}`} onPress={() => nav.push('post', { id: p.id })} />)}
          </>
        ) : (
          <>
            <Btn label="New post in this group" onPress={() => nav.push('newPost', { groupId: g.id })} />
            {posts === null ? null : posts.length ? posts.map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text="No posts yet." />}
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
    const [a, m] = await Promise.all([vdb().from('chats').select('*').eq('id', id).single(), vdb().from('messages').select('*').eq('chat_id', id).order('created_at').limit(300)]);
    setC(a.data as Chat);
    setMsgs((m.data ?? []) as Msg[]);
  };
  useEffect(() => {
    load();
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
  const nav = useNav();
  const [posts, setPosts] = useState<Post[] | null>(null);
  useEffect(() => {
    vdb().from('saves').select('post_id, posts(*)').then((r) => setPosts(((r.data ?? []) as any[]).map((x) => x.posts).filter(Boolean)));
  }, []);
  return (
    <Page>
      <Header title="Saved for later" onBack={nav.pop} />
      {posts === null ? <T sub>Loading…</T> : posts.length ? posts.map((p) => <PostRow key={p.id} p={p} onPress={() => nav.push('post', { id: p.id })} />) : <Empty text="Save a post to find it here." />}
    </Page>
  );
}

/* ---------------- reading room ---------------- */
const GUIDES = [
  { cat: 'Feeding', title: 'Breast milk storage and preparation', src: 'US CDC', url: 'https://www.cdc.gov/breastfeeding/breast-milk-preparation-and-storage/handling-breastmilk.html' },
  { cat: 'Sleep', title: 'Safe sleep for babies', src: 'NIH Safe to Sleep', url: 'https://safetosleep.nichd.nih.gov/' },
  { cat: 'New parents', title: 'Postnatal depression and mental wellness', src: 'KK Women’s and Children’s Hospital', url: 'https://www.kkh.com.sg/symptoms-treatments/postnatal-depression-mental-wellness' },
  { cat: 'New parents', title: 'Talk to someone any time — national mindline 1771', src: 'Ministry of Health, Singapore', url: 'https://www.mindline.sg' },
];
export function ReadingScreen() {
  const nav = useNav();
  const [cat, setCat] = useState<'All' | 'New parents' | 'Sleep' | 'Feeding'>('All');
  const [top, setTop] = useState<Post[]>([]);
  useEffect(() => {
    vdb().from('posts').select('*').is('group_id', null).order('replies', { ascending: false }).limit(5).then((r) => setTop((r.data ?? []) as Post[]));
  }, []);
  return (
    <Page>
      <Header title="Reading room" onBack={nav.pop} />
      <Seg options={[['All', 'All'], ['New parents', 'New parents'], ['Sleep', 'Sleep'], ['Feeding', 'Feeding']]} value={cat} onChange={setCat} />
      <T bold>From the community</T>
      {top.filter((p) => cat === 'All' || p.topic === cat || (cat === 'New parents' && p.topic === 'New parents')).map((p) => <ListRow key={p.id} title={p.title || p.body.slice(0, 50)} sub={`Discussion · ${p.replies} replies`} onPress={() => nav.push('post', { id: p.id })} />)}
      {!top.length ? <Empty text="Popular discussions appear here." /> : null}
      <T bold>From reviewed sources</T>
      {GUIDES.filter((g) => cat === 'All' || g.cat === cat).map((g) => <ListRow key={g.title} title={g.title} sub={`Guide · ${g.src}`} onPress={() => Linking.openURL(g.url)} />)}
      <Row>
        <Btn label="Saved for later" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('savedPosts')} />
        <Btn label="Ask the community" style={{ flex: 1 }} onPress={() => nav.push('newPost')} />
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
        <T>Shop partners aren't confirmed yet, so this is an example only. No link is opened.</T>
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
  useEffect(() => {
    load();
  }, []);
  if (!k.isMod) return <Page><Header title="Moderation" onBack={nav.pop} /><Empty text="Moderators only." /></Page>;
  const act = async (r: any, hide: boolean) => {
    const table = r.kind === 'post' ? 'posts' : r.kind === 'reply' ? 'replies' : r.kind === 'message' ? 'messages' : null;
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
          <T bold>{r.kind} · {r.reason}</T>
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
