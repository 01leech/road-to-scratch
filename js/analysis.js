// Swing analysis engine: pure functions, no DOM.
// Input: per-frame pose (pixel coords) from pose.js. Output: swings, metrics, faults.
// Accuracy notes for every metric live in docs/measurement-notes.md.

export const LM = { NOSE: 0, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16,
  L_HIP: 23, R_HIP: 24, L_KN: 25, R_KN: 26, L_AN: 27, R_AN: 28 };

// Swings whose metrics.confidence is below this are kept in the list (flagged lowConfidence) but left out
// of the summary and the diagnosis.
export const CONF_MIN = 0.5;
// A group of measurements (hips, knees, head, ...) needs at least this average quality before diagnose()
// will call a fault (or a strength) from it.
export const QUALITY_MIN = 0.5;
const VIS_MIN = 0.3; // below this a landmark is treated as missing

// frames: [{ t, p: Float32Array(33*3) [x,y,vis] pixels, w: Float32Array(12) world xyz for 11,12,23,24 } | null]
const X = (f, i) => f.p[i * 3], Y = (f, i) => f.p[i * 3 + 1];
const V = (f, i) => (f ? f.p[i * 3 + 2] : 0);
const mid = (f, a, b) => [(X(f, a) + X(f, b)) / 2, (Y(f, a) + Y(f, b)) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const deg = r => r * 180 / Math.PI;

// Linear interpolation over NaN gaps (in place). Returns the array with a `gap` mask of the filled samples.
function fill(out) {
  const gap = out.map(v => Number.isNaN(v));
  let last = -1;
  for (let i = 0; i < out.length; i++) {
    if (!Number.isNaN(out[i])) {
      if (last >= 0 && i - last > 1) for (let j = last + 1; j < i; j++) out[j] = out[last] + (out[i] - out[last]) * (j - last) / (i - last);
      else if (last < 0) for (let j = 0; j < i; j++) out[j] = out[i];
      last = i;
    }
  }
  if (last >= 0) for (let j = last + 1; j < out.length; j++) out[j] = out[last];
  out.gap = gap;
  return out;
}
function series(frames, fn) { return fill(frames.map(f => (f ? fn(f) : NaN))); }

function smooth(a, k = 2) {
  if (k <= 0) return a.slice();
  // running sum box filter, window shrinks at the edges
  const n = a.length, c = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
  const out = new Array(n);
  for (let i = 0; i < n; i++) { const lo = Math.max(0, i - k), hi = Math.min(n - 1, i + k); out[i] = (c[hi + 1] - c[lo]) / (hi - lo + 1); }
  return out;
}

const argmin = (a, lo, hi) => { let b = lo; for (let i = lo; i <= hi; i++) if (a[i] < a[b]) b = i; return b; };
const argmax = (a, lo, hi) => { let b = lo; for (let i = lo; i <= hi; i++) if (a[i] > a[b]) b = i; return b; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = v => clamp(Number.isFinite(v) ? v : 0, 0, 1);
export const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
export const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const median = a => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// Sub-frame position of an extremum: vertex of the parabola through samples i-1, i, i+1.
// (Equivalent to the zero crossing of the frame-to-frame velocity.)
function vertex(a, i) {
  if (i <= 0 || i >= a.length - 1) return i;
  const den = a[i - 1] - 2 * a[i] + a[i + 1];
  if (!den) return i;
  return i + clamp(0.5 * (a[i - 1] - a[i + 1]) / den, -0.5, 0.5);
}

// Sub-frame extremum for a flat, asymmetric extremum (top of the backswing: the hands decelerate slowly into
// the top and accelerate quickly out of it). Least-squares fit of two half-parabolas sharing a vertex t0:
//   y = c + a1 (t - t0)^2 for t < t0,  y = c + a2 (t - t0)^2 for t >= t0,  t0 by grid search.
// A single symmetric parabola would be biased toward the slow side by ~10-20 ms.
function vertexAsym(a, i, h) {
  const n = a.length, lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h);
  if (hi - lo < 4) return vertex(a, i);
  let best = i, bestE = Infinity;
  for (let t0 = i - h / 2; t0 <= i + h / 2; t0 += 0.05) {
    // normal equations for [c, a1, a2]
    let s00 = 0, s01 = 0, s02 = 0, s11 = 0, s22 = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let j = lo; j <= hi; j++) {
      const q = (j - t0) ** 2, u = j < t0 ? q : 0, v = j < t0 ? 0 : q, y = a[j];
      s00++; s01 += u; s02 += v; s11 += u * u; s22 += v * v; b0 += y; b1 += u * y; b2 += v * y;
    }
    // solve [[s00,s01,s02],[s01,s11,0],[s02,0,s22]]
    if (!s11 || !s22) continue;
    const den = s00 - s01 * s01 / s11 - s02 * s02 / s22;
    if (!den) continue;
    const c = (b0 - s01 * b1 / s11 - s02 * b2 / s22) / den, a1 = (b1 - s01 * c) / s11, a2 = (b2 - s02 * c) / s22;
    let err = 0;
    for (let j = lo; j <= hi; j++) { const q = (j - t0) ** 2, f = c + (j < t0 ? a1 : a2) * q; err += (a[j] - f) ** 2; }
    if (err < bestE) { bestE = err; best = t0; }
  }
  return best;
}

