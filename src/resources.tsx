import {Extras} from './extras';
import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Page, useIsTop, useNav } from './nav';
import { Btn, Card, Chip, Empty, Field, Header, Row, T } from './ui';
import { useKobbi } from './store';
import { findGuides, topics, NEW_GUIDES } from './guides';

const SAVED_GUIDES = 'kobbi:saved-guides:v1';

export function useSavedGuides() {
  const k = useKobbi();
  const active = useIsTop();
  const [saved, setSaved] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const say = k.say;
    AsyncStorage.getItem(SAVED_GUIDES).then((raw) => {
      if (!live) return;
      const items = JSON.parse(raw ?? '[]');
      setSaved(Array.isArray(items) ? items : []);
      setReady(true);
    }).catch(() => {
      if (live) say('Couldn’t read saved guides. Reopen Resources to try again.');
    });
    return () => { live = false; };
  }, [active, k.say]);

  async function toggle(title: string) {
    if (!ready) return;
    const next = saved.includes(title) ? saved.filter((item) => item !== title) : [...saved, title];
    setReady(false);
    try {
      await AsyncStorage.setItem(SAVED_GUIDES, JSON.stringify(next));
      setSaved(next);
    } catch {
      k.say('Couldn’t save your changes on this device.');
    } finally {
      setReady(true);
    }
  }
  return { saved, toggle, ready };
}

export function ResourcesScreen() {
  const nav = useNav();
  const k = useKobbi();
  const { saved, toggle, ready } = useSavedGuides();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const [recent, setRecent] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [limit, setLimit] = useState(8);
  const results = findGuides(query, topic, savedOnly, saved).filter((guide) => !recent || NEW_GUIDES.includes(guide));
  const open = (url: string) => Linking.openURL(url).catch(() =>
    k.say(url.startsWith('tel:') ? 'Please dial ' + url.slice(4) : 'Couldn’t open the guide. Check your connection.')
  );
  function reset() {
    setQuery('');
    setTopic('');
    setSavedOnly(false);
    setRecent(false);
    setLimit(8);
  }
  return (
    <Page>
      <Header title="Parent resources" onBack={nav.pop} />
      <Card>
        <T bold>Singapore help lines</T>
        <T sub size={13}>For a life-threatening emergency in Singapore, call 995. Overseas, use the local emergency number.</T>
        <Row style={{ flexWrap: 'wrap' }}>
          <Btn small kind="danger" label="Ambulance 995" onPress={() => open('tel:995')} />
          <Btn small kind="soft" label="Mental health 1771" onPress={() => open('tel:1771')} />
          <Btn small kind="ghost" label="Clinics nearby" onPress={() => nav.push('clinics')} />
        </Row>
      </Card>
      {k.family && <Extras birth={k.family.baby_birth} open={open} clinics={()=>nav.push("clinics")}/>}
      <Field testID="resource-search" label="What do you need help with?" value={query}
        placeholder="Try jaundice, formula or paternity leave"
        onChangeText={(text) => { setQuery(text); setLimit(8); }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip small label="All" on={!topic && !savedOnly && !recent} onPress={reset} />
        <Chip small label={`New (${NEW_GUIDES.length})`} on={recent} onPress={() => {
          reset();
          setRecent(!recent);
        }} />
        <Chip small label={`Saved (${saved.length})`} on={savedOnly} onPress={() => {
          setTopic('');
          setQuery('');
          setRecent(false);
          setSavedOnly(!savedOnly);
          setLimit(8);
        }} />
        {topics.map((item) => (
          <Chip small key={item} label={item} on={topic === item} onPress={() => {
            setTopic(item === topic ? '' : item);
            setLimit(8);
          }} />
        ))}
      </View>
      <T bold>{results.length} {results.length === 1 ? 'guide' : 'guides'}{topic ? ' · ' + topic : ''}</T>
      <T sub size={12}>Browse and save on this device. Full articles open online. In Singapore, use the local help lines above even when a guide lists overseas numbers.</T>
      {!results.length && (
        <Card>
          <Empty text={savedOnly && !saved.length ? 'Tap Save on a guide to keep it here.' : 'No guides match these filters.'} />
          <Btn kind="soft" label="Browse all guides" onPress={reset} />
        </Card>
      )}
      {results.slice(0, limit).map((guide) => {
        const kept = saved.includes(guide.title);
        return (
          <Card key={guide.title}>
            <T sub size={12}>{guide.cat} · {guide.src}</T>
            <T bold>{guide.title}</T>
            <T size={14}>{guide.detail}</T>
            <Row style={{ flexWrap: 'wrap' }}>
              <Btn small label={guide.url.includes('.pdf') ? 'Open PDF ↗' : 'Open resource ↗'} onPress={() => open(guide.url)} />
              <Btn small disabled={!ready} kind={kept ? 'soft' : 'ghost'} label={kept ? 'Remove from saved' : 'Save'} onPress={() => toggle(guide.title)} />
            </Row>
          </Card>
        );
      })}
      {results.length > limit && <Btn kind="soft" label="More guides" onPress={() => setLimit(limit + 8)} />}
    </Page>
  );
}
