import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import QRCode from 'react-native-qrcode-svg';
import { cloud, sb, useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Chip, Confirm, Empty, Field, Header, Link, ListRow, MonthGrid, Row, Seg, Sheet, T, Toggle, afterSheet, copyText, fmtDate, fmtWhen, shareText, useTheme } from './ui';
import { ART, ART_KEYS, FACIALS, HAIR_COLORS, HAIRS, OUTFIT_COLORS, OUTFITS, Person, SHOES, SKINS, defaultAvatar } from './avatar';
import { THEMES, DAY_KEYS, LABELS } from './theme';
import { avatarOf } from './records';
import { PhotoImage, savePhoto } from './photos';
import { BUILD } from './version';
import { DEV_MODE } from './config';
import { resetSandbox } from './villageMock';
import { GStatus, KIND_LABEL, allPhotos, autoBackup, backupPhoto, connectGoogle, googleDisconnect, googleStatus, phoneBackupSupported, phoneName } from './backup';
import { socialError } from './social';
import { BackupKind, AvatarCfg, Member, Shortcut, ThemeKey } from './types';

const ROLE: Record<Member['role'], string> = { owner: 'Family admin', full: 'Caregiver', view: 'View only' };
const APP_URL = 'https://kobbi-five.vercel.app';
/** Support inbox. Empty = the email app opens with no recipient filled in. */
export const SUPPORT_EMAIL = '';

export function MeScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [out, setOut] = useState(false);
  const me = k.me;
  return (
    <Page>
      <Header title="Me" />
      <ListRow testID="profile-row" title={`${me?.label ?? ''} · ${me?.name ?? ''}`} sub={k.user?.anon ? 'Guest account · add your email' : `Edit name, email and avatar${k.user?.email ? ` · ${k.user.email}` : ''}`} onPress={() => nav.push('profile')} icon="🙂" />
      <ListRow title="Family & caregivers" sub={`${k.family?.baby_name}, invitations and permissions`} onPress={() => nav.push('family')} icon="👨‍👩‍👧" />
      <ListRow title="My wellbeing" sub="Mood, routine and private rest" onPress={() => nav.push('myRest')} icon="🌿" />
      <ListRow title="Appearance" sub="Day palettes, Midnight Amber and schedule" onPress={() => nav.push('appearance')} icon="🎨" />
      <ListRow title="Feature preferences" sub="Shortcuts, tools and alerts" onPress={() => nav.push('features')} icon="🧰" />
      <ListRow testID="backup-row" title="Photo backup" sub={k.settings.backupGoogle || k.settings.backupPhone ? `On · ${[k.settings.backupPhone ? phoneName : '', k.settings.backupGoogle ? 'Google Photos' : ''].filter(Boolean).join(' + ')}` : 'Copy photos to Google Photos or Apple Photos'} onPress={() => nav.push('photoBackup')} icon="🖼️" />
      <ListRow title="Privacy & security" sub="App lock and connected devices" onPress={() => nav.push('privacy')} icon="🔒" />
      {DEV_MODE ? <ListRow testID="dev-row" title="Developer tools" sub={k.isDev ? 'On · sample data, Village access' : 'Off'} onPress={() => nav.push('dev')} icon="🛠" /> : null}
      <Row>
        <Btn label="Help & About" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('help')} />
        <Btn label="Log out" kind="ghost" style={{ flex: 1 }} onPress={() => setOut(true)} />
      </Row>
      <T sub center size={12}>Kobbi {BUILD}</T>
      <Confirm visible={out} title="Log out?" body={k.user?.anon ? 'You are a guest. If you log out without adding an email, you can’t get back into this account.' : 'Your records stay in the family. Log back in with your email any time.'} yes="Log out" danger onNo={() => setOut(false)} onYes={async () => { setOut(false); await k.signOut(); nav.reset('home'); }} />
    </Page>
  );
}

export function ProfileScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [name, setName] = useState(k.me?.name ?? '');
  const [label, setLabel] = useState(k.me?.label ?? '');
  return (
    <Page>
      <Header title="Profile" onBack={nav.pop} />
      <View style={{ alignItems: 'center' }}>{k.me ? <Person cfg={avatarOf(k.me)} name={k.me.label} size={90} /> : null}</View>
      <Btn label="Customise avatar" kind="soft" onPress={() => nav.push('avatar')} />
      <Field label="First name" value={name} onChangeText={setName} />
      <T sub size={13}>Who you are to {k.family?.baby_name}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{LABELS.map((l) => <Chip key={l} label={l} on={label === l} onPress={() => setLabel(l)} />)}</View>
      <T sub size={12}>Your label personalises greetings. It never changes your access.</T>
      <Btn label="Save" disabled={!name.trim() || !label} onPress={async () => { await k.updateMe({ name: name.trim(), label }); k.say('Profile saved'); nav.pop(); }} />
      <ListRow title="Email" sub={k.user?.anon ? 'Guest · add an email to log in elsewhere and join the Village' : k.user?.email ?? '—'} onPress={k.user?.anon && cloud ? () => nav.push('linkEmail') : undefined} />
    </Page>
  );
}

