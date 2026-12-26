import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';
import * as Location from 'expo-location';
import Svg, { Circle, Text as SText } from 'react-native-svg';
import { Btn, Card, Chip, Field, Row, Seg, T, useTheme } from './ui';
import { sb } from './store';
import { clinics } from './paedsEngage';

/* In-app "Care & Clinics" finder using free OpenStreetMap data (no API key).
 * Opening hours in OSM are community-entered: we show "Open 24/7" when tagged so, otherwise the posted hours. */

type Kind = 'gp' | 'peds' | 'h24' | 'er';
const KINDS: { k: Kind; label: string }[] = [
  { k: 'gp', label: '🩺 GP clinics' },
  { k: 'peds', label: '👩‍⚕️ Pediatricians' },
  { k: 'h24', label: '🕐 24-hour clinics' },
  { k: 'er', label: "🚑 Children's / A&E" },
];

export interface Place { id: string; name: string; lat: number; lon: number; km: number; phone?: string; hours?: string; open24: boolean; kids: boolean; note?: string; verified?: boolean }

/* Verified Singapore paediatric emergency & urgent care (checked against hospital websites, Dec 2026). */
const SG_VERIFIED: (Omit<Place, 'km'> & { kinds: Kind[]; note: string })[] = [
  { id: 'sg-kkh', name: "KK Women's and Children's Hospital — Children's Emergency", lat: 1.3106, lon: 103.8466, phone: '+6562255554', hours: '24 hours', open24: true, kids: true, kinds: ['er', 'h24', 'peds'], note: "100 Bukit Timah Road, Basement 1, Children's Tower" },
  { id: 'sg-nuh', name: "National University Hospital — Children's Emergency", lat: 1.2937, lon: 103.7832, phone: '+6567725000', hours: '24 hours', open24: true, kids: true, kinds: ['er', 'h24', 'peds'], note: '5 Lower Kent Ridge Road, Main Building, Level 1' },
  { id: 'sg-nuh-ucc', name: "NUH Children's Urgent Care Clinic @ Bukit Panjang", lat: 1.3800, lon: 103.7643, hours: 'Daily 2 PM – 8 PM', open24: false, kids: true, kinds: ['peds'], note: 'Junction 10, 1 Woodlands Road, #01-22 · walk-in, up to 18 years' },
];
const inSG = (lat: number, lon: number) => lat > 1.15 && lat < 1.48 && lon > 103.6 && lon < 104.1;

const KIDS_RE = /child|kid|paed|pediat|baby|women.*child|kk /i;

function query(kind: Kind, lat: number, lon: number, r: number) {
  const a = `(around:${r},${lat},${lon})`;
  const body =
    kind === 'peds'
      ? `nwr["healthcare:speciality"~"paediatric|pediatric"]${a};nwr["amenity"~"clinic|doctors"]["name"~"child|paed|pediat|kid|baby",i]${a};`
      : kind === 'h24'
        ? `nwr["amenity"~"clinic|doctors|hospital"]["opening_hours"~"24/7"]${a};nwr["healthcare"~"clinic|doctor"]["opening_hours"~"24/7"]${a};`
        : `nwr["amenity"="hospital"]["emergency"="yes"]${a};nwr["amenity"="hospital"]["name"~"child|women|paed",i]${a};`;
  return `[out:json][timeout:25];(${body});out center tags 60;`;
}

function distKm(a: number, b: number, c: number, d: number) {
  const R = 6371, toR = Math.PI / 180;
  const x = Math.sin(((c - a) * toR) / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(((d - b) * toR) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function toPlaces(elements: any[], lat: number, lon: number): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    const la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon;
    if (!t.name || la == null) continue;
    const key = t.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `${e.type}${e.id}`, name: t.name, lat: la, lon: lo, km: distKm(lat, lon, la, lo),
      phone: t.phone || t['contact:phone'], hours: t.opening_hours, open24: /24\/7/.test(t.opening_hours ?? ''),
      kids: KIDS_RE.test(t.name) || /paediatric|pediatric/.test(t['healthcare:speciality'] ?? ''),
    });
  }
  return out;
}

