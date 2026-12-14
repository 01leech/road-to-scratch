// Repo sync: input cleanup and error messages, with a fake fetch (never touches the network).
import { cleanRepo, cleanPath, fetchShots, DEFAULT_PATH } from '../js/sync.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
ok(cleanRepo('me/golf-data') === 'me/golf-data' && cleanRepo('https://github.com/me/golf-data') === 'me/golf-data' && cleanRepo('https://github.com/me/golf-data.git') === 'me/golf-data', 'repo from name or URL');
ok(cleanRepo('golf-data') === '' && cleanRepo('') === '' && cleanRepo('me/../x y') === '', 'bad repo rejected');
ok(cleanPath('') === DEFAULT_PATH && cleanPath('/a/b.csv') === 'a/b.csv', 'path default and leading slash');
let seen;
const fake = (status, body = '') => async (url, opt) => { seen = { url, opt }; return { status, ok: status >= 200 && status < 300, text: async () => body }; };
let r = await fetchShots({ repo: 'me/golf-data', path: 'rangex/shots.csv', token: ' tok ' }, fake(200, 'Date,Club,Carry\n'));
ok(r.text && seen.url === 'https://api.github.com/repos/me/golf-data/contents/rangex/shots.csv' && seen.opt.headers.Authorization === 'Bearer tok' && /raw/.test(seen.opt.headers.Accept), 'reads the raw file with the token');
ok(/expired/.test((await fetchShots({ repo: 'a/b', token: 't' }, fake(401))).error), '401: token message');
ok(/could not find/.test((await fetchShots({ repo: 'a/b', token: 't' }, fake(404))).error), '404: not found message');
ok(/reach GitHub/.test((await fetchShots({ repo: 'a/b', token: 't' }, async () => { throw new Error('x'); })).error), 'offline message');
ok(/token/.test((await fetchShots({ repo: 'a/b', token: '' }, fake(200, 'x'))).error), 'no token: asks for one');
ok(/empty/.test((await fetchShots({ repo: 'a/b', token: 't' }, fake(200, '  '))).error), 'empty file');
process.exit(fail ? 1 : 0);
