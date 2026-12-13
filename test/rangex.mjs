// node test/rangex.mjs : RangeX page parsing, CSV round trip, session merging.
import fs from 'node:fs';
import { parseShots, toCSV, mergeRange, isRangeXText } from '../js/imports.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const page = fs.readFileSync(new URL('./rangex-shot-sample.txt', import.meta.url), 'utf8');
const r = parseShots(page, '3W');
ok(r.source === 'rangex' && r.shots.length === 1, 'reads a RangeX page');
const s = r.shots[0];
ok(Math.abs(s.carry - 180.4) < 0.2 && s.face === -5.8 && s.path === 6.1 && s.faceToPath === -11.9 && s.smash === 1.27, 'values, units and signs');
ok(s.club === '3W' && s.id, 'club and id');
ok(!isRangeXText('Club\tCarry\tBall Speed\tClub Path\n7i\t150\t110\t-2'), 'a normal table is not a RangeX page');
const csv = toCSV([{ ...s, date: '2026-12-10', link: 'https://mobile-api.rangex.golf/4VQzMC' }]);
const back = parseShots(csv);
ok(back.shots.length === 1 && back.shots[0].faceToPath === -11.9 && back.shots[0].path === 6.1 && back.shots[0].carry === s.carry && back.shots[0].id === s.id && back.shots[0].date === '2026-12-10' && back.shots[0].launchDir === -4, 'CSV round trip');
const now = new Date(2026, 11, 13, 15).getTime(); let n = 0; const uid = () => 'id' + n++;
let m = mergeRange([], back.shots, { now, uid });
ok(m.sessions.length === 1 && m.added === 1 && new Date(m.sessions[0].date).getDate() === 10, 'dated shot goes to its own day');
m = mergeRange(m.sessions, back.shots, { now, uid });
ok(m.added === 0 && m.dupes === 1, 'same shot twice is skipped');
m = mergeRange(m.sessions, parseShots(page.replace('115.3', '120.1'), '3W').shots, { now, uid, name: 'Range' });
m = mergeRange(m.sessions, parseShots(page.replace('115.3', '121.0'), '3W').shots, { now, uid, name: 'Range' });
ok(m.sessions.length === 2 && m.sessions[1].shots.length === 2 && m.sessions[1].date === now, 'shots pasted one by one today join one session');
const unk = parseShots(page.replace('115.3', '99.9')).shots; // logged before the club was known
m = mergeRange([], unk, { now, uid });
m = mergeRange(m.sessions, unk.map(x => ({ ...x, club: 'Driver' })), { now, uid });
ok(m.updated === 1 && m.added === 0 && m.sessions[0].shots[0].club === 'Driver', 'club given later updates the stored shot');
import('../js/imports.js').then(({ normClub }) => {
  ok(['56', '56°', '56 wedge', '56deg'].every(x => normClub(x) === '56°') && normClub('7 iron') === '7i' && normClub('driver') === 'Driver', 'club names');
  process.exit(fail ? 1 : 0);
});
