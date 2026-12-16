// Supabase Edge Function "places" (deployed, v4): nearby care finder.
// Queries OpenStreetMap Overpass mirrors server-side with fallback; the app shows verified SG places instantly
// and merges these live results when the map servers respond.
const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};

function query(kind: string, lat: number, lon: number, r: number) {
  const a = `(around:${r},${lat},${lon})`;
  const body = kind === 'peds'
    ? `nwr["healthcare:speciality"~"paediatric|pediatric"]${a};nwr["amenity"~"^(clinic|doctors)$"]["name"~"[Cc]hild|[Pp]aed|[Pp]ediat|[Kk]id|[Bb]aby"]${a};`
    : kind === 'h24'
    ? `nwr["amenity"~"^(clinic|doctors|hospital)$"]["opening_hours"="24/7"]${a};`
    : `nwr["amenity"="hospital"]["emergency"="yes"]${a};nwr["amenity"="hospital"]["name"~"[Cc]hild|[Ww]omen|[Pp]aed"]${a};`;
  return `[out:json][timeout:12];(${body});out center tags 60;`;
}

async function ask(q: string) {
  const errs: string[] = [];
  for (const m of MIRRORS) {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 7000);
      const r = await fetch(m, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(q),
        headers: { 'user-agent': 'Kobbi/1.0 (parenting app; github.com/empyreanwolf/kobbi)', 'content-type': 'application/x-www-form-urlencoded' },
        signal: c.signal,
      });
      clearTimeout(t);
      const txt = await r.text();
      if (r.ok && txt.trim().startsWith('{')) return JSON.parse(txt);
      errs.push(`${m} ${r.status}`);
    } catch (e) {
      errs.push(`${m} ${(e as Error).message}`);
    }
  }
  throw new Error('All map servers busy | ' + errs.join(' | '));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const { kind, lat, lon } = await req.json();
    if (!['peds', 'h24', 'er'].includes(kind) || typeof lat !== 'number' || typeof lon !== 'number') {
      return new Response(JSON.stringify({ error: 'bad request' }), { status: 400, headers: cors });
    }
    const j = await ask(query(kind, lat, lon, 15000));
    const elements = (j.elements ?? []).filter((e: any) => e.tags?.name);
    return new Response(JSON.stringify({ radius: 15000, elements }), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 502, headers: cors });
  }
});
