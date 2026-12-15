import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';
import * as Location from 'expo-location';
import Svg, { Circle, Text as SText } from 'react-native-svg';
import { Btn, Card, Chip, Row, T, useTheme } from './ui';

/* In-app "Care & Clinics" finder using free OpenStreetMap data (no API key).
 * Opening hours in OSM are community-entered: we show "Open 24/7" when tagged so, otherwise the posted hours. */

type Kind = 'peds' | 'h24' | 'er';
const KINDS: { k: Kind; label: string }[] = [
  { k: 'peds', label: '👩‍⚕️ Pediatricians' },
  { k: 'h24', label: '🕐 24-hour clinics' },
  { k: 'er', label: "🚑 Children's / A&E" },
];

export interface Place { id: string; name: string; lat: number; lon: number; km: number; phone?: string; hours?: string; open24: boolean; kids: boolean }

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

export async function findPlaces(kind: Kind, lat: number, lon: number): Promise<Place[]> {
  for (const r of [5000, 15000, 40000]) {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(query(kind, lat, lon, r)),
    });
    if (!res.ok) throw new Error(`Map service busy (${res.status}). Try again in a minute.`);
    const j = await res.json();
    const seen = new Set<string>();
    const out: Place[] = [];
    for (const e of j.elements ?? []) {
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
    out.sort((x, y) => (kind === 'er' && x.kids !== y.kids ? (x.kids ? -1 : 1) : x.km - y.km));
    if (out.length >= 3 || r === 40000) return out.slice(0, 12);
  }
  return [];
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
      <T sub size={10}>You're in the middle · outer ring ≈ {max.toFixed(1)} km · green = open 24/7</T>
    </View>
  );
}

export function ClinicFinder({ emergency }: { emergency: string }) {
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
      setList(await findPlaces(k, pos.lat, pos.lon));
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
    <Card>
      <T sub size={12} bold>CARE & CLINICS NEAR YOU</T>
      <Row style={{ flexWrap: 'wrap' }}>
        {KINDS.map((x) => <Chip key={x.k} label={x.label} on={kind === x.k} onPress={() => run(x.k)} />)}
      </Row>
      {busy && <ActivityIndicator color={t.accent} />}
      {err && <T sub size={13}>⚠️ {err}</T>}
      {kind && !busy && !err && list.length === 0 && <T sub size={13}>Nothing found nearby in the map data. Use the Maps search below.</T>}
      {me && list.length > 0 && <MiniMap me={me} places={list} size={240} />}
      {list.map((p, i) => (
        <View key={p.id} style={{ borderTopWidth: 1, borderColor: t.border, paddingTop: 10, gap: 4 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <T bold style={{ flex: 1 }}>{i + 1}. {p.name}{p.kids ? ' 👶' : ''}</T>
            <T sub size={12}>{p.km < 1 ? `${Math.round(p.km * 1000)} m` : `${p.km.toFixed(1)} km`}</T>
          </Row>
          <T sub size={12}>{travel(p.km)} · {p.open24 ? '🟢 Open 24/7' : p.hours ? `Hours: ${p.hours}` : 'Hours not listed — call ahead'}</T>
          <Row>
            {p.phone && <Btn kind="ghost" label="📞 Call" style={{ flex: 1, minHeight: 40 }} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, '')}`)} />}
            <Btn label="🧭 Navigate" style={{ flex: 1, minHeight: 40 }} onPress={() => navigate(p)} />
          </Row>
        </View>
      ))}
      {kind && (
        <Btn kind="ghost" label="Search Google Maps instead" onPress={() => Linking.openURL(`https://www.google.com/maps/search/${encodeURIComponent((kind === 'peds' ? 'pediatrician' : kind === 'h24' ? '24 hour clinic' : "children's emergency") + ' open now')}${me ? `/@${me.lat},${me.lon},14z` : ''}`)} />
      )}
      <Btn kind="danger" label={`📞 Emergency ${emergency}`} onPress={() => Linking.openURL(`tel:${emergency}`)} />
      <T sub size={10}>Map data © OpenStreetMap contributors. Hours may be out of date — call ahead when you can.</T>
    </Card>
  );
}