function angleAt(f, a, b, c) { // angle ABC in degrees
  const v1 = [X(f, a) - X(f, b), Y(f, a) - Y(f, b)], v2 = [X(f, c) - X(f, b), Y(f, c) - Y(f, b)];
  const d = Math.hypot(...v1) * Math.hypot(...v2);
  return d ? deg(Math.acos(clamp((v1[0] * v2[0] + v1[1] * v2[1]) / d, -1, 1))) : NaN;
}

// Spine angle from vertical (deg). signed by `dir` so positive = lean toward `dir` side (+1 = image right).
function spineTilt(f, dir = 1) {
  const h = mid(f, LM.L_HIP, LM.R_HIP), s = mid(f, LM.L_SH, LM.R_SH);
  return deg(Math.atan2((s[0] - h[0]) * dir, h[1] - s[1]));
}

function torso(f) { return dist(mid(f, LM.L_HIP, LM.R_HIP), mid(f, LM.L_SH, LM.R_SH)); }

// Hands = mean of the visible wrists (both hands are on the grip). NaN if neither wrist is visible.
function hand(f, c) {
  const a = V(f, LM.L_WR), b = V(f, LM.R_WR), o = c;
  if (a < VIS_MIN && b < VIS_MIN) return NaN;
  if (a < VIS_MIN) return f.p[LM.R_WR * 3 + o];
  if (b < VIS_MIN) return f.p[LM.L_WR * 3 + o];
  return (f.p[LM.L_WR * 3 + o] + f.p[LM.R_WR * 3 + o]) / 2;
}

// Shoulder/hip line yaw from 3D world landmarks (x-z plane). Rough estimate only.
function yaw(f, a) { // a: 0 = shoulders, 1 = hips (index into w)
  if (!f || !f.w) return NaN;
  const o = a * 6, dx = f.w[o + 3] - f.w[o], dz = f.w[o + 5] - f.w[o + 2];
  return deg(Math.atan2(dz, dx));
}
const angDiff = (a, b) => { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return Math.abs(d); };

// Landmark jitter (pixels -> torso lengths): robust estimate from second differences of stable landmarks.
// For white noise sigma, median |x[i-1] - 2x[i] + x[i+1]| = 1.65 sigma. Real motion adds a little; the median
// is dominated by the still frames.
function jitterTL(frames, Lmed) {
  const idx = [LM.NOSE, LM.L_SH, LM.R_SH, LM.L_HIP, LM.R_HIP], d = [];
  const step = Math.max(1, Math.floor(frames.length / 3000));
  for (let i = 1; i < frames.length - 1; i += step) {
    const a = frames[i - 1], b = frames[i], c = frames[i + 1];
    if (!a || !b || !c) continue;
    for (const k of idx) for (const o of [0, 1]) d.push(Math.abs(a.p[k * 3 + o] - 2 * b.p[k * 3 + o] + c.p[k * 3 + o]));
  }
  return d.length ? median(d) / 1.65 / (Lmed || 1) : 0;
}

// ---------------- view detection ----------------
export function detectView(frames) {
  const ok = f => f && V(f, LM.L_SH) >= VIS_MIN && V(f, LM.R_SH) >= VIS_MIN;
  let fs = frames.filter(ok);
  if (fs.length < 3) fs = frames.filter(Boolean);
  const r = fs.map(f => dist([X(f, LM.L_SH), Y(f, LM.L_SH)], [X(f, LM.R_SH), Y(f, LM.R_SH)]) / (torso(f) || 1));
  if (!r.length) return 'dtl';
  r.sort((a, b) => a - b);
  return r[Math.floor(r.length * 0.2)] > 0.55 ? 'fo' : 'dtl'; // address frames: wide shoulders = face-on
}

