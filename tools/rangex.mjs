// Collect RangeX shots from share links into a log, and write a CSV the app's Import page loads.
// Used by Claude in a cloud session (the app itself never contacts RangeX).
//
//   node tools/rangex.mjs --club 7i [--date 2026-12-13] [--log path/shots.json] LINK [LINK ...]
//   node tools/rangex.mjs --csv [--log path/shots.json]           (just rewrite the CSV)
//   node tools/rangex.mjs --list                                   (number the shots of the latest batch)
//   node tools/rangex.mjs --set-club Driver --shots 1-12           (clubs given afterwards: shot numbers in the latest batch)
//   node tools/rangex.mjs --set-club 7i LINK [LINK ...]            (or by link, any batch)
// Links sent without a club are logged as "Unknown" until --set-club names it.
//
// The log is JSON (one entry per shot, deduplicated by shot id); the CSV is written next to it.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseRangeX, toCSV, normClub, dayKey } from '../js/imports.js';

// The private data repository, when it is checked out next to this one.
const DATA = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'road-to-scratch-data');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const setClub = opt('--set-club', ''), range = opt('--shots', '');
const club = opt('--club', ''), date = opt('--date', dayKey(Date.now()));
const log = path.resolve(opt('--log', process.env.RANGEX_LOG || (fs.existsSync(DATA) ? path.join(DATA, 'rangex', 'shots.json') : path.join(process.env.HOME, 'rangex', 'shots.json'))));
const csvOnly = args.includes('--csv') || args.includes('--list') || !!setClub; const links = args.filter(a => /^https?:\/\//.test(a));

const shots = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
const have = new Set(shots.map(s => s.id));
const done = new Set(shots.map(s => s.link));
const batch = Date.now();
const lastBatch = () => { const b = Math.max(0, ...shots.map(s => s.batch || 0)); return shots.filter(s => (s.batch || 0) === b); };
const show = list => list.forEach((s, i) => console.log(`${String(i + 1).padStart(3)}  ${s.club.padEnd(8)} carry ${String(s.carry).padStart(5)} yd  side ${String(s.side ?? '?').padStart(5)}  ${s.link || ''}`));

if (args.includes('--list')) show(lastBatch());
if (setClub) {
  const c = normClub(setClub); let n = 0;
  let pick = links.length ? shots.filter(s => links.includes(s.link)) : [];
  if (range) {
    const list = lastBatch(), [a, b] = range.split('-').map(Number);
    pick = list.slice(a - 1, (b || a));
  }
  if (!pick.length) { console.error('Name the shots: --shots 1-12 (latest batch) or links.'); process.exit(2); }
  for (const s of pick) { s.club = c; n++; }
  fs.writeFileSync(log, JSON.stringify(shots, null, 1));
  console.log(`Set ${n} shot(s) to ${c}.`); show(lastBatch());
}

if (!csvOnly) {
  if (!links.length) { console.error('Give one or more RangeX share links.'); process.exit(2); }
  if (!club) console.warn('No --club given: shots are saved as "Unknown".');
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const link of links) {
    if (done.has(link)) { console.log(`skip  ${link}  (already in the log)`); continue; }
    try {
      await page.goto(link, { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForFunction(() => /CARRY/.test(document.body.innerText), null, { timeout: 20000 });
      const { shots: got } = parseRangeX(await page.evaluate(() => document.body.innerText), club ? normClub(club) : '');
      if (!got.length) { console.log(`FAIL  ${link}  (no shot numbers on the page)`); continue; }
      const s = { date, ...got[0], link, batch };
      if (have.has(s.id)) { console.log(`skip  ${link}  (same numbers as a logged shot)`); continue; }
      shots.push(s); have.add(s.id); done.add(link);
      console.log(`ok    ${link}  ${s.club}  carry ${s.carry} yd  side ${s.side ?? '?'}  path ${s.path ?? '?'}  face ${s.face ?? '?'}  smash ${s.smash ?? '?'}`);
    } catch (e) { console.log(`FAIL  ${link}  (${e.message.split('\n')[0]})`); }
  }
  await browser.close();
  const unknown = shots.filter(s => s.batch === batch && s.club === 'Unknown').length;
  if (unknown) { console.log(`\n${unknown} shot(s) without a club yet. Numbered in the order the links were sent:`); show(shots.filter(s => s.batch === batch)); }
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, JSON.stringify(shots, null, 1));
}
const csv = log.replace(/\.json$/, '') + '.csv';
fs.writeFileSync(csv, toCSV(shots));
console.log(`${shots.length} shots in ${log}\nCSV for the app: ${csv}`);
