// Practice analysis (js/practice.js) and the game verdict (js/verdict.js). Run: node test/practice.mjs (exits 1 on any failure)
import { clubKind, clubOrder, clubDataCheck, strikeSide, clubReport, practiceReport, practiceDays, wayOff, gapping, rangeVsCourse } from '../js/practice.js';
import { gameVerdict } from '../js/verdict.js';
import { FAULTS } from '../js/coach.js';
import * as charts from '../js/charts.js';

let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? ' · ' + info : ''}`); if (!cond) bad++; };
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const shots = (club, n, o) => Array.from({ length: n }, () => {
  const s = { club };
  for (const [k, [m, spread]] of Object.entries(o)) s[k] = +(m + rnd() * spread * 2).toFixed(k === 'smash' ? 2 : 1);
  if (s.clubSpeed && s.smash) s.ballSpeed = +(s.clubSpeed * s.smash).toFixed(1);
  return s;
});

ok('club kinds', clubKind('Driver') === 'driver' && clubKind('3W') === 'wood' && clubKind('4H') === 'wood' && clubKind('7i') === 'iron' && clubKind('PW') === 'wedge' && clubKind('56°') === 'wedge' && clubKind('Unknown') === 'other');
ok('club order long to short', ['56°', '7i', 'Driver', 'PW', '3W', 'Unknown', '5i'].sort((a, b) => clubOrder(a) - clubOrder(b)).join(' ') === 'Driver 3W 5i 7i PW 56° Unknown');
ok('misread club data caught', !!clubDataCheck({ spin: 7464, dynLoft: 9.4, attack: 9.0, smash: 1.43 }) && !clubDataCheck({ spin: 2800, dynLoft: 15, attack: 4, smash: 1.44 }));
ok('heel strike from gear effect', strikeSide({ faceToPath: -8.2, spinAxis: 8.3 }) === 'heel' && strikeSide({ faceToPath: 5, spinAxis: -7 }) === 'toe' && strikeSide({ faceToPath: -5, spinAxis: -6 }) === '');
ok('left-hander mirrored', strikeSide({ faceToPath: 8.2, spinAxis: -8.3 }, -1) === 'heel');

// a driver with poor strike that hooks, and harder swings striking worse
const drv = shots('Driver', 12, { carry: [165, 15], side: [-8, 20], clubSpeed: [88, 5], attack: [3, 2], path: [4, 2], face: [-4, 2], spin: [3300, 300], launch: [14, 2], spinAxis: [-8, 4] })
  .map(s => ({ ...s, smash: +(1.45 - (s.clubSpeed - 83) * 0.02).toFixed(2) })).map(s => ({ ...s, ballSpeed: +(s.clubSpeed * s.smash).toFixed(1), faceToPath: +(s.face - s.path).toFixed(1) }));
const D = clubReport('Driver', drv);
ok('driver: strike flagged', D.work.some(w => w.key === 'strike'), D.work.map(w => w.key).join(','));
ok('driver: hook flagged', D.work.some(w => w.key === 'curve' && /hook/.test(w.title)));
ok('driver: harder swings strike worse', D.work.some(w => w.key === 'speed'));
ok('driver: hitting up is a strength', D.good.some(g => g.key === 'attack'));
ok('every work item has a drill and a checkpoint', D.work.every(w => w.feel && w.drill && w.check));
ok('work sorted by importance', D.work.every((w, i) => !i || D.work[i - 1].score >= w.score));

// a solid 7 iron
const i7 = shots('7i', 15, { carry: [152, 4], side: [2, 6], clubSpeed: [80, 1.5], smash: [1.35, 0.02], attack: [-4, 1], path: [1.5, 1], face: [0.5, 1], spinAxis: [-2, 2] });
const I = clubReport('7i', i7);
ok('7i: good strike, descending, tight', ['strike', 'attack', 'dispersion'].every(k => I.good.some(g => g.key === k)) && !I.work.length, `good ${I.good.map(g => g.key)} work ${I.work.map(w => w.key)}`);
// wedge distance control
const w56 = shots('56°', 10, { carry: [90, 12], side: [0, 4], clubSpeed: [66, 2], smash: [1.15, 0.03], attack: [-5, 1] });
ok('wedge: distance control flagged', clubReport('56°', w56).work.some(w => w.key === 'distance'));
// a misread shot keeps its ball flight but not its club numbers
const R = clubReport('Driver', [...drv, { club: 'Driver', carry: 96, side: 1, spin: 7464, launch: 9.4, dynLoft: 9.4, attack: 9, smash: 1.43, clubSpeed: 67.9, path: 8.5, face: -14.7, faceToPath: -23.1 }]);
ok('misread shot: club data dropped, ball kept', R.flagged.length === 1 && R.stats.carry.n === 13 && R.stats.smash.n === 12);

const P = practiceReport([{ id: 'a', date: 1, shots: [...drv.slice(0, 6), ...i7] }, { id: 'b', date: 2, shots: [...drv.slice(6), ...w56] }]);
ok('report: clubs ordered, totals', P.clubs.map(c => c.club).join(' ') === 'Driver 7i 56°' && P.total === 37 && P.sessions === 2);
ok('report: last session only', practiceReport([{ id: 'a', date: 1, shots: drv }, { id: 'b', date: 2, shots: w56 }], 'right', { last: 1 }).clubs.length === 1);
ok('gapping', gapping(P.clubs).length === 2 && gapping(P.clubs)[0].from === 'Driver');
{ const d = rangeVsCourse(P.clubs, [{ club: '7i', carry: 145 }, { club: 'PW', carry: 120 }]); ok('range vs course distances', d.length === 1 && d[0].club === '7i' && d[0].course === 145 && d[0].diff === d[0].range - 145, JSON.stringify(d)); }

// verdict: course data decides, practice explains
const V = gameVerdict({ stats: { handicap: 9.4, sg_tee: -1.1, sg_approach: 0.4, sg_short: -0.2, sg_putting: -0.6 }, practice: P, FAULTS, faults: [{ id: 'early_extension', severity: 0.6 }], video: { sessions: 1 } });
ok('verdict: worst area first', /Driving/.test(V.headline) && V.priorities[0].area === 'Driving', V.headline);
ok('verdict: putting priority from course', V.priorities.some(p => p.area === 'Putting'));
ok('verdict: approach is a strength', V.areas.find(a => a.id === 'approach').rating === 'strength' && V.strengths.includes('Approach'));
ok('verdict: evidence from all three sources', ['course', 'range', 'video'].every(src => V.areas.find(a => a.id === 'tee').evidence.some(e => e.src === src)));
ok('verdict: confidence high with all sources', V.confidence === 'high');
const V0 = gameVerdict({ practice: P, FAULTS });
ok('verdict: practice only still ranks work', V0.priorities.length > 0 && V0.confidence === 'low' && V0.areas.find(a => a.id === 'putting').rating === 'unknown');
ok('verdict: nothing at all', gameVerdict({}).priorities.length === 0 && /Not enough data/.test(gameVerdict({}).headline));

// charts draw and escape labels
ok('charts render', [charts.dispersion(drv.map(s => ({ ...s, session: 0 }))), charts.facePath(drv), charts.strike(drv, [1.45, 1.4]), charts.gapping(P.clubs), charts.areaBars(V.areas)].every(s => s.startsWith('<svg')));
ok('chart labels escaped', !charts.gapping([{ ...P.clubs[1], club: '<b>x' }]).includes('<b>x'));
ok('dispersion axis covers every shot', (() => { const s = charts.dispersion([{ carry: 150, side: 0 }, { carry: 181, side: 3 }]); const ys = [...s.matchAll(/<circle cx="[\d.]+" cy="([\d.-]+)"/g)].map(m => +m[1]); return ys.every(y => y >= 0 && y <= 300); })());

// numbers that can't be right (wedge numbers like the owner's: misreads caught, real shots left alone)
const W = { club: '56°', carry: 58, total: 70, ballSpeed: 55, clubSpeed: 55.4, smash: 0.99, launch: 41.1, spin: 2298, attack: -2.5, path: -2.3, face: -1.2, faceToPath: 1.1 };
ok('a real wedge shot is fine', !Object.keys(wayOff(W)).length);
ok('launch 1.1 for 41.1 caught', !!wayOff({ ...W, launch: 1.1 }).launch);
ok('spin 389 for 3389 caught', !!wayOff({ ...W, spin: 389 }).spin);
ok('carry 5.8 for 58 caught', !!wayOff({ ...W, carry: 5.8 }).carry);
ok('club speed 65.4 for 55.4 caught', !!wayOff({ ...W, clubSpeed: 65.4 }).smash);
ok('a topped driver, a shank, a chip and a tour drive are fine', [{ club: 'Driver', total: 16, ballSpeed: 83.3, clubSpeed: 66, smash: 1.26, launch: 0.8, spin: 2495 }, { club: '56°', carry: 4.6, total: 17, ballSpeed: 30.4, clubSpeed: 35.5, smash: 0.86, launch: 7.1, spin: 2153, path: 1.2, face: 34.1, faceToPath: 32.8 },
  { club: '56°', carry: 16.5, total: 28.2, ballSpeed: 27.6, clubSpeed: 27.2, smash: 1.01, launch: 39.7, spin: 1605 }, { club: 'Driver', carry: 290, total: 310, ballSpeed: 172, clubSpeed: 116, smash: 1.48, launch: 10.5, spin: 2500 }].every(s => !Object.keys(wayOff(s)).length));
// day by day
const day = d => new Date(2026, 11, d, 12).getTime(), mk = o => Array.from({ length: 5 }, (_, i) => ({ ...W, carry: 58 + i, launchDir: 1, ...o }));
const DD = practiceDays([{ date: day(10), shots: mk({ smash: 1.0 }) }, { date: day(12), name: 'a', shots: mk({ smash: 1.15, clubSpeed: 47.8 }) }, { date: day(12) + 3e6, name: 'b', shots: [{ ...W, launch: 1.1 }] }]);
ok('days: newest first, one per date', DD.length === 2 && DD[0].key === '2026-12-12' && DD[0].n === 6);
ok('days: strike counted against the target', DD[0].marks.strike.hit === 5 && DD[1].marks.strike.hit === 0 && DD[1].low === 'strike');
ok('days: compared with the last day of that club', DD[0].versus['56°'].key === '2026-12-10' && DD[0].versus['56°'].smash > 0.1);
ok('days: the odd number is listed and left out', DD[0].odd.length === 1 && DD[0].clubs[0].stats.launch.mean > 40);
ok('days: a best shot, empty input safe', DD[0].best?.smash === 1.15 && practiceDays([]).length === 0);
if (bad) { console.log(`\n${bad} failed`); process.exit(1); } else console.log('\nall passed');