// ---------------- swing segmentation ----------------
// Strategy (see docs/measurement-notes.md):
//  1. hands = mean visible wrist; hand speed is measured relative to the (heavily smoothed) body centre so a
//     person walking through the frame does not look like fast hands.
//  2. impact candidates = lowest hand point (local max of image y) while the hands are moving fast.
//  3. top = highest hands in the 0.75 s before impact. Must be near/above the shoulders, hands must drop
//     >= 1 torso length to impact, and rise again after impact (follow-through).
//  4. takeaway start = last moment the hands were still at the address spot before the top, found by walking
//     back from the top along the backswing; waggles stop the walk because the hands move back toward the
//     top direction during a waggle. Sub-frame onset by quadratic extrapolation.
//  5. top/impact refined to sub-frame times by a parabolic fit around the extremum.
//  6. sanity: reject absurd tempo/durations; record rejections with reasons.
// relaxed: the clip is known to hold one real swing (a RangeX replay), so the plausibility checks are loosened and
// the clearest movement is kept. Used only after the normal checks found nothing.
export function findSwings(frames, fps, { relaxed: R = false } = {}) {
  const n = frames.length;
  const valid = frames.filter(Boolean).length;
  if (valid < fps * (R ? 0.5 : 1) || n < 5) return { swings: [], rejected: [] };
  const S = s => Math.max(1, Math.round(s * fps));
  const K = s => Math.max(0, Math.round(s * fps));

  const hxr = series(frames, f => hand(f, 0)), hyr = series(frames, f => hand(f, 1));
  const handGap = hxr.gap;
  const hx = smooth(hxr, K(0.03)), hy = smooth(hyr, K(0.03));
  const hyImp = smooth(hyr, K(0.015));
  const hxA = smooth(hxr, K(0.05)), hyA = smooth(hyr, K(0.05)); // for the (slow) takeaway start
  const shY = smooth(series(frames, f => (Y(f, LM.L_SH) + Y(f, LM.R_SH)) / 2), K(0.05));
  const hipY = smooth(series(frames, f => (Y(f, LM.L_HIP) + Y(f, LM.R_HIP)) / 2), K(0.05));
  const L = smooth(series(frames, torso), K(0.2));
  const Lmed = median(L.filter(v => v > 0)) || 1;
  const bx = smooth(series(frames, f => (X(f, LM.L_SH) + X(f, LM.R_SH) + X(f, LM.L_HIP) + X(f, LM.R_HIP)) / 4), K(0.25));
  const by = smooth(series(frames, f => (Y(f, LM.L_SH) + Y(f, LM.R_SH) + Y(f, LM.L_HIP) + Y(f, LM.R_HIP)) / 4), K(0.25));
  const rx = hx.map((v, i) => v - bx[i]), ry = hy.map((v, i) => v - by[i]);
  const sp = smooth(rx.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return Math.hypot(rx[b] - rx[a], ry[b] - ry[a]) / ((b - a) || 1) * fps / (L[i] || Lmed); // torso-lengths / s
  }), K(0.02));
  const noise = jitterTL(frames, Lmed);

  // candidate impacts: hands at a local low point while moving fast
  const sorted = [...sp].sort((a, b) => a - b);
  const thr = R ? Math.max(2, sorted[Math.floor(n * 0.97)] * 0.2) : Math.max(4, sorted[Math.floor(n * 0.97)] * 0.3);
  const w = S(0.1), cands = [];
  for (let i = 1; i < n - 1; i++) {
    if (hy[i] < hy[i - 1] || hy[i] < hy[i + 1]) continue;
    const lo = Math.max(0, i - w), hi = Math.min(n - 1, i + w);
    if (argmax(hy, lo, hi) !== i) continue;
    const peak = sp[argmax(sp, lo, hi)];
    if (peak < thr) continue;
    const prev = cands[cands.length - 1];
    if (prev && i - prev.i < S(0.3)) { if (peak > prev.peak) cands[cands.length - 1] = { i, peak }; }
    else cands.push({ i, peak });
  }

  const swings = [], rejected = [];
  let prevEnd = 0;
  const reject = (i, why) => rejected.push({ impact: i, t: +(i / fps).toFixed(2), reason: why });
  for (const { i: imp0, peak } of cands) {
    if (imp0 < prevEnd) continue;
    const Li = L[imp0] || Lmed;
    const lo = Math.max(prevEnd, imp0 - S(R ? 1.5 : 0.75));
    if (imp0 - lo < 2) { reject(imp0, 'no backswing before impact'); continue; }
    const top0 = argmin(hy, lo, imp0 - 1);
    if (top0 === lo && lo > 0 && hy[lo - 1] <= hy[lo]) { reject(imp0, 'downswing longer than 0.75 s (slow motion or not a swing)'); continue; }
    const rise = (hy[imp0] - hy[top0]) / Li;
    if (rise < (R ? 0.4 : 1.0)) { reject(imp0, `hands rose only ${rise.toFixed(2)} torso lengths (waggle, chip or partial swing)`); continue; }
    if (!R && hy[top0] > shY[top0] + 0.15 * Li) { reject(imp0, 'hands below shoulder height at the top'); continue; }
    if (hy[imp0] < hipY[imp0] - (R ? 0.6 : 0.25) * Li) { reject(imp0, 'hands not low enough at impact'); continue; }
    // follow-through: hands rise again after impact
    const fEnd = Math.min(n - 1, imp0 + S(1.2));
    const fin0 = argmin(hy, imp0, fEnd);
    if ((hy[imp0] - hy[fin0]) / Li < (R ? 0.25 : 0.6)) { reject(imp0, 'no follow-through after impact'); continue; }
    let finish = fin0;
    for (let j = imp0; j <= fin0; j++) if (hy[j] - hy[fin0] < 0.05 * Li) { finish = j; break; }

    // ---- takeaway start (address) ----
    // e = distance of the hands from where they are at the top. It falls steadily through the backswing, is flat
    // at address and falls again (toward the top) during a waggle, so walking back from the top we stop at the
    // first clear drop below the running maximum.
    const tx = hxA[top0], ty = hyA[top0];
    const e = j => Math.hypot(hxA[j] - tx, hyA[j] - ty) / (L[j] || Lmed);
    const eNoise = noise / Math.sqrt(2 * (2 * K(0.05) + 1)); // jitter of the smoothed two-wrist mean
    const delta = Math.max(0.03, 4 * eNoise);
    const stopDrop = Math.max(0.08, 3 * delta);
    const wLo = Math.max(prevEnd, top0 - S(2.5));
    let emax = -1, jstop = wLo, clear = false;
    for (let j = top0; j >= wLo; j--) {
      const v = e(j);
      if (v > emax) emax = v;
      else if (v < emax - stopDrop) { clear = true; jstop = j; break; }
    }
    // address level = median of the plateau (frames near the maximum); robust to jitter
    const plateau = [];
    for (let j = jstop; j <= top0; j++) if (e(j) >= emax - 2 * delta) plateau.push(e(j));
    const eA = median(plateau);
    const cross = level => { // latest time before the top that e was still >= level (fractional frames)
      for (let j = top0; j > jstop; j--) if (e(j - 1) >= level) { const a = e(j - 1), b = e(j); return j - 1 + (a - level) / ((a - b) || 1); }
      return NaN;
    };
    const t1 = cross(eA - delta), t2 = cross(eA - 4 * delta);
    let addressT = Number.isFinite(t1) ? t1 : jstop;
    if (Number.isFinite(t2) && t2 > t1) addressT = clamp(2 * t1 - t2, jstop, t1); // quadratic (ease-in) onset extrapolation
    // a still address lasting >= 0.3 s (or a waggle that stopped the walk) means the start is well defined
    let still = 0;
    for (let j = Math.floor(addressT); j >= jstop && Math.abs(e(j) - eA) < 2 * delta; j--) still++;
    clear = clear || still >= S(0.3);
    // ---- sub-frame top and impact ----
    // Top = highest hands (vertical reversal). Robust to an over-the-top move, which pushes the hands outward
    // rather than up. The extremum is flat and asymmetric, hence the two-sided parabola fit on unsmoothed data.
    const top = argmin(hyImp, Math.max(0, top0 - 2), Math.min(n - 1, top0 + 2));
    const topT = vertexAsym(hyr, top, Math.max(2, Math.round(0.07 * fps)));
    const impact = argmax(hyImp, Math.max(0, imp0 - 2), Math.min(n - 1, imp0 + 2));
    const impactT = vertex(hyImp, impact);
    const address = clamp(Math.round(addressT), 0, top - 1);

    const bs = (topT - addressT) / fps, ds = (impactT - topT) / fps, tempo = bs / ds;
    if (!(R ? ds >= 0.05 && ds <= 1.5 : ds >= 0.12 && ds <= 0.7)) { reject(imp0, `downswing ${ds.toFixed(2)} s is outside 0.12–0.7 s`); continue; }
    if (!(R ? bs >= 0.15 && bs <= 5 : bs >= 0.35 && bs <= 2.5)) { reject(imp0, `backswing ${bs.toFixed(2)} s is outside 0.35–2.5 s`); continue; }
    if (!(R ? tempo >= 0.5 && tempo <= 12 : tempo >= 1.0 && tempo <= 7)) { reject(imp0, `tempo ${tempo.toFixed(1)}:1 is not plausible`); continue; }
    // key frames need a pose nearby
    const near = Math.max(2, Math.round(0.1 * fps));
    if ([address, top, impact, finish].some(k => !frames[nearestValid(frames, k, near)])) { reject(imp0, 'no pose near a key frame'); continue; }

    const sw = { fps, address, top, impact, finish, start: Math.max(0, address - S(0.5)), end: Math.min(n - 1, finish + S(0.4)),
      t: { address: +addressT.toFixed(3), top: +topT.toFixed(3), impact: +impactT.toFixed(3) } };
    sw.quality = swingQuality(frames, sw, fps, { handGap, noise, clearAddress: clear, peak });
    if (R) { sw.relaxed = true; sw.peakSpeed = +peak.toFixed(2); }
    swings.push(sw);
    prevEnd = finish;
  }
  if (R && swings.length > 1) { const k = swings.reduce((b, w, i) => w.peakSpeed > swings[b].peakSpeed ? i : b, 0); swings.splice(0, swings.length, swings[k]); }
  return { swings, rejected, hx, hy, sp, noise: +noise.toFixed(4) };
}

