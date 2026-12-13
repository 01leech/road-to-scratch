// Swing analysis engine: pure functions, no DOM.
// Input: per-frame pose (pixel coords) from pose.js. Output: swings, metrics, faults.

export const LM = { NOSE: 0, L_SH: 11, R_SH: 12, L_EL: 13, R_EL: 14, L_WR: 15, R_WR: 16,
  L_HIP: 23, R_HIP: 24, L_KN: 25, R_KN: 26, L_AN: 27, R_AN: 28 };

// frames: [{ t, p: Float32Array(33*3) [x,y,vis] pixels, w: Float32Array(12) world xyz for 11,12,23,24 } | null]
const X = (f, i) => f.p[i * 3], Y = (f, i) => f.p[i * 3 + 1];
const mid = (f, a, b) => [(X(f, a) + X(f, b)) / 2, (Y(f, a) + Y(f, b)) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const deg = r => r * 180 / Math.PI;

function series(frames, fn) {
  const out = frames.map(f => (f ? fn(f) : NaN));
  // linear interpolation over gaps
  let last = -1;
  for (let i = 0; i < out.length; i++) {
    if (!Number.isNaN(out[i])) {
      if (last >= 0 && i - last > 1) for (let j = last + 1; j < i; j++) out[j] = out[last] + (out[i] - out[last]) * (j - last) / (i - last);
      else if (last < 0) for (let j = 0; j < i; j++) out[j] = out[i];
      last = i;
    }
  }
  if (last >= 0) for (let j = last + 1; j < out.length; j++) out[j] = out[last];
  return out;
}

function smooth(a, k = 2) {
  return a.map((_, i) => {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - k); j <= Math.min(a.length - 1, i + k); j++) { s += a[j]; n++; }
    return s / n;
  });
}

const argmin = (a, lo, hi) => { let b = lo; for (let i = lo; i <= hi; i++) if (a[i] < a[b]) b = i; return b; };
const argmax = (a, lo, hi) => { let b = lo; for (let i = lo; i <= hi; i++) if (a[i] > a[b]) b = i; return b; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mean = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);
export const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };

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

// Shoulder/hip line yaw from 3D world landmarks (x-z plane). Rough estimate only.
function yaw(f, a) { // a: 0 = shoulders, 1 = hips (index into w)
  if (!f || !f.w) return NaN;
  const o = a * 6, dx = f.w[o + 3] - f.w[o], dz = f.w[o + 5] - f.w[o + 2];
  return deg(Math.atan2(dz, dx));
}
const angDiff = (a, b) => { let d = a - b; while (d > 180) d -= 360; while (d < -180) d += 360; return Math.abs(d); };

// ---------------- view detection ----------------
export function detectView(frames) {
  const r = frames.filter(Boolean).map(f => dist([X(f, LM.L_SH), Y(f, LM.L_SH)], [X(f, LM.R_SH), Y(f, LM.R_SH)]) / (torso(f) || 1));
  if (!r.length) return 'dtl';
  r.sort((a, b) => a - b);
  return r[Math.floor(r.length * 0.2)] > 0.55 ? 'fo' : 'dtl'; // address frames: wide shoulders = face-on
}

