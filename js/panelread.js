// The reader of the RangeX "Shot Data" panel for photos and video frames. Two steps, both on the device:
//  1. findPanel: the 14 orange labels always sit in the same pattern, so the panel is found from that pattern alone
//     (no text recognition), with its tilt and perspective.
//  2. readPanel: each value is cut out, straightened, and read by a small network trained only on numbers drawn in the
//     screen's typeface (lib/rangex-digits.bin, 68k weights; how it was made: docs/measurement-notes.md). Every value is
//     read from several slightly different cuts, only in the form RangeX shows it, and the fields that are tied together
//     (smash = ball / club speed, face to path = face - path, total >= carry) pick the reading that fits.
// The pure parts work on { data, width, height } so node can test them.

// key, column, row, decimals, label length in letters (spaces count)
export const CELLS = [['height', 0, 0, 1, 6], ['carry', 1, 0, 1, 5], ['total', 2, 0, 1, 5], ['clubSpeed', 3, 0, 1, 10], ['launch', 0, 1, 1, 11], ['attack', 1, 1, 1, 11], ['spin', 2, 1, 0, 9], ['ballSpeed', 3, 1, 1, 10],
  ['smash', 0, 2, 2, 10], ['path', 1, 2, 1, 9], ['face', 2, 2, 1, 9], ['launchDir', 3, 2, 1, 11], ['sideSpin', 0, 3, 0, 9], ['faceToPath', 1, 3, 1, 12]];
const SIDED = new Set(['path', 'face', 'launchDir', 'sideSpin', 'faceToPath']);
const LIMIT = { height: 80, carry: 360, total: 400, clubSpeed: 150, launch: 75, attack: 20, spin: 13000, ballSpeed: 220, smash: 1.65, path: 30, face: 30, launchDir: 30, sideSpin: 6000, faceToPath: 40 };

// ---------- 1. where the panel is ----------
// Orange words: letters found by their colour against their surroundings, chained into words along the line.
// gain: more sensitive, for dark, blurred or distant pictures.
export function orangeWords({ data: d, width: W, height: H }, gain = 1, join = 0.8) {
  const n = W * H, o = new Float32Array(n), I = new Float64Array((W + 1) * (H + 1)), L = new Float64Array((W + 1) * (H + 1));
  for (let i = 0, p = 0; i < n; i++, p += 4) { const r = d[p] * gain, g = d[p + 1] * gain, b = d[p + 2] * gain; o[i] = Math.max(-40, Math.min(r - b, (g - b) * 2.2 + 25)); }
  for (let y = 0; y < H; y++) { let a = 0, l = 0; for (let x = 0; x < W; x++) { const i = y * W + x; a += o[i]; l += (d[i * 4 + 2] - d[i * 4]) * gain; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + a; L[(y + 1) * (W + 1) + x + 1] = L[y * (W + 1) + x + 1] + l; } }
  const R = Math.round(Math.max(W, H) / 55), on = new Uint8Array(n);
  const box = (S, x0, y0, x1, y1) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (o[i] < 12) continue;
    const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1), a = (x1 - x0) * (y1 - y0);
    if (o[i] > box(I, x0, y0, x1, y1) / a + 38 && box(L, x0, y0, x1, y1) / a > -12) on[i] = 1; // brighter orange than around it, and not on a warm wall
  }
  const seen = new Uint8Array(n), st = [], let_ = [];
  for (let i = 0; i < n; i++) {
    if (!on[i] || seen[i]) continue;
    let x0 = W, x1 = 0, y0 = H, y1 = 0, c = 0; st.push(i); seen[i] = 1;
    while (st.length) { const q = st.pop(), x = q % W, y = (q - x) / W; c++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { const k = yy * W + xx; if (on[k] && !seen[k]) { seen[k] = 1; st.push(k); } } }
    const h = y1 - y0 + 1, w = x1 - x0 + 1;
    if (h >= 4 && h <= H / 14 && w <= W / 3 && c >= 6 && c < w * h * 0.95) let_.push({ x0, x1: x1 + 1, y0, y1: y1 + 1, h, r: let_.length });
  }
  if (let_.length > 1500) return [];
  const root = a => { while (let_[a].r !== a) a = let_[a].r; return a; };
  let_.forEach((a, i) => let_.forEach((b, j) => { if (j <= i) return; const h = Math.max(a.h, b.h); if (Math.min(a.h, b.h) < h * 0.5) return;
    const gap = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), dy = Math.abs((a.y0 + a.y1 - b.y0 - b.y1) / 2); if (gap < h * join && dy < h * 0.5) let_[root(j)].r = root(i); }));
  const by = new Map(); let_.forEach((a, i) => { const k = root(i), g = by.get(k); if (!g) by.set(k, { x0: a.x0, x1: a.x1, y0: a.y0, y1: a.y1, hs: [a.h] }); else { g.x0 = Math.min(g.x0, a.x0); g.x1 = Math.max(g.x1, a.x1); g.y0 = Math.min(g.y0, a.y0); g.y1 = Math.max(g.y1, a.y1); g.hs.push(a.h); } });
  return [...by.values()].map(g => { g.hs.sort((a, b) => a - b); const h = g.hs[g.hs.length >> 1]; return { cx: (g.x0 + g.x1) / 2, cy: (g.y0 + g.y1) / 2, w: g.x1 - g.x0, h, n: g.hs.length }; }).filter(g => g.w > g.h * 2 && g.w < g.h * 16);
}