const ALL_DAY = /24\s*(hours|hrs)|12:00am – 12:00am/i;
/** Singapore GPs from the built-in directory, closest first. Works without the map service. */
function nearestGPs(lat: number, lon: number, allDay = false): Place[] {
  return clinics
    .filter((c) => !allDay || ALL_DAY.test(c.hours))
    .map((c) => ({ id: `gp-${c.name}-${c.address}`, name: c.name, lat: c.lat, lon: c.lon, km: distKm(lat, lon, c.lat, c.lon), phone: `+65${c.phone}`, hours: `${c.hours} (2024 list, call first)`, open24: false, kids: false, note: c.address }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 12);
}

/** Returns verified local places plus live OpenStreetMap results (live part may fail when map servers are busy). */
export async function findPlaces(kind: Kind, lat: number, lon: number): Promise<{ places: Place[]; liveError?: string }> {
  if (kind === 'gp') return inSG(lat, lon) ? { places: nearestGPs(lat, lon) } : { places: [], liveError: 'The GP list covers Singapore only. Try the other types, or use Maps search.' };
  const listed = kind === 'h24' && inSG(lat, lon) ? nearestGPs(lat, lon, true) : [];
  const verified: Place[] = inSG(lat, lon)
    ? SG_VERIFIED.filter((p) => p.kinds.includes(kind)).map(({ kinds, ...p }) => ({ ...p, verified: true, km: distKm(lat, lon, p.lat, p.lon) }))
    : [];
  let live: Place[] = [];
  let liveError: string | undefined;
  try {
    if (sb) {
      const call = sb.functions.invoke('places', { body: { kind, lat, lon } });
      const timeout = new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 20000));
      const { data, error } = await Promise.race([call, timeout]);
      if (error) throw error;
      live = toPlaces(data?.elements ?? [], lat, lon);
    } else {
      const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query(kind, lat, lon, 15000)) });
      live = toPlaces((await res.json()).elements ?? [], lat, lon);
    }
  } catch {
    liveError = 'Live map search is busy right now — showing checked places only. Tap GP clinics for the closest GPs, or try again soon.';
  }
  const names = new Set(verified.map((v) => v.name.toLowerCase()));
  const merged = [...verified, ...listed, ...live.filter((p) => !listed.some((v) => distKm(v.lat, v.lon, p.lat, p.lon) < 0.05) && !names.has(p.name.toLowerCase()) && !verified.some((v) => distKm(v.lat, v.lon, p.lat, p.lon) < 0.15))];
  merged.sort((x, y) => (x.verified !== y.verified && kind === 'er' ? (x.verified ? -1 : 1) : (kind === 'er' && x.kids !== y.kids ? (x.kids ? -1 : 1) : x.km - y.km)));
  return { places: merged.slice(0, 12), liveError: live.length ? undefined : liveError };
}

const travel = (km: number) => {
  const drive = Math.max(3, Math.round((km * 1.3) / 0.5)); // ~30 km/h city driving, road factor 1.3
  return km < 1.2 ? `~${Math.round((km * 1.3 * 60) / 5)} min walk` : `~${drive} min drive`;
};

/** Small in-app map: you in the middle, numbered places around you by direction and distance. */
function MiniMap({ me, places, size }: { me: { lat: number; lon: number }; places: Place[]; size: number }) {
  const t = useTheme();
  if (!places.length) return null;
  const max = Math.max(...places.map((p) => p.km), 0.5);
  const c = size / 2, r = c - 14;
  const kx = Math.cos((me.lat * Math.PI) / 180) * 111.32;
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={c - 2} fill={t.card} stroke={t.border} />
        <Circle cx={c} cy={c} r={r / 2} fill="none" stroke={t.border} strokeDasharray="4 4" />
        <SText x={c} y={12} fontSize={10} fill={t.sub} textAnchor="middle">N</SText>
        {places.map((p, i) => {
          const x = c + (((p.lon - me.lon) * kx) / max) * r;
          const y = c - (((p.lat - me.lat) * 110.57) / max) * r;
          return (
            <React.Fragment key={p.id}>
              <Circle cx={x} cy={y} r={9} fill={p.open24 ? '#5FA56B' : t.text} />
              <SText x={x} y={y + 3.5} fontSize={10} fill={t.card} textAnchor="middle" fontWeight="bold">{i + 1}</SText>
            </React.Fragment>
          );
        })}
        <Circle cx={c} cy={c} r={7} fill={t.accent} stroke="#fff" strokeWidth={2} />
      </Svg>
      <T sub size={10}>You’re in the middle · outer ring ≈ {max.toFixed(1)} km · green = open 24/7</T>
    </View>
  );
}

