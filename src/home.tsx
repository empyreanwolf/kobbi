import {useLabs} from './labs';
import {forecast,shifts} from './planning';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Line, Rect } from 'react-native-svg';
import { useKobbi } from './store';
import { useIsTop, useNav, Page } from './nav';
import { Btn, Card, Chip, DateTimeSheet, Empty, Field, Header, Link, ListRow, Row, Seg, Sheet, T, Tile, Toggle, shareText, afterSheet, fmtWhen, isNightNow, useTheme, useTick } from './ui';
import { ART, Person } from './avatar';
import { activeSleep, nextDiaperAt, nextFeedAt } from './reminders';
import { avatarOf, babyAge, CARE_TYPES, describe, fmtClock, fmtMin, H, isToday, memberName } from './records';
import { DiaperSheet, StartSleepSheet, WakeSheet, nursingInProgress } from './flows';
import { MOOD_WORDS, localDay, usePersonal } from './personal';
import { useWeather, wxIcon, wxWord } from './weather';
import { blooms, DECOR, placedDecor } from './game';
import { contextualTips, estimateLastNight } from './wellbeing';
import { isMonthBirthday, monthAge } from './gallery';
import { useMonitors } from './monitor';
import { Member, Shortcut } from './types';

function greeting(label: string, night: boolean, sleeping: boolean, baby: string) {
  const h = new Date().getHours();
  const part = h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const lines = night
    ? ['Those midnight feeds matter.', 'Quiet hours, gentle hands. You’re doing great.', 'Night shift hero — sip some water.']
    : sleeping
      ? [`${baby} is resting. Rest a little too if you can.`, 'A quiet moment — you earned it.']
      : ['One feed at a time. You’ve got this.', 'Small wins count today.', 'Teamwork makes the nursery work.'];
  return `${part}, ${label}! ${lines[new Date().getDate() % lines.length]}`;
}

/* ---------------- nursery scene ---------------- */
// Use the same event as the manual sleep sheets. Ignore a second tap while
// the optimistic change is being written, including taps on the new avatar.
async function logNurseryTap(k: ReturnType<typeof useKobbi>, target: 'cot' | 'baby', pending: { current: boolean }, now = new Date()) {
  if (!k.canLog) return;
  if (pending.current) return k.say('Still saving the last tap…');
  const running = activeSleep(k.events);
  if (target === 'cot' && running) return;
  if (target === 'baby' && (!running || !(now.getTime() > Date.parse(running.started_at)))) return;
  pending.current = true;
  try {
    if (running) {
      if (!await k.updateEvent(running.id, { ended_at: now.toISOString() })) return;
      k.say(`Woke up at ${fmtClock(now.toISOString())}`, () => k.updateEvent(running.id, { ended_at: null }));
    } else {
      const hour = now.getHours();
      const kind = hour >= 19 || hour < 6 ? 'night' : 'nap';
      const row = await k.addEvent({ type: 'sleep', started_at: now.toISOString(), data: { kind } });
      if (row) k.say(`Sleep started at ${fmtClock(now.toISOString())}`, () => k.deleteEvent(row.id));
    }
  } finally {
    pending.current = false;
  }
}