// ---------------- per-swing quality ----------------
// Each group is 0..1. visScore maps MediaPipe visibility to a usable/unusable scale.
const visScore = v => clamp01((v - 0.35) / 0.4); // 0.35 -> 0, 0.75+ -> 1
function swingQuality(frames, sw, fps, { handGap, noise, clearAddress, peak }) {
  const near = Math.max(2, Math.round(0.1 * fps));
  const F = i => frames[nearestValid(frames, i, near)];
  const A = F(sw.address), T = F(sw.top), I = F(sw.impact), Fi = F(sw.finish);
  const vm = (fs, idx) => mean(fs.flatMap(f => idx.map(k => V(f, k))));
  const best = (f, a, b) => Math.max(V(f, a), V(f, b));
  const gapFrac = (a, b) => { let g = 0; for (let i = a; i <= b; i++) g += handGap[i] || !frames[i] ? 1 : 0; return g / (b - a + 1); };
  const gAll = gapFrac(sw.address, sw.finish), gDown = gapFrac(sw.top, sw.impact);
  const nd = sw.t.impact - sw.t.top; // downswing length in frames
  const bs = (sw.t.top - sw.t.address) / fps, ds = nd / fps, tempo = bs / ds;
  const q = {
    hands: visScore(mean([A, T, I].map(f => best(f, LM.L_WR, LM.R_WR)))) * clamp01(1 - 1.2 * gDown),
    shoulders: visScore(vm([A, T, I], [LM.L_SH, LM.R_SH])),
    hips: visScore(vm([A, T, I], [LM.L_HIP, LM.R_HIP])),
    head: visScore(vm([A, T, I], [LM.NOSE])),
    knees: visScore(Math.max(vm([A, T], [LM.L_HIP, LM.L_KN, LM.L_AN]), vm([A, T], [LM.R_HIP, LM.R_KN, LM.R_AN]))),
    arms: visScore(Math.max(vm([T], [LM.L_SH, LM.L_EL, LM.L_WR]), vm([T], [LM.R_SH, LM.R_EL, LM.R_WR]))),
    feet: visScore(vm([Fi], [LM.L_AN, LM.R_AN, LM.L_HIP, LM.R_HIP])),
    // timing resolution: <=3 frames of downswing is useless, >=12 frames is as good as 2D gets
    timing: clamp01((nd - 3) / 9) * clamp01(1 - 1.2 * gDown) * (clearAddress ? 1 : 0.7),
    noise: clamp01(1 - (noise - 0.015) / 0.045), // jitter in torso lengths (0.015 ok, 0.06 useless)
    plausible: tempo >= 1.5 && tempo <= 5 ? 1 : 0.6,
    gaps: clamp01(1 - 1.5 * gAll),
    speed: +peak.toFixed(1), // peak hand speed, torso lengths / s (informational)
  };
  const core = 0.35 * q.hands + 0.35 * q.shoulders + 0.2 * q.hips + 0.1 * q.head;
  q.overall = core * q.gaps * Math.sqrt(q.timing) * q.noise * q.plausible;
  for (const k in q) q[k] = +q[k].toFixed(3);
  return q;
}

