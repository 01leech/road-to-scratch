// The coach's inbox, Claude's side (the app's side is js/app.js; the formats are in js/inbox.js).
//
//   node tools/inbox.mjs next [--max 6]        pull the data repo, unpack the oldest waiting items (pictures as .jpg) and print them
//   node tools/inbox.mjs save ID FILE.json     check a result, add it to results/results.json and clear the item
//   node tools/inbox.mjs brief FILE.json       check and store the golfer's coach's brief and practice plan
//   node tools/inbox.mjs push                  commit and push the data repo
//   node tools/inbox.mjs status                what is waiting
//   node tools/inbox.mjs wait [--mins 115]     watch for new work and stop as soon as some arrives (run it in the background)
//
// Everything stays in the private data repo (checked out next to this one, or DATA_REPO=path).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { INBOX, CONTEXT_PATH, RESULTS_PATH, KINDS, problems, parseResults } from '../js/inbox.js';
import { FAULTS } from '../js/coach.js';

const DATA = path.resolve(process.env.DATA_REPO || path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'road-to-scratch-data'));
const args = process.argv.slice(2), cmd = args.shift();
const die = m => { console.error(m); process.exit(1); };
const git = (...a) => execFileSync('git', ['-C', DATA, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const pull = () => { try { git('pull', '--rebase', '--autostash', '-q'); } catch (e) { die('git pull failed: ' + (e.stderr || e.message)); } };
const at = p => path.join(DATA, p);
const ID = /^[a-z]+-[A-Za-z0-9-]+$/;
if (!fs.existsSync(DATA)) die(`No data repo at ${DATA}`);

function waiting() {
  if (!fs.existsSync(at(INBOX))) return [];
  return fs.readdirSync(at(INBOX)).filter(f => f.endsWith('.json') && f !== path.basename(CONTEXT_PATH)).map(f => {
    try { const d = JSON.parse(fs.readFileSync(at(`${INBOX}/${f}`), 'utf8')); const id = f.slice(0, -5); return ID.test(id) && KINDS.includes(d.kind) ? { ...d, id } : { id, broken: 'unknown kind or name' }; }
    catch (e) { return { id: f.slice(0, -5), broken: e.message }; }
  }).sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
const load = () => { if (!fs.existsSync(at(RESULTS_PATH))) return { v: 1, items: {} }; const t = fs.readFileSync(at(RESULTS_PATH), 'utf8'); if (!parseResults(t)) die(`${RESULTS_PATH} is damaged: fix it before saving`); return JSON.parse(t); };
const store = d => {
  const keep = Object.entries(d.items).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 400); // git history keeps the rest
  fs.mkdirSync(path.dirname(at(RESULTS_PATH)), { recursive: true });
  fs.writeFileSync(at(RESULTS_PATH), JSON.stringify({ v: 1, ...d, updated: new Date().toISOString(), items: Object.fromEntries(keep) }, null, 1));
};
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return die(`Can't read ${f}: ${e.message}`); } };
const check = (kind, r) => { const p = problems(kind, r, { faultIds: Object.keys(FAULTS) }); if (p.length) die('Not saved:\n- ' + p.join('\n- ')); };

