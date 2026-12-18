import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';

/* Weather chip on Home. Open-Meteo (no key). Location is only asked for when the person taps the chip. */
const KEY = 'kobbi:wx:v1';
interface Wx { lat: number; lon: number; at: number; temp?: number; code?: number; day?: boolean }

export function wxWord(code?: number, day = true) {
  if (code === undefined) return '';
  if (code === 0) return day ? 'Sunny' : 'Clear';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Foggy';
  if (code >= 51 && code <= 67) return 'Rainy';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Mild';
}
export const wxIcon = (code?: number, day = true) =>
  code === undefined ? '🌤️' : code === 0 ? (day ? '☀️' : '🌙') : code <= 2 ? '⛅' : code === 3 ? '☁️' : code >= 95 ? '⛈️' : code >= 51 ? '🌧️' : '🌫️';

async function fetchWx(lat: number, lon: number): Promise<Wx> {
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,is_day`);
  const j = await r.json();
  return { lat, lon, at: Date.now(), temp: Math.round(j.current?.temperature_2m), code: j.current?.weather_code, day: j.current?.is_day === 1 };
}

export function useWeather() {
  const [wx, setWx] = useState<Wx | null>(null);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then(async (x) => {
      if (!x) return;
      const w: Wx = JSON.parse(x);
      setWx(w);
      setAsked(true);
      if (Date.now() - w.at > 30 * 60_000) {
        try {
          const n = await fetchWx(w.lat, w.lon);
          setWx(n);
          AsyncStorage.setItem(KEY, JSON.stringify(n));
        } catch {}
      }
    });
  }, []);
  const enable = async () => {
    try {
      const p = await Location.requestForegroundPermissionsAsync();
      if (!p.granted) return false;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
      const n = await fetchWx(pos.coords.latitude, pos.coords.longitude);
      setWx(n);
      setAsked(true);
      await AsyncStorage.setItem(KEY, JSON.stringify(n));
      return true;
    } catch {
      return false;
    }
  };
  return { wx, asked, enable };
}