/** Live search around the phone's location, sorted by distance. */
function Nearby() {
  const t = useTheme();
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [list, setList] = useState<Place[]>([]);

  const run = async (k: Kind) => {
    setKind(k); setBusy(true); setErr(null); setList([]);
    try {
      let pos = me;
      if (!pos) {
        const p = await Location.requestForegroundPermissionsAsync();
        if (!p.granted) throw new Error('Location is off. Turn it on for Kobbi to see what is nearby.');
        const g = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        pos = { lat: g.coords.latitude, lon: g.coords.longitude };
        setMe(pos);
      }
      const quick = inSG(pos.lat, pos.lon)
        ? SG_VERIFIED.filter((p) => p.kinds.includes(k)).map(({ kinds, ...p }) => ({ ...p, verified: true, km: distKm(pos!.lat, pos!.lon, p.lat, p.lon) }))
        : [];
      setList(quick); // verified places show instantly; live results follow
      const r = await findPlaces(k, pos.lat, pos.lon);
      setList(r.places);
      if (r.liveError) setErr(r.liveError);
    } catch (e: any) {
      const m = e?.message ?? String(e);
      setErr(/fetch|network/i.test(m) ? "Couldn't reach the map service. Check your internet, or use the Maps search below." : m);
    } finally {
      setBusy(false);
    }
  };

  const navigate = (p: Place) => {
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${p.lat},${p.lon}&q=${encodeURIComponent(p.name)}`
      : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`;
    Linking.openURL(url);
  };

  return (
    <>
      <T sub size={12} bold>CARE & CLINICS NEAR YOU</T>
      {!kind ? <T sub size={13}>Pick a type to see the closest places. Kobbi asks for your location once.</T> : null}
      <Row style={{ flexWrap: 'wrap' }}>
        {KINDS.map((x) => <Chip key={x.k} label={x.label} on={kind === x.k} onPress={() => run(x.k)} />)}
      </Row>
      {busy && <Row><ActivityIndicator color={t.accent} /><T sub size={12}>Searching more places nearby…</T></Row>}
      {err && <T sub size={13}>⚠️ {err}</T>}
      {kind && !busy && !err && list.length === 0 && <T sub size={13}>Nothing found nearby in the map data. Use the Maps search below.</T>}
      {me && list.length > 0 && <MiniMap me={me} places={list} size={240} />}
      {list.map((p, i) => (
        <View key={p.id} style={{ borderTopWidth: 1, borderColor: t.border, paddingTop: 10, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <T bold style={{ flex: 1 }}>{i + 1}. {p.name}{p.kids ? ' 👶' : ''}{p.verified ? ' ✅' : ''}</T>
            <T sub size={12}>{p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1)} km`}</T>
          </Row>
          {p.note ? <T sub size={12}>{p.note}</T> : null}
          <T sub size={12}>{travel(p.km)} · {p.open24 ? '🟢 Open 24/7' : p.hours ? `Hours: ${p.hours}` : 'Hours not listed — call ahead'}</T>
          <Row>
            {p.phone && <Btn kind="ghost" label="📞 Call" style={{ flex: 1, minHeight: 40 }} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, '')}`)} />}
            <Btn label="🧭 Navigate" style={{ flex: 1, minHeight: 40 }} onPress={() => navigate(p)} />
          </Row>
        </View>
      ))}
      {kind && (
        <Btn kind="ghost" label="Search Google Maps instead" onPress={() => Linking.openURL(`https://www.google.com/maps/search/${encodeURIComponent((kind === 'gp' ? 'GP clinic' : kind === 'peds' ? 'pediatrician' : kind === 'h24' ? '24 hour clinic' : "children's emergency") + ' open now')}${me ? `/@${me.lat},${me.lon},14z` : ''}`)} />
      )}
      <T sub size={10}>✅ = checked against the hospital’s website. Other results: map data © OpenStreetMap contributors; GP positions contain information from OneMap; hours may be out of date — call ahead.</T>
    </>
  );
}

