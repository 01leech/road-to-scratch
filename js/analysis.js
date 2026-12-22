// Swing analysis engine: pure functions, no DOM.
// Input: per-frame pose (pixel coords) from pose.js. Output: swings, metrics, faults.
// Accuracy notes for every metric live in docs/measurement-notes.md.

// Version of the measuring rules. Sessions measured by an older one are measured again from their stored poses.
export const RULES = 2;
export const LM = { NOSE: 0, L_EAR: 7, R_EAR: 8, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16,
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

// Middle of the head: between the ears (steadier than the nose, which swings round as the head turns).
function headC(f) {
  const a = V(f, LM.L_EAR), b = V(f, LM.R_EAR);
  if (a >= VIS_MIN && b >= VIS_MIN) return mid(f, LM.L_EAR, LM.R_EAR);
  return a >= VIS_MIN ? [X(f, LM.L_EAR), Y(f, LM.L_EAR)] : b >= VIS_MIN ? [X(f, LM.R_EAR), Y(f, LM.R_EAR)] : [X(f, LM.NOSE), Y(f, LM.NOSE)];
}
// Lean of the hips-to-head line from vertical (deg), positive toward `dir`. The hips-to-shoulders line reads up to 10° off
// when the shoulders turn (docs/measurement-notes.md), so posture is judged from the head.
function trunkLean(f, dir = 1) { const h = mid(f, LM.L_HIP, LM.R_HIP), e = headC(f); return deg(Math.atan2((e[0] - h[0]) * dir, h[1] - e[1])); }

// The pose around a key moment: the median of every landmark over frames a..b, so one bad frame can't decide anything.
function steadyPose(frames, a, b) {
  const L = []; for (let i = Math.max(0, a); i <= Math.min(frames.length - 1, b); i++) if (frames[i]) L.push(frames[i]);
  if (L.length < 2) return L[0] || null;
  const med = g => { const s = L.map(g).filter(Number.isFinite).sort((x, y) => x - y); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
  const W = L.filter(f => f.w).length > L.length / 2;
  return { p: Float32Array.from(L[0].p, (_, k) => med(f => f.p[k])), w: W ? Float32Array.from(L.find(f => f.w).w, (_, k) => med(f => (f.w ? f.w[k] : NaN))) : null };
}
// The four poses a swing is measured from.
function keyPoses(frames, sw, fps) {
  const near = Math.max(2, Math.round(0.1 * fps)), one = i => frames[nearestValid(frames, i, near)], h = s => Math.round(s * fps);
  const still = sw.still ?? 0; // frames the hands were still before the takeaway
  return [steadyPose(frames, sw.address - Math.min(h(0.15), still), sw.address) || one(sw.address), steadyPose(frames, sw.top - h(0.017), sw.top + h(0.017)) || one(sw.top),
    steadyPose(frames, sw.impact - h(0.01), sw.impact + h(0.01)) || one(sw.impact), one(sw.finish)];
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
    if (rise < (R ? 0.4 : 0.9)) { reject(imp0, `hands rose only ${rise.toFixed(2)} torso lengths (waggle, chip or partial swing)`); continue; }
    if (!R && hy[top0] > shY[top0] + 0.3 * Li) { reject(imp0, 'hands below shoulder height at the top'); continue; }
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
    const e = j => Math.hypot(hxA[j] - tx, hyA[j] - ty) / Li; // one scale throughout: a torso that reads longer for a moment must not look like hand movement
    const eNoise = noise / Math.sqrt(2 * (2 * K(0.05) + 1)); // jitter of the smoothed two-wrist mean
    const delta = Math.max(0.03, 4 * eNoise);
    const stopDrop = Math.max(0.08, 3 * delta);
    const wLo = Math.max(prevEnd, top0 - S(2.5));
    let emax = -1, jstop = wLo, clear = false;
    for (let j = top0; j >= wLo; j--) {
      const v = e(j);
      if (v > emax) emax = v;
      else if (v < emax - stopDrop && emax > 0.6 * rise) { clear = true; jstop = j; break; }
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
    const waggled = clear; clear = clear || still >= S(0.3);
    // ---- sub-frame top and impact ----
    // Top = highest hands (vertical reversal). Robust to an over-the-top move, which pushes the hands outward
    // rather than up. The extremum is flat and asymmetric, hence the two-sided parabola fit on unsmoothed data.
    const top = argmin(hyImp, Math.max(0, top0 - 2), Math.min(n - 1, top0 + 2));
    let topGap = 0; // how far apart the two readings of the top are (frames)
    let topT = vertexAsym(hyr, top, Math.max(2, Math.round(0.07 * fps)));
    { // Near the top the hands can hang or drift level for a tenth of a second, and the highest point can fall anywhere
      // in it. The downswing starts when they leave that spot for good: timed from two distances, as at the takeaway.
      const k = argmin(sp, Math.max(1, top - S(0.15)), Math.max(1, Math.min(imp0 - S(0.12), top + S(0.2)))), w3 = K(0.02);
      const px = median(hxr.slice(Math.max(0, k - w3), k + w3 + 1)), py = median(hyr.slice(Math.max(0, k - w3), k + w3 + 1));
      const off = j => Math.hypot(hxr[j] - px, hyr[j] - py) / Li;
      const leave = lv => { for (let j = imp0; j > k; j--) if (off(j - 1) < lv) return j - 1 + (lv - off(j - 1)) / ((off(j) - off(j - 1)) || 1); return NaN; };
      const a1 = leave(0.07), a2 = leave(0.28);
      // the highest point tends to come early and the leaving time late, so take the middle of the two
      if (Number.isFinite(a1) && Number.isFinite(a2)) { const late = clamp(2 * a1 - a2, k, a1); topGap = Math.abs(late - topT); topT = (topT + late) / 2; }
    }
    const impact = argmax(hyImp, Math.max(0, imp0 - 2), Math.min(n - 1, imp0 + 2));
    const impactT = vertex(hyImp, impact);
    const address = clamp(Math.round(addressT), 0, Math.round(topT) - 1);

    const bs = (topT - addressT) / fps, ds = (impactT - topT) / fps, tempo = bs / ds;
    if (!(R ? ds >= 0.05 && ds <= 1.5 : ds >= 0.12 && ds <= 0.7)) { reject(imp0, `downswing ${ds.toFixed(2)} s is outside 0.12–0.7 s`); continue; }
    if (!(R ? bs >= 0.15 && bs <= 5 : bs >= 0.35 && bs <= 2.5)) { reject(imp0, `backswing ${bs.toFixed(2)} s is outside 0.35–2.5 s`); continue; }
    if (!(R ? tempo >= 0.5 && tempo <= 12 : tempo >= 1.0 && tempo <= 7)) { reject(imp0, `tempo ${tempo.toFixed(1)}:1 is not plausible`); continue; }
    // key frames need a pose nearby
    const near = Math.max(2, Math.round(0.1 * fps));
    if ([address, top, impact, finish].some(k => !frames[nearestValid(frames, k, near)])) { reject(imp0, 'no pose near a key frame'); continue; }

    const sw = { fps, address, top: Math.round(topT), impact, finish, still, topGap: +(topGap / fps).toFixed(3), start: Math.max(0, address - S(0.5)), end: Math.min(n - 1, finish + S(0.4)),
      t: { address: +addressT.toFixed(3), top: +topT.toFixed(3), impact: +impactT.toFixed(3) } };
    sw.quality = swingQuality(frames, sw, fps, { handGap, noise, clearAddress: clear, setup: still >= S(0.15) ? 1 : waggled ? 0.8 : 0.3, peak });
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
function swingQuality(frames, sw, fps, { handGap, noise, clearAddress, setup, peak }) {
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
    // a real setup in the frame, and feet that stay put going back (if they jump, the skeleton wasn't on the golfer)
    setup: setup * clamp01(1 - (feetMove(A, T) - 0.25) / 0.25),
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

// How far the steadier foot moves between two poses, in torso lengths.
function feetMove(a, b) {
  const L = torso(a) || 1, m = k => (V(a, k) < VIS_MIN || V(b, k) < VIS_MIN ? NaN : dist([X(a, k), Y(a, k)], [X(b, k), Y(b, k)]) / L);
  const v = [m(LM.L_AN), m(LM.R_AN)].filter(Number.isFinite); return v.length ? Math.min(...v) : 0;
}

// ---------------- per-swing metrics ----------------
export function swingMetrics(frames, sw, fps, view, hx, hy) {
  const [A, T, I, Fi] = keyPoses(frames, sw, fps);
  const L = torso(A) || 1;
  const hA = headC(A), hT = headC(T), hI = headC(I), shY = f => mid(f, LM.L_SH, LM.R_SH)[1];
  const t = sw.t || { address: sw.address, top: sw.top, impact: sw.impact };
  const m = {
    backswing_s: (t.top - t.address) / fps,
    downswing_s: (t.impact - t.top) / fps,
  };
  m.tempo = m.backswing_s / (m.downswing_s || 1 / fps);
  m.tempo_err = Math.max(0.4, (1 + m.tempo) / (m.downswing_s || 1 / fps) * (sw.topGap || 0) / 2); // ± from how well the top can be timed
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
    m.spine_address = trunkLean(A, toBall);
    m.spine_top = trunkLean(T, toBall);
    m.spine_impact = trunkLean(I, toBall);
    m.spine_loss_top = m.spine_address - m.spine_top;
    m.spine_loss_impact = m.spine_address - m.spine_impact;
    // pelvis toward the ball at impact (early extension), torso lengths
    m.pelvis_to_ball = (mid(I, LM.L_HIP, LM.R_HIP)[0] - mid(A, LM.L_HIP, LM.R_HIP)[0]) * toBall / L;
    // head: positive = down / toward ball
    m.head_down_top = (hT[1] - hA[1]) / L;
    m.head_down_impact = (hI[1] - hA[1]) / L;
    m.head_to_ball_top = (hT[0] - hA[0]) * toBall / L;
    m.head_to_ball_impact = (hI[0] - hA[0]) * toBall / L;
    m.shoulders_down_impact = (shY(I) - shY(A)) / L; // second look at a head that dips or rises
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
    m.head_sway_top = (hA[0] - hT[0]) * toTarget / L; // + = away from target
    m.shoulder_sway_top = (mid(A, LM.L_SH, LM.R_SH)[0] - mid(T, LM.L_SH, LM.R_SH)[0]) * toTarget / L;
    m.head_ahead_impact = (hI[0] - hA[0]) * toTarget / L; // + = head moved toward target
    m.trunk_tilt_top = trunkLean(T, -toTarget); // hips-to-head line, + = away from target
    m.trunk_tilt_impact = trunkLean(I, -toTarget);
    m.shoulder_width_top = Math.abs(X(T, LM.L_SH) - X(T, LM.R_SH)) / (Math.abs(X(A, LM.L_SH) - X(A, LM.R_SH)) || 1); // narrows as the chest turns
    m.spine_tilt_impact = spineTilt(I, -toTarget);                 // + = upper body tilted away from target
    m.spine_tilt_address = spineTilt(A, -toTarget);
    m.spine_tilt_top = spineTilt(T, -toTarget);                    // + = tilted away from target at the top (new)
    // lead arm: for a right-hander the lead (left) arm is the one on the target side at address
    const leadL = (X(A, LM.L_SH) - X(A, LM.R_SH)) * toTarget > 0;
    m.lead_arm_top = leadL ? angleAt(T, LM.L_SH, LM.L_EL, LM.L_WR) : angleAt(T, LM.R_SH, LM.R_EL, LM.R_WR);
    m.handed = leadL ? 'right' : 'left';
    { // hips over the feet, as a share of the stance: 0 = over the trail ankle, 1 = over the lead ankle (feet as at address)
      const l = X(A, leadL ? LM.L_AN : LM.R_AN), tr = X(A, leadL ? LM.R_AN : LM.L_AN), w = (l - tr) || 1;
      m.hips_in_stance_top = (hip(T) - tr) / w; m.hips_in_stance_impact = (hip(I) - tr) / w; m.head_in_stance_finish = (headC(Fi)[0] - tr) / w;
    }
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

// opts.from: only look at the video from this frame on.
export function analyze(frames, fps, opts = {}) {
  if (opts.from) frames = frames.map((f, i) => i < opts.from ? null : f);
  const seg = findSwings(frames, fps, { relaxed: !!opts.relaxed });
  let view = opts.view && opts.view !== 'auto' ? opts.view : null;
  if (!view) {
    // judge the camera angle from the address frames of the swings (not from people walking around)
    const addr = (seg.swings || []).flatMap(sw => frames.slice(Math.max(0, sw.address - Math.round(fps * 0.3)), sw.address + 1));
    view = detectView(addr.filter(Boolean).length >= 3 ? addr : frames);
  }
  if (!seg.swings || !seg.swings.length) return { view, swings: [], summary: {}, faults: [], strengths: [], unsure: [], skipped: [], rejected: seg.rejected || [] };
  const swings = seg.swings.map((sw, i) => {
    const metrics = swingMetrics(frames, sw, fps, view, seg.hx, seg.hy);
    const s = { ...sw, n: i + 1, metrics, handPath: handPath(sw, seg.hx, seg.hy) };
    if (metrics.confidence < CONF_MIN) s.lowConfidence = true;
    return s;
  });
  const summary = summarize(swings.filter(s => !s.lowConfidence));
  const { faults, strengths, unsure, skipped } = diagnose(summary, view, swings);
  return { view, swings, summary, faults, strengths, unsure, skipped, rejected: seg.rejected };
}

// The same smoothed hand path findSwings measures with.
function handSeries(frames, fps) { const k = Math.max(0, Math.round(0.03 * fps)); return [smooth(series(frames, f => hand(f, 0)), k), smooth(series(frames, f => hand(f, 1)), k)]; }

// Measure one swing again with a better impact time (fractional frame), found from the ball or the strike's sound.
// Returns true when it was used. by: 'ball' | 'sound'.
export function retime(frames, sw, fps, view, at, by, hs = handSeries(frames, fps)) {
  if (!Number.isFinite(at) || Math.abs(at - sw.t.impact) > 0.1 * fps || at <= sw.t.top + 0.1 * fps) return false;
  sw.t = { ...sw.t, impact: +at.toFixed(3) }; sw.impact = clamp(Math.round(at), sw.top + 1, sw.finish); sw.impactBy = by;
  sw.metrics = swingMetrics(frames, sw, fps, view, ...hs); sw.handPath = handPath(sw, ...hs);
  return true;
}

// Measure stored swings again from their stored poses, after the rules changed. Keeps everything the user or Claude added.
export function remeasure(frames, fps, view, swings) {
  const hs = handSeries(frames, fps), res = analyze(frames, fps, { view }), loose = swings.some(s => s.relaxed) ? analyze(frames, fps, { view, relaxed: true }) : null;
  for (const s of swings) {
    const near = [...res.swings, ...(s.relaxed ? loose.swings : [])].filter(w => Math.abs(w.impact - s.impact) < 0.25 * fps).sort((a, b) => Math.abs(a.impact - s.impact) - Math.abs(b.impact - s.impact))[0];
    const by = s.impactBy, at = s.t?.impact;
    if (near) { const { n, ...w } = near; delete s.lowConfidence; Object.assign(s, w); if (by) retime(frames, s, fps, view, at, by, hs); }
    else { s.metrics = swingMetrics(frames, s, fps, view, ...hs); if (s.metrics.confidence < CONF_MIN) s.lowConfidence = true; }
  }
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
  tempo_quick: ['timing', 'hands', 'setup'], tempo_slow: ['timing', 'hands', 'setup'], tempo_inconsistent: ['timing', 'hands', 'setup'],
  posture_loss_backswing: ['hips', 'head', 'setup'], early_extension: ['hips', 'head', 'setup'],
  setup_upright: ['hips', 'head', 'setup'], setup_hunched: ['hips', 'head', 'setup'],
  over_the_top: ['hands', 'timing', 'alignment'], stuck_inside: ['hands', 'timing', 'alignment'],
  head_dip: ['head', 'setup'], head_rise: ['head', 'setup'], head_toward_ball: ['head', 'setup'],
  trail_knee_straightens: ['knees', 'setup'],
  hip_sway: ['hips', 'setup'], head_sway: ['head', 'setup'], reverse_pivot: ['head', 'hips'], hanging_back: ['hips', 'setup'], hip_slide: ['hips', 'setup'],
  finish_on_back_foot: ['feet'], lead_arm_collapse: ['arms'], reverse_tilt_impact: ['hips', 'shoulders'],
  limited_turn: ['shoulders', 'setup'],
};

// ---- the rules ----
// Each fault has two or three separate checks: [metric(s), start, full, what it means when it fires]. A check fires past
// `start` and is as bad as it gets at `full` (start > full = smaller is worse). A fault is called when `need` checks fire
// (default 2). One clear check on its own is reported as "not sure". Starts were set on filmed model swings whose true
// positions are known, seen through the same pose model, and on the owner's own videos judged by eye
// (docs/measurement-notes.md, "Checked against known swings").
const RULES_BY_VIEW = {
  dtl: {
    early_extension: { checks: [['pelvis_to_ball', 0.045, 0.3, 'hips closer to the ball'], ['spine_loss_impact', 3.5, 14, 'back more upright'], ['head_down_impact', -0.1, -0.25, 'head higher']],
      must: 'pelvis_to_ball', say: g => `Pelvis moves ${g('pelvis_to_ball').toFixed(2)} torso-lengths toward the ball by impact and spine bend changes ${g('spine_loss_impact').toFixed(1)}° (address ${g('spine_address').toFixed(1)}° → impact ${g('spine_impact').toFixed(1)}°).` },
    posture_loss_backswing: { checks: [['spine_loss_top', 5, 16, 'back more upright'], [S => Math.max(-S('head_down_top') / 0.06, -S('head_to_ball_top') / 0.25), 1, 2.2, 'head up or back']],
      say: g => `Spine bend drops ${g('spine_loss_top').toFixed(1)}° from address (${g('spine_address').toFixed(1)}°) to the top (${g('spine_top').toFixed(1)}°).` },
    over_the_top: { checks: [['path_offset', 0.1, 0.35, 'hands outside the way they went back']], need: 1, say: g => `In early downswing your hands are ${g('path_offset').toFixed(2)} torso-lengths outside (toward the ball) of where they went back.` },
    stuck_inside: { checks: [['path_offset', -0.35, -0.6, 'hands far behind the way they went back']], need: 1, say: g => `Hands drop ${(-g('path_offset')).toFixed(2)} torso-lengths under the backswing path; club likely approaches too far from the inside.` },
    head_dip: { checks: [['head_down_impact', 0.1, 0.22, 'head lower'], ['shoulders_down_impact', 0.07, 0.16, 'shoulders lower']], say: g => `Head drops ${g('head_down_impact').toFixed(2)} torso-lengths between address and impact.` },
    head_rise: { checks: [['head_down_impact', -0.1, -0.22, 'head higher'], ['shoulders_down_impact', -0.05, -0.14, 'shoulders higher']], say: g => `Head rises ${(-g('head_down_impact')).toFixed(2)} torso-lengths by impact.` },
    head_toward_ball: { checks: [['head_to_ball_impact', 0.2, 0.4, 'head closer to the ball'], ['spine_loss_impact', -7, -14, 'back bent over more']], say: g => `Head moves ${g('head_to_ball_impact').toFixed(2)} torso-lengths toward the ball by impact.` },
    trail_knee_straightens: { checks: [['trail_knee_straighten', 12, 28, 'trail leg straighter'], ['head_down_top', 0.01, -0.06, 'head lifted going back']], say: g => `Trail knee straightens ${g('trail_knee_straighten').toFixed(1)}° by the top.` },
    setup_upright: { checks: [['spine_address', 26, 16, 'too upright']], need: 1, say: g => `Spine bend at address is ${g('spine_address').toFixed(1)}°; most good players set up around 30–40° from vertical.` },
    setup_hunched: { checks: [['spine_address', 48, 60, 'very bent over']], need: 1, say: g => `Spine bend at address is ${g('spine_address').toFixed(1)}°, very bent over.` },
  },
  fo: {
    hip_sway: { checks: [['hip_sway_top', 0.15, 0.4, 'hips away from the target'], ['hips_in_stance_top', 0.32, 0, 'hips over the back foot']], say: g => `Hips slide ${g('hip_sway_top').toFixed(2)} torso-lengths away from the target in the backswing.` },
    head_sway: { checks: [['head_sway_top', 0.24, 0.5, 'head away from the target'], ['shoulder_sway_top', 0.2, 0.42, 'shoulders away from the target']], say: g => `Head moves ${g('head_sway_top').toFixed(2)} torso-lengths away from the target in the backswing.` },
    reverse_pivot: { checks: [['head_sway_top', -0.1, -0.35, 'head toward the target'], ['trunk_tilt_top', 0, -10, 'upper body leaning toward the target']],
      say: g => (g('trunk_tilt_top') < 0 ? `At the top your upper body tilts ${(-g('trunk_tilt_top')).toFixed(1)}° toward the target (it should tilt away): weight is going the wrong way.` : `Head moves toward the target in the backswing (${(-g('head_sway_top')).toFixed(2)}): weight is going the wrong way.`) },
    hanging_back: { checks: [['hip_slide_impact', 0.07, -0.1, 'hips not moved toward the target'], ['head_ahead_impact', -0.12, -0.4, 'head well behind the ball']], say: g => (g('hip_slide_impact') < 0 ? `At impact your hips are ${(-g('hip_slide_impact')).toFixed(2)} torso-lengths behind where they started: no shift to the lead side.` : `At impact your hips have moved only ${g('hip_slide_impact').toFixed(2)} torso-lengths toward the target: little shift to the lead side.`) },
    hip_slide: { checks: [['hip_slide_impact', 0.4, 0.65, 'hips far toward the target'], ['hips_in_stance_impact', 0.92, 1.25, 'hips outside the lead foot']], say: g => `Hips slide ${g('hip_slide_impact').toFixed(2)} torso-lengths toward the target by impact (turn is replaced by slide).` },
    finish_on_back_foot: { checks: [['finish_weight_lead', 0.68, 0.4, 'hips short of the lead foot'], ['head_in_stance_finish', 0.6, 0.1, 'head behind the lead foot']], say: g => `At the finish your hips are only ${Math.round(g('finish_weight_lead') * 100)}% of the way to the lead foot.` },
    lead_arm_collapse: { checks: [['lead_arm_top', 85, 50, 'arm folded'], ['hand_height_top', 0.1, -0.2, 'hands low and close to the shoulder']], say: g => `Lead arm bends to ${Math.round(g('lead_arm_top'))}° at the top.` },
    reverse_tilt_impact: { checks: [['spine_tilt_impact', 0, -10, 'shoulders leaning toward the target'], ['trunk_tilt_impact', 2, -10, 'head ahead of the hips']], say: g => `Upper body leans toward the target at impact (${g('spine_tilt_impact').toFixed(1)}°); good players tilt away about 10–25°.` },
    limited_turn: { all: true, checks: [['shoulder_width_top', 0.78, 1, 'chest still facing the camera'], ['shoulder_turn_est', 35, 10, 'small turn in the 3D estimate']], say: g => `Estimated shoulder turn at the top is about ${Math.round(g('shoulder_turn_est'))}° (estimate from a single camera).` },
  },
};
// A head that rises or moves is part of standing up through impact, not a separate thing to fix.
const PART_OF = { head_rise: ['early_extension'], head_toward_ball: ['head_dip', 'early_extension'], head_sway: ['hip_sway'], finish_on_back_foot: ['hanging_back'] };

// How many of a rule's checks fire for the numbers read by g(metric). ease < 1 asks for a little less.
function fired(rule, g, ease = 0) {
  const out = [];
  for (const [m, start, full, label] of rule.checks) {
    const v = typeof m === 'function' ? m(g) : g(m); if (!Number.isFinite(v)) continue;
    const s = sev(v, start - (full - start) * ease, full);
    out.push({ m, label, s, on: s > 0 });
  }
  return out;
}
const passes = (rule, L) => { if (rule.all && L.length < rule.checks.length) return false; const on = L.filter(c => c.on), need = Math.min(rule.need ?? 2, L.length); return L.length > 0 && on.length >= need && (!rule.must || !L.some(c => c.m === rule.must) || on.some(c => c.m === rule.must)); };

// S: summary ({ key: {mean, std, n} }). swings: optional; when given, low-confidence swings are left out (the
// summary is recomputed without them if needed) and faults whose measurements are unreliable are skipped.
// Returns { faults, strengths, unsure, skipped }. A fault carries: checks (what agreed), seen [k, n] (swings showing it),
// sure ('high' | 'medium'). unsure: [{ id, reason, evidence }], something was seen but not enough to call it.
export function diagnose(S, view, swings) {
  const all = Array.isArray(swings) ? swings : [];
  const usable = all.filter(s => !isLow(s));
  const skipped = [], unsure = [];
  if (all.length && !usable.length) {
    return { faults: [], strengths: [], unsure, skipped: [{ id: '*', reason: 'All swings were measured with low confidence (landmarks hidden, frame rate too low or tracking gaps).' }] };
  }
  if (usable.length && usable.length < all.length && usable.every(s => s.metrics)) S = summarize(usable);
  const nSw = all.length ? usable.length : 0;
  const Q = g => { const v = usable.map(s => s.quality && s.quality[g]).filter(Number.isFinite); return v.length ? mean(v) : 1; };
  const weak = id => (NEEDS[id] || []).filter(g => Q(g) < QUALITY_MIN);
  const reliable = id => !weak(id).length;

  const g = k => (S[k] ? S[k].mean : NaN), sd = k => (S[k] ? S[k].std : NaN);
  const faults = [], strengths = [];
  const skip = id => skipped.push({ id, reason: 'the tracking was not clear enough', groups: weak(id) });
  const add = (id, s, evidence, more = {}) => {
    if (!(s > 0.05)) return;
    if (!reliable(id)) return skip(id);
    faults.push({ id, severity: +s.toFixed(2), evidence, ...more });
  };
  const good = (text, ...ids) => { if (ids.every(id => reliable(id) && !unsure.some(u => u.id === id))) strengths.push(text); };
  const f1 = v => v.toFixed(1), f2 = v => v.toFixed(2);
  // A number outside what any golfer produces means the camera angle or tracking is off, not a swing fault.
  const implausible = (id, cond, what) => { if (cond) skipped.push({ id, reason: `${what}: check the camera angle and that the whole body is in frame` }); return cond; };
  // frame rate of the usable swings (older sessions don't store it: treat as unknown = normal thresholds)
  const fpsList = usable.map(s => s.fps).filter(Number.isFinite);
  const lowFps = fpsList.length && Math.min(...fpsList) < 50;

  const tempo = g('tempo');
  if (Number.isFinite(tempo)) {
    // The takeaway and the top are each good to about ±0.03 s, which moves one swing's tempo by about ±0.4. Part of that
    // error is the same every time (tempo read about 10% low on the known swings), so averaging never gets it below 0.3. Past the target but inside that error is "not sure".
    const [lo, hi] = lowFps ? [2.3, 3.9] : [2.4, 3.7], err = Math.max(0.3, 0.4 / Math.sqrt(Math.max(1, S.tempo.n || 1)), (g('tempo_err') > 0.8 ? g('tempo_err') : 0)) + (lowFps ? 0.1 : 0);
    const fpsNote = lowFps ? ` (filmed below 50 fps, so tempo is only good to about ±0.2: film at 60 fps for a firmer number)` : '';
    const quick = `Tempo averages ${f1(tempo)}:1 (tour players are usually about 3:1)${fpsNote}.`, slow = `Tempo averages ${f1(tempo)}:1, a long, slow backswing compared with the downswing${fpsNote}.`;
    const near = (id, evidence) => { if (reliable(id)) unsure.push({ id, evidence, reason: 'just past the target, inside the measuring error' }); };
    if (tempo < lo - err) add('tempo_quick', sev(lo - tempo, 0, 0.8), quick);
    else if (tempo < lo) near('tempo_quick', quick);
    else if (tempo > hi + err) add('tempo_slow', sev(tempo - hi, 0, 1), slow);
    else if (tempo > hi) near('tempo_slow', slow);
    else good(`Tempo averages ${f1(tempo)}:1, close to the 3:1 tour pattern.`, 'tempo_quick');
    const bsd = sd('backswing_s'), dsd = sd('downswing_s');
    if (nSw >= 5 && bsd > 0.12) add('tempo_inconsistent', sev(bsd, 0.12, 0.3),
      `Backswing time varies by ±${f2(bsd)} s across swings while the downswing varies by ±${f2(dsd)} s.`);
    else if (nSw >= 5) good(`Repeatable timing: backswing varies only ±${f2(bsd)} s.`, 'tempo_inconsistent');
  }

  const sa = g('spine_address'), po = g('path_offset'), st = g('shoulder_turn_est');
  const off = new Set();
  if (view === 'dtl') {
    if (implausible('setup_upright', sa < 10 || sa > 66, `spine bend at address measured ${f1(sa)}°`)) for (const id of ['setup_upright', 'setup_hunched', 'posture_loss_backswing', 'early_extension']) off.add(id);
    if (implausible('over_the_top', Math.abs(po) > 1, `hand path offset measured ${f2(po)} torso lengths`)) { off.add('over_the_top'); off.add('stuck_inside'); }
  } else if (Number.isFinite(st) && implausible('limited_turn', st > 140, `shoulder turn estimate ${Math.round(st)}°`)) off.add('limited_turn');

  const rules = RULES_BY_VIEW[view === 'dtl' ? 'dtl' : 'fo'];
  for (const id in rules) {
    if (off.has(id)) continue;
    const rule = rules[id], L = fired(rule, g), on = L.filter(c => c.on);
    if (!on.length) continue;
    const evidence = () => rule.say(k => (Number.isFinite(g(k)) ? g(k) : 0));
    if (!reliable(id)) { skip(id); continue; }
    // how many of the swings show it on their own
    const each = usable.filter(s => s.metrics && s.metrics.tempo !== undefined).map(s => passes(rule, fired(rule, k => s.metrics[k], 0.15)));
    const k = each.filter(Boolean).length, n = each.length;
    if (passes(rule, L) && !(n >= 3 && k < n / 2)) {
      let s = mean(on.map(c => c.s)); if (id === 'stuck_inside' && !faults.some(f => f.id === 'early_extension')) s *= 0.5; // "stuck" needs the body stall too
      add(id, Math.max(0.1, s), evidence(), { checks: on.map(c => c.label), sure: on.length === L.length && (n < 3 || k / n >= 0.7) && s > 0.2 ? 'high' : 'medium', ...(n > 1 ? { seen: [k, n] } : {}) });
    } else if (passes(rule, L)) unsure.push({ id, evidence: evidence(), reason: `only in ${k} of ${n} swings` });
    else if (Math.max(...on.map(c => c.s)) > 0.12) unsure.push({ id, evidence: evidence(), reason: 'one sign of it, but the second check disagrees', saw: on.map(c => c.label), not: L.filter(c => !c.on).map(c => c.label) });
  }
  // one thing, not three: a head that moves because the body does is part of that fault
  const has = id => faults.some(f => f.id === id);
  for (const id in PART_OF) if (PART_OF[id].some(has)) for (const list of [faults, unsure]) { const i = list.findIndex(f => f.id === id); if (i >= 0) list.splice(i, 1); }
  if (has('posture_loss_backswing')) { const i = unsure.findIndex(u => u.id === 'trail_knee_straightens'); if (i >= 0) unsure.splice(i, 1); }
  if (has('lead_arm_collapse') && has('tempo_quick')) { // a folded arm swings the hands round behind the head, so the top is hard to time
    const [f] = faults.splice(faults.findIndex(x => x.id === 'tempo_quick'), 1); unsure.push({ id: f.id, evidence: f.evidence, reason: 'the folded arm makes the top hard to time' });
  }
  const ok = id => !has(id) && !unsure.some(u => u.id === id);

  if (view === 'dtl') {
    const lossT = g('spine_loss_top'), lossI = g('spine_loss_impact');
    if (Number.isFinite(lossT) && !off.has('early_extension') && ok('early_extension') && ok('posture_loss_backswing') && ok('head_rise')) good(`Posture holds: spine bend stays within ${f1(Math.max(Math.abs(lossT || 0), Math.abs(lossI || 0)))}° of address.`, 'early_extension');
    if (Number.isFinite(po) && !off.has('over_the_top') && ok('over_the_top') && ok('stuck_inside')) good(`Hands shallow or match the backswing path on the way down (offset ${f2(po)}), no over-the-top move.`, 'over_the_top');
    if (['head_dip', 'head_rise', 'head_toward_ball', 'early_extension'].every(ok) && Number.isFinite(g('head_down_impact'))) good('Head stays steady from address to impact.', 'head_dip');
  } else {
    const slide = g('hip_slide_impact'), tilt = g('spine_tilt_impact');
    if (Number.isFinite(slide) && ok('hanging_back') && ok('hip_slide')) good(`Good pressure shift: hips move ${f2(slide)} torso-lengths toward the target by impact.`, 'hanging_back');
    if (tilt >= 8 && ok('reverse_tilt_impact')) good(`Upper body tilts ${f1(tilt)}° away from the target at impact, as good ball strikers do.`, 'reverse_tilt_impact');
    if (ok('hip_sway') && ok('head_sway') && ok('reverse_pivot') && g('hip_sway_top') > -0.1 && Number.isFinite(g('head_sway_top'))) good('You turn over your feet going back: hips and head stay centred.', 'hip_sway', 'head_sway');
    if (ok('finish_on_back_foot') && g('finish_weight_lead') > 0.8) good('You finish with your weight on the lead foot.', 'finish_on_back_foot');
  }
  faults.sort((a, b) => b.severity - a.severity);
  return { faults, strengths, unsure, skipped };
}