if (cmd === 'wait') {
  const mi = args.indexOf('--mins'), end = Date.now() + (mi >= 0 ? +args[mi + 1] : 115) * 60000, every = +process.env.INBOX_EVERY || 20000;
  const lock = path.join(DATA, '.git', 'coach-wait'), alive = p => { try { process.kill(p, 0); return true; } catch { return false; } };
  const old = fs.existsSync(lock) ? +fs.readFileSync(lock, 'utf8') : 0;
  if (old && alive(old)) { console.log('ALREADY WATCHING'); process.exit(0); }
  fs.writeFileSync(lock, String(process.pid)); process.on('exit', () => fs.rmSync(lock, { force: true }));
  const count = () => { // looks at GitHub's copy only: the checkout may be in use
    try { git('fetch', '-q', 'origin', 'main'); return git('ls-tree', '--name-only', 'origin/main', INBOX + '/').split('\n').filter(f => f.endsWith('.json') && f !== CONTEXT_PATH).length; } catch { return 0; }
  };
  const sleep = ms => new Promise(f => setTimeout(f, ms));
  for (;;) {
    if (count()) { await sleep(every); console.log(`NEW WORK: ${count()} waiting. Handle it now, then start the watch again.`); process.exit(0); }
    if (Date.now() + every > end) { console.log('NOTHING CAME. Do nothing: the next scheduled check starts the watch again.'); process.exit(0); }
    await sleep(every);
  }
} else if (cmd === 'next' || cmd === 'status') {
  pull();
  const all = waiting(), broken = all.filter(x => x.broken), ok = all.filter(x => !x.broken);
  if (!all.length) { console.log('INBOX EMPTY'); process.exit(0); }
  console.log(`${ok.length} waiting: ${KINDS.map(k => [k, ok.filter(x => x.kind === k).length]).filter(x => x[1]).map(([k, n]) => `${n} ${k}`).join(', ')}`);
  broken.forEach(x => console.log(`UNREADABLE inbox/${x.id}.json (${x.broken})`));
  if (cmd === 'status') process.exit(0);
  const mi = args.indexOf('--max'), max = mi >= 0 ? +args[mi + 1] : 6;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'coach-inbox-'));
  if (fs.existsSync(at(CONTEXT_PATH))) console.log(`The golfer's whole game: ${at(CONTEXT_PATH)}`);
  for (const x of ok.slice(0, max)) {
    console.log(`\n===== ${x.id} (${x.kind}, sent ${x.at}) =====`);
    if (x.text) console.log(x.text);
    if (x.reading) console.log('The phone read: ' + JSON.stringify(x.reading));
    if (x.question) console.log('The golfer asks: ' + x.question);
    if (x.lang && x.lang !== 'en') console.log(`Write every text in: ${x.lang === 'ko' ? 'Korean' : x.lang === 'zh' ? 'Simplified Chinese' : x.lang}`);
    (x.images || []).forEach((im, i) => { const f = path.join(work, `${x.id}-${i + 1}.jpg`); fs.writeFileSync(f, Buffer.from(im.b64, 'base64')); console.log(`Picture ${f}: ${im.label}`); });
  }
  if (ok.length > max) console.log(`\n${ok.length - max} more after these: run next again when these are saved.`);
} else if (cmd === 'save') {
  const [id, file] = args; if (!ID.test(id || '') || !file) die('save ID FILE.json');
  const item = waiting().find(x => x.id === id); if (!item || item.broken) die(`${id} is not waiting in the inbox`);
  const r = read(file); check(item.kind, r);
  if (item.question && !r.answer) die('Not saved:\n- answer: the golfer asked a question');
  const d = load();
  d.items[id] = { kind: item.kind, at: new Date().toISOString(), refs: item.refs || {}, r };
  store(d); fs.unlinkSync(at(`${INBOX}/${id}.json`));
  console.log(`Saved ${id}. ${waiting().filter(x => !x.broken).length} still waiting.`);
} else if (cmd === 'brief') {
  const r = read(args[0]); check('brief', r);
  const d = load(); d.brief = { ...r, at: new Date().toISOString() }; store(d); console.log('Brief saved.');
} else if (cmd === 'push') {
  git('add', '-A', INBOX, ...(fs.existsSync(at('results')) ? ['results'] : []));
  if (git('diff', '--cached', '--name-only')) git('commit', '-q', '-m', "Coach's results");
  for (let i = 0; ; i++) { // the phone may be writing to the inbox at the same time
    pull();
    try { git('push', '-q', 'origin', 'HEAD:main'); break; } catch (e) { if (i > 3) die('git push failed: ' + (e.stderr || e.message)); }
  }
  console.log('Pushed.');
} else die('next | save ID FILE | brief FILE | push | status | wait');