/* ---------------- avatar ---------------- */
export function AvatarScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const me = k.me!;
  const base = avatarOf(me, k.members.indexOf(me));
  const [cfg, setCfg] = useState<AvatarCfg>(base);
  const [cat, setCat] = useState<'look' | 'hair' | 'outfit' | 'shoes' | 'extras'>('look');
  const set = (p: Partial<AvatarCfg>) => setCfg({ ...cfg, ...p, style: p.style ?? (Object.keys(p).some((x) => x !== 'art') ? 'custom' : cfg.style) });
  const cycle = (d: number) => {
    if (cat === 'hair') set({ hair: HAIRS[(HAIRS.indexOf(cfg.hair) + d + HAIRS.length) % HAIRS.length] });
    else if (cat === 'outfit') set({ outfit: OUTFITS[(OUTFITS.indexOf(cfg.outfit) + d + OUTFITS.length) % OUTFITS.length] });
    else if (cat === 'shoes') set({ shoes: SHOES[(SHOES.indexOf(cfg.shoes ?? SHOES[0]) + d + SHOES.length) % SHOES.length] });
    else if (cat === 'extras') set({ facial: FACIALS[(FACIALS.indexOf(cfg.facial) + d + FACIALS.length) % FACIALS.length] });
  };
  const Swatch = ({ c, on, onPress }: { c: string; on: boolean; onPress: () => void }) => (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c, borderWidth: 3, borderColor: on ? t.ink : t.border }} />
  );
  return (
    <Page>
      <Header title="Customise avatar" onBack={nav.pop} />
      <View style={{ alignItems: 'center', paddingVertical: 8 }}><Person cfg={cfg} name={cfg.style === 'custom' ? '' : me.label} size={110} /></View>
      <Seg options={[['look', 'Look'], ['hair', 'Hair'], ['outfit', 'Outfit'], ['shoes', 'Shoes'], ['extras', 'Extras']]} value={cat} onChange={setCat} />
      {cat === 'look' ? (
        <>
          <T sub size={13}>Illustrated characters or build your own. Your look never decides permissions.</T>
          <Row style={{ flexWrap: 'wrap' }}>
            {ART_KEYS.map((a) => <Chip key={a} label={`🎨 ${ART[a].label}`} on={cfg.style !== 'custom' && (cfg.art ?? null) === a} onPress={() => setCfg({ ...cfg, style: 'art', art: a })} />)}
            <Chip label="✏️ Build my own" on={cfg.style === 'custom'} onPress={() => setCfg({ ...cfg, style: 'custom' })} />
          </Row>
          <T sub size={13}>Skin</T>
          <Row style={{ flexWrap: 'wrap' }}>{SKINS.map((c) => <Swatch key={c} c={c} on={cfg.skin === c} onPress={() => set({ skin: c })} />)}</Row>
        </>
      ) : cat === 'hair' ? (
        <>
          <Row style={{ flexWrap: 'wrap' }}>{HAIRS.map((h, i) => <Chip key={h} label={`Style ${i + 1}`} on={cfg.hair === h} onPress={() => set({ hair: h })} />)}</Row>
          <Row style={{ flexWrap: 'wrap' }}>{HAIR_COLORS.map((c) => <Swatch key={c} c={c} on={cfg.hairColor === c} onPress={() => set({ hairColor: c })} />)}</Row>
        </>
      ) : cat === 'outfit' ? (
        <>
          <Row style={{ flexWrap: 'wrap' }}>{OUTFITS.map((o, i) => <Chip key={o} label={`Style ${i + 1}`} on={cfg.outfit === o} onPress={() => set({ outfit: o })} />)}</Row>
          <Row style={{ flexWrap: 'wrap' }}>{OUTFIT_COLORS.map((c) => <Swatch key={c} c={c} on={cfg.outfitColor === c} onPress={() => set({ outfitColor: c })} />)}</Row>
        </>
      ) : cat === 'shoes' ? (
        <Row style={{ flexWrap: 'wrap' }}>{SHOES.map((c) => <Swatch key={c} c={c} on={(cfg.shoes ?? SHOES[0]) === c} onPress={() => set({ shoes: c })} />)}</Row>
      ) : (
        <>
          <Row style={{ flexWrap: 'wrap' }}>{FACIALS.map((f, i) => <Chip key={f} label={f === 'none' ? 'None' : `Style ${i}`} on={cfg.facial === f} onPress={() => set({ facial: f })} />)}</Row>
          <Toggle title="Glasses" value={cfg.glasses} onChange={(v) => set({ glasses: v })} />
        </>
      )}
      {cat !== 'look' ? (
        <Row>
          <Btn small label="Previous" kind="ghost" style={{ flex: 1 }} onPress={() => cycle(-1)} />
          <Btn small label="Next" kind="ghost" style={{ flex: 1 }} onPress={() => cycle(1)} />
          <Btn small label="Reset" kind="ghost" style={{ flex: 1 }} onPress={() => setCfg({ ...defaultAvatar(k.members.indexOf(me)), style: 'custom' })} />
        </Row>
      ) : null}
      <T sub size={12}>{cfg.style === 'custom' ? 'Custom characters show in the nursery.' : 'Illustrated characters show in the nursery. Switch to “Build my own” to use hair, outfit and shoes.'}</T>
      <Row>
        <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={nav.pop} />
        <Btn testID="save-look" label="Save look" style={{ flex: 1 }} onPress={async () => { await k.updateMe({ avatar: cfg }); k.say('Look saved'); nav.pop(); }} />
      </Row>
    </Page>
  );
}

