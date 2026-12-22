// Sync practice shots from the owner's own private GitHub repo (the file the RangeX analyst keeps up to date).
// The one network request the app makes besides loading itself, and only after the user sets it up: a read of
// one file from api.github.com with the user's read-only token. Pure apart from the fetch passed in.

export const DEFAULT_PATH = 'rangex/shots.csv';
const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

// Accepts "owner/repo" or a github.com URL; returns "owner/repo" or ''.
export function cleanRepo(s) {
  const m = String(s || '').trim().replace(/\.git$/, '').match(/(?:github\.com[/:])?([A-Za-z0-9-]+\/[A-Za-z0-9._-]+)\/?$/);
  return m && REPO_RE.test(m[1]) ? m[1] : '';
}
export const cleanPath = s => String(s || '').trim().replace(/^\/+/, '') || DEFAULT_PATH;

// Returns { text } or { error } with a message the user can act on.
export async function fetchShots({ repo, path, token }, fetchImpl = fetch) {
  repo = cleanRepo(repo); path = cleanPath(path);
  if (!repo) return { error: 'Enter the repo as owner/name, for example yourname/golf-data.' };
  if (!token) return { error: 'Paste your GitHub access token first.' };
  const url = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  let r;
  try {
    r = await fetchImpl(url, { cache: 'no-store', headers: { Authorization: `Bearer ${token.trim()}`, Accept: 'application/vnd.github.raw+json', 'X-GitHub-Api-Version': '2022-11-28' } });
  } catch { return { error: 'Could not reach GitHub. Check your connection and try again.' }; }
  if (r.status === 401) return { error: 'GitHub did not accept the token. It may have expired: make a new one and paste it here.' };
  if (r.status === 403) return { error: 'GitHub refused the request. Check the token has read access to this repo\'s contents, or wait a few minutes if you synced many times in a row.' };
  if (r.status === 404) return { error: `GitHub could not find ${path} in ${repo}. Check the repo name and file path, and that the token is allowed to read this repo.` };
  if (!r.ok) return { error: `GitHub answered with an error (${r.status}). Try again later.` };
  const text = await r.text();
  if (!text.trim()) return { error: 'The file in your repo is empty.' };
  return { text };
}

// Write one file to the owner's data repo (the "Send diagnostics to Claude" button): needs the token's Contents
// permission set to Read and write. Returns { ok, url } or { error }.
export const DIAG_PATH = 'diagnostics/swing-lab.json';
export async function putFile({ repo, token }, path, text, message, fetchImpl = fetch) {
  repo = cleanRepo(repo);
  if (!repo || !token) return { error: 'Set up "Sync from your data repo" first (Data tab).' };
  const url = `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const headers = { Authorization: `Bearer ${token.trim()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  let sha;
  try {
    const r = await fetchImpl(url, { cache: 'no-store', headers });
    if (r.ok) sha = (await r.json()).sha;
    else if (r.status === 401) return { error: 'GitHub did not accept the token. It may have expired: make a new one on the Data tab.' };
  } catch { return { error: 'Could not reach GitHub. Check your connection and try again.' }; }
  const bytes = new TextEncoder().encode(text);
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  let r;
  try { r = await fetchImpl(url, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ message, content: btoa(bin), ...(sha ? { sha } : {}) }) }); }
  catch { return { error: 'Could not reach GitHub. Check your connection and try again.' }; }
  if (r.status === 401) return { error: 'GitHub did not accept the token. It may have expired: make a new one on the Data tab.' };
  if (r.status === 403 || r.status === 404) return { error: 'Your token can only read the repo. On github.com open the Swing Lab token (Settings, Developer settings, Fine-grained tokens), set Contents to "Read and write", save, then try again. The token itself stays the same.' };
  if (r.status === 409 || r.status === 422) return { error: 'GitHub was busy with the file. Try again in a moment.' };
  if (!r.ok) return { error: `GitHub answered with an error (${r.status}). Try again later.` };
  return { ok: true };
}

// Read one file of the data repo: { text }, { missing: true } or { error }.
export async function readFile({ repo, token }, path, fetchImpl = fetch) {
  let missing = false;
  const r = await fetchShots({ repo, token, path }, async (u, o) => { const x = await fetchImpl(u, o); missing = x.status === 404; return x; });
  return missing ? { missing: true } : r;
}
