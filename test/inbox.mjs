// The coach's inbox: result checks, applying corrected shots, and the command-line tool against a throwaway git repo.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { problems, applyShot, framePlan, parseResults, briefPlan, liveFaults, SHOT_KEYS } from '../js/inbox.js';
import { mergeRange, shotId } from '../js/imports.js'; import { toShot } from '../js/screenread.js'; import { readFile } from '../js/sync.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const V = { height: 4.1, carry: 15.2, total: 18, clubSpeed: 40, launch: 30.1, attack: -3, spin: 4000, ballSpeed: 44, smash: 1.1, path: -2, face: 1, launchDir: 0.5, sideSpin: 100, faceToPath: 3 };
const good = { screen: true, club: 'Wedge 56 (S)', unit: 'm', values: V };
ok(SHOT_KEYS.length === 14 && !problems('shot', good).length, 'a good shot passes');
ok(problems('shot', { ...good, values: { ...V, smash: 1.5 } }).some(p => /agree/.test(p)) && !problems('shot', { ...good, confirmed: true, values: { ...V, smash: 1.5 } }).length, 'numbers that disagree need a second look');
ok(problems('shot', { ...good, values: { ...V, carry: 9000 } }).length && problems('shot', { ...good, unit: 'feet' }).length && problems('shot', { ...good, values: { foo: 1 } }).length && !problems('shot', { screen: false }).length, 'bad range, unit and fields refused; not a screen is fine');
const fix = { title: 't', why: 'w', feel: 'f', drill: 'd', reps: 'r', check: 'c', fault: null }, swing = { headline: 'h', what_happened: 'x', tracking: { ok: true, note: '' }, top_fix: fix, fault_checks: [{ id: 'early_extension', verdict: 'disagree', why: 'hips stay back' }] };
ok(!problems('swing', swing, { faultIds: ['early_extension'] }).length && problems('swing', swing, { faultIds: ['x'] }).length && problems('swing', { ...swing, top_fix: { ...fix, drill: '' } }).length, 'swing results: complete, known faults only');
const brief = { headline: 'h', read: 'r', focus: { title: 't', why: 'w' }, plan: [{ title: 'S1', blocks: [{ title: 'Wall drill', mins: 10, reps: '3 x 10', how: 'h', check: 'c' }] }] };
ok(!problems('brief', brief).length && problems('brief', { ...brief, plan: [] }).length && briefPlan(brief)[0].blocks[0].text === 'Wall drill: 3 x 10' && briefPlan(brief)[0].day === 1, 'brief and its plan');
{ const { applyPractice } = await import('../js/inbox.js'); const s = { swings: [{ shot: { hit: null } }, { shot: { hit: true } }, { practice: false, shot: {} }] };
ok(applyPractice(s, { practice_swings: [1, 3, 9] }) && s.swings[0].shot.hit === false && s.swings[1].shot.hit === true && s.swings[2].shot.hit === undefined && !applyPractice(s, {}), "practice swings Claude saw stop counting; the owner's choice stays");
ok(problems('swing', { ...swing, practice_swings: [0] }).length === 1 && !problems('swing', { ...swing, practice_swings: [2] }).length, 'practice_swings are swing numbers'); }
ok(liveFaults({ faults: [{ id: 'a' }, { id: 'b' }], coach: { c: { fault_checks: [{ id: 'a', verdict: 'disagree' }, { id: 'b', verdict: 'unsure' }] } } }).map(f => f.id).join() === 'b' && liveFaults({ faults: [{ id: 'a' }] }).length === 1, 'ruled-out faults are left out');
ok(liveFaults({ faults: [{ id: 'a' }, { id: 'b' }], coach: { c: { tracking: { ok: false }, fault_checks: [{ id: 'a', verdict: 'agree' }, { id: 'b', verdict: 'unsure' }] } } }).map(f => f.id).join() === 'a', 'bad tracking: only faults Claude saw stay');
const fp = framePlan({ address: 10, top: 40, impact: 50, finish: 70 }); ok(fp.length === 12 && fp[0].frame === 10 && fp[3].frame === 40 && fp[7].frame === 50 && fp[11].frame === 70 && fp.every((x, i) => !i || x.frame >= fp[i - 1].frame), 'twelve frames in order');

const day = '2026-12-20', misread = toShot({ ...V, carry: 75.2 }, { club: '56°', metres: true, date: day }), other = toShot({ ...V, carry: 20 }, { club: '56°', metres: true, date: day });
let { sessions: R } = mergeRange([], [misread, other], { name: 'RangeX' }); const n = () => R.flatMap(r => r.shots).length, id = shotId(misread);
let a = applyShot(R, [], good, { shotId: id, date: day }, { club: '56°' });
ok(a.range.flatMap(r => r.shots).length === 2 && a.corrected === 1 && a.range[0].shots[0].carry === 16.6 && a.range[0].shots[0].id === shotId(a.shot) && R[0].shots[0].carry !== 16.6, 'corrected in place, no duplicate, input untouched');
let dd = applyShot(R, [], { ...good, date: '2026-12-15' }, { shotId: id, date: day }, { club: '56°' }); ok(dd.range.length === 2 && dd.range[0].shots[0].carry === 16.6 && dd.range[0].shots.length === 1 && dd.range.flatMap(r => r.shots).length === 2 && new Date(dd.range[0].date).getDate() === 15 && problems('shot', { ...good, date: '2099-01-01' }).length === 1, 'filed under the date on the screen');
ok(mergeRange(a.range, [toShot(V, { club: '56°', metres: true, date: day })], { name: 'RangeX' }).added === 0, 'the same shot synced later is a duplicate');
R[0].shots[0].club = '60°'; R[0].shots[0].clubBy = 'you'; ok(applyShot(R, [], good, { shotId: id }, { club: '56°' }).range[0].shots[0].club === '60°', 'a club you set stays');
{ const Q = JSON.parse(JSON.stringify(R)); Object.assign(Q[0].shots[0], { path: -9.9, edited: ['path'], id }); const e = applyShot(Q, [], good, { shotId: id }, { club: '56°' }).range[0].shots[0]; ok(e.path === -9.9 && e.carry === applyShot(R, [], good, { shotId: id }, { club: '56°' }).range[0].shots[0].carry, 'a number you typed stays, the rest is corrected'); }
{ const Q = JSON.parse(JSON.stringify(R)); Object.assign(Q[0].shots[0], { pic: 'mine', id }); const f = r => r.range.flatMap(q => q.shots).map(x => x.pic).join();
  ok(f(applyShot(Q, [], good, { shotId: id, pic: 'other' }, { club: '56°' })).includes('mine') && f(applyShot([], [], good, { fresh: true, pic: 'p1', date: day }, { club: '56°' })) === 'p1' && f(applyShot([], [{ id: 'w', pic: 'p2' }], good, { pendingId: 'w', date: day }, { club: '56°' })) === 'p2', 'the picture stays with the shot'); }
