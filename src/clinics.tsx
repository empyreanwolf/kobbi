import React, { useState } from 'react';
import { ActivityIndicator, Linking, Platform, View } from 'react-native';
import * as Location from 'expo-location';
import Svg, { Circle, Text as SText } from 'react-native-svg';
import { Btn, Card, Chip, Field, Row, T, useTheme } from './ui';
import { clinics } from './paedsEngage';

function filterClinics(query: string, area: string, allDay: boolean) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return clinics.filter((clinic) => {
    if (area && !clinic.area.split(' / ').includes(area)) return false;
    if (allDay && !/24\s*(hours|hrs)|12:00am – 12:00am/i.test(clinic.hours)) return false;
    const label = [clinic.name, clinic.area, clinic.address, clinic.phone].join(' ').toLowerCase();
    return words.every((word) => label.includes(word));
  });
}

const areas = Array.from(new Set(clinics.flatMap((clinic) => clinic.area.split(' / ')))).sort();

export interface Place { id: string; name: string; lat: number; lon: number; km: number; phone?: string; hours?: string; open24: boolean; kids: boolean; note?: string; verified?: boolean }

/* Verified Singapore paediatric emergency & urgent care (checked against hospital websites, Dec 2026). */
const SG_VERIFIED: Omit<Place, 'km'>[] = [
  { id: 'sg-kkh', name: "KK Women's and Children's Hospital — Children's Emergency", lat: 1.3106, lon: 103.8466, phone: '+6562255554', hours: '24 hours', open24: true, kids: true, note: "100 Bukit Timah Road, Basement 1, Children's Tower" },
  { id: 'sg-nuh', name: "National University Hospital — Children's Emergency", lat: 1.2937, lon: 103.7832, phone: '+6567725000', hours: '24 hours', open24: true, kids: true, note: '5 Lower Kent Ridge Road, Main Building, Level 1' },
  { id: 'sg-nuh-ucc', name: "NUH Children's Urgent Care Clinic @ Bukit Panjang", lat: 1.3800, lon: 103.7643, hours: 'Daily 2 PM – 8 PM', open24: false, kids: true, note: 'Junction 10, 1 Woodlands Road, #01-22 · walk-in, up to 18 years' },
];
function distKm(a: number, b: number, c: number, d: number) {
  const R = 6371, toR = Math.PI / 180;
  const x = Math.sin(((c - a) * toR) / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(((d - b) * toR) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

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
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('');
  const [showAreas, setShowAreas] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [limit, setLimit] = useState(8);
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const matches = filterClinics(query, area, allDay);
  const hospitals = SG_VERIFIED.map((p) => ({
    ...p, km: me ? distKm(me.lat, me.lon, p.lat, p.lon) : 0,
  })).sort((a, b) => a.km - b.km);

  async function locate() {
    setBusy(true);
    setErr('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setErr('Location permission is needed to calculate distances.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setMe({ lat: coords.latitude, lon: coords.longitude });
    } catch {
      setErr('Location unavailable. You can still browse all entries.');
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setQuery('');
    setArea('');
    setAllDay(false);
    setShowAreas(false);
    setLimit(8);
  }

  return (
    <Card>
      <Btn kind="danger" label={`📞 Emergency ${emergency}`} onPress={() => Linking.openURL(`tel:${emergency}`)} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Chip label="Singapore GPs" on={!urgent} onPress={() => setUrgent(false)} />
        <Chip label="Children’s emergency & urgent care" on={urgent} onPress={() => setUrgent(true)} />
      </Row>
      {urgent ? (
        <>
          <Btn kind="soft" label="Sort by distance" disabled={busy} onPress={locate} />
          {busy && <ActivityIndicator />}
          {err ? <T sub>{err}</T> : null}
          {me && <MiniMap me={me} places={hospitals} size={240} />}
          {hospitals.map((p, index) => (
            <View key={p.id} style={{ gap: 6 }}>
              <T bold>{index + 1}. {p.name}</T>
              <T sub>{p.note}</T>
              <T sub>{p.hours}{me ? ` · ${p.km.toFixed(1)} km straight line` : ''}</T>
              <Row>
                {p.phone && <Btn kind="ghost" label="Call" onPress={() => Linking.openURL(`tel:${p.phone}`)} />}
                <Btn label="Navigate" onPress={() => Linking.openURL(Platform.OS === 'ios'
                  ? `https://maps.apple.com/?daddr=${p.lat},${p.lon}`
                  : `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}`)} />
              </Row>
            </View>
          ))}
        </>
      ) : (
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
      )}
    </Card>
  );
}
