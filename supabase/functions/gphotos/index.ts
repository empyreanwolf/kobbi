// Supabase Edge Function "gphotos": backs up Kobbi photos to the signed-in person's own Google Photos.
// Google only lets an app upload and see the items it created (scope photoslibrary.appendonly), so each
// parent's backup goes into a "Kobbi" album in their own library; the family keeps sharing through Kobbi.
// The Google refresh token is kept server-side only (table google_photos, no client access).
// Secrets: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (the same Web client used by Supabase's Google sign-in).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CID = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
const CSECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';
const API = 'https://photoslibrary.googleapis.com/v1';
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });

async function accessToken(refresh: string) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CID, client_secret: CSECRET, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error(j.error === 'invalid_grant' ? 'reconnect' : `Google token error: ${j.error_description ?? j.error ?? r.status}`);
  return j.access_token as string;
}

async function makeAlbum(token: string) {
  const r = await fetch(`${API}/albums`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ album: { title: 'Kobbi' } }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Couldn't create the Kobbi album: ${j.error?.message ?? r.status}`);
  return j.id as string;
}

async function create(token: string, uploadToken: string, fileName: string, description: string, albumId: string | null) {
  const r = await fetch(`${API}/mediaItems:batchCreate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...(albumId ? { albumId } : {}), newMediaItems: [{ description, simpleMediaItem: { uploadToken, fileName } }] }),
  });
  const j = await r.json();
  const st = j.newMediaItemResults?.[0]?.status;
  return { ok: r.ok && (!st || st.code === undefined || st.code === 0), status: r.status, message: j.error?.message ?? st?.message };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } } });
    const { data: u, error: ue } = await user.auth.getUser();
    if (ue || !u.user) return reply({ error: 'Sign in first' }, 401);
    const uid = u.user.id;
    const admin = createClient(URL_, SERVICE);
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;
    const configured = !!(CID && CSECRET);

    if (action === 'status') {
      const { data } = await admin.from('google_photos').select('connected_at,last_upload,last_error,uploads').eq('user_id', uid).maybeSingle();
      return reply({ configured, connected: !!data, ...(data ?? {}) });
    }
    if (!configured) return reply({ error: 'not_configured' }, 400);

    if (action === 'connect') {
      const refresh = String(body.refresh_token ?? '');
      if (!refresh) return reply({ error: 'Google did not send a refresh token. Remove Kobbi in your Google account permissions and connect again.' }, 400);
      const token = await accessToken(refresh);
      const album = await makeAlbum(token);
      const { error } = await admin.from('google_photos').upsert({ user_id: uid, refresh_token: refresh, album_id: album, connected_at: new Date().toISOString(), last_error: null });
      if (error) throw error;
      return reply({ ok: true });
    }

    if (action === 'disconnect') {
      const { data } = await admin.from('google_photos').select('refresh_token').eq('user_id', uid).maybeSingle();
      if (data?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(data.refresh_token)}`, { method: 'POST' }).catch(() => {});
      await admin.from('google_photos').delete().eq('user_id', uid);
      return reply({ ok: true });
    }

    if (action === 'upload') {
      const path = String(body.path ?? '');
      if (!/^[0-9a-f-]{36}\/[\w./-]+\.(jpe?g|png)$/i.test(path) || path.includes('..')) return reply({ error: 'Bad photo path' }, 400);
      const { data: row } = await admin.from('google_photos').select('*').eq('user_id', uid).maybeSingle();
      if (!row) return reply({ error: 'not_connected' }, 400);
      // download with the person's own rights, so only their family's photos can be copied
      const dl = await user.storage.from('photos').download(path);
      if (dl.error || !dl.data) return reply({ error: "That photo can't be opened" }, 403);
      const bytes = new Uint8Array(await dl.data.arrayBuffer());
      const mime = /png$/i.test(path) ? 'image/png' : 'image/jpeg';
      const fileName = String(body.name ?? '').replace(/[^\w .-]/g, '').slice(0, 80) || path.split('/').pop()!;
      const description = String(body.description ?? 'Saved from Kobbi').slice(0, 900);
      let token: string;
      try {
        token = await accessToken(row.refresh_token);
      } catch (e) {
        const msg = String((e as Error).message);
        await admin.from('google_photos').update({ last_error: msg === 'reconnect' ? 'Google access was removed. Connect again.' : msg }).eq('user_id', uid);
        return reply({ error: msg === 'reconnect' ? 'reconnect' : msg }, 400);
      }
      const up = await fetch(`${API}/uploads`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'X-Goog-Upload-Content-Type': mime, 'X-Goog-Upload-Protocol': 'raw', 'X-Goog-Upload-File-Name': fileName },
        body: bytes,
      });
      const uploadToken = await up.text();
      if (!up.ok) throw new Error(`Google upload failed (${up.status})`);
      let album: string | null = row.album_id;
      let res = await create(token, uploadToken, fileName, description, album);
      if (!res.ok && album) {
        // the album may have been deleted in Google Photos: make a new one and try again
        album = await makeAlbum(token).catch(() => null);
        res = await create(token, uploadToken, fileName, description, album);
      }
      if (!res.ok) throw new Error(`Google Photos refused the photo: ${res.message ?? res.status}`);
      await admin.from('google_photos').update({ album_id: album, last_upload: new Date().toISOString(), last_error: null, uploads: (row.uploads ?? 0) + 1 }).eq('user_id', uid);
      return reply({ ok: true });
    }
    return reply({ error: 'Unknown action' }, 400);
  } catch (e) {
    return reply({ error: String((e as Error).message ?? e) }, 500);
  }
});
