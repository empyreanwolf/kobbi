import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useKobbi } from './store';
import { useNav, Page } from './nav';
import { Btn, Card, Confirm, Empty, Header, Link, ListRow, Row, Seg, Sheet, Stat, T, fmtWhen, useTheme } from './ui';
import { badges, blooms, brickLedger, DECOR, placedDecor, questDone, todaysQuests } from './game';
import { memberName } from './records';

export function QuestsScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [tab, setTab] = useState<'today' | 'rewards' | 'scrapbook'>('today');
  if (!k.family) return null;
  if (!k.settings.questsOn)
    return (
      <Page>
        <Header title="Our little wins" />
        <T>Daily quests are switched off for you.</T>
        <Btn label="Turn on daily quests" onPress={() => k.setSettings({ questsOn: true })} />
      </Page>
    );
  return (
    <Page>
      <Header title="Our little wins" />
      <Seg options={[['today', 'Today'], ['rewards', 'Rewards'], ['scrapbook', 'Scrapbook']]} value={tab} onChange={setTab} />
      {tab === 'today' ? <TodayWins /> : tab === 'rewards' ? <Rewards /> : <Scrapbook />}
    </Page>
  );
}

function TodayWins() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const ledger = useMemo(() => brickLedger(k.events), [k.events]);
  const bl = useMemo(() => blooms(k.events, k.family!.baby_birth), [k.events]);
  const quests = todaysQuests();
  return (
    <>
      <Row>
        <Stat label="Building bricks" value={String(ledger.available)} sub={`${ledger.earned} earned`} />
        <Stat label="Weekly blooms" value={String(bl.total)} sub={`${bl.thisWeek} of 7 care days`} />
      </Row>
      <T bold>Pick a little task</T>
      <T sub size={13}>One is enough. Come back whenever you like — skipping never loses progress.</T>
      {quests.map((q) => {
        const done = questDone(k.events, q.key, k.meId);
        return (
          <Pressable key={q.key} testID={`quest-${q.key}`} accessibilityRole="button" accessibilityState={{ checked: !!done }} disabled={!!done || !k.me} onPress={async () => { await k.addEvent({ type: 'quest', subtype: q.key, started_at: new Date().toISOString() }); k.say('+2 bricks for the family 🧱'); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: done ? t.good : t.border, backgroundColor: t.card }}>
            <Text style={{ fontSize: 24 }}>{done ? '✅' : q.icon}</Text>
            <View style={{ flex: 1 }}>
              <T bold>{q.title}</T>
              <T sub size={13}>{q.scope} · {done ? 'Done' : 'Not started'}</T>
            </View>
            {!done ? <T sub>›</T> : null}
          </Pressable>
        );
      })}
      <Btn label="See family progress" kind="soft" onPress={() => nav.push('progress')} />
      <T sub size={12}>Every feed earns one brick whatever the milk type or amount. Progress is shared — nobody is ranked.</T>
    </>
  );
}

export function ProgressScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [hist, setHist] = useState(false);
  const ledger = useMemo(() => brickLedger(k.events), [k.events]);
  const bl = useMemo(() => blooms(k.events, k.family!.baby_birth), [k.events]);
  const lines = [...ledger.lines].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 80);
  return (
    <Page>
      <Header title="Family progress" onBack={nav.pop} />
      <Row>
        <Stat label="Family bricks" value={String(ledger.earned)} sub={`${ledger.available} to spend`} />
        <Stat label="Care days" value={`${bl.thisWeek} of 7`} sub="this week" />
      </Row>
      <Card>
        <T bold>Weekly bloom</T>
        <T sub>This week · {bl.thisWeek} of 7 days recorded</T>
        <T>{bl.thisWeek >= 5 ? '🌸 This week’s flower has bloomed in the nursery!' : `${5 - bl.thisWeek} more care day${5 - bl.thisWeek > 1 ? 's' : ''} to bloom`}</T>
        <T sub size={12}>On the fifth care day in a week a flower appears in the nursery window. Previous flowers stay. Total: {bl.total}.</T>
      </Card>
      <Row>
        <Btn label="Brick history" kind="soft" style={{ flex: 1 }} onPress={() => setHist(true)} />
        <Btn label="Partner offers" kind="ghost" style={{ flex: 1 }} onPress={() => nav.push('shop')} />
      </Row>
      <Btn label="Decorate nursery" onPress={() => nav.push('decorate')} />
      <Sheet visible={hist} title="Brick history" onClose={() => setHist(false)}>
        {lines.map((l, i) => <ListRow key={i} title={`+${l.n} · ${l.why}`} sub={`${fmtWhen(l.at)} · ${memberName(k.members, l.member_id)}`} />)}
        {!lines.length ? <Empty text="Bricks appear as the family logs feeds and little tasks." /> : null}
      </Sheet>
    </Page>
  );
}