/* ---------------- family & caregivers ---------------- */
export function FamilyScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [sel, setSel] = useState<Member | null>(null);
  const [baby, setBaby] = useState(false);
  const pending = k.members.filter((m) => m.status === 'pending');
  const active = k.members.filter((m) => m.status !== 'pending' && m.status !== 'declined');
  const sub = (m: Member) => [ROLE[m.role], m.id === k.meId ? 'You' : null, m.expires_at ? `until ${fmtWhen(m.expires_at)}` : null, m.on_duty ? 'On duty' : null].filter(Boolean).join(' · ');
  return (
    <Page>
      <Header title="Family & caregivers" onBack={nav.pop} />
      <ListRow title="Baby profile" sub={`${k.family?.baby_name} · ${k.isAdmin ? 'Edit' : 'View'}`} onPress={() => setBaby(true)} />
      {k.isAdmin && pending.length ? (
        <>
          <T bold>Requests to join</T>
          {pending.map((m) => (
            <Card key={m.id}>
              <T bold>{m.label} · {m.name}</T>
              <T sub size={13}>Asked for {ROLE[m.role].toLowerCase()} access{m.camera ? ' with camera' : ''}. Approve only people you expected — an email or name doesn’t prove who someone is.</T>
              <Row>
                <Btn small label="Decline" kind="ghost" style={{ flex: 1 }} onPress={() => k.removeMember(m.id)} />
                <Btn testID={`approve-${m.label}`} small label="Approve" style={{ flex: 1 }} onPress={async () => { if (await k.setMember(m.id, { status: 'active' })) k.say(`${m.label} can now see ${k.family?.baby_name}`); }} />
              </Row>
            </Card>
          ))}
        </>
      ) : null}
      <T bold>Members</T>
      {active.map((m) => <ListRow key={m.id} title={m.label} sub={sub(m)} onPress={k.isAdmin && m.id !== k.meId ? () => setSel(m) : undefined} />)}
      {k.isAdmin ? <Btn testID="invite-someone" label="Invite someone" onPress={() => nav.push('invite')} /> : <T sub size={13}>Only a family admin can invite or change access.</T>}
      <MemberSheet m={sel} onClose={() => setSel(null)} />
      <BabySheet visible={baby} onClose={() => setBaby(false)} />
    </Page>
  );
}

function MemberSheet({ m, onClose }: { m: Member | null; onClose: () => void }) {
  const k = useKobbi();
  const [rm, setRm] = useState(false);
  if (!m) return null;
  const cur = k.members.find((x) => x.id === m.id) ?? m;
  return (
    <Sheet visible={!!m} title={`${cur.label} · ${cur.name}`} onClose={onClose}>
      <T bold>Access</T>
      <Seg options={[['owner', 'Admin'], ['full', 'Caregiver'], ['view', 'View only']]} value={cur.role} onChange={(r) => k.setMember(cur.id, { role: r })} />
      <Toggle title="Camera access" sub="See the baby monitor live view" value={cur.role === 'owner' || !!cur.camera} disabled={cur.role === 'owner'} onChange={(v) => k.setMember(cur.id, { camera: v })} />
      <ListRow title="Temporary access" sub={cur.expires_at ? `Ends ${fmtWhen(cur.expires_at)}` : 'No end date'} right={
        <Row style={{ gap: 4 }}>
          <Chip small label="24 h" onPress={() => k.setMember(cur.id, { expires_at: new Date(Date.now() + 86400000).toISOString() })} />
          <Chip small label="None" onPress={() => k.setMember(cur.id, { expires_at: null })} />
        </Row>
      } />
      <Btn label="Remove from family" kind="danger" onPress={() => setRm(true)} />
      <Confirm visible={rm} title={`Remove ${cur.label}?`} body={`${cur.label} loses access to ${k.family?.baby_name}'s records straight away. Records they logged stay.${cur.on_duty ? ' They are on duty — take over first.' : ''}`} yes="Remove" danger onNo={() => setRm(false)} onYes={async () => { setRm(false); if (await k.removeMember(cur.id)) onClose(); }} />
    </Sheet>
  );
}

function BabySheet(props: { visible: boolean; onClose: () => void }) {
  return props.visible ? <BabySheetForm {...props} /> : null;
}

function BabySheetForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useKobbi();
  const f = k.family!;
  const [name, setName] = useState(f.baby_name);
  const [birth, setBirth] = useState(new Date(f.baby_birth + 'T00:00:00'));
  const [month, setMonth] = useState(birth);
  const [cal, setCal] = useState(false);
  const iso = `${birth.getFullYear()}-${String(birth.getMonth() + 1).padStart(2, '0')}-${String(birth.getDate()).padStart(2, '0')}`;
  return (
    <Sheet visible={visible} title="Baby profile" onClose={onClose}>
      {f.baby_photo ? <PhotoImage photo={f.baby_photo} style={{ width: 96, height: 96, borderRadius: 48, alignSelf: 'center' }} /> : null}
      <Field label="Name or nickname" value={name} onChangeText={setName} editable={k.isAdmin} />
      <ListRow title="Date of birth" sub={fmtDate(birth)} onPress={k.isAdmin ? () => setCal(!cal) : undefined} />
      {cal ? <MonthGrid month={month} onMonth={setMonth} selected={birth} onSelect={(d) => { setBirth(d); setCal(false); }} /> : null}
      {k.isAdmin ? (
        <>
          <T sub size={13}>Sex at birth (for WHO charts)</T>
          <Row>
            <Chip label="Boy" on={f.baby_sex === 'male'} onPress={() => k.updateFamily({ baby_sex: 'male' })} />
            <Chip label="Girl" on={f.baby_sex === 'female'} onPress={() => k.updateFamily({ baby_sex: 'female' })} />
          </Row>
          <Btn kind="soft" label="Change photo" onPress={async () => {
            const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
            if (r.canceled) return;
            const p = await savePhoto(r.assets[0].uri, f.id);
            await k.updateFamily({ baby_photo: p });
            autoBackup(k, p, 'baby', `${f.baby_name}-profile.jpg`, r.assets[0].uri);
          }} />
          <Btn label="Save" disabled={!name.trim()} onPress={async () => { await k.updateFamily({ baby_name: name.trim(), baby_birth: iso }); onClose(); }} />
        </>
      ) : <T sub size={12}>Only an admin can edit the baby profile.</T>}
      {f.birth_weight || f.birth_length ? <T sub size={13}>Birth: {[f.birth_weight && `${f.birth_weight} kg`, f.birth_length && `${f.birth_length} cm`].filter(Boolean).join(' · ')}</T> : null}
    </Sheet>
  );
}