function Nursery({ actions, me, sleeping, reduce, tired, party }: { actions?:()=>void; me?: Member; sleeping: boolean; reduce: boolean; tired?: boolean; party?: boolean }) {
  const k = useKobbi();
  const t = useTheme();
  const night = t.dark;
  const decor = placedDecor(k.events);
  const bl = useMemo(() => (k.family ? blooms(k.events, k.family.baby_birth) : { total: 0, thisWeek: 0 }), [k.events, k.family]);
  const wall = night ? '#1C1007' : '#FBF4EA';
  const floor = night ? '#2A1808' : '#EAD7BE';
  const babyH = 54;
  const pending = useRef(false);
  const [pulse]=useState(()=>new Animated.Value(0));
  const recent=k.events.find(e=>e.type==='feed'||e.type==='diaper'||e.type==='sleep');
  const reaction= sleeping?'💤':recent?.type==='feed'?'🍼':recent?.type==='diaper'?'✨':'☀️';
  const enabled=!!actions && !reduce;
  useEffect(()=>{
    if(!enabled)return;
    pulse.setValue(0);
    const anim=Animated.sequence([
      Animated.timing(pulse,{toValue:1,duration:350,useNativeDriver:true}),
      Animated.delay(750),
      Animated.timing(pulse,{toValue:0,duration:400,useNativeDriver:true})
    ]);
    anim.start();
    return ()=>anim.stop();
  },[enabled,pulse,recent?.id,sleeping]);
  return (
    <View style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: wall, borderWidth: 1, borderColor: t.border, height: 270 }}>
      {/* window */}
      <View style={{ position: 'absolute', left: 16, top: 16, width: 84, height: 66, borderRadius: 12, borderWidth: 4, borderColor: night ? '#3A2210' : '#E8D9C3', backgroundColor: night ? '#0B1630' : '#DDEFFA', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 18 }}>{night ? '🌙' : '☀️'}</Text>
        <Text style={{ fontSize: 12 }}>{decor.has('garden') ? '🌷🌷' : ''}{'🌸'.repeat(Math.min(3, bl.total)) || (decor.has('garden') ? '' : '🌱')}</Text>
      </View>
      {decor.has('rainbow') ? <Text style={{ position: 'absolute', left: 120, top: 14, fontSize: 30, opacity: night ? 0.4 : 0.9 }}>🌈</Text> : null}
      {decor.has('frame') ? <Text style={{ position: 'absolute', left: 170, top: 24, fontSize: 24 }}>🖼️</Text> : null}
      {party ? <Text accessibilityLabel="Balloons and cake for the monthly birthday" style={{ position: 'absolute', left: 116, top: 70, fontSize: 30 }}>🎈🎂🎈</Text> : null}
      {/* shelf */}
      <View style={{ position: 'absolute', right: 16, top: 40, width: 110, alignItems: 'center' }}>
        <Text style={{ fontSize: 18 }}>{['teddy', 'lamp', 'bookshelf'].filter((x) => decor.has(x)).map((x) => DECOR.find((d) => d.key === x)!.icon).join(' ') || '🧸'}</Text>
        <View style={{ height: 4, width: '100%', borderRadius: 2, backgroundColor: night ? '#3A2210' : '#E0CDB2' }} />
      </View>
      {/* floor */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 56, backgroundColor: floor }} />
      {decor.has('rug') ? <View style={{ position: 'absolute', left: 30, bottom: 14, width: 120, height: 22, borderRadius: 11, backgroundColor: night ? '#3A2210' : '#D7B48E' }} /> : null}
      {decor.has('planter') ? <Text style={{ position: 'absolute', left: 8, bottom: 30, fontSize: 30 }}>🪴</Text> : null}
      {/* caregiver (+ baby in arms when awake) */}
      <View style={{ position: 'absolute', left: 60, bottom: 12 }}>
        {me ? <Person cfg={avatarOf(me)} name={me.label} label={undefined} size={108} tired={tired} /> : null}
        {!sleeping ? (
          <Image source={ART.baby.src} accessibilityLabel={`${k.family?.baby_name} in ${me?.label}'s arms`} style={{ position: 'absolute', left: 24, top: 70, width: babyH * ART.baby.ratio * 1.25, height: babyH * 1.25, opacity: night ? 0.72 : 1 }} resizeMode="contain" />
        ) : null}
      </View>
      {actions && k.canLog && !sleeping && <Pressable accessibilityRole="button" accessibilityLabel="Baby care actions" testID="baby-actions" onPress={actions}
        style={({pressed})=>({position:'absolute',left:75,bottom:12,width:78,height:66,transform:[{scale:pressed?1.12:1}]})}>
        <Text style={{alignSelf:'flex-end',fontSize:19}}>💗</Text></Pressable>}
      {enabled&&<Animated.View pointerEvents="none" style={{position:'absolute',left:117,bottom:114,opacity:pulse,transform:[{translateY:pulse.interpolate({inputRange:[0,1],outputRange:[0,-24]})}]}}><Text style={{fontSize:25}}>{reaction}</Text></Animated.View>}
      {/* Keep the two hit areas separate. Cot rails never trigger a wake. */}
      <View style={{ position: 'absolute', right: 18, bottom: 16, width: 128, height: 104 }}>
        {k.canLog && (
          <Text pointerEvents="none" style={{ position: 'absolute', top: -62, alignSelf: 'center', fontSize: 12,
            color: t.text, backgroundColor: t.card, fontWeight: '600', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5 }}>
            {sleeping ? 'Tap baby to wake' : 'Tap cot to sleep'}
          </Text>
        )}
        {decor.has('mobile') ? <Text style={{ position: 'absolute', left: 50, top: -26, fontSize: 22 }}>🎐</Text> : null}
        {sleeping ? (
          <>
            <Image source={ART.baby.src} style={{ position: 'absolute', left: 38, top: 8, width: 52 * ART.baby.ratio, height: 52, opacity: night ? 0.72 : 1, transform: [{ rotate: '-80deg' }] }} resizeMode="contain" />
            <Text style={{ position: 'absolute', right: 4, top: -18, color: t.sub, fontWeight: '800', fontSize: 18 }}>{reduce ? 'z' : 'zz'}</Text>
          </>
        ) : null}
        <Svg width={128} height={104} style={{ position: 'absolute' }}>
          <Rect x={4} y={40} width={120} height={46} rx={8} fill={night ? '#3A2210' : '#F3E3CC'} opacity={0.55} />
          {Array.from({ length: 9 }, (_, i) => <Line key={i} x1={14 + i * 12.5} y1={30} x2={14 + i * 12.5} y2={86} stroke={night ? '#6A4018' : '#C9A77E'} strokeWidth={3} strokeLinecap="round" />)}
          <Rect x={4} y={24} width={120} height={8} rx={4} fill={night ? '#6A4018' : '#C9A77E'} />
          <Rect x={4} y={84} width={120} height={8} rx={4} fill={night ? '#6A4018' : '#C9A77E'} />
          <Rect x={2} y={18} width={8} height={84} rx={4} fill={night ? '#7A4A1C' : '#B88E62'} />
          <Rect x={118} y={18} width={8} height={84} rx={4} fill={night ? '#7A4A1C' : '#B88E62'} />
        </Svg>
        {k.canLog && (sleeping ? (
          <Pressable testID="wake-baby" accessibilityRole="button" accessibilityLabel="Sleeping baby. Record wake up now"
            onPress={() => logNurseryTap(k, 'baby', pending)}
            style={{ position: 'absolute', left: 22, top: 0, width: 68, height: 64 }} />
        ) : (
          <Pressable testID="cot" accessibilityRole="button" accessibilityLabel="Empty cot. Start sleep now"
            onPress={() => logNurseryTap(k, 'cot', pending)}
            style={{ position: 'absolute', left: 0, top: 0, width: 128, height: 104 }} />
        ))}
      </View>
    </View>
  );
}