function solve(A, b) { // Gaussian elimination, partial pivoting
  const n = b.length; A = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let m = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let k = 0; k < n; k++) if (k !== i) { const q = A[k][i] / A[i][i]; for (let j = i; j <= n; j++) A[k][j] -= q * A[i][j]; } }
  return A.map((r, i) => r[n] / r[i]);
}
const lsq = (rows, y) => { const n = rows[0].length, A = Array.from({ length: n }, () => new Array(n).fill(0)), b = new Array(n).fill(0);
  rows.forEach((r, k) => { for (let i = 0; i < n; i++) { b[i] += r[i] * y[k]; for (let j = 0; j < n; j++) A[i][j] += r[i] * r[j]; } }); return solve(A, b); };
const at = (h, c, r) => { const w = h[6] * c + h[7] * r + 1; return [(h[0] * c + h[1] * r + h[2]) / w, (h[3] * c + h[4] * r + h[5]) / w]; };
// pts: [col, row, x, y]. The straight fit, then the perspective one when enough labels support it.
function fitMap(pts, persp) {
  const gx = lsq(pts.map(p => [p[0], p[1], 1]), pts.map(p => p[2])), gy = lsq(pts.map(p => [p[0], p[1], 1]), pts.map(p => p[3]));
  if (!gx || !gy) return null;
  let h = [...gx, ...gy, 0, 0];
  if (persp) { const ox = gx[2], oy = gy[2], s = Math.hypot(gx[0], gy[0]), rows = [], y = [];
    for (const [c, r, X, Y] of pts) { const u = (X - ox) / s, v = (Y - oy) / s; rows.push([c, r, 1, 0, 0, 0, -c * u, -r * u]); y.push(u); rows.push([0, 0, 0, c, r, 1, -c * v, -r * v]); y.push(v); }
    const q = lsq(rows, y);
    if (q && Math.abs(q[6]) < 0.06 && Math.abs(q[7]) < 0.06) h = [q[0] * s + ox * q[6], q[1] * s + ox * q[7], q[2] * s + ox, q[3] * s + oy * q[6], q[4] * s + oy * q[7], q[5] * s + oy, q[6], q[7]]; }
  return { h, gx, gy };
}
// The words that make RangeX's pattern: { h: map (col, row) -> picture, gx, gy, cells, n } or null.
export function findPanel(words) {
  let best = null; const wOk = (b, step, len) => { const w = b.w / step, e = len * 0.0655; return w > e * 0.68 && w < e * 1.35; };
  const near = (x, y, tol) => { let m = null, md = tol; for (const b of words) { const q = Math.hypot(b.cx - x, b.cy - y); if (q < md) { md = q; m = b; } } return m; };
  for (const a of words) for (const u of words) {
    const ux = u.cx - a.cx, uy = u.cy - a.cy, U = Math.hypot(ux, uy);
    if (ux <= 0 || Math.abs(uy) > ux * 0.3 || U < a.h * 6 || U > a.h * 15 || Math.max(a.h, u.h) > 1.6 * Math.min(a.h, u.h)) continue;
    for (const v of words) {
      const vx = v.cx - a.cx, vy = v.cy - a.cy, V = Math.hypot(vx, vy);
      if (vy <= 0 || V < U * 0.7 || V > U * 1.2 || Math.abs(ux * vx + uy * vy) > U * V * 0.3) continue;
      for (const [, c0, r0] of CELLS) {
        if (c0 === 3 || r0 === 3) continue;
        let s = 0; const m = [];
        for (const [key, c, r, , len] of CELLS) { const b = near(a.cx + ux * (c - c0) + vx * (r - r0), a.cy + uy * (c - c0) + vy * (r - r0), U * 0.24); if (b && wOk(b, U, len)) { s++; m.push([c, r, b.cx, b.cy, b, key]); } }
        if (s < 7 || (best && s < best.m.length)) continue;
        if (best && s === best.m.length && best.done) continue;
        best = { m, done: s === 14 };
      }
    }
  }
  if (!best) return null;
  let f = null, m = best.m;
  for (let k = 0; k < 3; k++) { // refit, taking in labels the first guess missed and dropping strays
    f = fitMap(m, k > 0 && m.length >= 11); if (!f) return null;
    const U = Math.hypot(f.gx[0], f.gy[0]); m = [];
    for (const [key, c, r, , len] of CELLS) { const [x, y] = at(f.h, c, r), b = near(x, y, U * (k ? 0.09 : 0.15)); if (b && wOk(b, U, len)) m.push([c, r, b.cx, b.cy, b, key]); }
    if (m.length < 7) return null;
  }
  f = fitMap(m, m.length >= 11); if (!f) return null;
  const hs = m.map(x => x[4].h).sort((a, b) => a - b), h = hs[hs.length >> 1], cells = {};
  for (const [key, c, r] of CELLS) { const [cx, cy] = at(f.h, c, r); cells[key] = { cx, cy, h }; }
  return { map: f.h, gx: f.gx, gy: f.gy, h, cells, n: m.length, colStep: Math.hypot(f.gx[0], f.gy[0]), rowStep: Math.hypot(f.gx[1], f.gy[1]), angle: Math.atan2(f.gy[0], f.gx[0]) };
}