export function InviteScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [how, setHow] = useState<'qr' | 'link' | 'code'>('qr');
  const [label, setLabel] = useState('Grandma');
  const [invitee, setInvitee] = useState('');
  const [role, setRole] = useState<'full' | 'view'>('full');
  const [camera, setCamera] = useState(false);
  const [hours, setHours] = useState(24);
  const [inv, setInv] = useState<{ id: string; code: string; expires_at: string } | null>(null);
  const [list, setList] = useState<any[]>([]);
  const reload = () => k.listInvites().then(setList);
  const initialLoad = React.useEffectEvent(reload);
  useEffect(() => { if (k.isAdmin && cloud) void initialLoad(); }, [k.isAdmin]);
  if (!k.isAdmin) return <Page><Header title="Invite a caregiver" onBack={nav.pop} /><T>Only a family admin can invite people.</T></Page>;
  const link = inv ? `${APP_URL}/?join=${inv.code}` : '';
  const live = list.filter((i) => !i.revoked && !i.used_by && new Date(i.expires_at) > new Date());
  return (
    <Page>
      <Header title="Invite a caregiver" onBack={nav.pop} />
      {!inv ? (
        <>
          <T bold>Invitee</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{LABELS.map((l) => <Chip key={l} label={l} on={label === l} onPress={() => setLabel(l)} />)}</View>
          <Field placeholder="Name or email hint (optional)" value={invitee} onChangeText={setInvitee} />
          <T bold>Access</T>
          <Seg options={[['full', 'Caregiver · can log'], ['view', 'View only']]} value={role} onChange={setRole} />
          <Toggle title="Camera access" sub="Baby monitor live view" value={camera} onChange={setCamera} />
          <T bold>Expires</T>
          <Row>{[[1, '1 hour'], [24, '24 hours'], [168, '7 days']].map(([h, l]) => <Chip key={h} label={l as string} on={hours === h} onPress={() => setHours(h as number)} />)}</Row>
          <T sub size={12}>Start with the least access needed. The person must sign in and you approve their request before they see anything.</T>
          <Btn testID="review-invite" label="Review invitation" onPress={async () => { const r = await k.createInvite({ label, invitee, role, camera, hours }); if (r) { setInv(r); reload(); } }} />
        </>
      ) : (
        <>
          <Seg options={[['qr', 'QR code'], ['link', 'Link'], ['code', 'Code']]} value={how} onChange={setHow} />
          <Card style={{ alignItems: 'center' }}>
            {how === 'qr' ? <View style={{ backgroundColor: '#fff', padding: 12, borderRadius: 12 }}><QRCode value={link} size={190} /></View> : how === 'link' ? <T center>{link}</T> : <Text testID="invite-code" style={{ fontSize: 36, fontWeight: '800', letterSpacing: 4 }}>{inv.code}</Text>}
            <T sub size={12} center>Single-use · {label} · {role === 'view' ? 'View only' : 'Caregiver'}{camera ? ' · Camera' : ' · No camera'} · Expires {fmtWhen(inv.expires_at)}</T>
          </Card>
          <Row>
            <Btn label="Copy" kind="soft" style={{ flex: 1 }} onPress={() => copyText(how === 'code' ? inv.code : link, k.say)} />
            <Btn label="Share privately" style={{ flex: 1 }} onPress={() => shareText(`Join ${k.family?.baby_name}'s family on Kobbi: ${link} (code ${inv.code}). I'll approve your request.`, k.say)} />
          </Row>
          <Btn label="Cancel invitation" kind="ghost" onPress={async () => { await k.revokeInvite(inv.id); setInv(null); reload(); }} />
          <Btn label="Done" onPress={nav.pop} />
        </>
      )}
      {live.length && !inv ? <T bold>Open invitations</T> : null}
      {!inv ? live.map((i) => <ListRow key={i.id} title={`${i.label ?? 'Invite'} · ${i.code}`} sub={`${i.role === 'view' ? 'View only' : 'Caregiver'} · expires ${fmtWhen(i.expires_at)}`} right={<Link label="Cancel" onPress={async () => { await k.revokeInvite(i.id); reload(); }} />} />) : null}
    </Page>
  );
}

