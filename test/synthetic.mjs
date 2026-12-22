// Engine tests on synthetic landmarks. Run: node test/synthetic.mjs  (exits 1 on any failure)
import { analyze, diagnose, summarize } from '../js/analysis.js';
import { makeFrames, makeWalk } from './gen.mjs';

const rows = [];
const fmt = v => (v === undefined ? '–' : typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : Array.isArray(v) ? `[${v.join(',')}]` : String(v));
function check(name, what, expected, actual, ok) { rows.push({ name, what, expected: fmt(expected), actual: fmt(actual), ok: !!ok }); }
const run = (opts = {}, fps = opts.fps || 60) => { const fr = makeFrames({ ...opts, fps }); return { fr, r: analyze(fr, fps), fps }; };
const ids = r => r.faults.map(f => f.id);
const near = (v, target, tol) => Number.isFinite(v) && Math.abs(v - target) <= tol;
const tempoTruth = fr => { const t = fr.truth.map(x => (x.top - x.address) / (x.impact - x.top)); return t.reduce((a, b) => a + b, 0) / t.length; };

// standard checks: swing count, tempo vs truth, fault list
function std(name, opts, { swings = 3, tempoTol = 0.15, faults = [], absent = null, view } = {}) {
  const { fr, r } = run(opts);
  check(name, 'swings', swings, r.swings.length, r.swings.length === swings);
  if (view) check(name, 'view', view, r.view, r.view === view);
  if (swings) {
    const truth = tempoTruth(fr), tm = r.summary.tempo?.mean;
    check(name, `tempo ±${tempoTol}`, +truth.toFixed(2), tm, near(tm, truth, tempoTol));
  }
  if (absent) { // these faults must not be reported
    const bad = ids(r).filter(id => absent.includes(id));
    check(name, 'no false faults', [], bad, !bad.length);
  } else {
    const got = ids(r).sort(), want = [...faults].sort();
    check(name, 'faults', want, got, got.join() === want.join());
  }
  return r;
}

// --- baseline fault detection (unchanged behaviour) ---
std('clean 60fps DTL', {});
std('early extension', { ee: 0.15 }, { faults: ['early_extension'] });
// a big sideways loop moves the hands off the top spot early, so the top reads a little early (tempo about 0.25 low)
std('over the top', { ott: 1 }, { faults: ['over_the_top'], tempoTol: 0.3 });
std('quick tempo', { backT: 0.6, downT: 0.35 }, { faults: ['tempo_quick'] });
std('30 fps', { fps: 30 }, { tempoTol: 0.2 });
std('240 fps', { fps: 240 }, { tempoTol: 0.15 });
{
  const r = std('face-on', { view: 'fo' }, { view: 'fo' });
  check('face-on', 'handed', 'right', r.swings[0]?.metrics.handed, r.swings[0]?.metrics.handed === 'right');
}

// --- handedness / mirroring: same numbers as the right-hander ---
{
  const base = run({}).r.summary;
  for (const [name, o] of [['left-handed DTL', { handed: 'left' }], ['mirrored video DTL', { mirror: true }]]) {
    const r = std(name, o);
    for (const k of ['spine_address', 'path_offset', 'pelvis_to_ball']) {
      const a = r.summary[k]?.mean, b = base[k]?.mean;
      check(name, `${k} = right-hander`, b, a, near(a, b, 0.01));
    }
  }
  const r = std('left-handed face-on', { handed: 'left', view: 'fo' }, { view: 'fo' });
  check('left-handed face-on', 'handed', 'left', r.swings[0]?.metrics.handed, r.swings[0]?.metrics.handed === 'left');
  const r2 = std('mirrored face-on', { mirror: true, view: 'fo' }, { view: 'fo' });
  check('mirrored face-on', 'hip_slide_impact > 0', '>0', r2.summary.hip_slide_impact?.mean, r2.summary.hip_slide_impact?.mean > 0);
}

// --- tracking quality ---
std('jitter 4 px (0.02 TL)', { noise: 4, seed: 3 }, { tempoTol: 0.3, absent: ['head_dip', 'head_rise', 'early_extension', 'over_the_top', 'posture_loss_backswing'] });
{ // heavy jitter: swings still found, but flagged so they don't drive the diagnosis
  const { r } = run({ noise: 8, seed: 5 });
  check('jitter 8 px (0.04 TL)', 'swings found', 3, r.swings.length, r.swings.length === 3);
  const fl = r.swings.filter(s => s.lowConfidence).length;
  check('jitter 8 px (0.04 TL)', 'all flagged lowConfidence', 3, fl, fl === 3);
  check('jitter 8 px (0.04 TL)', 'no faults from bad data', [], ids(r), !r.faults.length);
}
std('10% dropped frames + 3-frame gap after top', { dropout: 0.1, burst: 3, seed: 2 }, { tempoTol: 0.35 });
std('30 fps + jitter 3 px + 5% dropouts', { fps: 30, noise: 3, dropout: 0.05, seed: 4 }, { tempoTol: 0.4, absent: ['early_extension', 'over_the_top'] });
{
  const { r } = run({ lowVisSwing: 1 });
  check('one swing poorly tracked', 'swings found', 3, r.swings.length, r.swings.length === 3);
  const flagged = r.swings.filter(s => s.lowConfidence).map(s => s.n);
  check('one swing poorly tracked', 'flagged lowConfidence', [2], flagged, flagged.join() === '2');
  check('one swing poorly tracked', 'summary uses n', 2, r.summary.tempo?.n, r.summary.tempo?.n === 2);
}
{
  const { r } = run({ knee: 1 });
  check('trail knee straightens (visible)', 'fault', 'trail_knee_straightens', ids(r).join(), ids(r).includes('trail_knee_straightens'));
  const o = run({ knee: 1, kneeVis: 0.2 }).r;
  check('trail knee straightens (occluded)', 'fault skipped', 'skipped', o.skipped.map(s => s.id).join(), !ids(o).includes('trail_knee_straightens') && o.skipped.some(s => s.id === 'trail_knee_straightens'));
}