// Ordinary sensitivity first; more only when the panel isn't there. The fullest match wins.
export function locate(img) {
  let best = null;
  for (const gain of [1, 1.7, 2.8, 4.5]) for (const join of [0.8, 1.6]) { // join: the widest gap within a word pair, in letter heights
    const g = findPanel(orangeWords(img, gain, join)); if (g && (!best || g.n > best.n)) best = g; if (best && best.n >= 12) return best; }
  return best;
}

// ---------- 2. the numbers ----------
export const SW = 88, SH = 32;
// One value, straightened: SW x SH x 3 with even contrast. dx, dy: shift in columns / rows; s: zoom.
export function cutValue({ data: d, width: W, height: H }, map, c, r, dx = 0, dy = 0, s = 1) {
  const out = new Float32Array(SW * SH * 3), P = (x, y) => at(map, c + dx + (x / SW - 0.5) * 0.95 * s, r + 0.405 + dy + (y / SH - 0.5) * 0.4 * s);
  const a = P(0, 16), b = P(SW, 16), px = Math.hypot(b[0] - a[0], b[1] - a[1]) / SW, k = Math.min(5, Math.max(1, Math.round(px * 1.3)));
  for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
    let R = 0, G = 0, B = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const q = P(x + (j + 0.5) / k, y + (i + 0.5) / k), X = Math.min(W - 1.001, Math.max(0, q[0] - 0.5)), Y = Math.min(H - 1.001, Math.max(0, q[1] - 0.5)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * W + x0) * 4, w = W * 4;
      const e = (1 - fx) * (1 - fy), f = fx * (1 - fy), g = (1 - fx) * fy, h = fx * fy;
      R += d[p] * e + d[p + 4] * f + d[p + w] * g + d[p + w + 4] * h; G += d[p + 1] * e + d[p + 5] * f + d[p + w + 1] * g + d[p + w + 5] * h; B += d[p + 2] * e + d[p + 6] * f + d[p + w + 2] * g + d[p + w + 6] * h;
    }
    const o = (y * SW + x) * 3, n = k * k; out[o] = R / n; out[o + 1] = G / n; out[o + 2] = B / n;
  }
  const g = new Float32Array(SW * SH); for (let i = 0; i < g.length; i++) g[i] = (out[i * 3] + out[i * 3 + 1] + out[i * 3 + 2]) / 3; g.sort();
  const lo = g[(g.length * 0.02) | 0], hi = g[(g.length * 0.98) | 0], z = Math.max(hi - lo, 25);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / z - 0.4;
  return out;
}