/* ---------------- devices & privacy ---------------- */
export function DevicesScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [conf, setConf] = useState(false);
  const log = [...k.handovers.map((h) => ({ at: h.created_at, what: `Handover ${h.status}` })), ...k.events.filter((e) => e.type === 'duty').map((e) => ({ at: e.started_at, what: `${k.members.find((m) => m.id === e.member_id)?.label ?? 'Someone'} went on duty` }))].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15);
  return (
    <Page>
      <Header title="Devices & access" onBack={nav.pop} />
      <ListRow title="This phone" sub={`Current session · ${Platform.OS}`} />
      <Btn label="Sign out other devices" kind="soft" onPress={() => setConf(true)} />
      <T bold>Family access log</T>
      {log.map((l, i) => <ListRow key={i} title={l.what} sub={fmtWhen(l.at)} />)}
      {!log.length ? <Empty text="No access changes yet." /> : null}
      <Btn label="Review permissions" kind="ghost" onPress={() => nav.push('family')} />
      <Confirm visible={conf} title="Sign out your other devices?" body="Any other phone or browser logged in to your account is signed out. This phone stays signed in." yes="Sign out others" onNo={() => setConf(false)} onYes={async () => { setConf(false); await sb?.auth.signOut({ scope: 'others' }); k.say('Other devices signed out'); }} />
    </Page>
  );
}

