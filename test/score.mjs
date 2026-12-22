// The swing score. Run: node test/score.mjs
import fs from 'node:fs';
import { analyze } from '../js/analysis.js';
import { scoreSwing, band } from '../js/score.js';

let bad = 0, n = 0;
const check = (name, ok, got = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' → ' + got}`); };
const { keep, swings } = JSON.parse(fs.readFileSync(new URL('./known-swings.json', import.meta.url)));
for (const s of swings) { // computer golfer: clean swings score like a textbook, a planted fault costs points in its own area
  const fr = s.f.map(q => { if (!q) return null; const p = new Float32Array(99); keep.forEach((k, i) => { for (let c = 0; c < 3; c++) p[k * 3 + c] = q[0][i * 3 + c]; }); return { p, w: Float32Array.from(q[1]) }; });
  const r = analyze(fr, s.fps, {}), q = scoreSwing([{ metrics: r.swings[0].metrics, view: r.view }]);
  check(`${s.name}: ${s.want ? 'loses points' : '95 or more'}`, s.want ? q.total < 90 && q.weakest : q.total >= 95, q.total);
}
const good = { tempo: 3, spine_address: 34, spine_loss_top: 0, head_down_top: 0.03, trail_knee_straighten: -5, spine_loss_impact: -4, pelvis_to_ball: 0, head_down_impact: 0.02, head_to_ball_impact: 0.05, path_offset: -0.1 };
const S = (o = {}, out) => scoreSwing([{ metrics: { ...good, ...o }, view: 'dtl' }], out);
check('textbook = 100', S().total === 100 && S().weakest === null);
check('worse fault, lower score', S({ pelvis_to_ball: 0.1 }).total > S({ pelvis_to_ball: 0.3 }).total);
check('the weakest area is named', S({ spine_loss_top: 14 }).weakest === 'back');
check('what the angle can\'t see has no score', S().areas.find(a => a.id === 'finish').score === null);
check('a fault Claude ruled out costs nothing', S({ path_offset: 0.4 }, ['over_the_top', 'stuck_inside']).total === 100);
check('never outside 0 to 100', S(Object.fromEntries(Object.keys(good).map(k => [k, 999]))).total === 0);
const fo = { tempo: 3, spine_tilt_address: 4, hip_sway_top: 0, head_sway_top: 0.05, trunk_tilt_top: 9, lead_arm_top: 120, hip_slide_impact: 0.02, spine_tilt_impact: 12, head_ahead_impact: 0, finish_weight_lead: 0.95 };
const both = scoreSwing([{ metrics: good, view: 'dtl' }, { metrics: fo, view: 'fo' }]);
check('two angles make one score', both.areas.every(a => a.score !== null) && both.total < 100 && both.weakest === 'down', JSON.stringify(both));
check('nothing measured, no score', scoreSwing([{ metrics: { tempo: 3 }, view: 'dtl' }]) === null && scoreSwing([]) === null);
check('bands', band(95) === 'tour' && band(75) === 'good' && band(60) === 'mid' && band(20) === 'low');
console.log(`\n${n - bad}/${n} checks passed`);
process.exit(bad ? 1 : 0);