/* ---------------- Singapore GP directory (works offline) ---------------- */
const clinicLabels = clinics.map(c => [c.name, c.area, c.address, c.phone].join(' ').toLowerCase());
function filterClinics(query: string, area: string, allDay: boolean) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return clinics.filter((clinic, index) => {
    if (area && !clinic.area.split(' / ').includes(area)) return false;
    if (allDay && !ALL_DAY.test(clinic.hours)) return false;
    const label = clinicLabels[index];
    return words.every((word) => label.includes(word));
  });
}

const areas = Array.from(new Set(clinics.flatMap((clinic) => clinic.area.split(' / ')))).sort();

function Directory() {
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('');
  const [showAreas, setShowAreas] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [limit, setLimit] = useState(8);
  const matches = useMemo(() => filterClinics(query, area, allDay), [query, area, allDay]);
  function reset() {
    setQuery('');
    setArea('');
    setAllDay(false);
    setShowAreas(false);
    setLimit(8);
  }
  return (
    <>
      <T sub size={13}>PaedsENGAGE GP directory · 21 Oct 2024. Hours and contacts may have changed. Call before visiting to confirm GP availability.</T>
      <Field label="Find a GP" placeholder="Clinic, street, area, postal code or phone" value={query}
        onChangeText={(value) => { setQuery(value); setLimit(8); }} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Chip label={area || 'All areas'} on={!!area || showAreas} onPress={() => setShowAreas(!showAreas)} />
        <Chip label="Listed as 24h" on={allDay} onPress={() => { setAllDay(!allDay); setLimit(8); }} />
        <Btn small kind="ghost" label="Reset" onPress={reset} />
      </Row>
      {showAreas && (
        <Row style={{ flexWrap: 'wrap' }}>
          {['', ...areas].map((item) => (
            <Chip small key={item || 'all'} label={item || 'All areas'} on={area === item}
              onPress={() => { setArea(item); setShowAreas(false); setLimit(8); }} />
          ))}
        </Row>
      )}
      <T bold>{matches.length ? `${matches.length} matching ${matches.length === 1 ? 'clinic' : 'clinics'}` : 'No matches. Try another area or reset filters.'}</T>
      {matches.slice(0, limit).map((clinic) => (
        <View key={clinic.name + clinic.address} style={{ gap: 5, paddingVertical: 8 }}>
          <T bold>{clinic.name}</T>
          <T sub>{clinic.area} · {clinic.address}</T>
          <T sub size={13}>2024 hours · {clinic.hours}</T>
          <Row style={{ flexWrap: 'wrap' }}>
            <Btn small label={`Call ${clinic.phone}`} onPress={() => Linking.openURL(`tel:+65${clinic.phone}`)} />
            <Btn small kind="ghost" label="Google Maps ↗" onPress={() => Linking.openURL(
              'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${clinic.name} ${clinic.address} Singapore`)
            )} />
          </Row>
        </View>
      ))}
      {matches.length > limit && <Btn kind="soft" label="Show more" onPress={() => setLimit(limit + 8)} />}
    </>
  );
}

export function ClinicFinder({ emergency }: { emergency: string }) {
  const [tab, setTab] = useState<'near' | 'list'>('near');
  return (
    <Card>
      <Btn kind="danger" label={`📞 Emergency ${emergency}`} onPress={() => Linking.openURL(`tel:${emergency}`)} />
      <Seg options={[['near', 'Nearby now'], ['list', 'Find a GP']]} value={tab} onChange={setTab} />
      {tab === 'near' ? <Nearby /> : <Directory />}
    </Card>
  );
}