// ---------------- per-swing metrics ----------------
export function swingMetrics(frames, sw, fps, view, hx, hy) {
  const near = Math.max(2, Math.round(0.1 * fps));
  const F = i => frames[nearestValid(frames, i, near)];
  const A = F(sw.address), T = F(sw.top), I = F(sw.impact), Fi = F(sw.finish);
  const L = torso(A) || 1;
  const t = sw.t || { address: sw.address, top: sw.top, impact: sw.impact };
  const m = {
    backswing_s: (t.top - t.address) / fps,
    downswing_s: (t.impact - t.top) / fps,
  };
  m.tempo = m.backswing_s / (m.downswing_s || 1 / fps);
  m.hand_height_top = (mid(T, LM.L_SH, LM.R_SH)[1] - (Y(T, LM.L_WR) + Y(T, LM.R_WR)) / 2) / L; // torso lengths above shoulders

  // shoulder/hip turn estimates (3D world landmarks)
  const sTurn = angDiff(yaw(T, 0), yaw(A, 0)), hTurn = angDiff(yaw(T, 1), yaw(A, 1));
  if (!Number.isNaN(sTurn)) { m.shoulder_turn_est = sTurn; m.hip_turn_est = hTurn; m.x_factor_est = sTurn - hTurn; }

  const q = sw.quality || {};
  let conf = Number.isFinite(q.overall) ? q.overall : 1;
  if (view === 'dtl') {
    // which image side the ball is on: hands hang in front of the hips at address
    const toBall = Math.sign(((X(A, LM.L_WR) + X(A, LM.R_WR)) / 2) - mid(A, LM.L_HIP, LM.R_HIP)[0]) || 1;
    m.toBall = toBall;
    m.spine_address = spineTilt(A, toBall);
    m.spine_top = spineTilt(T, toBall);
    m.spine_impact = spineTilt(I, toBall);
    m.spine_loss_top = m.spine_address - m.spine_top;
    m.spine_loss_impact = m.spine_address - m.spine_impact;
    // pelvis toward the ball at impact (early extension), torso lengths
    m.pelvis_to_ball = (mid(I, LM.L_HIP, LM.R_HIP)[0] - mid(A, LM.L_HIP, LM.R_HIP)[0]) * toBall / L;
    // head: positive = down / toward ball
    m.head_down_top = (Y(T, LM.NOSE) - Y(A, LM.NOSE)) / L;
    m.head_down_impact = (Y(I, LM.NOSE) - Y(A, LM.NOSE)) / L;
    m.head_to_ball_impact = (X(I, LM.NOSE) - X(A, LM.NOSE)) * toBall / L;
    // trail knee flex: trail leg is the one nearer the camera, i.e. the more visible knee
    const kAng = (f, s) => s === 'R' ? angleAt(f, LM.R_HIP, LM.R_KN, LM.R_AN) : angleAt(f, LM.L_HIP, LM.L_KN, LM.L_AN);
    const side = (A.p[LM.R_KN * 3 + 2] >= A.p[LM.L_KN * 3 + 2]) ? 'R' : 'L';
    m.trail_knee_address = kAng(A, side);
    m.trail_knee_straighten = kAng(T, side) - kAng(A, side); // + = straightened
    // hand path: downswing vs backswing at matched hand heights (upper part of the swing)
    m.path_offset = hx && hy ? pathOffset(sw, hx, hy, toBall, L) : NaN;
    // camera alignment: shoulders should overlap from down the line. Wide shoulders = camera off the target line.
    const shW = dist([X(A, LM.L_SH), Y(A, LM.L_SH)], [X(A, LM.R_SH), Y(A, LM.R_SH)]) / L;
    q.alignment = +clamp01(1 - (shW - 0.35) / 0.3).toFixed(3);
  } else {
    // face-on: target side = opposite the hands at the top
    const toTarget = -Math.sign(((X(T, LM.L_WR) + X(T, LM.R_WR)) / 2) - mid(T, LM.L_SH, LM.R_SH)[0]) || 1;
    m.toTarget = toTarget;
    const hip = f => mid(f, LM.L_HIP, LM.R_HIP)[0];
    m.hip_sway_top = (hip(A) - hip(T)) * toTarget / L;            // + = moved away from target in backswing
    m.hip_slide_impact = (hip(I) - hip(A)) * toTarget / L;         // + = toward target at impact
    m.head_sway_top = (X(A, LM.NOSE) - X(T, LM.NOSE)) * toTarget / L; // + = away from target
    m.head_ahead_impact = (X(I, LM.NOSE) - X(A, LM.NOSE)) * toTarget / L; // + = head moved toward target
    m.spine_tilt_impact = spineTilt(I, -toTarget);                 // + = upper body tilted away from target
    m.spine_tilt_address = spineTilt(A, -toTarget);
    m.spine_tilt_top = spineTilt(T, -toTarget);                    // + = tilted away from target at the top (new)
    // lead arm: for a right-hander the lead (left) arm is the one on the target side at address
    const leadL = (X(A, LM.L_SH) - X(A, LM.R_SH)) * toTarget > 0;
    m.lead_arm_top = leadL ? angleAt(T, LM.L_SH, LM.L_EL, LM.L_WR) : angleAt(T, LM.R_SH, LM.R_EL, LM.R_WR);
    m.handed = leadL ? 'right' : 'left';
    // hips over lead foot at finish
    const leadAnk = leadL ? [X(Fi, LM.L_AN), Y(Fi, LM.L_AN)] : [X(Fi, LM.R_AN), Y(Fi, LM.R_AN)];
    const trailAnk = leadL ? [X(Fi, LM.R_AN), Y(Fi, LM.R_AN)] : [X(Fi, LM.L_AN), Y(Fi, LM.L_AN)];
    const stance = (leadAnk[0] - trailAnk[0]) || 1;
    m.finish_weight_lead = clamp((hip(Fi) - trailAnk[0]) / stance, -0.5, 1.5); // 1 = hips over lead ankle
    q.alignment = 1;
  }
  m.confidence = clamp01(conf);
  if (sw.quality) sw.quality.alignment = q.alignment;
  for (const k in m) if (typeof m[k] === 'number') m[k] = Math.round(m[k] * 1000) / 1000;
  return m;
}