/* ---------------- Home ---------------- */
export function HomeScreen() {
  const labs=useLabs();
  const [actions,showActions]=useState(false);
  const [language,setLanguage]=useState(0);
  const languageChanged=useRef(false);
  useEffect(()=>{
    AsyncStorage.getItem('kobbi:grandparents:language').then(value=>{
      if(!languageChanged.current && (value==='1'||value==='2'))setLanguage(Number(value));
    }).catch(()=>{});
  },[]);
  const tick = useTick(30_000);
  const k = useKobbi();
  const t = useTheme();
  const nav = useNav();
  const mood = usePersonal('mood');
  const { wx, enable } = useWeather();
  const [sheet, setSheet] = useState<null | 'sleep' | 'wake' | 'team' | 'mood' | 'more' | 'shortcuts' | 'feedRem' | 'diaperRem' | 'diaper'>(null);
  const [handTo, setHandTo] = useState<Member | null>(null);
  const [nursing, setNursing] = useState(false);
  const { family, events, members, me, settings } = k;
  const top = useIsTop();
  useEffect(() => {
    if (top) nursingInProgress().then(setNursing);
  }, [top]);
  const unread = useUnread();
  const [restH, setRestH] = useState<number | null>(null);
  useEffect(() => {
    if (top && new Date().getHours() < 12) estimateLastNight(events.filter((e) => e.member_id === k.meId)).then(setRestH);
  }, [top, events, k.meId]);
  const sleepPlan=useMemo(()=>labs.sleep?forecast(events,tick):null,[events,tick,labs.sleep]);
  if (!family) return null;
  const birthday = isMonthBirthday(family.baby_birth);
  const months = monthAge(family.baby_birth);
  // private: only this person's own mood history, never shown to the family
  const recentMoods = mood.rows.filter((r) => r.data?.mood && r.day && tick - new Date(r.day + 'T12:00:00').getTime() < 4 * 86400000).slice(0, 3);
  const lowRun = recentMoods.length >= 3 && recentMoods.every((r) => r.data.mood === 'rainy' || r.data.mood === 'stormy');
  const sleeping = activeSleep(events);
  const night = isNightNow(settings);
  const onDuty = k.onDuty;
  const todayMood = mood.today?.data?.mood as string | undefined;
  const feed = nextFeedAt(family, events, settings.wakeToFeed);
  const diaper = nextDiaperAt(family, events);
  const lastWake = events.find((e) => e.type === 'sleep' && e.ended_at);
  const incoming = k.handovers.find((h) => h.status === 'pending' && h.to_member === me?.id);
  const outgoing = k.handovers.find((h) => h.status === 'pending' && h.from_member === me?.id);
  const pendingJoins = k.isAdmin ? members.filter((m) => m.status === 'pending') : [];
  const careCount = events.filter((e) => CARE_TYPES.has(e.type)).length;
  const tips = contextualTips(events, family.baby_birth).filter((x) => !settings.dismissedTips.includes(x.key + localDay()));
  const go = (s: Shortcut) => {
    if (!k.canLog) return k.say('View only · ask an admin for caregiver access');
    switch (s) {
      case 'feed': return nav.push('bottle');
      case 'diaper': return setSheet('diaper');
      case 'pump': return nav.push('pump');
      case 'nursing': return nav.push('nursing');
      case 'sleep': return setSheet(sleeping ? 'wake' : 'sleep');
      case 'temp': return nav.push('quick', { tab: 'temp' });
      case 'drops': return nav.push('supplements');
      case 'solids': return nav.push('quick', { tab: 'solid' });
      case 'weight': return nav.push('measure', { metric: 'weight' });
      case 'length': return nav.push('measure', { metric: 'length' });
      case 'note': return nav.push('quick', { tab: 'note' });
    }
  };
  const shortcutMeta: Record<Shortcut, [string, string]> = {
    feed: ['🍼', 'Feed'], diaper: ['🧷', 'Diaper'], pump: ['💧', 'Pump'], nursing: ['🤱', nursing ? 'Nursing…' : 'Nursing'], sleep: ['🌙', sleeping ? 'Wake up' : 'Sleep'],
    temp: ['🌡️', 'Temperature'], drops: ['☀️', 'Drops'], solids: ['🥣', 'Solids'], weight: ['⚖️', 'Weight'], length: ['📏', 'Length'], note: ['📝', 'Notes'],
  };

  return (
    <Page gap={12}>
      {/* top bar */}
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: 8 }}>
          <T bold size={24}>Kobbi</T>
          <Pressable accessibilityRole="button" accessibilityLabel="Weather" onPress={async () => { if (!wx && !(await enable())) k.say('Location is off — weather unavailable'); }} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: t.soft }}>
            <T size={13}>{wx?.code !== undefined ? `${wxIcon(wx.code, wx.day)} ${wxWord(wx.code, wx.day)} · ${wx.temp}°C` : '🌤️ Weather · Set'}</T>
          </Pressable>
        </Row>
        <Row style={{ gap: 4 }}>
          <Pressable testID="bell" accessibilityRole="button" accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`} onPress={() => nav.push('notifications')} style={{ padding: 6 }}>
            <Text style={{ fontSize: 22 }}>🔔</Text>
            {unread ? <View style={{ position: 'absolute', right: 2, top: 2, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: t.danger, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{unread > 9 ? '9+' : unread}</Text></View> : null}
          </Pressable>
          <Pressable testID="daynight" accessibilityRole="button" accessibilityLabel={night ? 'Switch to day appearance' : 'Switch to night appearance'} onPress={() => k.setSettings({ night: night ? 'day' : 'night' })} style={{ padding: 6 }}>
            <Text style={{ fontSize: 22 }}>{night ? '☀️' : '🌙'}</Text>
          </Pressable>
        </Row>
      </Row>
      <Row style={{ gap: 8, flexWrap: 'wrap' }}>
        <Pressable testID="duty-badge" accessibilityRole="button" onPress={() => setSheet('team')} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: t.ink }}>
          <Text style={{ color: t.inkText, fontWeight: '700' }}>{onDuty ? `${onDuty.label} · On duty ›` : 'Nobody on duty ›'}</Text>
        </Pressable>
        <Pressable testID="mood-chip" accessibilityRole="button" onPress={() => setSheet('mood')} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }}>
          <Text style={{ color: t.text, fontWeight: '600' }}>Mood · {todayMood ? MOOD_WORDS[todayMood]?.label : 'Set'} ›</Text>
        </Pressable>
        <SyncChip />
      </Row>

      {incoming ? (
        <Card style={{ borderColor: t.ink, borderWidth: 2 }}>
          <T bold>{memberName(members, incoming.from_member)} asks you to take over</T>
          {incoming.note ? <T sub size={13}>{incoming.note}</T> : null}
          <Row>
            <Btn label="Decline" kind="ghost" style={{ flex: 1 }} onPress={() => k.respondHandover(incoming.id, false)} />
            <Btn testID="accept-handover" label="Accept" style={{ flex: 1 }} onPress={async () => { if (await k.respondHandover(incoming.id, true)) k.say('You are on duty now'); }} />
          </Row>
        </Card>
      ) : null}
      {pendingJoins.length ? <ListRow icon="👋" title={`${pendingJoins.length} request${pendingJoins.length > 1 ? 's' : ''} to join`} sub="Review and approve in Family & caregivers" onPress={() => nav.push('family')} /> : null}

      {/* greeting + nursery */}
      <View style={{ alignSelf: 'flex-start', backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 18, borderBottomLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10, maxWidth: '92%' }}>
        <T>{greeting(me?.label ?? 'there', night, !!sleeping, family.baby_name)}</T>
      </View>
      <Nursery actions={labs.avatar?()=>showActions(true):undefined} me={me} sleeping={!!sleeping} reduce={settings.reduceMotion} tired={restH !== null && restH < 5} party={birthday} />
      {labs.avatar && k.canLog && <Sheet visible={actions} title="Baby care" onClose={()=>showActions(false)}>
        <Btn label="🍼 Log a feed" onPress={()=>{showActions(false);afterSheet(()=>go('feed'))}}/>
        <Btn label="🧷 Change diaper" onPress={()=>{showActions(false);afterSheet(()=>go('diaper'))}}/>
      </Sheet>}
      {labs.simple && k.canLog && <Card>
        <Row>{['English','中文','Melayu'].map((l,i)=><Chip key={l} small label={l} on={language===i} onPress={()=>{languageChanged.current=true;setLanguage(i);void AsyncStorage.setItem('kobbi:grandparents:language',String(i)).catch(()=>k.say('Could not remember language'))}}/>)}</Row>
        {(['feed','diaper','sleep'] as const).map((a,i)=><Pressable key={a} accessibilityRole="button" onPress={()=>go(a)} style={{padding:16,backgroundColor:t.soft,borderRadius:16}} testID={'simple-'+a}>
          <T bold size={23}>{['🍼 ','🧷 ','🌙 '][i]}{[['Feed','Diaper',sleeping?'Wake':'Sleep'],['喂奶','换尿布',sleeping?'起床':'睡觉'],['Susu','Lampin',sleeping?'Bangun':'Tidur']][language][i]}</T>
        </Pressable>)}
      </Card>}
      {labs.sleep&&!sleeping&&<Card><T bold>Sleep pattern</T>
        {sleepPlan?<><T>Next sleep window · {fmtWhen(new Date(sleepPlan.earliest).toISOString())} – {fmtClock(new Date(sleepPlan.latest).toISOString())}</T>
        {sleepPlan.bed!==null&&<T>Usual bedtime · {Math.floor(sleepPlan.bed/60)}:{String(sleepPlan.bed%60).padStart(2,'0')}</T>}
        <T sub>Based on {sleepPlan.count} awake intervals in the last two weeks. Follow your baby’s cues.</T></>:<T sub>Log more recent naps and wake times for an estimate.</T>}
      </Card>}
      {birthday ? (
        <Card style={{ borderColor: t.accent, borderWidth: 2 }}>
          <T bold size={17}>🎂 {family.baby_name} is {months === 12 ? 'one year old' : `${months} month${months > 1 ? 's' : ''} old`} today!</T>
          <Btn testID="capture-moment" small label="📸 Capture the moment" onPress={() => nav.push('portrait', { m: Math.min(12, Math.max(1, months)) })} />
        </Card>
      ) : null}
      {lowRun ? (
        <Card>
          <T bold>A few heavy days 💛</T>
          <T sub size={13}>You’ve felt rainy or stormy for a few days. That’s common with a new baby, and you don’t have to carry it alone. Only you can see this.</T>
          <Row>
            <Btn small kind="soft" label="Find support" style={{ flex: 1 }} onPress={() => nav.push('support')} />
            <Btn small kind="ghost" label="My Rest" style={{ flex: 1 }} onPress={() => nav.push('myRest')} />
          </Row>
        </Card>
      ) : null}
      {restH !== null && restH < 5 && !lowRun ? <T sub size={13}>☕ Looks like about {restH} h of broken sleep last night — be gentle with yourself. <Text onPress={() => nav.push('myRest')} style={{ textDecorationLine: 'underline' }}>Check</Text></T> : null}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T bold size={17}>{sleeping ? `${family.baby_name} is ${sleeping.data?.kind === 'night' ? 'asleep' : 'napping'}` : `${family.baby_name} is awake`}</T>
            <T sub size={13}>{babyAge(family.baby_birth)}{sleeping ? ` · since ${fmtClock(sleeping.started_at)} (${fmtMin(tick - new Date(sleeping.started_at).getTime())})` : lastWake ? ` · woke ${fmtClock(lastWake.ended_at!)}` : ''}</T>
          </View>
          {k.canLog ? <Btn testID="sleep-toggle" small label={sleeping ? 'Wake up' : 'Start sleep'} onPress={() => setSheet(sleeping ? 'wake' : 'sleep')} /> : null}
        </Row>
        <T sub size={11}>Status from logged records, not a camera.</T>
      </Card>

      {careCount === 0 ? <Card><T bold>Welcome home 🏡</T><T sub>Add your first record with a shortcut below — everyone in the family will see it.</T></Card> : null}

      <Row style={{ alignItems: 'stretch' }}>
        <Pressable testID="next-feed" onPress={() => setSheet('feedRem')} style={{ flex: 1, backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 18, padding: 12 }}>
          <T sub size={12}>Next milk feed</T>
          <T bold>{feed.off ? 'Reminder off' : feed.at ? `${fmtClock(new Date(feed.at).toISOString())} ›` : 'After first feed'}</T>
        </Pressable>
        <Pressable testID="next-diaper" onPress={() => setSheet('diaperRem')} style={{ flex: 1, backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 18, padding: 12 }}>
          <T sub size={12}>Diaper check</T>
          <T bold>{diaper.off ? 'Reminder off' : diaper.at ? `${fmtClock(new Date(diaper.at).toISOString())} ›` : 'After first change'}</T>
        </Pressable>
      </Row>

      <Row style={{ alignItems: 'stretch' }}>
        {settings.shortcuts.slice(0, 3).map((s) => (
          <Pressable key={s} testID={`sc-${s}`} accessibilityRole="button" accessibilityLabel={shortcutMeta[s][1]} onPress={() => go(s)} style={({ pressed }) => ({ flex: 1, paddingVertical: 16, borderRadius: 20, alignItems: 'center', gap: 4, backgroundColor: t.card, borderColor: t.border, borderWidth: 1, opacity: k.canLog ? (pressed ? 0.7 : 1) : 0.5 })}>
            <Text style={{ fontSize: 26 }}>{shortcutMeta[s][0]}</Text>
            <T bold size={13}>{shortcutMeta[s][1]}</T>
          </Pressable>
        ))}
        <Pressable testID="sc-more" accessibilityRole="button" accessibilityLabel="More" onPress={() => setSheet('more')} style={({ pressed }) => ({ flex: 1, paddingVertical: 16, borderRadius: 20, alignItems: 'center', gap: 4, backgroundColor: t.soft, opacity: pressed ? 0.7 : 1 })}>
          <Text style={{ fontSize: 26 }}>⋯</Text>
          <T bold size={13}>More</T>
        </Pressable>
      </Row>

      <ListRow testID="home-resources" icon="📚" title="Parent resources" sub="Newborn care, recovery and support for both parents" onPress={() => nav.push('resources')} />
      <ListRow testID="home-forum" icon="💬" title="Parent Village forum" sub="Ask a question or join a discussion" onPress={() => nav.setTab('village')} />

      {tips.slice(0, 1).map((tip) => (
        <Card key={tip.key}>
          <T bold>{tip.icon} {tip.title}</T>
          <T sub size={13}>{tip.body}</T>
          <Row style={{ justifyContent: 'space-between' }}>
            <Link label="Dismiss tip" center={false} onPress={() => k.setSettings({ dismissedTips: [...settings.dismissedTips.slice(-30), tip.key + localDay()] })} />
            <Link label="More care tips" center={false} onPress={() => nav.push('tips')} />
          </Row>
        </Card>
      ))}

      <StartSleepSheet visible={sheet === 'sleep'} onClose={() => setSheet(null)} />
      <WakeSheet visible={sheet === 'wake'} onClose={() => setSheet(null)} />
      <DiaperSheet visible={sheet === 'diaper'} onClose={() => setSheet(null)} />
      <CareTeamSheet visible={sheet === 'team'} onClose={() => setSheet(null)} onPick={(m) => { setSheet(null); afterSheet(() => setHandTo(m)); }} outgoing={outgoing?.to_member} />
      <HandoverSheet to={handTo} onClose={() => setHandTo(null)} feedAt={feed.at} diaperAt={diaper.at} />
      <MoodSheet visible={sheet === 'mood'} onClose={() => setSheet(null)} />
      <MoreSheet visible={sheet === 'more'} onClose={() => setSheet(null)} go={(s) => { setSheet(null); go(s); }} editShortcuts={() => { setSheet(null); afterSheet(() => setSheet('shortcuts')); }} />
      <ShortcutsSheet visible={sheet === 'shortcuts'} onClose={() => setSheet(null)} />
      <FeedReminderSheet visible={sheet === 'feedRem'} at={feed.at} onClose={() => setSheet(null)} />
      <DiaperReminderSheet visible={sheet === 'diaperRem'} at={diaper.at} onClose={() => setSheet(null)} />
    </Page>
  );
}

function SyncChip() {
  const k = useKobbi();
  const t = useTheme();
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 7 }} accessibilityLabel={k.pending ? `${k.pending} changes waiting to sync` : 'Synced'}>
      <Text style={{ color: t.sub, fontSize: 12 }}>{k.pending ? `⏳ ${k.pending} waiting` : '✓ Synced'}</Text>
    </View>
  );
}

/* ---------------- care team & handover ---------------- */
function CareTeamSheet({ visible, onClose, onPick, outgoing }: { visible: boolean; onClose: () => void; onPick: (m: Member) => void; outgoing?: string }) {
  const k = useKobbi();
  const nav = useNav();
  const labs=useLabs();
  const clock=useTick(60000);
  const date=new Date(clock);
  const [hours,setHours]=useState(8);
  const key='kobbi:rotation:'+k.family?.id;
  const [ready,loaded]=useState('');
  useEffect(()=>{
    if(!labs.duty||!visible)return;
    let active=true;
    AsyncStorage.getItem(key).then(value=>{
      if(active)setHours(value==='6'||value==='12'?Number(value):8);
    }).catch(()=>{}).finally(()=>{if(active)loaded(key)});
    return ()=>{active=false};
  },[key,labs.duty,visible]);
  const [offset,setOffset]=useState(0);
  const active = k.members.filter((m) => m.status !== 'pending' && m.status !== 'declined');
  const dates=Array.from({length:7},(_,i)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+i));
  const roster=active.filter(m=>m.role!=='view').sort((a,b)=>a.id.localeCompare(b.id));
  const schedule=(d:Date)=>shifts(["slot"],d,hours).map(slot=>{
    const until=new Date(d.getFullYear(),d.getMonth(),d.getDate(),slot.to).getTime();
    const eligible=roster.filter(m=>!m.expires_at||Date.parse(m.expires_at)>=until);
    const people=shifts(eligible.map(m=>m.name||m.label),d,hours).find(s=>s.from===slot.from)?.people;
    return slot.from+':00–'+slot.to+':00 · '+(people?.join(' / ')||'Unassigned');
  });
  const onDuty = k.onDuty;
  const since = onDuty ? k.events.find((e) => e.type === 'duty' && e.member_id === onDuty.id) : undefined;
  const lastSeen = (m: Member) => k.events.find((e) => e.member_id === m.id);
  const iAmOnDuty = onDuty?.id === k.meId;
  return (
    <Sheet visible={visible} title="Care team" onClose={onClose}>
      <Card>
        <T bold>{onDuty ? `On duty · ${onDuty.label}` : 'Nobody is on duty'}</T>
        {since ? <T sub>Since {fmtWhen(since.started_at)}</T> : null}
        <T sub size={12}>Duty decides whose phone gets the next reminder. Opening this list changes nothing.</T>
      </Card>
      {labs.duty&&ready===key&&<Card>
       <T bold>Suggested rotation</T>
       <Row>{[6,8,12].map(n=><Chip small key={n} label={n+' h'} on={hours===n} onPress={()=>{setHours(n);void AsyncStorage.setItem(key,String(n)).catch(()=>k.say('Could not save shift length'))}}/>)}</Row>
       <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>{dates.map((d,i)=><Chip small key={i} label={i===0?'Today':d.toLocaleDateString(undefined,{weekday:'short',day:'numeric'})} on={offset===i} onPress={()=>setOffset(i)}/>)}</View>
       <T sub>Feed · Diaper · Night or day lead</T>
       {schedule(dates[offset]).map(line=><T key={line}>{line}</T>)}
       <Btn label="Share weekly plan" kind="soft" onPress={()=>shareText(['Kobbi · Feed / Diaper / Lead',...dates.flatMap(d=>[d.toLocaleDateString(),...schedule(d)])].join('\n'),k.say)}/>
       <T sub>Use the existing handover below to change who receives reminders.</T>
      </Card>}
      {active.filter((m) => m.id !== onDuty?.id).map((m) => {
        const view = m.role === 'view';
        const seen = lastSeen(m);
        const pending = outgoing === m.id;
        return (
          <ListRow
            key={m.id}
            title={`${m.label}${m.id === k.meId ? ' · You' : ''}`}
            sub={view ? 'View only · Unavailable for duty' : pending ? 'Request pending' : `${seen ? `Active ${fmtWhen(seen.started_at)}` : 'Not active yet'} · ${m.id === k.meId ? 'Take over' : 'Request handover'}`}
            onPress={view || !k.canLog ? undefined : m.id === k.meId ? () => { k.takeDuty(); onClose(); } : iAmOnDuty || !onDuty ? () => onPick(m) : undefined}
          />
        );
      })}
      {!iAmOnDuty && k.canLog ? <Btn label={onDuty ? `Take over from ${onDuty.label}` : 'Go on duty'} kind="soft" onPress={() => { k.takeDuty(); onClose(); }} /> : null}
      <Row>
        {k.isAdmin ? <Btn small label="Invite someone" kind="ghost" style={{ flex: 1 }} onPress={() => { onClose(); nav.push('invite'); }} /> : null}
        <Btn small label={k.isAdmin ? 'Manage access' : 'Family'} kind="ghost" style={{ flex: 1 }} onPress={() => { onClose(); nav.push('family'); }} />
      </Row>
    </Sheet>
  );
}

function HandoverSheet({ to, onClose, feedAt, diaperAt }: { to: Member | null; onClose: () => void; feedAt: number | null; diaperAt: number | null }) {
  const k = useKobbi();
  const [note, setNote] = useState('');
  const lastFeed = k.events.find((e) => e.type === 'feed');
  const pending = to ? k.handovers.find((h) => h.status === 'pending' && h.to_member === to.id && h.from_member === k.meId) : undefined;
  const auto = [
    lastFeed ? `Last feed at ${fmtClock(lastFeed.started_at)}` : null,
    feedAt ? `Next feed around ${fmtClock(new Date(feedAt).toISOString())}` : null,
    diaperAt ? `Next diaper check at ${fmtClock(new Date(diaperAt).toISOString())}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <Sheet visible={!!to} title="Hand over care" onClose={onClose}>
      <ListRow title={`From ${k.me?.label}`} sub={k.me?.on_duty ? 'Currently on duty' : 'Not on duty'} />
      <ListRow title={`To ${to?.label}`} sub={pending ? 'Request pending' : 'They accept or decline on their phone'} />
      <T bold>Handover notes</T>
      <T sub size={13}>{auto || 'No recent records'}</T>
      <Field placeholder="Anything else? (optional)" value={note} onChangeText={setNote} multiline />
      {pending ? (
        <>
          <Btn label="Cancel request" kind="ghost" onPress={async () => { await k.cancelHandover(pending.id); onClose(); }} />
          <T sub size={12} center>If {to?.label} declines, you stay on duty. No baby activity is added.</T>
        </>
      ) : (
        <Btn testID="send-handover" label="Send request" onPress={async () => { if (await k.requestHandover(to!.id, [auto, note.trim()].filter(Boolean).join('\n'))) { k.say(`Request sent to ${to?.label}`); onClose(); } }} />
      )}
    </Sheet>
  );
}

