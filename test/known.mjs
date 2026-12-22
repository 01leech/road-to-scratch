// The analyzer against swings whose truth is known: a computer-drawn golfer with one planted fault (or none), filmed by a
// virtual phone and tracked by the app's own pose model. Only the tracked points are stored. Run: node test/known.mjs
import fs from 'node:fs';
import { analyze, retime, remeasure, diagnose, summarize, RULES } from '../js/analysis.js';
import { leaveFrame, clickFrame } from '../js/shot.js';

let bad = 0, n = 0;
const check = (name, ok, got = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' → ' + got}`); };
const { keep, swings } = JSON.parse(fs.readFileSync(new URL('./known-swings.json', import.meta.url)));
const frames = s => s.f.map(q => { if (!q) return null; const p = new Float32Array(99); keep.forEach((k, i) => { for (let c = 0; c < 3; c++) p[k * 3 + c] = q[0][i * 3 + c]; }); return { p, w: Float32Array.from(q[1]) }; });

for (const s of swings) {
  const fr = frames(s), r = analyze(fr, s.fps, {}), ids = r.faults.map(f => f.id), w = r.swings[0];
  check(`${s.name}: one swing, right camera angle`, r.swings.length === 1 && r.view === s.view, `${r.swings.length} ${r.view}`);
  check(`${s.name}: ${s.want ? 'finds it and nothing else' : 'no false faults'}`, ids.join() === (s.want || ''), ids.join());
  if (!w) continue;
  const ms = k => Math.abs(w.t[k] - s.t[k]) / s.fps * 1000;
  check(`${s.name}: takeaway, top and impact within 60 ms`, ['address', 'top', 'impact'].every(k => ms(k) < 60), ['address', 'top', 'impact'].map(k => Math.round(ms(k))).join());
  if (s.want) { const f = r.faults.find(q => q.id === s.want); check(`${s.name}: says why and how sure`, f && f.checks.length > 0 && ['high', 'medium'].includes(f.sure), JSON.stringify(f)); }
}

{ // exact impact from the ball or the sound
  const s = swings[0], fr = frames(s), r = analyze(fr, s.fps, {}), w = r.swings[0], before = w.metrics.downswing_s;
  check('retime moves impact and measures again', retime(fr, w, s.fps, r.view, s.t.impact, 'ball') && w.impactBy === 'ball' && w.metrics.downswing_s !== before && w.handPath.impact === w.impact - w.address);
  check('retime refuses a time far from the hands', !retime(fr, w, s.fps, r.view, s.t.impact + 20, 'sound') && w.impactBy === 'ball');
  check('retime refuses no time at all', !retime(fr, w, s.fps, r.view, null, 'ball'));
  // stored swings measured again after a rules change keep what was added to them
  const old = [{ ...w, practice: false, shots: { top: 'x' }, clip: 0, metrics: { tempo: 9 } }];
  remeasure(fr, s.fps, r.view, old);
  check('remeasure renews the numbers and keeps the rest', old[0].metrics.spine_address > 20 && old[0].shots.top === 'x' && old[0].practice === false && old[0].impactBy === 'ball' && Math.abs(old[0].t.impact - s.t.impact) < 0.01, JSON.stringify(old[0].t));
  check('rules have a version', RULES >= 2);
}
{ // one sign alone is "not sure"; a fault in a minority of swings is not called
  const M = (o = {}) => ({ metrics: { tempo: 3, spine_address: 33, spine_loss_impact: -5, pelvis_to_ball: 0, head_down_impact: 0.02, confidence: 1, ...o } });
  const run = L => diagnose(summarize(L), 'dtl', L);
  const one = run([M({ pelvis_to_ball: 0.15 })]);
  check('one sign alone → not sure', !one.faults.length && one.unsure.some(u => u.id === 'early_extension'), JSON.stringify(one.faults));
  const yes = M({ pelvis_to_ball: 0.4, spine_loss_impact: 14 }), few = run([yes, M(), M(), M()]), most = run([yes, yes, yes, M()]);
  check('in 1 of 4 swings → not a fault', !few.faults.some(f => f.id === 'early_extension'), JSON.stringify(few.faults));
  check('in 3 of 4 swings → a fault, with the count', most.faults.find(f => f.id === 'early_extension')?.seen.join() === '3,4', JSON.stringify(most.faults));
}
{ // the frame the ball leaves, from how dark its spot is
  const seq = v => v.map((d, i) => [100 + i, d]);
  check('ball leaves', leaveFrame(seq([0, 1, 0, 2, 1, 60, 62, 61, 60])) === 104.5);
  check('club passing first does not count', leaveFrame(seq([0, 1, 50, 2, 1, 60, 62, 61, 60])) === 104.5);
  check('ball still there', leaveFrame(seq([0, 1, 0, 2, 40, 60, 3, 1, 0])) === null);
  const sw = { t: { impact: 60 } };
  check('click near impact', Math.abs(clickFrame(sw, 60, [{ t: 1.03, level: 1, ratio: 20 }]) - (1.02 * 60 - 0.5)) < 1e-9);
  check('click too far or too weak', clickFrame(sw, 60, [{ t: 1.3, level: 1, ratio: 20 }, { t: 1.0, level: 1, ratio: 2 }]) === null);
}
console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