export function PrivacyScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [del, setDel] = useState<0 | 1 | 2>(0);
  const [typed, setTyped] = useState('');
  const exportData = async () => {
    const mine = k.events.filter((e) => e.member_id === k.meId);
    const personal = sb ? (await sb.from('personal').select('kind,day,data,created_at')).data : [];
    const json = JSON.stringify({ exported: new Date().toISOString(), account: k.user?.email, my_records: mine, my_private_data: personal }, null, 1);
    const name = `kobbi-export-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      if (Platform.OS === 'web') {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = name;
        a.click();
        return k.say('Export downloaded');
      }
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create();
      f.write(json);
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: 'Save your Kobbi data' });
    } catch (e) {
      k.fail(e);
    }
  };
  return (
    <Page>
      <Header title="Privacy & security" onBack={nav.pop} />
      <Toggle title="App lock" sub="Require Face ID / fingerprint for private areas (journal)" value={k.settings.lockPrivate} onChange={(v) => k.setSettings({ lockPrivate: v })} />
      <ListRow title="Private spaces" sub="Mood, journal, routine and my supplements are only visible to you" onPress={() => nav.push('myRest')} />
      <ListRow title="Membership and blocked accounts" onPress={() => nav.push('blocked')} />
      <ListRow title="Connected devices" sub="Manage sessions and camera access" onPress={() => nav.push('devices')} />
      <ListRow title="Photo permissions" sub="Photos are stored privately for your family · open phone settings" onPress={() => Linking.openSettings?.()} />
      <ListRow title="Export my data" sub="Your records and private entries" onPress={exportData} />
      <Row>
        <Btn label="Privacy policy" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(`${APP_URL}/privacy.html`)} />
        <Btn label="Help" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('help')} />
      </Row>
      {cloud ? <Btn label="Delete account" kind="danger" onPress={() => setDel(1)} /> : null}
      <Sheet visible={del === 1} title="Before you delete" onClose={() => setDel(0)}>
        <T>• Your account, private entries and community posts are deleted.</T>
        <T>• Care records you logged stay with the family so their history is complete.</T>
        <T>• If you’re the only member, the whole family space is deleted.</T>
        <T>• {k.isAdmin && k.members.filter((m) => m.role === 'owner').length < 2 && k.members.length > 1 ? 'You are the only admin — make someone else an admin first.' : 'Files you exported earlier can’t be recalled.'}</T>
        <Btn label="Continue" kind="danger" disabled={k.isAdmin && k.members.filter((m) => m.role === 'owner').length < 2 && k.members.length > 1} onPress={() => { setDel(0); afterSheet(() => setDel(2)); }} />
      </Sheet>
      <Sheet visible={del === 2} title="Type DELETE to confirm" onClose={() => setDel(0)}>
        <Field value={typed} onChangeText={setTyped} autoCapitalize="characters" />
        <Btn label="Delete my account" kind="danger" disabled={typed !== 'DELETE'} onPress={async () => { setDel(0); if (await k.deleteAccount()) nav.reset('home'); }} />
      </Sheet>
    </Page>
  );
}

/* ---------------- appearance & features ---------------- */
export function AppearanceScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const s = k.settings;
  const [tab, setTab] = useState<'day' | 'night' | 'schedule'>('day');
  return (
    <Page>
      <Header title="Appearance" onBack={nav.pop} />
      <Seg options={[['day', 'Day'], ['night', 'Night'], ['schedule', 'Schedule']]} value={tab} onChange={setTab} />
      {tab === 'day' ? (
        <>
          <T bold>Choose your day theme</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {DAY_KEYS.map((key: ThemeKey) => {
              const th = THEMES[key];
              return (
                <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: s.theme === key }} onPress={() => k.setSettings({ theme: key })} style={{ width: '48%', borderRadius: 18, borderWidth: 2, borderColor: s.theme === key ? t.ink : t.border, overflow: 'hidden' }}>
                  <View style={{ height: 50, backgroundColor: th.bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    {[th.accent, th.card, th.text].map((c) => <View key={c} style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c }} />)}
                  </View>
                  <Text style={{ padding: 8, color: t.text, fontWeight: '600', textAlign: 'center' }}>{th.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : tab === 'night' ? (
        <Card>
          <T bold>Night · Midnight Amber</T>
          <T sub>One shared night palette across day themes — dim, warm, no blue light to protect sleepy eyes.</T>
          <Seg options={[['auto', 'Automatic'], ['night', 'Always night'], ['day', 'Always day']]} value={s.night} onChange={(v) => k.setSettings({ night: v })} />
        </Card>
      ) : (
        <Card>
          <T bold>Night starts at</T>
          <Row style={{ flexWrap: 'wrap' }}>{[19, 20, 21, 22, 23].map((h) => <Chip key={h} label={`${h > 12 ? h - 12 : h} pm`} on={s.nightFrom === h} onPress={() => k.setSettings({ nightFrom: h, night: 'auto' })} />)}</Row>
          <T bold>Day starts at</T>
          <Row style={{ flexWrap: 'wrap' }}>{[5, 6, 7, 8].map((h) => <Chip key={h} label={`${h} am`} on={s.nightTo === h} onPress={() => k.setSettings({ nightTo: h, night: 'auto' })} />)}</Row>
          <T sub size={12}>The moon on Home switches straight away; returning to automatic follows this schedule.</T>
        </Card>
      )}
      <Toggle title="Purple welcome design" sub="Welcome and sign-in screens. Off uses Kobbi’s cream colours and family characters. For purple inside the app, pick Soft Lavender above." value={s.entryLook !== 'kobbi'} onChange={(v) => k.setSettings({ entryLook: v ? 'purple' : 'kobbi' })} />
      <Toggle title="Higher contrast" value={s.contrast} onChange={(v) => k.setSettings({ contrast: v })} />
      <Toggle title="Reduce motion" value={s.reduceMotion} onChange={(v) => k.setSettings({ reduceMotion: v })} />
      <Toggle title="Larger text" value={s.largeText} onChange={(v) => k.setSettings({ largeText: v })} />
      <Btn label="Save appearance" onPress={() => { k.say('Appearance saved for your account'); nav.pop(); }} />
      <T sub size={12} center>Applies to your account only. Care records and other caregivers’ settings don’t change.</T>
    </Page>
  );
}

const SC: [Shortcut, string][] = [['feed', 'Feed'], ['diaper', 'Diaper'], ['pump', 'Pump'], ['nursing', 'Nursing'], ['sleep', 'Sleep'], ['temp', 'Temperature'], ['drops', 'Drops'], ['solids', 'Solids'], ['note', 'Notes']];
export function FeaturesScreen() {
  const k = useKobbi();
  const nav = useNav();
  const s = k.settings;
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <Page>
      <Header title="Feature preferences" onBack={nav.pop} sub={<T sub>Changes apply to my account only</T>} />
      <Toggle title="Pump shortcut" sub="Show in More" value={s.pumpInMore} onChange={(v) => k.setSettings({ pumpInMore: v })} />
      <Toggle title="Milk storage" sub="Private and optional" value={s.stashOn} onChange={(v) => k.setSettings({ stashOn: v })} />
      <Toggle title="Baby monitor" sub="Device access required" value={s.monitorOn} onChange={(v) => k.setSettings({ monitorOn: v })} />
      <Toggle title="Daily quests" value={s.questsOn} onChange={(v) => k.setSettings({ questsOn: v })} />
      <Toggle title="Solid food" sub="Show Solids in More" value={s.solidsOn} onChange={(v) => k.setSettings({ solidsOn: v })} />
      <Toggle title="Show reminders" sub="Feed, nap, pump and diaper alerts on this phone" value={s.remindersOn} onChange={(v) => k.setSettings({ remindersOn: v })} />
      <Toggle title="Wake-to-feed override" sub="Newborn feed reminders still ring during naps" value={s.wakeToFeed} onChange={(v) => k.setSettings({ wakeToFeed: v })} />
      <T bold>Home shortcuts</T>
      <Row>{s.shortcuts.map((x, i) => <Chip key={x + i} label={`${i + 1} ${SC.find((y) => y[0] === x)?.[1] ?? x}`} on={slot === i} onPress={() => setSlot(slot === i ? null : i)} />)}</Row>
      {slot !== null ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{SC.filter(([x]) => !s.shortcuts.includes(x)).map(([x, l]) => <Chip small key={x} label={l} onPress={() => { const n = [...s.shortcuts]; n[slot] = x; k.setSettings({ shortcuts: n }); setSlot(null); }} />)}</View> : null}
      <Link label="Reset to Feed, Diaper, Pump" onPress={() => k.setSettings({ shortcuts: ['feed', 'diaper', 'pump'] })} />
      <Field label="Local emergency number" keyboardType="phone-pad" value={s.emergency} onChangeText={(x) => k.setSettings({ emergency: x.replace(/[^\d+]/g, '').slice(0, 6) })} />
      <Row>
        <Btn label="Notifications" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('notifications')} />
        <Btn label="Save preferences" style={{ flex: 1 }} onPress={() => { k.say('Preferences saved'); nav.pop(); }} />
      </Row>
      <T sub size={12}>Hiding a tool never deletes records or changes anyone else’s access.</T>
    </Page>
  );
}

const FAQ = [
  ['How do I add my partner?', 'Me → Family & caregivers → Invite someone. They sign in, enter the code or scan the QR, and you approve their request.'],
  ['Who gets the reminders?', 'The person on duty. Hand over from the duty badge on Home — the other person accepts on their phone.'],
  ['Does it work offline?', 'Yes. Records are saved on your phone and sync when you’re back online.'],
  ['Who can see my mood and journal?', 'Only you. Not your partner, not the family admin.'],
  ['Is Kobbi medical advice?', 'No. Kobbi helps you keep records and prepare for appointments. Always ask your doctor.'],
];
export function HelpScreen() {
  const nav = useNav();
  const [faq, setFaq] = useState(false);
  const [contact, setContact] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <Page>
      <Header title="Help & About" onBack={nav.pop} />
      <Card><T bold>About Kobbi</T><T sub>Mobile app · {BUILD}</T></Card>
      <ListRow title="Getting started" sub="Invitations and care records" onPress={() => setFaq(true)} />
      <ListRow title="Frequently asked questions" sub="Timers, sync and privacy" onPress={() => setFaq(true)} />
      <ListRow title="Contact support" sub="Describe an issue" onPress={() => setContact(true)} />
      <Row>
        <Btn label="Terms of Use" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(`${APP_URL}/terms.html`)} />
        <Btn label="Privacy Policy" kind="ghost" style={{ flex: 1 }} onPress={() => Linking.openURL(`${APP_URL}/privacy.html`)} />
      </Row>
      <Btn label="Return to Me" onPress={nav.pop} />
      <Sheet visible={faq} title="Questions" onClose={() => setFaq(false)}>
        {FAQ.map(([q, a]) => <Card key={q}><T bold>{q}</T><T sub>{a}</T></Card>)}
      </Sheet>
      <Sheet visible={contact} title="Contact support" onClose={() => setContact(false)}>
        <Field multiline placeholder="What happened? Don't include baby records — we never attach them." value={msg} onChangeText={setMsg} />
        <Btn label="Review and send by email" disabled={!msg.trim()} onPress={() => { Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Kobbi ${BUILD} support`)}&body=${encodeURIComponent(msg)}`); setContact(false); }} />
        <T sub size={12}>Opens your email app so you can check the message before it’s sent.</T>
      </Sheet>
    </Page>
  );
}

/* ---------------- developer tools (DEV_MODE builds only) ---------------- */
export function DevScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [busy, setBusy] = useState(false);
  const [restart, setRestart] = useState(false);
  const allOn = { stashOn: true, monitorOn: true, questsOn: true, solidsOn: true, remindersOn: true, pumpInMore: true };
  if (!DEV_MODE) return <Page><Header title="Developer tools" onBack={nav.pop} /><Empty text="Developer tools are off in this build." /></Page>;
  return (
    <Page>
      <Header title="Developer tools" onBack={nav.pop} />
      <Card>
        <T bold>Status</T>
        <T sub size={13}>{`Build ${BUILD}\nAccount: ${k.user?.anon ? 'guest (no login)' : k.user?.email ?? '—'}\nRole: ${k.me ? ROLE[k.me.role] : '—'}\nVillage: ${k.devSandbox ? 'practice, this phone only (moderator)' : k.devServer ? 'real, shared with testers (moderator)' : k.user?.anon ? 'locked (turn developer mode on)' : 'real community'}`}</T>
      </Card>
      <Toggle title="Developer mode on this phone" sub="No-login accounts can use the Village and moderator tools." value={k.isDev} onChange={(v) => k.setDev(v)} />
      {k.isDev && k.user?.anon ? <Toggle title="Practice Village (this phone only)" sub="Sample parents and posts that nobody else sees. Off = the real Village shared between test phones." value={k.devPractice || !k.devServer} disabled={!k.devServer} onChange={(v) => k.setPractice(v)} /> : null}
      <Btn testID="dev-sample" label={busy ? 'Adding…' : 'Add 3 days of sample records'} kind="soft" disabled={busy} onPress={async () => {
        setBusy(true);
        const ok = await k.addSampleData();
        setBusy(false);
        if (ok) k.say('Sample records added');
      }} />
      <Btn label="Turn on every feature" kind="soft" onPress={() => { k.setSettings(allOn); k.say('All features on'); }} />
      {k.devSandbox ? <Btn label="Reset practice Village" kind="soft" onPress={async () => { await resetSandbox(); k.say('Practice Village reset'); }} /> : null}
      <Btn label="Open moderator tools" kind="soft" disabled={!k.isMod} onPress={() => nav.push('mod')} />
      <Btn label="Start over as a new developer" kind="danger" onPress={() => setRestart(true)} />
      <T sub size={12}>Before a public release: set DEV_MODE to false in src/config.ts, and turn off dev_mode in the database (see README).</T>
      <Confirm visible={restart} title="Start over?" body="Signs out of this test account. Guest test data can't be opened again after this." yes="Sign out" danger onNo={() => setRestart(false)} onYes={async () => { setRestart(false); await k.signOut(); }} />
    </Page>
  );
}

/* ---------------- photo backup ---------------- */
export function PhotoBackupScreen() {
  const k = useKobbi();
  const nav = useNav();
  const s = k.settings;
  const [g, setG] = useState<GStatus | null>(null);
  const [gErr, setGErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [off, setOff] = useState(false);
  const load = async () => {
    if (!sb) return;
    try {
      setG(await googleStatus());
      setGErr(null);
    } catch (e: any) {
      setGErr(String(e?.message ?? e));
    }
  };
  const loadStatus = React.useEffectEvent(load);
  useEffect(() => { void Promise.resolve().then(() => loadStatus()); }, []);
  const kinds = s.backupKinds ?? [];
  const toggleKind = (kind: BackupKind, on: boolean) => k.setSettings({ backupKinds: on ? [...kinds.filter((x) => x !== kind), kind] : kinds.filter((x) => x !== kind) });
  const connect = async () => {
    setBusy('google');
    try {
      const r = await connectGoogle();
      if (r === 'done') {
        k.setSettings({ backupGoogle: true });
        k.say('Google Photos connected · new photos go to the "Kobbi" album');
        await load();
      }
    } catch (e: any) {
      k.say(/Google Photos|Google keys|Couldn't reach/.test(String(e?.message)) ? e.message : socialError(e, 'google'));
    } finally {
      setBusy(null);
    }
  };
  const all = allPhotos(k.family, k.events).filter((p) => kinds.includes(p.kind));
  const runAll = async () => {
    setBusy('all');
    let ok = 0;
    let fail = '';
    for (let i = 0; i < all.length; i++) {
      setProgress(`Copying ${i + 1} of ${all.length}…`);
      const p = await backupPhoto(s, all[i].ref, all[i].kind, all[i].name);
      if (p.length) fail = fail || p[0];
      else ok++;
    }
    setProgress(null);
    setBusy(null);
    k.say(fail ? `Copied ${ok} of ${all.length}. ${fail}` : `Copied ${ok} photo${ok === 1 ? '' : 's'}`);
    load();
  };
  const googleReady = !!g?.connected && !!g?.configured;
  return (
    <Page>
      <Header title="Photo backup" onBack={nav.pop} />
      <Card>
        <T bold>Extra copies, just for you</T>
        <T sub size={13}>Your family still shares photos privately in Kobbi. Backup adds a copy to your own photo library, in an album called “Kobbi”. Only your account’s settings change.</T>
      </Card>

      <T bold>{Platform.OS === 'ios' ? 'Apple Photos (this iPhone)' : Platform.OS === 'android' ? 'This phone’s gallery' : 'Phone Photos'}</T>
      {phoneBackupSupported ? (
        <Toggle title={`Save copies to ${phoneName}`} sub={Platform.OS === 'ios' ? 'Syncs to iCloud Photos if it’s on for this iPhone.' : 'Google Photos on this phone can back the gallery up.'} value={s.backupPhone} onChange={(v) => k.setSettings({ backupPhone: v })} />
      ) : (
        <T sub size={13}>Available in the Kobbi phone app. On the web, use Google Photos below.</T>
      )}

      <T bold>Google Photos</T>
      <Card>
        {gErr ? <T sub size={13}>{gErr}</T> : g === null ? <T sub>Checking…</T> : !g.configured ? (
          <T sub size={13}>Google Photos backup isn’t switched on for Kobbi yet. It starts working once Google Photos is set up for Kobbi.</T>
        ) : g.connected ? (
          <T sub size={13}>{`Connected${g.uploads ? ` · ${g.uploads} photo${g.uploads === 1 ? '' : 's'} copied` : ''}${g.last_upload ? ` · last ${fmtWhen(g.last_upload)}` : ''}${g.last_error ? `\n⚠️ ${g.last_error}` : ''}`}</T>
        ) : (
          <T sub size={13}>Not connected. Google will ask to let Kobbi add photos. Kobbi can only see the photos it adds — never the rest of your library.</T>
        )}
        {googleReady ? (
          <>
            <Toggle title="Copy new photos to Google Photos" value={s.backupGoogle} onChange={(v) => k.setSettings({ backupGoogle: v })} />
            <Btn small kind="ghost" label="Disconnect Google Photos" onPress={() => setOff(true)} />
          </>
        ) : (
          <Btn testID="connect-google" label={busy === 'google' ? 'Opening Google…' : g?.last_error ? 'Connect again' : 'Connect Google Photos'} disabled={!!busy || !sb || g?.configured === false} onPress={connect} />
        )}
      </Card>

      <T bold>What to copy</T>
      {(Object.keys(KIND_LABEL) as BackupKind[]).map((kind) => (
        <Toggle key={kind} title={KIND_LABEL[kind]} sub={kind === 'monitor' ? 'When you tap “Save moment” while watching — not every live frame.' : undefined} value={kinds.includes(kind)} onChange={(v) => toggleKind(kind, v)} />
      ))}

      <Btn label={progress ?? (all.length ? `Back up existing photos (${all.length})` : 'No photos to back up yet')} kind="soft" disabled={!!busy || !all.length || (!(s.backupPhone && phoneBackupSupported) && !(s.backupGoogle && googleReady))} onPress={runAll} />
      <T sub size={12}>Copies are yours to keep. Deleting a photo in Kobbi doesn’t delete the copy, and turning backup off stops new copies only.</T>
      <Confirm visible={off} title="Disconnect Google Photos?" body="New photos stop copying. Photos already in your Google Photos stay there." yes="Disconnect" onNo={() => setOff(false)} onYes={async () => {
        setOff(false);
        try {
          await googleDisconnect();
          k.setSettings({ backupGoogle: false });
          k.say('Google Photos disconnected');
        } catch (e) {
          k.fail(e);
        }
        load();
      }} />
    </Page>
  );
}