// The network: 5 small convolutions; weights as int16 with a scale each. File: JSON header length (uint32), header, weights.
export function loadNet(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), q = new Int16Array(buf.slice(4 + n)); let o = 0;
  return head.map(({ shape, scale }) => { const len = shape.reduce((a, b) => a * b, 1), w = new Float32Array(len); for (let i = 0; i < len; i++) w[i] = q[o + i] * scale; o += len; return { shape, w }; });
}
function conv(x, H, W, C, k, b) { // same padding; x: H x W x C; k: kh x kw x C x D
  const [kh, kw, , D] = k.shape, w = k.w, out = new Float32Array(H * W * D), ph = (kh - 1) >> 1, pw = (kw - 1) >> 1;
  for (let y = 0; y < H; y++) for (let X = 0; X < W; X++) { const o = (y * W + X) * D;
    for (let i = 0; i < kh; i++) { const yy = y + i - ph; if (yy < 0 || yy >= H) continue;
      for (let j = 0; j < kw; j++) { const xx = X + j - pw; if (xx < 0 || xx >= W) continue; const p = (yy * W + xx) * C, q = (i * kw + j) * C * D;
        for (let c = 0; c < C; c++) { const v = x[p + c]; if (v === 0) continue; const r = q + c * D; for (let e = 0; e < D; e++) out[o + e] += v * w[r + e]; } } }
    for (let e = 0; e < D; e++) out[o + e] += b.w[e]; }
  return out;
}
const relu = x => { for (let i = 0; i < x.length; i++) if (x[i] < 0) x[i] = 0; return x; };
function pool(x, H, W, C, ph, pw) { const h = H / ph | 0, w = W / pw | 0, o = new Float32Array(h * w * C).fill(-Infinity);
  for (let y = 0; y < h * ph; y++) for (let X = 0; X < w * pw; X++) { const p = (y * W + X) * C, q = ((y / ph | 0) * w + (X / pw | 0)) * C; for (let c = 0; c < C; c++) if (x[p + c] > o[q + c]) o[q + c] = x[p + c]; } return o; }
const CH = '0123456789.-LR';
// -> log-probabilities, 44 steps x 15 (blank first)
export function runNet(net, x) {
  let H = SH, W = SW, C = 3;
  [[2, 2], [2, 1], [2, 1], [4, 1]].forEach(([ph, pw], i) => { const D = net[i * 2].shape[3]; x = pool(relu(conv(x, H, W, C, net[i * 2], net[i * 2 + 1])), H, W, D, ph, pw); H = H / ph | 0; W = W / pw | 0; C = D; });
  const y = relu(conv(x, H, W, C, net[8], net[9])); for (let i = 0; i < y.length; i++) y[i] += x[i];
  const l = conv(y, H, W, C, net[10], net[11]), K = 15;
  for (let t = 0; t < W; t++) { let m = -Infinity, s = 0; for (let k = 0; k < K; k++) m = Math.max(m, l[t * K + k]); for (let k = 0; k < K; k++) s += Math.exp(l[t * K + k] - m); s = m + Math.log(s); for (let k = 0; k < K; k++) l[t * K + k] -= s; }
  return l;
}

// What RangeX can show in a field: may `t` still grow into a value ('part'), or is it one ('ok')?
const FORM = {};
for (const [key, , , dec] of CELLS) {
  const neg = key === 'attack' || key === 'launch', int = key === 'spin' ? 5 : key === 'sideSpin' ? 4 : key === 'smash' ? 1 : ['path', 'face', 'launchDir', 'faceToPath', 'attack', 'launch', 'height'].includes(key) ? 2 : 3;
  FORM[key] = t => { let q = t; if (q[0] === '-') { if (!neg) return 0; q = q.slice(1); }
    const m = /^(\d*)(\.?)(\d*)([LR]?)$/.exec(q); if (!m) return 0; const [, a, dot, b, side] = m;
    if (a.length > int || (a.length > 1 && a[0] === '0') || (dot && (!dec || !a)) || b.length > dec || (side && (!SIDED.has(key) || !a || b.length < dec))) return 0;
    const v = parseFloat(a + dot + b) || 0; if (v > (key === 'launch' && t[0] === '-' ? 10 : LIMIT[key])) return 0;
    if (!a || b.length < dec) return 1;
    return SIDED.has(key) && !side && v ? 1 : 2; };
}
export const valueOf = t => /L$/.test(t) ? -parseFloat(t) || 0 : parseFloat(t);
const lse = (a, b) => a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));
// Beam search over the forms allowed: [[text, log-probability], …], best first.
export function decode(lp, key, width = 24) {
  let beam = new Map([['', [0, -Infinity]]]); const T = lp.length / 15, form = FORM[key];
  for (let t = 0; t < T; t++) {
    const nx = new Map(), add = (s, i, v) => { if (v === -Infinity) return; const e = nx.get(s); if (!e) nx.set(s, i ? [-Infinity, v] : [v, -Infinity]); else e[i] = lse(e[i], v); };
    for (const [s, [pb, pn]] of beam) { const all = lse(pb, pn), last = s.slice(-1);
      add(s, 0, all + lp[t * 15]); if (last) add(s, 1, pn + lp[t * 15 + 1 + CH.indexOf(last)]);
      for (let k = 0; k < 14; k++) { const v = lp[t * 15 + 1 + k]; if (v < -14) continue; const u = s + CH[k]; if (form(u)) add(u, 1, (CH[k] === last ? pb : all) + v); } }
    beam = new Map([...nx].sort((a, b) => lse(...b[1]) - lse(...a[1])).slice(0, width));
  }
  return [...beam].map(([s, p]) => [s, lse(...p)]).filter(([s, p]) => form(s) === 2 && p > -60).sort((a, b) => b[1] - a[1]);
}
// The log-probability of each candidate, averaged over the cuts (a candidate a cut never saw counts as very unlikely there).
export function pool_(lists) { const all = new Set(lists.flatMap(l => l.slice(0, 8).map(x => x[0]))); const at_ = lists.map(l => new Map(l));
  return [...all].map(s => [s, at_.reduce((a, m) => a + Math.max(-16, m.get(s) ?? -16), 0) / lists.length]).sort((a, b) => b[1] - a[1]); }

