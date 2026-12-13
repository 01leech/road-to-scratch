// Guided replay helpers on synthetic landmarks. Run: node test/replay.mjs (exits 1 on any failure)
import { analyze } from '../js/analysis.js';
import { FAULTS } from '../js/coach.js';
import { series, estimateClub, phaseCoach, fmtVal } from '../js/replay.js';
import { makeFrames } from './gen.mjs';

let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? ' · ' + info : ''}`); if (!cond) bad++; };
const fin = a => a.every(Number.isFinite);

for (const view of ['dtl', 'fo']) {
  const fr = makeFrames({ view, ee: view === 'dtl' ? 0.15 : 0 }), r = analyze(fr, 60, { view });
  const sw = r.swings[0];
  const s = series(fr, sw, view);
  ok(`${view}: three measurements`, s && s.length === 3, s && s.map(d => d.label).join(', '));
  ok(`${view}: one value per frame`, s.every(d => d.values.length === sw.end - sw.start + 1 && fin(d.values)));
  ok(`${view}: zero-ish at address`, s.every(d => d.unit === '°' || Math.abs(d.values[sw.address - sw.start]) < 6), s.map(d => d.values[sw.address - sw.start].toFixed(1)).join(' '));
  const c = estimateClub(fr, sw, null);
  ok(`${view}: club estimate per frame`, c.length === sw.end - sw.start + 1 && c.every(p => p && fin(p)));
  const fA = fr[sw.address], L = Math.hypot(fA.p[33] - fA.p[69], fA.p[34] - fA.p[70]);
  const hA = [(fA.p[45] + fA.p[48]) / 2, (fA.p[46] + fA.p[49]) / 2], cA = c[sw.address - sw.start];
  ok(`${view}: clubhead below the hands at address`, cA[1] > hA[1] + 0.5 * L, `${cA.map(Math.round)} vs hands ${hA.map(Math.round)}`);
  const ball = [hA[0] + L * 0.6, hA[1] + L * 1.6];
  const cb = estimateClub(fr, sw, ball)[sw.address - sw.start];
  ok(`${view}: calibrated to the ball`, Math.hypot(cb[0] - ball[0], cb[1] - ball[1]) < 0.35 * L, `${cb.map(Math.round)} vs ${ball.map(Math.round)}`);
  const cT = c[sw.top - sw.start];
  ok(`${view}: clubhead rises at the top`, cT[1] < cA[1] - L, `top y ${Math.round(cT[1])} address y ${Math.round(cA[1])}`);
  if (view === 'dtl') {
    const pc = phaseCoach(r.faults, FAULTS);
    ok('early extension coached before impact', pc.impact.id === 'early_extension', pc.impact.head);
    ok('positive line when a moment is clean', !pc.setup.id && pc.setup.head.length > 3);
  }
}
ok('format', fmtVal({ unit: '%' }, 12.4) === '+12%' && fmtVal({ unit: 'cm' }, -3.2) === '-3 cm' && fmtVal({ unit: '°' }, 31.6) === '32°');
process.exit(bad ? 1 : 0);
