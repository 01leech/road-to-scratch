// Google Drive helpers with a fake fetch: node test/drive.mjs
import * as d from '../js/drive.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const res = (status, body, headers = {}) => ({ status, ok: status < 300, json: async () => body, headers: { get: k => headers[k.toLowerCase()] ?? null }, blob: async () => new Blob([body]) });

ok(d.cleanClientId(' 123-abc.apps.googleusercontent.com ') === '123-abc.apps.googleusercontent.com', 'client ID trimmed');
ok(d.cleanClientId('github_pat_x') === '', 'not a client ID');
ok(d.folderRef('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345?usp=sharing').id === '1AbCdEfGhIjKlMnOpQrStUvWxYz012345', 'folder link');
ok(d.folderRef('https://drive.google.com/open?id=1AbCdEfGhIjKlMnOpQrStUvWxYz0').id === '1AbCdEfGhIjKlMnOpQrStUvWxYz0', 'open?id link');
ok(d.folderRef('Swing videos').name === 'Swing videos' && d.folderRef('Swing').name === 'Swing', 'folder name');
ok(d.folderRef('') === null, 'empty');

const u = new URL(d.authUrl({ clientId: 'c.apps.googleusercontent.com', redirect: 'https://x.github.io/app/', state: 'st' }));
ok(u.host === 'accounts.google.com' && u.searchParams.get('response_type') === 'token' && u.searchParams.get('scope') === d.SCOPE && u.searchParams.get('redirect_uri') === 'https://x.github.io/app/', 'auth URL');

const back = d.readReturn('#access_token=ya29.T&token_type=Bearer&expires_in=3599&scope=' + encodeURIComponent(d.SCOPE) + '&state=st');
ok(back.token === 'ya29.T' && back.state === 'st' && back.exp > Date.now() + 3000000, 'token read from return');
ok(/cancelled/.test(d.readReturn('#error=access_denied&state=st').error), 'cancelled sign-in');
ok(/tick the box/.test(d.readReturn('#access_token=a&expires_in=3599&scope=email&state=st').error), 'Drive box left unticked');
ok(d.readReturn('#analyze') === null && d.readReturn('#session-abc') === null, 'normal app hashes ignored');

const calls = [];
const fake = routes => async (url, opts) => { calls.push({ url, auth: opts.headers.Authorization }); for (const [re, r] of routes) if (re.test(url)) return typeof r === 'function' ? r(url) : r; return res(404, {}); };
let f = await d.findFolder('T', 'Swing videos', fake([[/files\?/, res(200, { files: [{ id: 'F1', name: 'Swing videos' }] })]]));
ok(f.id === 'F1' && calls[0].auth === 'Bearer T' && decodeURIComponent(calls[0].url.replace(/\+/g, ' ')).includes("name='Swing videos'"), 'folder found by name');
f = await d.findFolder('T', "Bob's", fake([[/files\?/, res(200, { files: [] })]]));
ok(/No folder called/.test(f.error) && decodeURIComponent(calls.at(-1).url.replace(/\+/g, ' ')).includes("name='Bob\\'s'"), 'quote escaped, not found');
f = await d.findFolder('T', 'X', fake([[/files\?/, res(200, { files: [{ id: 1 }, { id: 2 }] })]]));
ok(/2 folders/.test(f.error), 'two folders with the name');
f = await d.findFolder('T', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345', fake([[/files\/1AbC/, res(200, { id: '1AbC', name: 'Range', mimeType: 'application/vnd.google-apps.folder' })]]));
ok(f.name === 'Range', 'folder found by link');
f = await d.findFolder('T', 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345', fake([[/files\/1AbC/, res(200, { id: '1AbC', name: 'a.mp4', mimeType: 'video/mp4' })]]));
ok(/not a folder/.test(f.error), 'file link refused');
f = await d.findFolder('T', 'X', fake([[/files/, res(401, {})]]));
ok(f.expired && /an hour/.test(f.error), 'expired sign-in');
f = await d.findFolder('T', 'X', async () => { throw new TypeError('net'); });
ok(/reach Google Drive/.test(f.error), 'offline');

let page = 0;
const l = await d.listVideos('T', 'F1', fake([[/files\?/, url => res(200, ++page === 1 ? { nextPageToken: 'p2', files: [{ id: 'v1', name: 'a.mov', size: '5000000', createdTime: '2026-12-14T10:00:00Z', mimeType: 'video/quicktime', videoMediaMetadata: { durationMillis: '12000' } }] } : { files: [{ id: 'v2', name: 'b.mp4', mimeType: 'video/mp4' }] })]]));
ok(l.files.length === 2 && l.files[0].ms === 12000 && l.files[0].size === 5e6 && page === 2 && calls.at(-1).url.includes('pageToken=p2'), 'videos listed over two pages');
ok(decodeURIComponent(calls.at(-1).url.replace(/\+/g, ' ')).includes("'F1' in parents and trashed=false and (mimeType contains 'video/' or mimeType contains 'image/')"), 'videos and pictures in the folder');
ok(!l.files[0].photo, 'a video is not a photo');
const lp = await d.listVideos('T', 'F1', fake([[/files\?/, res(200, { files: [{ id: 'p1', name: 'IMG_1.HEIC', mimeType: 'image/heic', createdTime: '2026-12-21T10:00:00Z', imageMediaMetadata: { time: '2026:12:20 14:03:11' } }, { id: 'p2', name: 'shot.png', mimeType: 'image/png', createdTime: '2026-12-21T10:00:00Z' }] })]]));
ok(lp.files[0].photo && lp.files[0].created === new Date(2026, 11, 20, 14, 3, 11).getTime(), 'photo dated by when it was taken');
ok(lp.files[1].photo && lp.files[1].created === Date.parse('2026-12-21T10:00:00Z'), 'screenshot without a taken time: upload time');
ok(d.isPhoto({ name: 'a.HEIC' }) && d.isPhoto({ type: 'image/png' }) && !d.isPhoto({ name: 'a.mov', type: 'video/quicktime' }), 'isPhoto');
ok(d.exifTime('nonsense') === 0, 'bad EXIF time');

const bytes = new Uint8Array(1000).fill(7); const prog = [];
const body = new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 400)); c.enqueue(bytes.slice(400)); c.close(); } });
const file = await d.download('T', { id: 'v1', name: 'a.mov', type: 'video/quicktime' }, { fetchImpl: fake([[/alt=media/, { status: 200, ok: true, body, headers: { get: k => k === 'content-length' ? '1000' : null } }]]), onProgress: p => prog.push(p) });
ok(file.name === 'a.mov' && file.size === 1000 && file.type === 'video/quicktime' && prog.at(-1) === 1 && prog.length === 2, 'download with progress');
let err = null; try { await d.download('T', { id: 'v1', name: 'a' }, { fetchImpl: fake([[/alt=media/, res(401, {})]]) }); } catch (e) { err = e; }
ok(err && err.expired, 'download with expired sign-in throws');
ok(d.thumbUrl('https://lh3.googleusercontent.com/drive-storage/AJQ=s220') === 'https://lh3.googleusercontent.com/drive-storage/AJQ=s400', 'thumbnail asked larger');
ok(d.thumbUrl('javascript:alert(1)') === '' && d.thumbUrl('https://evil.com/x.png') === '' && d.thumbUrl(undefined) === '', 'only Google thumbnail hosts');
console.log(fail ? `${fail} FAIL` : 'all ok');
process.exit(fail ? 1 : 0);