function Rewards() {
  const nav = useNav();
  const k = useKobbi();
  const ledger = useMemo(() => brickLedger(k.events), [k.events]);
  const placed = placedDecor(k.events);
  return (
    <>
      <Row>
        <Stat label="Earned" value={String(ledger.earned)} />
        <Stat label="Available" value={String(ledger.available)} />
      </Row>
      <ListRow icon="🪴" title="Decorate nursery" sub={`${placed.size} of ${DECOR.length} placed`} onPress={() => nav.push('decorate')} />
      <ListRow icon="🎁" title="Rewards shop" sub="Optional partner rewards · core logging stays free" onPress={() => nav.push('shop')} />
    </>
  );
}

export function DecorateScreen() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const ledger = useMemo(() => brickLedger(k.events), [k.events]);
  const placed = placedDecor(k.events);
  const [sel, setSel] = useState(DECOR.find((d) => !placed.has(d.key)) ?? DECOR[0]);
  const [confirm, setConfirm] = useState(false);
  const owned = placed.has(sel.key);
  const after = ledger.available - sel.cost;
  return (
    <Page>
      <Header title="Decorate nursery" onBack={nav.pop} />
      <Row>
        <Stat label="Earned" value={String(ledger.earned)} />
        <Stat label="Available" value={String(ledger.available)} />
      </Row>
      <Card style={{ alignItems: 'center', backgroundColor: t.dark ? '#1C1007' : '#FBF4EA' }}>
        <T sub size={12}>Preview / Nursery</T>
        <Text style={{ fontSize: 46 }}>{sel.icon}</Text>
        <Text style={{ fontSize: 20 }}>{[...placed].map((p) => DECOR.find((d) => d.key === p)?.icon).join(' ') || ' '}</Text>
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {DECOR.map((d) => (
          <Pressable key={d.key} accessibilityRole="button" onPress={() => setSel(d)} style={{ width: '31%', alignItems: 'center', padding: 10, borderRadius: 16, borderWidth: 2, borderColor: sel.key === d.key ? t.ink : t.border, backgroundColor: t.card, opacity: placed.has(d.key) ? 0.6 : 1 }}>
            <Text style={{ fontSize: 26 }}>{d.icon}</Text>
            <T size={12} center>{d.name}</T>
            <T sub size={11}>{placed.has(d.key) ? 'Placed' : `${d.cost} 🧱`}</T>
          </Pressable>
        ))}
      </View>
      <Card>
        <T bold>{sel.name} · {sel.cost} bricks</T>
        <T sub>{owned ? 'Already in your nursery.' : after >= 0 ? `${after} left after use · lifetime earnings stay ${ledger.earned}` : `${-after} more bricks needed`}</T>
      </Card>
      <Row>
        <Btn label="Cancel" kind="ghost" style={{ flex: 1 }} onPress={nav.pop} />
        <Btn testID="place-decor" label={`Place ${sel.name.toLowerCase()}`} style={{ flex: 1 }} disabled={owned || after < 0 || !k.canLog} onPress={() => setConfirm(true)} />
      </Row>
      <Confirm visible={confirm} title={`Place the ${sel.name.toLowerCase()}?`} body={`Uses ${sel.cost} bricks. It appears in everyone's nursery.`} yes="Place it" onNo={() => setConfirm(false)} onYes={async () => {
        setConfirm(false);
        if (!await k.addEvent({ type: 'quest', subtype: `decor:${sel.key}`, started_at: new Date().toISOString(), data: { cost: sel.cost } })) return;
        k.say(`${sel.icon} placed in the nursery`);
      }} />
    </Page>
  );
}