/* ---------------- mood ---------------- */
export function MoodSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useKobbi();
  const nav = useNav();
  const t = useTheme();
  const mood = usePersonal('mood');
  const cur = mood.today?.data?.mood;
  return (
    <Sheet visible={visible} title="How do you feel?" sub={`${k.me?.label ?? 'You'} · Only me`} onClose={onClose}>
      <T sub>Choose one feeling for today.</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {Object.entries(MOOD_WORDS).map(([key, m]) => (
          <Pressable key={key} testID={`mood-${key}`} accessibilityRole="button" accessibilityState={{ selected: cur === key }} onPress={async () => { await mood.upsert({ mood: key }, localDay()); onClose(); }} style={{ width: '47%', paddingVertical: 18, borderRadius: 18, alignItems: 'center', gap: 4, borderWidth: 2, borderColor: cur === key ? t.ink : t.border, backgroundColor: t.card }}>
            <Text style={{ fontSize: 30 }}>{m.icon}</Text>
            <T bold>{m.label}</T>
          </Pressable>
        ))}
      </View>
      <T sub size={12} center>Tap to save privately and return home. No family alert is sent.</T>
      <Btn label="Open My Rest" kind="soft" onPress={() => { onClose(); nav.push('myRest'); }} />
      <Btn label="Cancel" kind="ghost" onPress={onClose} />
    </Sheet>
  );
}