// ---------------- swing segmentation ----------------
export function findSwings(frames, fps) {
  const valid = frames.filter(Boolean).length;
  if (valid < fps) return { swings: [] };
  const hx = smooth(series(frames, f => (X(f, LM.L_WR) + X(f, LM.R_WR)) / 2));
  const hy = smooth(series(frames, f => (Y(f, LM.L_WR) + Y(f, LM.R_WR)) / 2));
  const shY = smooth(series(frames, f => (Y(f, LM.L_SH) + Y(f, LM.R_SH)) / 2));
  const L = smooth(series(frames, torso), 6);
  const n = frames.length;
  const sp = smooth(hx.map((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    return Math.hypot(hx[b] - hx[a], hy[b] - hy[a]) / ((b - a) || 1) * fps / (L[i] || 1); // torso-lengths / s
  }), 1);
  const above = i => hy[i] < shY[i];
  const S = s => Math.round(s * fps);

  // candidate impacts: speed peaks that have hands-above-shoulders before (top) and after (finish)
  const thr = Math.max(4, [...sp].sort((a, b) => a - b)[Math.floor(n * 0.97)] * 0.45);
  const peaks = [];
  for (let i = 1; i < n - 1; i++) {
    if (sp[i] < thr || sp[i] < sp[i - 1] || sp[i] < sp[i + 1]) continue;
    let pre = false, post = false;
    for (let j = Math.max(0, i - S(2)); j < i; j++) if (above(j)) { pre = true; break; }
    for (let j = i + 1; j < Math.min(n, i + S(2.2)); j++) if (above(j)) { post = true; break; }
    if (!pre || !post) continue;
    const prev = peaks[peaks.length - 1];
    if (prev !== undefined && i - prev < S(2.5)) { if (sp[i] > sp[prev]) peaks[peaks.length - 1] = i; }
    else peaks.push(i);
  }

  const swings = [];
  for (const p of peaks) {
    const lo = Math.max(0, p - S(2.2));
    // top = highest hands before the peak, inside the backswing window
    const top = argmin(hy, lo, p);
    // impact = lowest hands between top and shortly after the speed peak
    const impact = argmax(hy, top + 1 <= n - 1 ? top + 1 : top, Math.min(n - 1, Math.max(top + 1, p + S(0.25))));
    // address/takeaway = last still frame before the top with hands low
    const midH = hy[top] + 0.6 * (hy[impact] - hy[top]);
    let address = Math.max(0, top - S(2.5));
    for (let j = top - 1; j >= Math.max(0, top - S(2.5)); j--) {
      if (sp[j] < Math.max(0.6, 0.12 * sp[p]) && hy[j] > midH) { address = j; break; }
    }
    let finish = Math.min(n - 1, impact + S(0.6));
    for (let j = impact + 1; j < Math.min(n, impact + S(1.5)); j++) if (above(j) && sp[j] < 0.25 * sp[p]) { finish = j; break; }
    if (top - address < S(0.3) || impact <= top) continue; // not a full swing (chip, waggle)
    // P2/P6-ish: lead arm parallel ~ hands at mid-torso height
    swings.push({ address, top, impact, finish, start: Math.max(0, address - S(0.5)), end: Math.min(n - 1, finish + S(0.4)) });
  }
  return { swings, hx, hy, sp };
}

// ---------------- per-swing metrics ----------------
export function swingMetrics(frames, sw, fps, view, hx, hy) {
  const F = i => frames[nearestValid(frames, i)];
  const A = F(sw.address), T = F(sw.top), I = F(sw.impact), Fi = F(sw.finish);
  const L = torso(A) || 1;
  const m = {
    backswing_s: (sw.top - sw.address) / fps,
    downswing_s: (sw.impact - sw.top) / fps,
  };
  m.tempo = m.backswing_s / (m.downswing_s || 1 / fps);
  m.hand_height_top = (mid(T, LM.L_SH, LM.R_SH)[1] - (Y(T, LM.L_WR) + Y(T, LM.R_WR)) / 2) / L; // torso lengths above shoulders

  // shoulder/hip turn estimates (3D world landmarks)
  const sTurn = angDiff(yaw(T, 0), yaw(A, 0)), hTurn = angDiff(yaw(T, 1), yaw(A, 1));
  if (!Number.isNaN(sTurn)) { m.shoulder_turn_est = sTurn; m.hip_turn_est = hTurn; m.x_factor_est = sTurn - hTurn; }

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
    // trail knee flex: trail leg is the one nearer the camera; use the knee with the larger flex change visibility
    const kAng = (f, s) => s === 'R' ? angleAt(f, LM.R_HIP, LM.R_KN, LM.R_AN) : angleAt(f, LM.L_HIP, LM.L_KN, LM.L_AN);
    const side = (A.p[LM.R_KN * 3 + 2] >= A.p[LM.L_KN * 3 + 2]) ? 'R' : 'L';
    m.trail_knee_address = kAng(A, side);
    m.trail_knee_straighten = kAng(T, side) - kAng(A, side); // + = straightened
    // hand path: downswing vs backswing at matched hand heights (upper part of the swing)
    m.path_offset = pathOffset(sw, hx, hy, toBall, L);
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
    // lead arm: for a right-hander the lead (left) arm is the one on the target side at address
    const leadL = (X(A, LM.L_SH) - X(A, LM.R_SH)) * toTarget > 0;
    m.lead_arm_top = leadL ? angleAt(T, LM.L_SH, LM.L_EL, LM.L_WR) : angleAt(T, LM.R_SH, LM.R_EL, LM.R_WR);
    m.handed = leadL ? 'right' : 'left';
    // hips over lead foot at finish
    const leadAnk = leadL ? [X(Fi, LM.L_AN), Y(Fi, LM.L_AN)] : [X(Fi, LM.R_AN), Y(Fi, LM.R_AN)];
    const trailAnk = leadL ? [X(Fi, LM.R_AN), Y(Fi, LM.R_AN)] : [X(Fi, LM.L_AN), Y(Fi, LM.L_AN)];
    const stance = (leadAnk[0] - trailAnk[0]) || 1;
    m.finish_weight_lead = clamp((hip(Fi) - trailAnk[0]) / stance, -0.5, 1.5); // 1 = hips over lead ankle
  }
  for (const k in m) if (typeof m[k] === 'number') m[k] = Math.round(m[k] * 1000) / 1000;
  return m;
}