ok(applyShot(R, [], good, { shotId: 'gone' }, { club: '56°' }).outcome === 'skipped' && applyShot(R, [], good, { pendingId: 'gone', club: '56°' }, {}).outcome === 'skipped', 'removed or hand-saved shots are left alone');
a = applyShot(R, [{ id: 'p1' }, { id: 'p2' }], { ...good, values: { ...V, carry: 17 } }, { pendingId: 'p1', club: '7i', date: day }, { club: '56°' }); ok(a.pending.length === 1 && a.range.flatMap(r => r.shots).length === n() + 1 && a.shot.club === '56°', 'review card entry goes to Practice');
ok(applyShot(R, [{ id: 'p1' }], { screen: false }, { pendingId: 'p1' }).pending.length === 0, 'not a shot screen: leaves the review card');
ok(applyShot([], [], good, { fresh: true, date: day }, { club: '56°' }).outcome === 'added' && applyShot([], [], good, { fresh: true, date: day }, {}).outcome === 'no club', 'a shot the phone could not read is added');
ok(parseResults('{') === null && parseResults('{"items":{},"brief":{}}').brief === null, 'damaged results ignored');
ok((await readFile({ repo: 'a/b', token: 't' }, 'x', async () => ({ status: 404, ok: false }))).missing && (await readFile({ repo: 'a/b', token: 't' }, 'x', async () => ({ status: 200, ok: true, text: async () => 'hi' }))).text === 'hi', 'reads a repo file, missing is not an error');

// the tool, end to end
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'inbox-test-')), D = path.join(T, 'data'), g = (...x) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...x], { encoding: 'utf8', stdio: 'pipe' });
g('init', '-q', '--bare', '-b', 'main', path.join(T, 'o.git')); g('clone', '-q', path.join(T, 'o.git'), D); g('-C', D, 'config', 'user.name', 't'); g('-C', D, 'config', 'user.email', 't@t');
fs.mkdirSync(path.join(D, 'inbox')); const w = (f, d) => fs.writeFileSync(path.join(D, f), JSON.stringify(d));
w('inbox/context.json', {}); w('inbox/shot-abc.json', { kind: 'shot', at: '2026-12-20', text: 'hello', refs: { shotId: id }, images: [{ label: 'x', b64: Buffer.from('jpg').toString('base64') }] });
g('-C', D, 'checkout', '-q', '-B', 'main'); g('-C', D, 'add', '-A'); g('-C', D, 'commit', '-qm', 'x'); g('-C', D, 'push', '-q', '-u', 'origin', 'main');
const tool = (...x) => { try { return execFileSync('node', [new URL('../tools/inbox.mjs', import.meta.url).pathname, ...x], { encoding: 'utf8', env: { ...process.env, DATA_REPO: D, INBOX_EVERY: '200' }, stdio: 'pipe' }); } catch (e) { return 'ERR ' + e.stderr; } };
ok(/NEW WORK: 1/.test(tool('wait', '--mins', '0.05')), 'tool: wait stops when work is there');
const nx = tool('next'), pic = /Picture (\S+):/.exec(nx)?.[1]; ok(/1 waiting: 1 shot/.test(nx) && /hello/.test(nx) && fs.readFileSync(pic, 'utf8') === 'jpg', 'tool: next unpacks the item');
w('bad.json', { screen: true }); w('ok.json', good); w('brief.json', brief);
ok(/ERR Not saved/.test(tool('save', 'shot-abc', path.join(D, 'bad.json'))) && fs.existsSync(path.join(D, 'inbox/shot-abc.json')), 'tool: a bad result is refused');
ok(/Saved/.test(tool('save', 'shot-abc', path.join(D, 'ok.json'))) && /Brief saved/.test(tool('brief', path.join(D, 'brief.json'))) && /Pushed/.test(tool('push')) && /INBOX EMPTY/.test(tool('next')), 'tool: save, brief, push, empty');
ok(/NOTHING CAME/.test(tool('wait', '--mins', '0.01')), 'tool: wait gives up quietly');
const res = parseResults(g('-C', path.join(T, 'o.git'), 'show', 'main:results/results.json')); ok(res.items['shot-abc'].refs.shotId === id && res.brief.headline === 'h', 'tool: results pushed with the item\'s refs');
fs.rmSync(T, { recursive: true });
process.exit(fail ? 1 : 0);