/* ---------------- more & shortcuts ---------------- */
const ALL_SC: Shortcut[] = ['feed', 'diaper', 'pump', 'nursing', 'sleep', 'temp', 'drops', 'solids', 'weight', 'length', 'note'];
const SC_LABEL: Record<Shortcut, string> = { feed: 'Feed', diaper: 'Diaper', pump: 'Pump', nursing: 'Nursing', sleep: 'Sleep', temp: 'Temperature', drops: 'Drops', solids: 'Solids', weight: 'Weight', length: 'Length', note: 'Notes' };

function MoreSheet({ visible, onClose, go, editShortcuts }: { visible: boolean; onClose: () => void; go: (s: Shortcut) => void; editShortcuts: () => void }) {
  const k = useKobbi();
  const nav = useNav();
  const sleeping = activeSleep(k.events);
  const lastWake = k.events.find((e) => e.type === 'sleep' && e.ended_at);
  const s = k.settings;
  return (
    <Sheet visible={visible} title="More records" onClose={onClose}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
        <Tile testID="more-nursing" icon="🤱" label="Nursing" onPress={() => go('nursing')} />
        <Tile icon="🌙" label={sleeping ? 'Wake up' : 'Sleep'} onPress={() => go('sleep')} />
        <Tile icon="⏰" label="Last wake" sub={sleeping ? 'Asleep now' : lastWake ? fmtClock(lastWake.ended_at!) : '—'} onPress={() => (sleeping ? go('sleep') : k.say(lastWake ? `Woke at ${fmtClock(lastWake.ended_at!)}` : 'No wake-up recorded yet'))} />
        <Tile icon="🌡️" label="Temperature" onPress={() => go('temp')} />
        <Tile testID="more-drops" icon="☀️" label="Drops" onPress={() => go('drops')} />
        {s.solidsOn ? <Tile icon="🥣" label="Solids" onPress={() => go('solids')} /> : null}
        <Tile icon="⚖️" label="Weight" onPress={() => go('weight')} />
        <Tile icon="📏" label="Length" onPress={() => go('length')} />
        <Tile icon="📝" label="Notes" onPress={() => go('note')} />
        {s.pumpInMore && !s.shortcuts.includes('pump') ? <Tile icon="💧" label="Pump" onPress={() => go('pump')} /> : null}
        {!s.shortcuts.includes('feed') ? <Tile icon="🍼" label="Bottle" onPress={() => go('feed')} /> : null}
        {!s.shortcuts.includes('diaper') ? <Tile icon="🧷" label="Diaper" onPress={() => go('diaper')} /> : null}
        {s.stashOn ? <Tile icon="🧊" label="Milk storage" onPress={() => { onClose(); nav.push('stash'); }} /> : null}
      </View>
      <Btn label="Edit shortcuts" kind="ghost" onPress={editShortcuts} />
      <Btn label="View care log" kind="soft" onPress={() => { onClose(); nav.setTab('log'); }} />
    </Sheet>
  );
}