function nearestValid(frames, i, maxD = 30) {
  for (let d = 0; d <= maxD; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; }
  return i;
}

function pathOffset(sw, hx, hy, toBall, L) {
  const back = [], down = [];
  for (let i = sw.address; i <= sw.top; i++) back.push([hx[i], hy[i]]);
  for (let i = sw.top; i <= sw.impact; i++) down.push([hx[i], hy[i]]);
  const yTop = hy[sw.top], yImp = hy[sw.impact];
  const xAt = (pts, y) => { // x of the path at height y (first crossing)
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i - 1], [x2, y2] = pts[i];
      if ((y1 - y) * (y2 - y) <= 0 && y1 !== y2) return x1 + (x2 - x1) * (y - y1) / (y2 - y1);
    }
    return NaN;
  };
  const diffs = [];
  for (let k = 0.15; k <= 0.6; k += 0.075) { // upper ~half of the swing arc
    const y = yTop + (yImp - yTop) * k, a = xAt(back, y), b = xAt(down, y);
    if (!Number.isNaN(a) && !Number.isNaN(b)) diffs.push((b - a) * toBall / L);
  }
  return diffs.length ? mean(diffs) : NaN; // + = downswing outside (over the top), - = under/inside
}

// ---------------- whole-session analysis ----------------
const isLow = s => !!s.lowConfidence || (s.metrics && Number.isFinite(s.metrics.confidence) && s.metrics.confidence < CONF_MIN);

// Mean/std per numeric metric over the given swings (pass only the swings you trust).
export function summarize(swings) {
  const summary = {};
  if (!swings.length) return summary;
  const keys = [...new Set(swings.flatMap(s => Object.keys(s.metrics)))].filter(k => !/^to/.test(k) && swings.some(s => typeof s.metrics[k] === 'number'));
  for (const k of keys) {
    const vals = swings.map(s => s.metrics[k]).filter(v => Number.isFinite(v));
    if (vals.length) summary[k] = { mean: +mean(vals).toFixed(3), std: +std(vals).toFixed(3), n: vals.length };
  }
  return summary;
}

export function analyze(frames, fps, opts = {}) {
  const seg = findSwings(frames, fps, { relaxed: !!opts.relaxed });
  let view = opts.view && opts.view !== 'auto' ? opts.view : null;
  if (!view) {
    // judge the camera angle from the address frames of the swings (not from people walking around)
    const addr = (seg.swings || []).flatMap(sw => frames.slice(Math.max(0, sw.address - Math.round(fps * 0.3)), sw.address + 1));
    view = detectView(addr.filter(Boolean).length >= 3 ? addr : frames);
  }
  if (!seg.swings || !seg.swings.length) return { view, swings: [], summary: {}, faults: [], strengths: [], skipped: [], rejected: seg.rejected || [] };
  const swings = seg.swings.map((sw, i) => {
    const metrics = swingMetrics(frames, sw, fps, view, seg.hx, seg.hy);
    const s = { ...sw, n: i + 1, metrics, handPath: handPath(sw, seg.hx, seg.hy) };
    if (metrics.confidence < CONF_MIN) s.lowConfidence = true;
    return s;
  });
  const summary = summarize(swings.filter(s => !s.lowConfidence));
  const { faults, strengths, skipped } = diagnose(summary, view, swings);
  return { view, swings, summary, faults, strengths, skipped, rejected: seg.rejected };
}

function handPath(sw, hx, hy) {
  const pts = [];
  for (let i = sw.address; i <= sw.finish; i++) pts.push([Math.round(hx[i]), Math.round(hy[i])]);
  return { pts, top: sw.top - sw.address, impact: sw.impact - sw.address };
}

// ---------------- diagnosis ----------------
// Thresholds are deliberately conservative for 2D video. severity 0..1
const sev = (v, start, full) => clamp((v - start) / (full - start), 0, 1);

