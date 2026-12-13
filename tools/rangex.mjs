// Collect RangeX shots from share links into a log, and write a CSV the app's Import page loads.
// Used by Claude in a cloud session (the app itself never contacts RangeX).
//
//   node tools/rangex.mjs --club 7i [--date 2026-12-13] [--log path/shots.json] LINK [LINK ...]
//   node tools/rangex.mjs --csv [--log path/shots.json]           (just rewrite the CSV)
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
const club = opt('--club', ''), date = opt('--date', dayKey(Date.now()));
const log = path.resolve(opt('--log', process.env.RANGEX_LOG || (fs.existsSync(DATA) ? path.join(DATA, 'rangex', 'shots.json') : path.join(process.env.HOME, 'rangex', 'shots.json'))));
const csvOnly = args.includes('--csv'); const links = args.filter(a => /^https?:\/\//.test(a));

const shots = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, 'utf8')) : [];
const have = new Set(shots.map(s => s.id));
const done = new Set(shots.map(s => s.link));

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
      const s = { date, ...got[0], link };
      if (have.has(s.id)) { console.log(`skip  ${link}  (same numbers as a logged shot)`); continue; }
      shots.push(s); have.add(s.id); done.add(link);
      console.log(`ok    ${link}  ${s.club}  carry ${s.carry} yd  side ${s.side ?? '?'}  path ${s.path ?? '?'}  face ${s.face ?? '?'}  smash ${s.smash ?? '?'}`);
    } catch (e) { console.log(`FAIL  ${link}  (${e.message.split('\n')[0]})`); }
  }
  await browser.close();
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, JSON.stringify(shots, null, 1));
}
const csv = log.replace(/\.json$/, '') + '.csv';
fs.writeFileSync(csv, toCSV(shots));
console.log(`${shots.length} shots in ${log}\nCSV for the app: ${csv}`);