// Fields that are tied together choose together. cand: { key: [[text, lp], …] } -> { key: { v, text, conf, moved } }.
export function settle(cand) {
  const pick = {}, top = k => (cand[k] || []).slice(0, 5);
  for (const k in cand) if (cand[k].length) pick[k] = cand[k][0][0];
  const group = (keys, ok) => { if (!keys.every(k => cand[k]?.length)) return;
    let best = null; const go = (i, cur, s) => { if (i === keys.length) { const fit = ok(...cur.map(valueOf)); const t = s + (fit ? 0 : -9); if (!best || t > best.t) best = { t, cur: cur.slice(), fit }; return; }
      for (const [x, p] of top(keys[i])) { cur.push(x); go(i + 1, cur, s + p); cur.pop(); } };
    go(0, [], 0); keys.forEach((k, i) => { pick[k] = best.cur[i]; }); return best.fit; };
  const tied = { smash: group(['ballSpeed', 'clubSpeed', 'smash'], smashFits), ftp: group(['face', 'path', 'faceToPath'], (f, p, d) => Math.abs(f - p - d) < 0.16), carry: group(['carry', 'total'], (c, t) => t >= c - 0.05 && t < c * 1.6 + 12) };
  const out = {};
  for (const k in pick) { const l = cand[k], me = l.find(x => x[0] === pick[k])[1], other = l.find(x => x[0] !== pick[k])?.[1] ?? -16;
    out[k] = { v: valueOf(pick[k]), text: pick[k], lp: +me.toFixed(2), margin: +(me - other).toFixed(2), moved: pick[k] !== l[0][0] }; }
  return { values: out, tied };
}
export const smashFits = (ball, club, smash) => club > 0 && Math.abs(ball / club - smash) <= 0.006 + 0.06 * (1 + ball / club) / club;

const CUTS = [[0, 0, 1], [0.012, 0.012, 1.05], [-0.012, -0.015, 0.96], [0, 0.02, 1.1], [0.01, -0.02, 1.02]];
let netP = null;
export const digitsNet = () => netP ||= fetch(new URL('../lib/rangex-digits.bin', import.meta.url)).then(r => { if (!r.ok) throw new Error('digits ' + r.status); return r.arrayBuffer(); }).then(loadNet).catch(e => { netP = null; throw e; });
// img: { data, width, height } -> { grid, cand } (cand: candidates per field, for pooling over video frames) or null.
export function readPanel(img, net, cuts = CUTS) {
  const grid = locate(img); if (!grid) return null;
  const cand = {};
  for (const [key, c, r] of CELLS) { // two cuts that clearly agree are enough; anything less gets all five
    const lists = []; let l;
    for (const [dx, dy, z] of cuts) { lists.push(decode(runNet(net, cutValue(img, grid.map, c, r, dx, dy, z)), key)); if (lists.length === 2 && (l = pool_(lists)).length && l[0][1] > -0.05 && l[0][1] - (l[1]?.[1] ?? -16) > 5) break; }
    cand[key] = pool_(lists);
  }
  return { grid, cand };
}