// Which measurement groups each fault's evidence relies on (see swingQuality).
const NEEDS = {
  tempo_quick: ['timing', 'hands'], tempo_slow: ['timing', 'hands'], tempo_inconsistent: ['timing', 'hands'],
  posture_loss_backswing: ['hips', 'shoulders'], early_extension: ['hips', 'shoulders'],
  setup_upright: ['hips', 'shoulders'], setup_hunched: ['hips', 'shoulders'],
  over_the_top: ['hands', 'timing', 'alignment'], stuck_inside: ['hands', 'timing', 'alignment'],
  head_dip: ['head'], head_rise: ['head'], head_toward_ball: ['head'],
  trail_knee_straightens: ['knees'],
  hip_sway: ['hips'], head_sway: ['head'], reverse_pivot: ['head'], hanging_back: ['hips'], hip_slide: ['hips'],
  finish_on_back_foot: ['feet'], lead_arm_collapse: ['arms'], reverse_tilt_impact: ['hips', 'shoulders'],
  limited_turn: ['shoulders'],
};

// S: summary ({ key: {mean, std, n} }). swings: optional; when given, low-confidence swings are left out (the
// summary is recomputed without them if needed) and faults whose measurements are unreliable are skipped.
export function diagnose(S, view, swings) {
  const all = Array.isArray(swings) ? swings : [];
  const usable = all.filter(s => !isLow(s));
  const skipped = [];
  if (all.length && !usable.length) {
    return { faults: [], strengths: [], skipped: [{ id: '*', reason: 'All swings were measured with low confidence (landmarks hidden, frame rate too low or tracking gaps).' }] };
  }
  if (usable.length && usable.length < all.length && usable.every(s => s.metrics)) S = summarize(usable);
  const nSw = all.length ? usable.length : 0;
  const Q = g => { const v = usable.map(s => s.quality && s.quality[g]).filter(Number.isFinite); return v.length ? mean(v) : 1; };
  const reliable = id => (NEEDS[id] || []).every(g => Q(g) >= QUALITY_MIN);
  const weak = id => (NEEDS[id] || []).filter(g => Q(g) < QUALITY_MIN);

  const g = k => (S[k] ? S[k].mean : NaN), sd = k => (S[k] ? S[k].std : NaN);
  const faults = [], strengths = [];
  const add = (id, s, evidence) => {
    if (!(s > 0.05)) return;
    if (!reliable(id)) { skipped.push({ id, reason: `low-quality ${weak(id).join(', ')} measurements` }); return; }
    faults.push({ id, severity: +s.toFixed(2), evidence });
  };
  const good = (text, ...ids) => { if (ids.every(reliable)) strengths.push(text); };
  const f1 = v => v.toFixed(1), f2 = v => v.toFixed(2);
  // A number outside what any golfer produces means the camera angle or tracking is off, not a swing fault.
  const implausible = (id, cond, what) => { if (cond) skipped.push({ id, reason: `${what}: check the camera angle and that the whole body is in frame` }); return cond; };
  // frame rate of the usable swings (older sessions don't store it: treat as unknown = normal thresholds)
  const fpsList = usable.map(s => s.fps).filter(Number.isFinite);
  const lowFps = fpsList.length && Math.min(...fpsList) < 50;

  // Thresholds below follow docs/coaching-review.md section 2 where accepted (see docs/measurement-notes.md).
  const tempo = g('tempo');
  if (Number.isFinite(tempo)) {
    // at < 50 fps tempo carries about ±0.2 more uncertainty, so the band is wider
    const [lo, hi] = lowFps ? [2.3, 3.9] : [2.4, 3.7];
    const fpsNote = lowFps ? ` (filmed below 50 fps, so tempo is only good to about ±0.2: film at 60 fps for a firmer number)` : '';
    if (tempo < lo) add('tempo_quick', sev(lo - tempo, 0, 0.8), `Tempo averages ${f1(tempo)}:1 (tour players are usually about 3:1)${fpsNote}.`);
    else if (tempo > hi) add('tempo_slow', sev(tempo - hi, 0, 1), `Tempo averages ${f1(tempo)}:1, a long, slow backswing compared with the downswing${fpsNote}.`);
    else good(`Tempo averages ${f1(tempo)}:1, close to the 3:1 tour pattern.`, 'tempo_quick');
    const bsd = sd('backswing_s'), dsd = sd('downswing_s');
    if (nSw >= 5 && bsd > 0.12) add('tempo_inconsistent', sev(bsd, 0.12, 0.3),
      `Backswing time varies by ±${f2(bsd)} s across swings while the downswing varies by ±${f2(dsd)} s.`);
    else if (nSw >= 5) good(`Repeatable timing: backswing varies only ±${f2(bsd)} s.`, 'tempo_inconsistent');
  }

  if (view === 'dtl') {
    const lossT = g('spine_loss_top'), lossI = g('spine_loss_impact'), ee = g('pelvis_to_ball');
    const sa = g('spine_address');
    if (!implausible('setup_upright', sa < 10 || sa > 60, `spine bend at address measured ${f1(sa)}°`)) {
      if (lossT > 3) add('posture_loss_backswing', sev(lossT, 3, 9), `Spine bend drops ${f1(lossT)}° from address (${f1(sa)}°) to the top (${f1(g('spine_top'))}°).`);
      if (ee > 0.08 || lossI > 6) add('early_extension', Math.max(sev(ee, 0.08, 0.22), sev(lossI, 6, 14)),
        `Pelvis moves ${f2(ee)} torso-lengths toward the ball by impact and spine bend changes ${f1(lossI)}° (address ${f1(sa)}° → impact ${f1(g('spine_impact'))}°).`);
      if (!(lossT > 3) && !(ee > 0.08) && !(lossI > 6)) good(`Posture holds: spine bend stays within ${f1(Math.max(Math.abs(lossT || 0), Math.abs(lossI || 0)))}° of address.`, 'early_extension');
      if (sa < 25) add('setup_upright', sev(25 - sa, 0, 10), `Spine bend at address is ${f1(sa)}°; most good players set up around 30–40° from vertical.`);
      if (sa > 48) add('setup_hunched', sev(sa - 48, 0, 10), `Spine bend at address is ${f1(sa)}°, very bent over.`);
    }
    const po = g('path_offset');
    if (!implausible('over_the_top', Math.abs(po) > 1, `hand path offset measured ${f2(po)} torso lengths`)) {
      if (po > 0.05) add('over_the_top', sev(po, 0.05, 0.25), `In early downswing your hands are ${f2(po)} torso-lengths outside (toward the ball) of where they went back.`);
      else if (po < -0.35) {
        // "stuck" needs the body stall too: without early extension, halve it
        const ee2 = faults.some(f => f.id === 'early_extension');
        add('stuck_inside', sev(-po, 0.35, 0.6) * (ee2 ? 1 : 0.5), `Hands drop ${f2(-po)} torso-lengths under the backswing path; club likely approaches too far from the inside.`);
      } else if (Number.isFinite(po)) good(`Hands shallow or match the backswing path on the way down (offset ${f2(po)}), no over-the-top move.`, 'over_the_top');
    }
    const hd = g('head_down_impact'), hb = g('head_to_ball_impact');
    if (hd > 0.10) add('head_dip', sev(hd, 0.10, 0.22), `Head drops ${f2(hd)} torso-lengths between address and impact.`);
    else if (hd < -0.08) add('head_rise', sev(-hd, 0.08, 0.2), `Head rises ${f2(-hd)} torso-lengths by impact.`);
    if (hb > 0.1) add('head_toward_ball', sev(hb, 0.1, 0.25), `Head moves ${f2(hb)} torso-lengths toward the ball by impact.`);
    if (hd <= 0.10 && hd >= -0.08 && !(hb > 0.1)) good('Head stays steady from address to impact.', 'head_dip');
    const tk = g('trail_knee_straighten');
    // only matters when posture goes with it; otherwise half severity
    if (tk > 15) add('trail_knee_straightens', sev(tk, 15, 30) * (lossT > 2 ? 1 : 0.5), `Trail knee straightens ${f1(tk)}° by the top.`);
  } else {
    const hs = g('hip_sway_top'), hsh = g('head_sway_top'), slide = g('hip_slide_impact'), tilt = g('spine_tilt_impact');
    const arm = g('lead_arm_top'), fin = g('finish_weight_lead'), tiltTop = g('spine_tilt_top');
    if (hs > 0.15) add('hip_sway', sev(hs, 0.15, 0.32), `Hips slide ${f2(hs)} torso-lengths away from the target in the backswing.`);
    if (hsh > 0.20) add('head_sway', sev(hsh, 0.20, 0.4), `Head moves ${f2(hsh)} torso-lengths away from the target in the backswing.`);
    if (hsh < -0.10 || tiltTop < -2) {
      const s1 = sev(-hsh, 0.10, 0.22), s2 = sev(-tiltTop, 2, 10);
      add('reverse_pivot', Math.max(s1, s2), s2 >= s1
        ? `At the top your upper body tilts ${f1(-tiltTop)}° toward the target (it should tilt away): weight is going the wrong way.`
        : `Head moves toward the target in the backswing (${f2(-hsh)}): weight is going the wrong way.`);
    }
    if (slide < 0.0) add('hanging_back', sev(-slide, 0, 0.15), `At impact your hips are ${f2(-slide)} torso-lengths behind where they started: no shift to the lead side.`);
    else if (slide > 0.35) add('hip_slide', sev(slide, 0.35, 0.6), `Hips slide ${f2(slide)} torso-lengths toward the target by impact (turn is replaced by slide).`);
    else if (Number.isFinite(slide)) good(`Good pressure shift: hips move ${f2(slide)} torso-lengths toward the target by impact.`, 'hanging_back');
    if (fin < 0.65) add('finish_on_back_foot', sev(0.65 - fin, 0, 0.4), `At the finish your hips are only ${Math.round(fin * 100)}% of the way to the lead foot.`);
    if (arm < 145) add('lead_arm_collapse', sev(145 - arm, 0, 30), `Lead arm bends to ${Math.round(arm)}° at the top.`);
    if (tilt < 0) add('reverse_tilt_impact', sev(-tilt, 0, 10), `Upper body leans toward the target at impact (${f1(tilt)}°); good players tilt away about 10–25°.`);
    else if (tilt >= 8) good(`Upper body tilts ${f1(tilt)}° away from the target at impact, as good ball strikers do.`, 'reverse_tilt_impact');
    // shoulder turn: only from face-on (world-landmark depth runs along the target line from down the line)
    const st = g('shoulder_turn_est');
    if (Number.isFinite(st) && !implausible('limited_turn', st > 140, `shoulder turn estimate ${Math.round(st)}°`)) {
      if (st < 65) add('limited_turn', sev(65 - st, 0, 25) * 0.6, `Estimated shoulder turn at the top is about ${Math.round(st)}° (estimate from a single camera).`);
      else if (st > 80) good(`Full shoulder turn, about ${Math.round(st)}° (estimate).`, 'limited_turn');
    }
  }
  faults.sort((a, b) => b.severity - a.severity);
  return { faults, strengths, skipped };
}