function ShortcutsSheet(props: { visible: boolean; onClose: () => void }) {
  return props.visible ? <ShortcutsSheetForm {...props} /> : null;
}

function ShortcutsSheetForm({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const k = useKobbi();
  const [list, setList] = useState<Shortcut[]>(k.settings.shortcuts);
  const [replace, setReplace] = useState<number | null>(null);
  const move = (i: number, d: number) => {
    const n = [...list];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setList(n);
  };
  return (
    <Sheet visible={visible} title="Edit shortcuts" onClose={onClose}>
      <T sub>On your home screen · changes only your layout</T>
      {list.map((s, i) => (
        <ListRow key={s + i} title={`${i + 1} ${SC_LABEL[s]}`} sub={replace === i ? 'Choose replacement below' : 'Tap to replace'} onPress={() => setReplace(i)} right={
          <Row style={{ gap: 4 }}>
            {i > 0 ? <Chip small label="↑" onPress={() => move(i, -1)} /> : null}
            {i < list.length - 1 ? <Chip small label="↓" onPress={() => move(i, 1)} /> : null}
          </Row>
        } />
      ))}
      {replace !== null ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {ALL_SC.filter((x) => !list.includes(x)).map((x) => <Chip key={x} label={SC_LABEL[x]} onPress={() => { const n = [...list]; n[replace] = x; setList(n); setReplace(null); }} />)}
        </View>
      ) : null}
      <Row>
        <Btn label="Reset" kind="ghost" style={{ flex: 1 }} onPress={() => setList(['feed', 'diaper', 'pump'])} />
        <Btn label="Save layout" style={{ flex: 1 }} onPress={() => { k.setSettings({ shortcuts: list }); onClose(); }} />
      </Row>
    </Sheet>
  );
}