const OFFERS = [
  { key: 'outfit', title: 'Avatar outfit', sub: 'Example partner offer', partner: 'Example Partner', bonus: '+10 bricks', terms: 'Illustrative only. No partner, price, coupon or discount is confirmed.' },
  { key: 'theme', title: 'Nursery theme', sub: 'Preview reward', partner: 'Kobbi', bonus: 'Seasonal wallpaper', terms: 'Illustrative only.' },
];

export function ShopScreen() {
  const nav = useNav();
  const [offer, setOffer] = useState<(typeof OFFERS)[number] | null>(null);
  const [video, setVideo] = useState(false);
  return (
    <Page>
      <Header title="Rewards shop" onBack={nav.pop} />
      <Card>
        <T bold>Optional partner rewards</T>
        <T sub>Core logging stays available whether or not you look at offers. No purchase is ever required.</T>
      </Card>
      {OFFERS.map((o) => <ListRow key={o.key} title={o.title} sub={o.sub} onPress={() => setOffer(o)} />)}
      <Card>
        <T bold>Optional video</T>
        <T sub>Watch only if you want this bonus.</T>
        <Row>
          <Btn label="Skip" kind="ghost" style={{ flex: 1 }} onPress={nav.pop} />
          <Btn label="Review offer details" kind="soft" style={{ flex: 1 }} onPress={() => setVideo(true)} />
        </Row>
      </Card>
      <T sub size={12}>Offers and terms are illustrative while partners are being agreed. Shopping never changes your brick balance.</T>
      <Sheet visible={!!offer} title={offer?.title ?? ''} onClose={() => setOffer(null)}>
        <ListRow title="Partner" sub={offer?.partner} />
        <ListRow title="Bonus" sub={offer?.bonus} />
        <ListRow title="Conditions" sub={offer?.terms} />
        <Btn label="View offer" disabled onPress={() => {}} />
        <T sub size={12} center>Not available yet.</T>
      </Sheet>
      <Sheet visible={video} title="Optional video" onClose={() => setVideo(false)}>
        <T>Rewarded videos aren’t switched on yet. When they are, a video only ever starts after you tap Play.</T>
        <Btn label="Back to Quests" onPress={() => { setVideo(false); nav.pop(); }} />
      </Sheet>
    </Page>
  );
}

function Scrapbook() {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const bs = badges(k.events, k.meId);
  const firsts = k.events.filter((e) => e.type === 'milestone').slice(0, 6);
  return (
    <>
      <T bold>Badges</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {bs.map((b) => (
          <View key={b.key} style={{ width: '48%', padding: 12, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card, opacity: b.earned ? 1 : 0.45 }}>
            <Text style={{ fontSize: 24 }}>{b.icon}</Text>
            <T bold size={14}>{b.name}</T>
            <T sub size={12}>{b.desc}</T>
          </View>
        ))}
      </View>
      <T bold>Saved firsts</T>
      {firsts.length ? firsts.map((e) => <ListRow key={e.id} icon="⭐" title={e.subtype ?? ''} sub={fmtWhen(e.started_at)} />) : <Empty text="Firsts you capture in Journey appear here." />}
      <Row>
        <Btn label="Milestones" kind="soft" style={{ flex: 1 }} onPress={() => nav.reset('journey')} />
        <Btn label="Gallery" kind="soft" style={{ flex: 1 }} onPress={() => nav.push('gallery')} />
      </Row>
    </>
  );
}

export { Link };
