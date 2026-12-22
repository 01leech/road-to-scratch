// Analyse videos from a Google Drive folder. Opt-in: the user makes their own Google OAuth client (a client ID
// is not a secret), signs in with Google, and picks one folder. The app then only lists that folder and downloads
// the videos the user chooses; the analysis still runs on the device and nothing is ever uploaded.
// Sign-in uses Google's redirect flow (no Google script is loaded). Pure apart from the fetch passed in.

export const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const API = 'https://www.googleapis.com/drive/v3/files';
const ID_RE = /^[A-Za-z0-9_-]{10,}$/;

export const cleanClientId = s => { const v = String(s || '').trim(); return /^[\w-]+\.apps\.googleusercontent\.com$/.test(v) ? v : ''; };

// A folder link (drive.google.com/drive/folders/<id>, ...?id=<id>) or a bare ID gives { id }; anything else is a folder name.
export function folderRef(s) {
  const v = String(s || '').trim();
  if (!v) return null;
  const m = v.match(/\/folders\/([A-Za-z0-9_-]+)/) || v.match(/[?&]id=([A-Za-z0-9_-]+)/);
  if (m) return { id: m[1] };
  if (!/\s/.test(v) && ID_RE.test(v) && v.length >= 25) return { id: v };
  return { name: v };
}

export function authUrl({ clientId, redirect, state, hint }) {
  const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: 'token', scope: SCOPE, include_granted_scopes: 'true', state });
  if (hint) q.set('login_hint', hint);
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}

// Google sends the user back with #access_token=...&expires_in=...&state=... (or #error=...). Returns null if the hash isn't that.
export function readReturn(hash) {
  const h = String(hash || '').replace(/^#/, '');
  if (!/(^|&)(access_token|error)=/.test(h) || !/(^|&)state=/.test(h)) return null;
  const p = new URLSearchParams(h);
  if (p.get('error')) return { state: p.get('state'), error: p.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : `Google sign-in failed (${p.get('error')}).` };
  const scopes = (p.get('scope') || SCOPE).split(/\s+/);
  if (!scopes.includes(SCOPE)) return { state: p.get('state'), error: 'Google did not give read access to your Drive. Sign in again and tick the box that lets Swing Lab see your Drive files.' };
  return { state: p.get('state'), token: p.get('access_token'), exp: Date.now() + (+p.get('expires_in') || 3600) * 1000 - 60000 };
}

const ERR = {
  401: 'Your Google sign-in has run out (it lasts an hour). Sign in again.',
  403: 'Google refused the request. Check that the Google Drive API is turned on in your Google Cloud project, then sign in again.',
};
async function call(url, token, fetchImpl, opts = {}) {
  let r;
  try { r = await fetchImpl(url, { cache: 'no-store', ...opts, headers: { Authorization: `Bearer ${token}` } }); }
  catch { return { error: 'Could not reach Google Drive. Check your connection and try again.' }; }
  if (r.status === 401) return { error: ERR[401], expired: true };
  if (r.status === 403) return { error: ERR[403] };
  if (r.status === 404) return { error: 'That folder could not be found. Check the link, and that the folder is in the Google account you signed in with.', missing: true };
  if (!r.ok) return { error: `Google Drive answered with an error (${r.status}). Try again later.` };
  return { r };
}

// Find the folder from a link, ID or exact name. Returns { id, name } or { error }.
export async function findFolder(token, input, fetchImpl = fetch) {
  const ref = folderRef(input);
  if (!ref) return { error: 'Enter the folder\'s link or its name.' };
  if (ref.id) {
    const x = await call(`${API}/${encodeURIComponent(ref.id)}?fields=id,name,mimeType&supportsAllDrives=true`, token, fetchImpl);
    if (x.error) return x;
    const f = await x.r.json();
    if (f.mimeType !== 'application/vnd.google-apps.folder') return { error: 'That link is a file, not a folder. Copy the link of the folder that holds your videos.' };
    return { id: f.id, name: f.name };
  }
  const q = `mimeType='application/vnd.google-apps.folder' and trashed=false and name='${ref.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const x = await call(`${API}?${new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '10', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`, token, fetchImpl);
  if (x.error) return x;
  const { files = [] } = await x.r.json();
  if (!files.length) return { error: `No folder called "${ref.name}" was found in your Drive. Check the name, or paste the folder's link instead.` };
  if (files.length > 1) return { error: `There are ${files.length} folders called "${ref.name}". Paste the folder's link instead, so the app knows which one.` };
  return { id: files[0].id, name: files[0].name };
}

// Drive's short-lived thumbnail link (a still from the video), asked for a little larger. Only https Google image hosts.
export const thumbUrl = u => /^https:\/\/[a-z0-9.-]+\.(googleusercontent|google)\.com\//.test(u || '') ? u.replace(/=s\d+$/, '=s400') : '';

// EXIF time as Drive gives it ("2026:12:20 14:03:11", the phone's local time) -> ms, or 0.
export const exifTime = t => { const m = String(t || '').match(/^(\d{4}):(\d\d):(\d\d)[ T](\d\d):(\d\d):(\d\d)/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() || 0 : 0; };
export const isPhoto = f => /^image\//.test(f?.type || '') || /\.(jpe?g|png|heic|heif|webp)$/i.test(f?.name || '');
// Videos and pictures in the folder, newest first: [{ id, name, size, created, ms, type, photo }] or { error }.
// A picture is taken to be a photo or screenshot of the RangeX shot numbers.
export async function listVideos(token, folderId, fetchImpl = fetch) {
  const out = []; let page = '';
  for (let n = 0; n < 5; n++) {
    const q = new URLSearchParams({ q: `'${folderId}' in parents and trashed=false and (mimeType contains 'video/' or mimeType contains 'image/')`, fields: 'nextPageToken,files(id,name,size,createdTime,mimeType,thumbnailLink,videoMediaMetadata(durationMillis),imageMediaMetadata(time))', orderBy: 'createdTime desc', pageSize: '100', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
    if (page) q.set('pageToken', page);
    const x = await call(`${API}?${q}`, token, fetchImpl);
    if (x.error) return x;
    const j = await x.r.json();
    for (const f of j.files || []) { const photo = /^image\//.test(f.mimeType || ''); out.push({ id: f.id, name: f.name, size: +f.size || 0, created: (photo && exifTime(f.imageMediaMetadata?.time)) || Date.parse(f.createdTime) || 0, ms: +f.videoMediaMetadata?.durationMillis || 0, type: f.mimeType, thumb: thumbUrl(f.thumbnailLink), ...(photo ? { photo: true } : {}) }); }
    if (!(page = j.nextPageToken)) break;
  }
  return { files: out };
}

// Download one video as a File, reporting progress 0..1. Throws on failure (the analysis shows the message).
export async function download(token, f, { fetchImpl = fetch, onProgress, signal } = {}) {
  const x = await call(`${API}/${encodeURIComponent(f.id)}?alt=media&supportsAllDrives=true`, token, fetchImpl, { signal });
  if (x.error) { const e = new Error(x.error); e.expired = !!x.expired; throw e; }
  const r = x.r, total = +r.headers.get('content-length') || f.size || 0;
  let blob;
  if (r.body && total) {
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(Math.min(1, got / total)); }
    blob = new Blob(parts);
  } else blob = await r.blob();
  return new File([blob], f.name, { type: f.type || blob.type || 'video/mp4' });
}