/* ---------------- reminders ---------------- */
function recipientLabel(k: ReturnType<typeof useKobbi>, r?: string) {
  if (!r || r === 'duty') return `On-duty caregiver${k.onDuty ? ` · ${k.onDuty.label}` : ''}`;
  if (r === 'all') return 'Everyone';
  return k.members.find((m) => m.id === r)?.label ?? 'On-duty caregiver';
}
function nextRecipient(k: ReturnType<typeof useKobbi>, r?: string) {
  const opts = ['duty', 'all', ...k.members.filter((m) => m.status === 'active' && m.role !== 'view').map((m) => m.id)];
  return opts[(opts.indexOf(r ?? 'duty') + 1) % opts.length];
}

function FeedReminderSheet(props: { visible: boolean; onClose: () => void; at: number | null }) {
  return props.visible ? <FeedReminderSheetForm {...props} /> : null;
}

function FeedReminderSheetForm({ visible, onClose, at }: { visible: boolean; onClose: () => void; at: number | null }) {
  const k = useKobbi();
  const rule = k.family?.prefs?.feed ?? {};
  const [when, setWhen] = useState<Date>(() => at ? new Date(at) : new Date(Date.now() + 3 * H));
  const [changed, setChanged] = useState(false);
  const [recipient, setRecipient] = useState(rule.recipient ?? 'duty');
  const [early, setEarly] = useState(rule.earlyCancel !== false);
  const [time, setTime] = useState(false);
  const save = async (extra: any = {}) => {
    await k.updatePrefs({ feed: { ...rule, recipient, earlyCancel: early, ...(changed ? { at: when.toISOString(), setAt: new Date().toISOString() } : {}), ...extra } as any });
    onClose();
  };
  return (
    <Sheet visible={visible} title="Feed reminder" onClose={onClose}>
      <ListRow title="Next milk feed" sub={rule.off ? 'Off' : fmtWhen(when)} onPress={() => setTime(true)} />
      <ListRow title="Notify" sub={recipientLabel(k, recipient)} onPress={() => setRecipient(nextRecipient(k, recipient))} right={<T sub>Change ›</T>} />
      <Toggle title="During naps" sub={k.settings.wakeToFeed ? 'Override on · newborn feeds still remind' : 'Defer unless override is enabled'} value={k.settings.wakeToFeed} onChange={(v) => k.setSettings({ wakeToFeed: v })} />
      <Toggle title="Early log" sub="Cancel this reminder if a feed is saved" value={early} onChange={setEarly} />
      <Row>
        <Btn label="Snooze 10 min" kind="ghost" style={{ flex: 1 }} onPress={() => save({ snoozeUntil: new Date(Date.now() + 10 * 60_000).toISOString() })} />
        <Btn label={rule.off ? 'Turn on' : 'Turn off'} kind="ghost" style={{ flex: 1 }} onPress={() => save({ off: !rule.off })} />
      </Row>
      <Btn testID="save-feed-rem" label="Save reminder" onPress={() => save({ snoozeUntil: null })} />
      <T sub size={12} center>Changes this family’s feed reminder. The diaper check keeps its own schedule.</T>
      <DateTimeSheet visible={time} value={when} allowFuture onClose={() => setTime(false)} onPick={(d) => { setWhen(d); setChanged(true); }} title="Next milk feed" />
    </Sheet>
  );
}

function DiaperReminderSheet(props: { visible: boolean; onClose: () => void; at: number | null }) {
  return props.visible ? <DiaperReminderSheetForm {...props} /> : null;
}

function DiaperReminderSheetForm({ visible, onClose, at }: { visible: boolean; onClose: () => void; at: number | null }) {
  const k = useKobbi();
  const rule = k.family?.prefs?.diaper ?? {};
  const [every, setEvery] = useState(rule.everyH ?? 3);
  const [recipient, setRecipient] = useState(rule.recipient ?? 'duty');
  const save = async (extra: any = {}) => {
    await k.updatePrefs({ diaper: { ...rule, everyH: every, recipient, ...extra } });
    onClose();
  };
  return (
    <Sheet visible={visible} title="Diaper check" onClose={onClose}>
      <T>{rule.off ? 'Reminder off' : at ? `Next check at ${fmtClock(new Date(at).toISOString())}` : 'Starts after the first change'}</T>
      <T bold>Remind every</T>
      <Row>{[2, 3, 4].map((h) => <Chip key={h} label={`${h} hours`} on={every === h} onPress={() => setEvery(h)} />)}</Row>
      <ListRow title="Notify" sub={recipientLabel(k, recipient)} onPress={() => setRecipient(nextRecipient(k, recipient))} right={<T sub>Change ›</T>} />
      <Row>
        <Btn label="Snooze 10 min" kind="ghost" style={{ flex: 1 }} onPress={() => save({ snoozeUntil: new Date(Date.now() + 10 * 60_000).toISOString() })} />
        <Btn label={rule.off ? 'Turn on' : 'Turn off'} kind="ghost" style={{ flex: 1 }} onPress={() => save({ off: !rule.off })} />
      </Row>
      <Btn label="Save reminder" onPress={() => save({ snoozeUntil: null })} />
    </Sheet>
  );
}