// --- swing segmentation ---
std('waggle, pause, swing', { waggle: 'pause' });
std('waggle flowing into takeaway', { waggle: 'flow' });
std('practice swing between swings', { sequence: [{}, { backT: 1.0, downT: 0.4, theta: 130 }, {}] }, { tempoTol: 0.15 });
std('3/4 swing counts', { sequence: [{ theta: 115 }, {}] }, { swings: 2 });
std('half swing / chip ignored', { sequence: [{}, { theta: 70 }, {}] }, { swings: 2 });
std('walk in, 2 swings, walk out', { walkIn: true, walkOut: true, swings: 2 }, { swings: 2 });
std('slow-motion rehearsal rejected', { backT: 1.4, downT: 1.0 }, { swings: 0 });
{
  const fr = makeWalk({}), r = analyze(fr, 60);
  check('person walking, no swing', 'swings', 0, r.swings.length, r.swings.length === 0);
  const fr30 = makeWalk({ fps: 30, noise: 3 }), r30 = analyze(fr30, 30);
  check('person walking 30 fps + jitter', 'swings', 0, r30.swings.length, r30.swings.length === 0);
}

// --- sub-frame timing accuracy over random sampling phases (30 fps, no noise) ---
{
  const errs = [];
  for (let k = 0; k < 10; k++) {
    const { fr, r } = run({ fps: 30, phase: k / 10, swings: 1 });
    if (r.swings[0]) errs.push(r.swings[0].metrics.tempo - tempoTruth(fr));
  }
  const mae = errs.reduce((a, b) => a + Math.abs(b), 0) / (errs.length || 1);
  check('30 fps sub-frame tempo', 'mean |error| < 0.15', '<0.15', mae, errs.length === 10 && mae < 0.15);
}

// --- diagnose() compatibility with how js/app.js calls it ---
{
  // older stored sessions: swings without quality / fps / confidence
  const { r } = run({ ee: 0.15 });
  const old = r.swings.map(s => { const { quality, fps, lowConfidence, ...rest } = s; const { confidence, ...m } = s.metrics; return { ...rest, metrics: m }; });
  const d = diagnose(summarize(old), r.view, old);
  check('old session re-diagnosed', 'faults', ['early_extension'], d.faults.map(f => f.id), d.faults.map(f => f.id).join() === 'early_extension');
  // app.js summarises every swing (including flagged ones) and passes the swings: diagnose must drop flagged ones
  const lv = run({ lowVisSwing: 1, ee: 0.15 }).r;
  const d2 = diagnose(summarize(lv.swings), lv.view, lv.swings);
  check('app-style summary with a flagged swing', 'same faults as analyze()', lv.faults.map(f => f.id), d2.faults.map(f => f.id), d2.faults.map(f => f.id).join() === lv.faults.map(f => f.id).join() && d2.faults.length === 1);
}
{ // tempo consistency needs >= 5 usable swings
  const seq = [{ backT: 0.7 }, { backT: 1.1 }, { backT: 0.7 }, { backT: 1.1 }, { backT: 0.9 }];
  const r5 = run({ sequence: seq }).r, r3 = run({ sequence: seq.slice(0, 3) }).r;
  check('backswing time varies, 5 swings', 'tempo_inconsistent', true, ids(r5).includes('tempo_inconsistent'), ids(r5).includes('tempo_inconsistent'));
  check('backswing time varies, 3 swings', 'not judged (<5 swings)', false, ids(r3).includes('tempo_inconsistent'), !ids(r3).includes('tempo_inconsistent'));
}

// --- report ---
const w = [28, 24, 22, 22];
const pad = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n));
console.log(pad('case', 44), pad('check', w[1]), pad('expected', w[2]), pad('actual', w[3]), 'result');
// A RangeX replay read at the wrong speed (60 fps frames taken as 15 fps: a 3.6 s backswing): the normal checks
// reject it, the relaxed pass used for simulator replays keeps exactly one swing
{
  const f = makeFrames({ swings: 1, fps: 60 });
  const strict = analyze(f, 15, { view: 'dtl' }), loose = analyze(f, 15, { view: 'dtl', relaxed: true });
  check('Simulator replay at a misread speed', 'swings strict / relaxed', '0 / 1', `${strict.swings.length} / ${loose.swings.length}`, strict.swings.length === 0 && loose.swings.length === 1 && loose.swings[0].relaxed);
  const two = analyze(makeFrames({ swings: 2, fps: 60 }), 60, { view: 'dtl', relaxed: true });
  check('Relaxed pass keeps one swing', 'swings', 1, two.swings.length, two.swings.length === 1);
}

console.log('-'.repeat(44 + w[1] + w[2] + w[3] + 7));
for (const r of rows) console.log(pad(r.name, 44), pad(r.what, w[1]), pad(r.expected, w[2]), pad(r.actual, w[3]), r.ok ? 'PASS' : 'FAIL');
const failed = rows.filter(r => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} checks passed${failed ? `, ${failed} FAILED` : ''}`);
process.exit(failed ? 1 : 0);