function nearestValid(frames, i) {
  for (let d = 0; d < 30; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; }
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
export function analyze(frames, fps, opts = {}) {
  const view = opts.view && opts.view !== 'auto' ? opts.view : detectView(frames);
  const seg = findSwings(frames, fps);
  if (!seg.swings || !seg.swings.length) return { view, swings: [], summary: {}, faults: [], strengths: [] };
  const swings = seg.swings.map((sw, i) => ({ ...sw, n: i + 1, metrics: swingMetrics(frames, sw, fps, view, seg.hx, seg.hy),
    handPath: handPath(sw, seg.hx, seg.hy) }));
  const keys = Object.keys(swings[0].metrics).filter(k => typeof swings[0].metrics[k] === 'number' && !/^to/.test(k));
  const summary = {};
  for (const k of keys) {
    const vals = swings.map(s => s.metrics[k]).filter(v => Number.isFinite(v));
    if (vals.length) summary[k] = { mean: +mean(vals).toFixed(3), std: +std(vals).toFixed(3), n: vals.length };
  }
  const { faults, strengths } = diagnose(summary, view, swings);
  return { view, swings, summary, faults, strengths };
}

function handPath(sw, hx, hy) {
  const pts = [];
  for (let i = sw.address; i <= sw.finish; i++) pts.push([Math.round(hx[i]), Math.round(hy[i])]);
  return { pts, top: sw.top - sw.address, impact: sw.impact - sw.address };
}

// ---------------- diagnosis ----------------
// Thresholds are deliberately conservative for 2D video. severity 0..1
const sev = (v, start, full) => clamp((v - start) / (full - start), 0, 1);

export function diagnose(S, view, swings) {
  const g = k => (S[k] ? S[k].mean : NaN), sd = k => (S[k] ? S[k].std : NaN);
  const faults = [], strengths = [];
  const add = (id, s, evidence) => { if (s > 0.05) faults.push({ id, severity: +s.toFixed(2), evidence }); };
  const good = (text) => strengths.push(text);
  const f1 = v => v.toFixed(1), f2 = v => v.toFixed(2);

  const tempo = g('tempo');
  if (Number.isFinite(tempo)) {
    if (tempo < 2.5) add('tempo_quick', sev(2.5 - tempo, 0, 0.8), `Tempo averages ${f1(tempo)}:1 (tour players are usually about 3:1).`);
    else if (tempo > 3.6) add('tempo_slow', sev(tempo - 3.6, 0, 1), `Tempo averages ${f1(tempo)}:1, a long, slow backswing compared with the downswing.`);
    else good(`Tempo averages ${f1(tempo)}:1, close to the 3:1 tour pattern.`);
    const bsd = sd('backswing_s'), dsd = sd('downswing_s');
    if (swings.length >= 3 && bsd > 0.12) add('tempo_inconsistent', sev(bsd, 0.12, 0.3),
      `Backswing time varies by ±${f2(bsd)} s across swings while the downswing varies by ±${f2(dsd)} s.`);
    else if (swings.length >= 3) good(`Repeatable timing: backswing varies only ±${f2(bsd)} s.`);
  }

  if (view === 'dtl') {
    const lossT = g('spine_loss_top'), lossI = g('spine_loss_impact'), ee = g('pelvis_to_ball');
    if (lossT > 3) add('posture_loss_backswing', sev(lossT, 3, 9), `Spine bend drops ${f1(lossT)}° from address (${f1(g('spine_address'))}°) to the top (${f1(g('spine_top'))}°).`);
    if (ee > 0.06 || lossI > 4) add('early_extension', Math.max(sev(ee, 0.06, 0.2), sev(lossI, 4, 12)),
      `Pelvis moves ${f2(ee)} torso-lengths toward the ball by impact and spine bend changes ${f1(lossI)}° (address ${f1(g('spine_address'))}° → impact ${f1(g('spine_impact'))}°).`);
    if (!(lossT > 3) && !(ee > 0.06) && !(lossI > 4)) good(`Posture holds: spine bend stays within ${f1(Math.max(Math.abs(lossT || 0), Math.abs(lossI || 0)))}° of address.`);
    const sa = g('spine_address');
    if (sa < 25) add('setup_upright', sev(25 - sa, 0, 10), `Spine bend at address is ${f1(sa)}°; most good players set up around 30–40° from vertical.`);
    if (sa > 48) add('setup_hunched', sev(sa - 48, 0, 10), `Spine bend at address is ${f1(sa)}°, very bent over.`);
    const po = g('path_offset');
    if (po > 0.05) add('over_the_top', sev(po, 0.05, 0.25), `In early downswing your hands are ${f2(po)} torso-lengths outside (toward the ball) of where they went back.`);
    else if (po < -0.25) add('stuck_inside', sev(-po, 0.25, 0.5), `Hands drop ${f2(-po)} torso-lengths under the backswing path; club likely approaches too far from the inside.`);
    else if (Number.isFinite(po)) good(`Hands shallow or match the backswing path on the way down (offset ${f2(po)}), no over-the-top move.`);
    const hd = g('head_down_impact'), hb = g('head_to_ball_impact');
    if (hd > 0.08) add('head_dip', sev(hd, 0.08, 0.2), `Head drops ${f2(hd)} torso-lengths between address and impact.`);
    else if (hd < -0.08) add('head_rise', sev(-hd, 0.08, 0.2), `Head rises ${f2(-hd)} torso-lengths by impact.`);
    if (hb > 0.1) add('head_toward_ball', sev(hb, 0.1, 0.25), `Head moves ${f2(hb)} torso-lengths toward the ball by impact.`);
    if (Math.abs(hd) <= 0.08 && !(hb > 0.1)) good('Head stays steady from address to impact.');
    const tk = g('trail_knee_straighten');
    if (tk > 12) add('trail_knee_straightens', sev(tk, 12, 25), `Trail knee straightens ${f1(tk)}° by the top.`);
  } else {
    const hs = g('hip_sway_top'), hsh = g('head_sway_top'), slide = g('hip_slide_impact'), tilt = g('spine_tilt_impact');
    const arm = g('lead_arm_top'), fin = g('finish_weight_lead');
    if (hs > 0.12) add('hip_sway', sev(hs, 0.12, 0.3), `Hips slide ${f2(hs)} torso-lengths away from the target in the backswing.`);
    if (hsh > 0.18) add('head_sway', sev(hsh, 0.18, 0.4), `Head moves ${f2(hsh)} torso-lengths away from the target in the backswing.`);
    if (hsh < -0.08) add('reverse_pivot', sev(-hsh, 0.08, 0.2), `Head moves toward the target in the backswing (${f2(-hsh)}): weight is going the wrong way.`);
    if (slide < 0.0) add('hanging_back', sev(-slide, 0, 0.15), `At impact your hips are ${f2(-slide)} torso-lengths behind where they started: no shift to the lead side.`);
    else if (slide > 0.35) add('hip_slide', sev(slide, 0.35, 0.6), `Hips slide ${f2(slide)} torso-lengths toward the target by impact (turn is replaced by slide).`);
    else good(`Good pressure shift: hips move ${f2(slide)} torso-lengths toward the target by impact.`);
    if (fin < 0.6) add('finish_on_back_foot', sev(0.6 - fin, 0, 0.4), `At the finish your hips are only ${Math.round(fin * 100)}% of the way to the lead foot.`);
    if (arm < 150) add('lead_arm_collapse', sev(150 - arm, 0, 30), `Lead arm bends to ${Math.round(arm)}° at the top.`);
    if (tilt < 0) add('reverse_tilt_impact', sev(-tilt, 0, 10), `Upper body leans toward the target at impact (${f1(tilt)}°); good players tilt away about 10–25°.`);
    else if (tilt >= 8) good(`Upper body tilts ${f1(tilt)}° away from the target at impact, as good ball strikers do.`);
  }
  const st = g('shoulder_turn_est');
  if (Number.isFinite(st)) {
    if (st < 70) add('limited_turn', sev(70 - st, 0, 25) * 0.6, `Estimated shoulder turn at the top is about ${Math.round(st)}° (estimate from a single camera).`);
    else if (st > 80) good(`Full shoulder turn, about ${Math.round(st)}° (estimate).`);
  }
  faults.sort((a, b) => b.severity - a.severity);
  return { faults, strengths };
}