/* ---------------- notifications inbox ---------------- */
interface Note { id: string; at: string; title: string; sub: string; cat: 'care' | 'family' | 'monitor'; go?: () => void }
const READ_KEY = 'kobbi:read:v1';
let readIds = new Set<string>();
AsyncStorage.getItem(READ_KEY).then((x) => { if (x) readIds = new Set(JSON.parse(x)); });

function useNotes(): Note[] {
  const tick = useTick(60_000);
  const k = useKobbi();
  const nav = useNav();
  return useMemo(() => {
    const out: Note[] = [];
    const since = tick - 3 * 86400000;
    for (const e of k.events) {
      const ts = new Date(e.started_at).getTime();
      if (ts < since) break;
      if (e.member_id === k.meId) continue;
      if (e.type === 'duty') out.push({ id: e.id, at: e.started_at, title: 'Shift accepted', sub: `${memberName(k.members, e.member_id)} took over at ${fmtClock(e.started_at)}`, cat: 'family' });
      else if (e.type === 'temp' && e.data?.c >= 38) out.push({ id: e.id, at: e.started_at, title: `Temperature ${e.data.c} °C recorded`, sub: `${memberName(k.members, e.member_id)} · ${fmtClock(e.started_at)}`, cat: 'care', go: () => nav.push('editRecord', { id: e.id }) });
      else if (CARE_TYPES.has(e.type)) {
        const d = describe(e);
        out.push({ id: e.id, at: e.started_at, title: e.type === 'supplement' ? 'Baby drops recorded' : d.title, sub: `${memberName(k.members, e.member_id)} · ${fmtClock(e.started_at)}`, cat: 'care', go: () => nav.push('editRecord', { id: e.id }) });
      }
    }
    for (const h of k.handovers) {
      if (new Date(h.created_at).getTime() < since) continue;
      const from = memberName(k.members, h.from_member), to = memberName(k.members, h.to_member);
      if (h.status === 'pending' && h.to_member === k.meId) out.push({ id: h.id, at: h.created_at, title: 'Handover request', sub: `${from} asks you to take over`, cat: 'family', go: () => nav.reset('home') });
      else if (h.status === 'declined' && h.from_member === k.meId) out.push({ id: h.id + 'd', at: h.responded_at ?? h.created_at, title: 'Handover declined', sub: `${to} can't take over right now — you stay on duty`, cat: 'family' });
    }
    if (k.isAdmin) for (const m of k.members.filter((x) => x.status === 'pending')) out.push({ id: 'join' + m.id, at: m.created_at ?? new Date().toISOString(), title: 'Family invitation', sub: `${m.label} · Pending approval`, cat: 'family', go: () => nav.push('family') });
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [k.events, k.handovers, k.members, k.isAdmin, k.meId, tick, nav]);
}
function useUnread() {
  const k = useKobbi();
  return useNotes().filter((n) => new Date(n.at).getTime() > k.settings.readAt && !readIds.has(n.id)).length;
}

export function NotificationsScreen() {
  const k = useKobbi();
  const nav = useNav();
  const [f, setF] = useState<'all' | 'care' | 'family' | 'monitor'>('all');
  const [, force] = useState(0);
  const tick = useTick(15_000);
  const mons = useMonitors().list ?? [];
  const monNotes: Note[] = mons.filter((m) => m.settings?.offlineAlert !== false && m.last_seen && !m.privacy && tick - new Date(m.last_seen).getTime() > 60_000 && tick - new Date(m.last_seen).getTime() < 86400000)
    .map((m) => ({ id: `mon-${m.id}-${m.last_seen}`, at: new Date(new Date(m.last_seen!).getTime() + 60_000).toISOString(), title: 'Camera offline', sub: `${m.name} · last image ${fmtClock(m.last_seen!)}`, cat: 'monitor' as const, go: () => nav.push('sleep', { tab: 'monitor' }) }));
  const notes = [...useNotes(), ...monNotes].sort((a, b) => b.at.localeCompare(a.at)).filter((n) => f === 'all' || n.cat === f);
  const unread = (n: Note) => new Date(n.at).getTime() > k.settings.readAt && !readIds.has(n.id);
  const groups: [string, Note[]][] = [['Today', notes.filter((n) => isToday(n.at))], ['Earlier', notes.filter((n) => !isToday(n.at))]];
  return (
    <Page>
      <Header title="Notifications" onBack={nav.pop} />
      <Seg options={[['all', 'All'], ['care', 'Care'], ['family', 'Family'], ['monitor', 'Monitor']]} value={f} onChange={setF} />
      {groups.map(([g, list]) => list.length ? (
        <View key={g} style={{ gap: 8 }}>
          <T bold>{g}</T>
          {list.map((n) => (
            <ListRow key={n.id} title={n.title} sub={n.sub} icon={unread(n) ? '●' : ' '} onPress={() => {
              readIds.add(n.id);
              AsyncStorage.setItem(READ_KEY, JSON.stringify([...readIds].slice(-500)));
              force((x) => x + 1);
              n.go?.();
            }} />
          ))}
        </View>
      ) : null)}
      {!notes.length ? <Empty text={f === 'monitor' ? 'No monitor alerts. Camera events appear here when a monitor is connected.' : 'Nothing new.'} /> : null}
      <T bold>Preferences</T>
      <ListRow title="Notification settings" sub="Reminders, recipients and quiet hours" onPress={() => nav.push('features')} />
      <Btn label="Mark all as read" kind="ghost" onPress={() => k.setSettings({ readAt: Date.now() })} />
      <T sub size={12} center>Reading an alert doesn’t save a record or switch off future reminders.</T>
    </Page>
  );
}
