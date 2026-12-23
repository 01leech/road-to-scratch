// Read the "Shot Data" panel of a RangeX bay screen from a phone video (or photo) of the screen.
// Text reading is Tesseract (vendored in lib/tesseract, loaded only when needed); everything runs on the device.
// The pure helpers (label matching, grid, value parsing, checks, voting) are exported for tests.

import { locate, readPanel, pool_ as poolCuts, settle, digitsNet } from './panelread.js';

// key, label words, column and row in RangeX's 4-wide grid, decimals shown
export const FIELDS = [
  ['height', ['HEIGHT'], 0, 0, 1], ['carry', ['CARRY'], 1, 0, 1], ['total', ['TOTAL'], 2, 0, 1], ['clubSpeed', ['CLUB', 'SPEED'], 3, 0, 1],
  ['launch', ['LAUNCH', 'ANG'], 0, 1, 1], ['attack', ['ATTACK', 'ANG'], 1, 1, 1], ['spin', ['BACK', 'SPIN'], 2, 1, 0], ['ballSpeed', ['BALL', 'SPEED'], 3, 1, 1],
  ['smash', ['SMASH', 'FAC'], 0, 2, 2], ['path', ['CLUB', 'PATH'], 1, 2, 1], ['face', ['FACE', 'ANG'], 2, 2, 1], ['launchDir', ['LAUNCH', 'DIR'], 3, 2, 1],
  ['sideSpin', ['SIDE', 'SPIN'], 0, 3, 0], ['faceToPath', ['FACE', 'TO', 'PATH'], 1, 3, 1],
].map(([key, words, col, row, dec]) => ({ key, words, col, row, dec }));
const F = Object.fromEntries(FIELDS.map(f => [f.key, f]));
export const SIGNED = new Set(['path', 'face', 'launchDir', 'faceToPath', 'sideSpin']);
export const RANGE = { height: [0, 80], carry: [0, 360], total: [0, 400], clubSpeed: [5, 150], launch: [-10, 75], attack: [-15, 15], spin: [0, 13000], ballSpeed: [3, 220],
  smash: [0.3, 1.65], path: [-25, 25], face: [-25, 25], launchDir: [-30, 30], sideSpin: [-6000, 6000], faceToPath: [-30, 30] };

// Edit distance, for OCR slips in labels (ANG. read as AN6, SPEED as SPEFD).
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const DIGIT_AS = { 0: 'O', 1: 'I', 5: 'S', 6: 'G', 8: 'B' }; // digits OCR reads in place of letters
const close = (t, target) => t && (t === target || (target.length >= 4 && lev(t, target) <= 1) || (target.length >= 5 && lev(t, target) <= 2) || (target.length === 3 && t.length === 3 && t.slice(0, 2) === target.slice(0, 2)));
// Misreads seen on an iPhone: SPEED as BREED, CARRY as CANEY, CLUB as "C1 JB" / "£3 UB" / "CUM" (1 read for L or I)
const like = (w, target) => {
  const raw = w.replace(/[^A-Z0-9]/g, ''), a = raw.replace(/[0-9]/g, d => DIGIT_AS[d] || ''), b = raw.replace(/1/g, 'L').replace(/[0-9]/g, d => DIGIT_AS[d] || '');
  if (close(a, target) || close(b, target)) return true;
  if (target === 'CLUB') return /^[A-Z0-9]{0,2}[UJ]B$/.test(raw) || /^C[LI1][A-Z]{0,1}B?$/.test(raw);
  return false;
};

const UNIQUE_FIRST = new Set(['BACK', 'BALL', 'SMASH', 'SIDE', 'ATTACK']);
// words: [{ text, x0, y0, x1, y1 }] from the label pass. Returns { key: { cx, cy, h } } for each label found.
export function matchLabels(words) {
  const ws = words.map(w => ({ ...w, t: String(w.text).toUpperCase(), h: w.y1 - w.y0 })).filter(w => w.h > 3 && /[A-Z]/.test(w.t));
  // split words OCR glued together ("TOPATH", "SMASHFAC.")
  const parts = [];
  for (const w of ws) {
    const t = w.t.replace(/[^A-Z]/g, '');
    const glued = [['TOPATH', ['TO', 'PATH']], ['SMASHFAC', ['SMASH', 'FAC']], ['CLUBSPEED', ['CLUB', 'SPEED']], ['BALLSPEED', ['BALL', 'SPEED']], ['BACKSPIN', ['BACK', 'SPIN']], ['SIDESPIN', ['SIDE', 'SPIN']], ['CLUBPATH', ['CLUB', 'PATH']], ['FACEANG', ['FACE', 'ANG']]].find(([g]) => t === g || (t.length > 6 && lev(t, g) <= (g.length >= 8 ? 2 : 1)));
    if (glued) { const n = glued[1].length; glued[1].forEach((p, i) => parts.push({ ...w, t: p, x0: w.x0 + (w.x1 - w.x0) * i / n, x1: w.x0 + (w.x1 - w.x0) * (i + 1) / n })); }
    else parts.push(w);
  }
  // a word OCR split in two ("C1 JB"): also try each word joined with the next one on its line
  const pairs = [];
  for (const w of parts) { const nx = parts.find(o => o !== w && o.x0 > w.x0 && o.x0 - w.x1 < w.h * 0.9 && Math.abs((o.y0 + o.y1) / 2 - (w.y0 + w.y1) / 2) < w.h * 0.5); if (nx && (w.t + nx.t).replace(/[^A-Z0-9]/g, '').length <= 6) pairs.push({ ...w, t: w.t + nx.t, x1: nx.x1, y0: Math.min(w.y0, nx.y0), y1: Math.max(w.y1, nx.y1), of: [w, nx] }); }
  parts.push(...pairs);
  const use = w => { w.used = true; (w.of || []).forEach(o => { o.used = true; }); parts.forEach(p => { if (p.of && p.of.some(o => o.used)) p.used = true; }); };
  const found = {};
  for (const f of [...FIELDS].sort((a, b) => b.words.length - a.words.length)) {
    let best = null, part = null;
    for (const w of parts) {
      if (w.used || !like(w.t, f.words[0])) continue;
      const seq = [w]; let last = w;
      for (const want of f.words.slice(1)) { // the next word sits just right of the last, on the same line
        const nx = parts.find(o => !o.used && o !== last && like(o.t, want) && o.x0 > last.x0 && o.x0 - last.x1 < last.h * 2.5 && Math.abs((o.y0 + o.y1) / 2 - (last.y0 + last.y1) / 2) < last.h * 0.8);
        if (!nx) break; seq.push(nx); last = nx;
      }
      if (seq.length !== f.words.length) { if (UNIQUE_FIRST.has(f.words[0]) && !part) part = seq.slice(0, 1); continue; }
      if (!best) best = seq;
    }
    // only the first word, when no other label starts with it (BACK, BALL, SMASH, SIDE, ATTACK): the middle of the
    // label is estimated from the word's letter width
    if (!best && part) {
      const w = part[0], chars = f.words.join(' ').length, per = (w.x1 - w.x0) / Math.max(1, f.words[0].length);
      use(w);
      found[f.key] = { cx: w.x0 + per * chars / 2, cy: (w.y0 + w.y1) / 2, h: w.h, w: per * chars, partial: true };
      continue;
    }
    if (!best) continue;
    best.forEach(use);
    const x0 = Math.min(...best.map(w => w.x0)), x1 = Math.max(...best.map(w => w.x1)), y0 = Math.min(...best.map(w => w.y0)), y1 = Math.max(...best.map(w => w.y1));
    found[f.key] = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, h: Math.max(...best.map(w => w.h)), w: x1 - x0 };
  }
  return found;
}

// Least-squares affine map (col,row) -> (x,y) from the labels found; fills in labels the OCR missed.
export function fitGrid(found) {
  const pts = FIELDS.filter(f => found[f.key]).map(f => [f.col, f.row, found[f.key].cx, found[f.key].cy]);
  if (pts.length < 4 || new Set(pts.map(p => p[0])).size < 2 || new Set(pts.map(p => p[1])).size < 2) return null;
  const solve = idx => { // minimise sum (a*c + b*r + k - v)^2 via normal equations
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], y = [0, 0, 0];
    for (const p of pts) { const r = [p[0], p[1], 1]; for (let i = 0; i < 3; i++) { y[i] += r[i] * p[idx]; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } }
    for (let i = 0; i < 3; i++) { let m = i; for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k; [A[i], A[m]] = [A[m], A[i]]; [y[i], y[m]] = [y[m], y[i]]; for (let k = 0; k < 3; k++) if (k !== i) { const q = A[k][i] / A[i][i]; for (let j = i; j < 3; j++) A[k][j] -= q * A[i][j]; y[k] -= q * y[i]; } }
    return y.map((v, i) => v / A[i][i]);
  };
  const gx = solve(2), gy = solve(3);
  const at = (c, r) => [gx[0] * c + gx[1] * r + gx[2], gy[0] * c + gy[1] * r + gy[2]];
  const colStep = Math.hypot(gx[0], gy[0]), rowStep = Math.hypot(gx[1], gy[1]);
  const err = Math.max(...pts.map(p => { const [x, y] = at(p[0], p[1]); return Math.hypot(x - p[2], y - p[3]); }));
  if (!(colStep > 0) || err > colStep * 0.25) return null; // not RangeX's grid
  return gridOf(gx, gy, found);
}
function gridOf(gx, gy, found) {
  const at = (c, r) => [gx[0] * c + gx[1] * r + gx[2], gy[0] * c + gy[1] * r + gy[2]];
  const hs = Object.values(found).map(f => f.h).sort((a, b) => a - b), h = hs[hs.length >> 1];
  const cells = {};
  for (const f of FIELDS) { const [x, y] = at(f.col, f.row); cells[f.key] = found[f.key] ? { ...found[f.key], h } : { cx: x, cy: y, h, guessed: true }; }
  return { cells, colStep: Math.hypot(gx[0], gy[0]), rowStep: Math.hypot(gx[1], gy[1]), angle: Math.atan2(gy[0], gx[0]), h, gx, gy };
}
// The grid's shape from an earlier video ([a, b, d, e]: x per column, x per row, y per column, y per row, as fractions
// of the frame width): the owner films the screen the same way, so two or three labels place the whole grid, only
// its position and size being fitted. Labels that don't fit are dropped one at a time.
// RANGEX_SHAPE is the panel's layout as a desktop read of one of the owner's videos measured it: the starting shape
// until a video on this phone gives its own.
export const RANGEX_SHAPE = [0.12683, -0.00008, -0.00841, 0.11621];
export function fitGridPrior(found, shape, W) {
  shape ||= RANGEX_SHAPE;
  if (!W) return null;
  const [a, b, d, e] = shape.map(v => v * W);
  let pts = FIELDS.filter(f => found[f.key]).map(f => ({ key: f.key, u: a * f.col + b * f.row, v: d * f.col + e * f.row, x: found[f.key].cx, y: found[f.key].cy, cell: f.col + ',' + f.row }));
  const col = Math.hypot(a, d);
  const fit = ps => {
    const n = ps.length, mu = ps.reduce((s, p) => s + p.u, 0) / n, mv = ps.reduce((s, p) => s + p.v, 0) / n, mx = ps.reduce((s, p) => s + p.x, 0) / n, my = ps.reduce((s, p) => s + p.y, 0) / n;
    const den = ps.reduce((s, p) => s + (p.u - mu) ** 2 + (p.v - mv) ** 2, 0);
    if (!(den > 0)) return null;
    // scale (and, from 3 labels, a small turn: the phone isn't held at the same tilt every time)
    const c = ps.reduce((s, p) => s + (p.u - mu) * (p.x - mx) + (p.v - mv) * (p.y - my), 0) / den;
    let q = n >= 3 ? ps.reduce((s, p) => s + (p.u - mu) * (p.y - my) - (p.v - mv) * (p.x - mx), 0) / den : 0;
    const k = Math.hypot(c, q), turn = Math.atan2(q, c);
    if (Math.abs(turn) > 0.12) return null;
    const cr = c, tx = mx - (cr * mu - q * mv), ty = my - (q * mu + cr * mv);
    const err = Math.max(...ps.map(p => Math.hypot(cr * p.u - q * p.v + tx - p.x, q * p.u + cr * p.v + ty - p.y)));
    return { k, cr, q, tx, ty, err, ok: k > 0.6 && k < 1.6 && err < col * k * (n >= 3 ? 0.25 : 0.12) };
  };
  while (pts.length >= 2) {
    const f = fit(pts);
    if (f && f.ok) {
      const keep = Object.fromEntries(pts.map(p => [p.key, found[p.key]]));
      const g = gridOf([f.cr * a - f.q * d, f.cr * b - f.q * e, f.tx], [f.q * a + f.cr * d, f.q * b + f.cr * e, f.ty], keep);
      g.prior = pts.length;
      return g;
    }
    if (pts.length <= 2) return null;
    // drop the label whose removal leaves the best fit (a bad label pulls a plain fit toward itself)
    let bi = -1, be = Infinity;
    pts.forEach((_, i) => { const t = fit(pts.filter((_, j) => j !== i)); if (t && t.err < be) { be = t.err; bi = i; } });
    if (bi < 0) return null;
    pts = pts.filter((_, i) => i !== bi);
  }
  return null;
}

// "397" -> 39.7 (the decimal point often drops out; RangeX shows a fixed number of decimals per field), "5.0L" -> -5.0.
export function parseValue(text, key) {
  const f = F[key]; if (!f) return null;
  let t = String(text || '').toUpperCase().replace(/[^0-9.\-LR]/g, '');
  const side = /L/.test(t) ? -1 : /R/.test(t) ? 1 : 0;
  const neg = /^-/.test(t);
  const digits = t.replace(/[^0-9]/g, '');
  if (!digits || digits.length > 6 || digits.length < f.dec + 1) return null; // RangeX always shows a digit before the point
  let v = f.dec ? +(digits.slice(0, -f.dec) + '.' + digits.slice(-f.dec)) : +digits;
  if (!Number.isFinite(v)) return null;
  if (SIGNED.has(key)) { if (side) v *= side; else if (v !== 0 && !neg) return { v, noSide: true }; }
  if (neg && !SIGNED.has(key)) v = -v;
  if (neg && key === 'attack') v = -Math.abs(v);
  const [lo, hi] = RANGE[key];
  if (v < lo || v > hi) return null;
  return { v };
}

// Cross-checks between fields; returns the keys that don't add up.
export function checks(v) {
  const bad = new Set();
  const has = (...k) => k.every(x => Number.isFinite(v[x]));
  if (has('smash', 'ballSpeed', 'clubSpeed') && Math.abs(v.ballSpeed / v.clubSpeed - v.smash) > 0.035) ['smash', 'ballSpeed', 'clubSpeed'].forEach(k => bad.add(k));
  if (has('faceToPath', 'face', 'path') && Math.abs(v.face - v.path - v.faceToPath) > 0.25) ['faceToPath', 'face', 'path'].forEach(k => bad.add(k));
  if (has('carry', 'total') && v.total < v.carry * 0.97) ['carry', 'total'].forEach(k => bad.add(k));
  return bad;
}

// Combine readings from several frames: the most common value per field, then prefer values that pass the checks.
export function vote(readings) {
  const out = {};
  for (const f of FIELDS) {
    const c = new Map();
    const conf = new Map();
    for (const r of readings) { const x = r[f.key]; if (x && Number.isFinite(x.v) && !x.noSide) { c.set(x.v, (c.get(x.v) || 0) + 1); conf.set(x.v, Math.max(conf.get(x.v) || 0, x.conf ?? 100)); } }
    const ranked = [...c.entries()].sort((a, b) => b[1] - a[1] || conf.get(b[0]) - conf.get(a[0]));
    if (ranked.length) out[f.key] = { v: ranked[0][0], votes: ranked[0][1], conf: conf.get(ranked[0][0]), alts: ranked.slice(1).map(r => r[0]) };
  }
  // a check fails: try the runner-up readings of the fields involved
  const vals = () => Object.fromEntries(Object.entries(out).map(([k, x]) => [k, x.v]));
  for (const k of [...checks(vals())]) {
    for (const alt of out[k]?.alts || []) { const before = checks(vals()).size; const keep = out[k].v; out[k].v = alt; if (checks(vals()).size < before) break; out[k].v = keep; }
  }
  const bad = checks(vals());
  const n = readings.length;
  // sure: agrees with the other fields, and read the same in two frames (a single picture: the reader was confident)
  for (const [k, x] of Object.entries(out)) x.sure = !bad.has(k) && (x.votes >= 2 || (n === 1 && x.conf >= 85)) && !(x.alts.length && x.votes <= x.alts.length);
  return out;
}

// Values (as shown, metres or yards, mph) -> a practice shot in yards and mph, right = positive.
export function toShot(vals, { club = 'Unknown', metres = true, date } = {}) {
  const s = { club };
  const yd = metres ? 1.09361 : 1;
  for (const [k, v] of Object.entries(vals)) {
    if (!Number.isFinite(v) || k === 'sideSpin') continue;
    s[k] = ['carry', 'total', 'height'].includes(k) ? +(v * yd).toFixed(1) : v;
  }
  if (Number.isFinite(vals.sideSpin) && Number.isFinite(vals.spin) && vals.spin > 0) s.spinAxis = +(Math.atan2(vals.sideSpin, vals.spin) * 180 / Math.PI).toFixed(1);
  if (date) s.date = date;
  return s;
}

// ---------------- in the browser ----------------
let worker = null;
const LIB = new URL('../lib/tesseract/', import.meta.url).href;
export const ENGINE_FILES = ['tesseract.esm.min.js', 'worker.min.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-lstm.wasm.js', 'eng.traineddata.gz'].map(f => LIB + f);
async function engine() {
  if (worker) return worker;
  const T = await import('../lib/tesseract/tesseract.esm.min.js');
  const createWorker = T.createWorker || T.default?.createWorker;
  worker = await createWorker('eng', 1, { workerPath: LIB + 'worker.min.js', corePath: LIB, langPath: LIB.replace(/\/$/, ''), gzip: true, cacheMethod: 'none', workerBlobURL: false });
  if ('caches' in self) caches.open('swing-lab-models').then(c => Promise.all(ENGINE_FILES.map(u => c.match(u).then(hit => hit || c.add(u))))).catch(() => {});
  return worker;
}
export async function stopEngine() { if (worker) { const w = worker; worker = null; await w.terminate().catch(() => {}); } }

const wordsOf = data => {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const w of l.words || []) out.push({ text: w.text, conf: w.confidence, ...w.bbox });
  return out;
};
const linesOf = data => {
  const out = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) out.push({ text: l.text.trim(), conf: l.confidence, ...l.bbox });
  return out;
};

// The orange labels only, dark on white, at twice the size (the labels are small). region: [x, y, w, h] of src to use.
// The scale is capped so the image stays under ~3 megapixels: a whole 1080p frame at 2x (8 MP) is too much for
// the text reader on an iPhone, which then fails without an error.
const LK_MAX = 2, MASK_PX = 3e6;
function labelMask(src, region, maxK = LK_MAX) {
  const [rx, ry, rw, rh] = region || [0, 0, src.width, src.height];
  const LK = Math.min(maxK, Math.max(0.6, Math.sqrt(MASK_PX / Math.max(1, rw * rh))));
  const c = OffscreenCanvasOr(rw * LK, rh * LK), g = c.getContext('2d', { willReadFrequently: true }); c.lk = LK;
  g.drawImage(src, rx, ry, rw, rh, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const o = r > gg && r > 90 ? Math.max(0, Math.min(r - b, (gg - b) * 2.2)) : 0; // orange-ness
    d[i] = d[i + 1] = d[i + 2] = 255 - Math.min(255, o * 2.2);
  }
  g.putImageData(im, 0, 0);
  return c;
}
// Where the orange labels are, from a small copy of the frame: [x, y, w, h] with a margin, or null.
export function orangeBox(src) {
  const k = Math.min(1, 270 / Math.max(src.width, src.height)), W = Math.max(1, Math.round(src.width * k)), H = Math.max(1, Math.round(src.height * k));
  const c = OffscreenCanvasOr(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, on = new Uint8Array(W * H), or = new Uint8Array(W * H), bl = new Uint8Array(W * H);
  for (let i = 0, q = 0; i < d.length; i += 4, q++) { const r = d[i], gg = d[i + 1], b = d[i + 2]; if (b > 90 && b > r + 30 && b > gg + 10) bl[q] = 1; else if (r > gg && r > 90 && r - b > 60 && gg - b > 25) or[q] = 1; }
  // label strokes are thin and sit on the blue panel: keep orange with blue within 2 px (a warm-lit wall has none)
  let n = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = y * W + x; if (!or[q]) continue;
    let b = 0; for (let dy = -2; dy <= 2 && !b; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < H && xx >= 0 && xx < W && bl[yy * W + xx]) { b = 1; break; } }
    if (b) { on[q] = 1; n++; }
  }
  freeCanvas(c);
  if (n < 20) return null;
  // the labels sit in a dense block: rows, then columns, with at least a fifth of the busiest line's orange (smoothed)
  const dense = (len, count) => {
    const a = Array.from({ length: len }, (_, i) => count(i)), sm = a.map((_, i) => (a[i - 2] || 0) + (a[i - 1] || 0) + a[i] + (a[i + 1] || 0) + (a[i + 2] || 0));
    const max = Math.max(...sm), keep = sm.map(v => v >= max * 0.1);
    let lo = keep.indexOf(true), hi = keep.lastIndexOf(true);
    return [lo, hi + 1];
  };
  let [y0, y1] = dense(H, y => { let c = 0; for (let x = 0; x < W; x++) c += on[y * W + x]; return c; });
  let [x0, x1] = dense(W, x => { let c = 0; for (let y = y0; y < y1; y++) c += on[y * W + x]; return c; });
  const mx = (x1 - x0) * 0.35 + 6, my = (y1 - y0) * 0.3 + 6;
  x0 = Math.max(0, x0 - mx); x1 = Math.min(W, x1 + mx); y0 = Math.max(0, y0 - my); y1 = Math.min(H, y1 + my);
  return [x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k].map(Math.round);
}
// iOS keeps a canvas's memory until it is shrunk; free the big ones as soon as they are read.
export function freeCanvas(c) { try { c.width = c.height = 0; } catch {} }
function OffscreenCanvasOr(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }

// One strip per field, each the value under its label, straightened, scaled and turned into black on white; stacked into one image.
const STRIP_H = 56, GAP = 28;
function valueSheet(src, grid) {
  const keys = FIELDS.map(f => f.key);
  const sw = 360, sheet = OffscreenCanvasOr(sw, keys.length * (STRIP_H + GAP) + GAP), g = sheet.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, sheet.width, sheet.height);
  const { h, colStep, angle } = grid;
  keys.forEach((k, i) => {
    const c = grid.cells[k];
    // the value: from 1.3 to 5.6 label heights below the label's middle, a little narrower than the column
    const bw = colStep * 0.92, top = h * 1.3, bh = h * 4.3;
    const s = STRIP_H / bh * 1.05;
    const strip = OffscreenCanvasOr(sw, STRIP_H), sg = strip.getContext('2d', { willReadFrequently: true });
    sg.save();
    sg.translate(sw / 2, 0); sg.scale(s, s); sg.rotate(-angle);
    sg.translate(-(c.cx - top * Math.sin(angle)), -(c.cy + top * Math.cos(angle))); // "below" follows the panel's tilt
    sg.drawImage(src, 0, 0);
    sg.restore();
    // keep only bright, unsaturated pixels (the white digits); the blue panel and reflections go white
    const im = sg.getImageData(0, 0, sw, STRIP_H), d = im.data;
    const vals = [];
    for (let p = 0; p < d.length; p += 4) vals.push(Math.min(d[p], d[p + 1], d[p + 2]));
    const thr = otsu(vals);
    for (let p = 0, q = 0; p < d.length; p += 4, q++) { const on = vals[q] > Math.max(thr, 120); d[p] = d[p + 1] = d[p + 2] = on ? 0 : 255; d[p + 3] = 255; }
    const xMask = Math.max(0, (sw - bw * s) / 2); // blank the neighbouring columns
    for (let y = 0; y < STRIP_H; y++) for (let x = 0; x < sw; x++) if (x < xMask || x > sw - xMask) { const p = (y * sw + x) * 4; d[p] = d[p + 1] = d[p + 2] = 255; }
    sg.putImageData(im, 0, 0);
    g.drawImage(strip, 0, GAP + i * (STRIP_H + GAP));
  });
  return { sheet, keys };
}
function otsu(vals) {
  const hist = new Array(256).fill(0); for (const v of vals) hist[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, thr = 128; const total = vals.length;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, between = wB * wF * (mB - mF) ** 2; if (between > best) { best = between; thr = t; } }
  return thr;
}

// The panel read by its own reader (js/panelread.js): { grid, found, cand } or null, and then the text reader below is
// tried instead. The reader needs its file (lib/rangex-digits.bin, kept offline by the service worker).
const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
async function readExact(canvas) {
  let net; try { net = await digitsNet(); } catch { return null; }
  const r = readPanel(pixels(canvas), net); if (!r) return null;
  const words = Object.keys(r.grid.cells).length;
  return { grid: r.grid, found: Math.min(words, r.grid.n), cand: r.cand };
}
// Candidates from one picture or several video frames -> values in vote()'s shape. sure: clearly ahead of any other
// reading, or confirmed by the fields it is tied to.
const TIE = { smash: 'smash', ballSpeed: 'smash', clubSpeed: 'smash', face: 'ftp', path: 'ftp', faceToPath: 'ftp' };
export function settleReadings(cands) {
  const cand = {}; for (const f of FIELDS) cand[f.key] = poolCuts(cands.map(c => c[f.key] || []).filter(l => l.length));
  const { values, tied } = settle(cand), out = {};
  for (const [k, x] of Object.entries(values)) {
    const fits = TIE[k] ? tied[TIE[k]] : undefined; // true: adds up; false: doesn't; undefined: a partner is missing
    out[k] = { v: x.v, votes: cands.length, conf: Math.round(100 * Math.exp(x.lp)), margin: x.margin, alts: [], sure: fits === true ? x.lp > -3 : fits === false ? x.margin > 7 && x.lp > -0.1 : x.margin > 2.5 && x.lp > -1.2 };
  }
  return out;
}

// Read one frame (a canvas). Returns { grid, readings } or null when there is no RangeX shot panel in it.
// region: where the panel was in the last frame, to read less of the picture.
export async function readGrid(canvas, region) {
  const w = await engine();
  await w.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '', user_defined_dpi: '300' });
  const tries = [];
  // where to look: the given region; else the orange-on-blue block, then the top and bottom halves of the frame
  // (each small enough for an iPhone), keeping the best
  const W = canvas.width, H = canvas.height;
  const hint = readGrid.hint && [readGrid.hint[0] * W, readGrid.hint[1] * H, readGrid.hint[2] * W, readGrid.hint[3] * H].map(Math.round);
  const regions = region ? [region] : [hint, globalThis.__noBox ? [0, 0, W, H] : orangeBox(canvas), [0, Math.round(H * 0.4), W, Math.round(H * 0.6)], [0, 0, W, Math.round(H * 0.6)]].filter(Boolean);
  let best = null;
  for (const reg of regions) {
    const [rx, ry] = reg;
    const mask = labelMask(canvas, reg), LK = mask.lk;
    const lab = await w.recognize(mask, {}, { blocks: true, text: false }).finally(() => freeCanvas(mask));
    const words = wordsOf(lab.data);
    const found = matchLabels(words.map(o => ({ ...o, x0: rx + o.x0 / LK, x1: rx + o.x1 / LK, y0: ry + o.y0 / LK, y1: ry + o.y1 / LK })));
    const n = Object.keys(found).length;
    tries.push({ region: reg, lk: +LK.toFixed(2), words: words.length, labels: n, sample: words.slice(0, 12).map(x => x.text).join(' ') });
    if (!best || n > best.n) best = { n, found };
    if (n >= 8) break;
  }
  // a few labels found but not enough: they place the panel, so read just the panel again, larger
  if (!region && best && best.n >= 2 && best.n < 8) {
    const g0 = fitGrid(best.found) || fitGridPrior(best.found, readGrid.shape, W), fl = Object.values(best.found);
    if (g0 || fl.length >= 2) {
      const at = (c, r) => [g0.gx[0] * c + g0.gx[1] * r + g0.gx[2], g0.gy[0] * c + g0.gy[1] * r + g0.gy[2]];
      // no grid (the labels found sit on one line): a box around them, wide enough for the whole panel
      const lw = Math.max(...fl.map(f => f.w || f.h * 6)), lh = Math.max(...fl.map(f => f.h));
      const pts = g0 ? [at(-0.7, -0.6), at(3.7, -0.6), at(-0.7, 3.5), at(3.7, 3.5)]
        : [[Math.min(...fl.map(f => f.cx)) - lw * 3, Math.min(...fl.map(f => f.cy)) - lh * 20], [Math.max(...fl.map(f => f.cx)) + lw * 3, Math.max(...fl.map(f => f.cy)) + lh * 20]];
      const x0 = Math.max(0, Math.min(...pts.map(p => p[0]))), x1 = Math.min(W, Math.max(...pts.map(p => p[0])));
      const y0 = Math.max(0, Math.min(...pts.map(p => p[1]))), y1 = Math.min(H, Math.max(...pts.map(p => p[1])));
      if (x1 - x0 > 50 && y1 - y0 > 50 && (x1 - x0) * (y1 - y0) < W * H * 0.6) {
        const reg = [x0, y0, x1 - x0, y1 - y0].map(Math.round), [rx, ry] = reg;
        const mask = labelMask(canvas, reg, 3), LK = mask.lk;
        const lab = await w.recognize(mask, {}, { blocks: true, text: false }).finally(() => freeCanvas(mask));
        const words = wordsOf(lab.data);
        const found = matchLabels(words.map(o => ({ ...o, x0: rx + o.x0 / LK, x1: rx + o.x1 / LK, y0: ry + o.y0 / LK, y1: ry + o.y1 / LK })));
        const n = Object.keys(found).length;
        tries.push({ region: reg, lk: +LK.toFixed(2), words: words.length, labels: n, sample: words.slice(0, 12).map(x => x.text).join(' '), second: true });
        if (n > best.n) best = { n, found };
      }
    }
  }
  readGrid.last = { size: [W, H], tries };
  if (!best) return null;
  let grid = best.n >= 5 ? fitGrid(best.found) : null;
  if (!grid && best.n >= 2) { grid = fitGridPrior(best.found, readGrid.shape, W); if (grid) readGrid.last.prior = grid.prior; }
  return grid ? { grid, found: best.found } : null;
}
export async function readFrame(canvas, region) {
  const exact = readFrame.old ? null : await readExact(canvas);
  if (exact) { readGrid.last = { size: [canvas.width, canvas.height], panel: exact.found }; return exact; }
  const w = await engine();
  const gf = await readGrid(canvas, region);
  if (!gf) return null;
  const { grid, found } = gf;
  const { sheet, keys } = valueSheet(canvas, grid);
  await w.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_whitelist: '0123456789.-LR' });
  const val = await w.recognize(sheet, {}, { blocks: true, text: false });
  const sheetPic = readFrame.keepSheet ? sheet : (freeCanvas(sheet), null);
  const lines = linesOf(val.data);
  const readings = {};
  keys.forEach((k, i) => {
    const y0 = GAP + i * (STRIP_H + GAP), y1 = y0 + STRIP_H;
    const l = lines.filter(l => (l.y0 + l.y1) / 2 > y0 && (l.y0 + l.y1) / 2 < y1).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0];
    if (l) readings[k] = { ...parseValue(l.text, k), raw: l.text, conf: l.conf };
  });
  return { grid, found: Object.keys(found).length, readings, sheet: sheetPic };
}

// Where the panel is: [x, y, w, h], with a margin (the phone moves between frames).
function panelBox(canvas, grid, m = 0) {
  const xs = Object.values(grid.cells).map(c => c.cx), ys = Object.values(grid.cells).map(c => c.cy);
  const x0 = Math.max(0, Math.min(...xs) - grid.colStep * (0.6 + m)), x1 = Math.min(canvas.width, Math.max(...xs) + grid.colStep * (0.6 + m));
  const y0 = Math.max(0, Math.min(...ys) - grid.h * 1.5 - grid.rowStep * m), y1 = Math.min(canvas.height, Math.max(...ys) + grid.h * 6 + grid.rowStep * m);
  return [x0, y0, x1 - x0, y1 - y0].map(Math.round);
}
// The panel as a small picture to compare the numbers with: { src, at: { key: [x, y, w, h] } }, at in fractions of the picture.
function panelPicture(canvas, grid) {
  const [x0, y0, bw, bh] = panelBox(canvas, grid);
  const s = Math.min(1, 640 / bw), c = OffscreenCanvasOr(bw * s, bh * s);
  c.getContext('2d').drawImage(canvas, x0, y0, bw, bh, 0, 0, c.width, c.height);
  const a = grid.angle || 0, w = grid.colStep * 0.96, h = grid.rowStep * 0.94, down = grid.rowStep * 0.33, at = {};
  for (const [k, p] of Object.entries(grid.cells)) at[k] = [(p.cx - Math.sin(a) * down - w / 2 - x0) / bw, (p.cy + Math.cos(a) * down - h / 2 - y0) / bh, w / bw, h / bh].map(v => +v.toFixed(3));
  return { src: c.toDataURL('image/jpeg', 0.8), at };
}

// Read a whole video of the screen: a few frames, then the vote. Returns null when it isn't a RangeX shot screen.
export async function readVideo(v, seek, { onProgress = () => {}, signal, hint, shape } = {}) {
  readGrid.shape = shape || null; // the grid's shape last time (see fitGridPrior)
  readGrid.hint = hint || null; // where the panel was last time (fractions of the frame): the owner films the same way
  const dur = v.duration || 0;
  const W = v.videoWidth, H = v.videoHeight, s = Math.min(1, 1920 / Math.max(W, H));
  const canvas = OffscreenCanvasOr(W * s, H * s), g = canvas.getContext('2d', { willReadFrequently: true });
  const times = dur > 0.5 ? [0.5, 0.75, 0.3, 0.9, 0.15].map(f => f * dur) : [0];
  const readings = [], cands = [], track = [], clubs = [], tries = []; let shapeOut = null; let clubPic = null, pic = null, misses = 0, region = null, speed = 0;
  for (let i = 0; i < times.length; i++) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    onProgress(i / times.length);
    await seek(v, times[i]);
    g.drawImage(v, 0, 0, canvas.width, canvas.height);
    const fl = { t: +times[i].toFixed(1) }; tries.push(fl);
    let r = null;
    try {
      r = await readFrame(canvas, region); fl.a = readGrid.last;
      if (!r && region) { r = await readFrame(canvas); fl.b = readGrid.last; }
    } catch (e) { if (e && e.name === 'AbortError') throw e; fl.error = String(e && e.message || e); }
    fl.ok = !!r;
    if (!r) { if (++misses >= 4 && !readings.length && !cands.length) { onProgress(1); return { none: true, tries, size: [canvas.width, canvas.height] }; } continue; }
    region = panelBox(canvas, r.grid, 0.5);
    if ((!shapeOut || shapeOut.n < 7 && r.found >= 7) && r.found >= 5 && !r.grid.prior) { const g = r.grid; shapeOut = [g.gx[0], g.gx[1], g.gy[0], g.gy[1]].map(x => +(x / canvas.width).toFixed(5)); shapeOut.n = r.found; if (!shape) readGrid.shape = shapeOut; }
    if (r.cand) cands.push(r.cand); else readings.push(r.readings);
    track.push([times[i], r.grid.gx, r.grid.gy]);
    if (!pic) { pic = panelPicture(canvas, r.grid); speed = playSpeed(await readText(canvas, r.grid, SPEED_BOX, 'x1:248')); }
    const ci = clubs.length ? null : {};
    clubs.push(await readClubText(canvas, r.grid, { info: ci }).catch(() => ''));
    if (ci) clubPic = { strip: ci.pic, area: ci.area, miss: ci.miss };
    if (readings.length >= 3 || cands.length >= 2) { const vt = cands.length ? settleReadings(cands) : vote(readings); if (FIELDS.every(f => vt[f.key]?.sure) && voteClub(clubs).sure) break; }
  }
  if (!readings.length && !cands.length) { onProgress(1); return { none: true, tries, size: [canvas.width, canvas.height] }; }
  // where the screen is through the whole video (the phone moves), for cutting the replay out of it
  if (track.length) for (let t = 0.2; t < dur; t += 0.8) {
    if (track.some(k => Math.abs(k[0] - t) < 0.4)) continue;
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    await seek(v, t); g.drawImage(v, 0, 0, canvas.width, canvas.height);
    const own = locate(pixels(canvas)), gf = own ? { grid: own } : await readGrid(canvas, region).catch(() => null);
    if (gf) track.push([t, gf.grid.gx, gf.grid.gy]);
  }
  onProgress(1);
  track.sort((a, b) => a[0] - b[0]);
  const sc = 1 / s; // back to the video's own pixels
  const cv = voteClub(clubs);
  const gridShape = shapeOut && shapeOut.slice(); // plain array for settings
  const panel = region && [region[0] / canvas.width, region[1] / canvas.height, region[2] / canvas.width, region[3] / canvas.height].map(x => +x.toFixed(4));
  freeCanvas(canvas);
  return { panel, gridShape, tries, values: cands.length ? settleReadings(cands) : vote(readings), exact: !!cands.length, frames: cands.length || readings.length, pic, club: cv.club, clubSure: cv.sure, clubLikely: !!cv.likely, clubText: cv.text, clubTexts: clubs, clubPic, speed: speed || 4, track: track.map(([t, gx, gy]) => [t, gx.map(x => x * sc), gy.map(y => y * sc)]) };
}

// The replay speed ("x1:4") under the front replay, in grid units.
const SPEED_BOX = [-1.55, -0.8, -1.0, -0.62];
export async function readText(canvas, grid, [c0, c1, r0, r1], whitelist, k = 3, psm = '7') {
  const at = (c, r) => [grid.gx[0] * c + grid.gx[1] * r + grid.gx[2], grid.gy[0] * c + grid.gy[1] * r + grid.gy[2]];
  const pts = [at(c0, r0), at(c1, r0), at(c0, r1), at(c1, r1)];
  const x0 = Math.max(0, Math.min(...pts.map(p => p[0]))), x1 = Math.min(canvas.width, Math.max(...pts.map(p => p[0])));
  const y0 = Math.max(0, Math.min(...pts.map(p => p[1]))), y1 = Math.min(canvas.height, Math.max(...pts.map(p => p[1])));
  if (x1 - x0 < 4 || y1 - y0 < 4) return '';
  const c = OffscreenCanvasOr((x1 - x0) * k + 20, (y1 - y0) * k + 20), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 10, 10, (x1 - x0) * k, (y1 - y0) * k);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, vals = [];
  for (let p = 0; p < d.length; p += 4) vals.push(Math.min(d[p], d[p + 1], d[p + 2]));
  const thr = Math.max(otsu(vals), 110);
  for (let p = 0, q = 0; p < d.length; p += 4, q++) { const x = q % c.width, y = Math.floor(q / c.width), pad = x < 10 || y < 10 || x >= c.width - 10 || y >= c.height - 10; d[p] = d[p + 1] = d[p + 2] = !pad && vals[q] > thr ? 0 : 255; }
  g.putImageData(im, 0, 0);
  const w = await engine();
  await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: whitelist });
  const r = await w.recognize(c).catch(() => null);
  return r ? r.data.text.trim() : '';
}
// The club name: tiny text (about 12 px tall on a 1080p phone video), so it is found inside a loose box first: the
// band of bright rows, then the widest run of bright columns (the club icon and the tee sit apart from it). The
// strip is enlarged smoothly to ~44 px text and handed to Tesseract as dark-on-white grey, not as hard black and
// white, which merges the small digits (6 vs 8).
export const CLUB_AREA = [-1.9, 0.4, -6.8, -5.3];
// The club sits far above the labels, so a small tilt error puts the box a line off: then the lines around it are tried.
export async function readClubText(canvas, grid, opts = {}) {
  const t = await clubTextIn(canvas, grid, opts); if (opts.box || clubFromScreen(t)) return t;
  for (const d of [0.6, -0.6]) { const [a, b, c, e] = CLUB_AREA, u = await clubTextIn(canvas, grid, { ...opts, box: [a, b, c + d, e + d] }); if (clubFromScreen(u)) return u; }
  return t;
}
async function clubTextIn(canvas, grid, { box = CLUB_AREA, psm = '7', bin = false, info } = {}) { // bin: hard black and white (worse; kept for tests)
  const [c0, c1, r0, r1] = box;
  const at = (c, r) => [grid.gx[0] * c + grid.gx[1] * r + grid.gx[2], grid.gy[0] * c + grid.gy[1] * r + grid.gy[2]];
  const pts = [at(c0, r0), at(c1, r0), at(c0, r1), at(c1, r1)];
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[0])))), x1 = Math.min(canvas.width, Math.ceil(Math.max(...pts.map(p => p[0]))));
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map(p => p[1])))), y1 = Math.min(canvas.height, Math.ceil(Math.max(...pts.map(p => p[1]))));
  const W = x1 - x0, H = y1 - y0;
  if (W < 20 || H < 8) return '';
  if (info) try { const a = OffscreenCanvasOr(W, H); a.getContext('2d').drawImage(canvas, x0, y0, W, H, 0, 0, W, H); info.area = a.toDataURL('image/jpeg', 0.8); } catch {}
  const src = canvas.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, W, H).data;
  const lum = new Float32Array(W * H);
  for (let q = 0; q < W * H; q++) lum[q] = Math.min(src[q * 4], src[q * 4 + 1], src[q * 4 + 2]);
  const thr = Math.max(otsu(Array.from(lum)), 70);
  const on = q => lum[q] > thr;
  // rows: the band of bright rows closest to the middle
  const rows = []; for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (on(y * W + x)) n++; rows.push(n); }
  const bands = []; for (let y = 0; y < H; y++) if (rows[y] > 1) { const b = bands.at(-1); if (b && y - b[1] <= 2) b[1] = y; else bands.push([y, y]); }
  if (!bands.length) return '';
  // every line of text in the box, nearest the middle first: the grid can be a line off, so read each line until
  // one reads as a club ("DRIVING RANGE" above and "My Motion Front" below are skipped that way)
  const mid = H / 2, cands = bands.filter(b => b[1] - b[0] >= 4).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - mid) - Math.abs((b[0] + b[1]) / 2 - mid)).slice(0, 6);
  let first = '';
  for (const band of cands) for (let gi = 0; gi < 3; gi++) { // the widest runs of text on the line: icon, club, tee height sit apart
    const t = await readBand(band, gi);
    if (t === null) break;
    if (clubFromScreen(t)) return t;
    first ||= t;
  }
  if (info && !cands.length) info.miss = 'no line of text in the club area';
  return first;
  async function readBand(band, gi = 0) {
  const th = band[1] - band[0] + 1;
  const cols = []; for (let x = 0; x < W; x++) { let n = 0; for (let y = band[0]; y <= band[1]; y++) if (on(y * W + x)) n++; cols.push(n); }
  const groups = []; for (let x = 0; x < W; x++) if (cols[x]) { const gp = groups.at(-1); if (gp && x - gp[1] <= Math.max(3, th * 0.3)) gp[1] = x; else groups.push([x, x]); }
  const gx = groups.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[gi];
  if (!gx || gx[1] - gx[0] < th * 1.2) { if (info && !gi) info.miss = 'no text-sized run in the club area'; return gi ? null : ''; }
  // the band again, now only over the text's columns (the icon is taller than the text)
  let ty0 = H, ty1 = -1; for (let y = band[0]; y <= band[1]; y++) for (let x = gx[0]; x <= gx[1]; x++) if (on(y * W + x)) { if (y < ty0) ty0 = y; if (y > ty1) ty1 = y; break; }
  const tth = Math.max(4, ty1 - ty0 + 1);
  const pad = Math.ceil(tth * 0.35), sx = Math.max(0, gx[0] - pad), ex = Math.min(W, gx[1] + pad + 1), sy = Math.max(0, ty0 - pad), ey = Math.min(H, ty1 + pad + 1);
  const k = Math.min(8, Math.max(2, 44 / tth)), P = 24;
  const c = OffscreenCanvasOr((ex - sx) * k + 2 * P, (ey - sy) * k + 2 * P), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(canvas, x0 + sx, y0 + sy, ex - sx, ey - sy, P, P, (ex - sx) * k, (ey - sy) * k);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data;
  let lo = 255, hi = 0; for (let y = sy; y < ey; y++) for (let x = sx; x < ex; x++) { const v = lum[y * W + x]; if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(30, hi - lo);
  for (let p = 0, q = 0; p < d.length; p += 4, q++) {
    const x = q % c.width, y = (q / c.width) | 0, edge = x < P || y < P || x >= c.width - P || y >= c.height - P;
    let v = edge ? 0 : Math.max(0, Math.min(1, (Math.min(d[p], d[p + 1], d[p + 2]) - lo) / span));
    if (bin) v = v > (thr - lo) / span ? 1 : 0;
    d[p] = d[p + 1] = d[p + 2] = Math.round(255 * (1 - v)); d[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const w = await engine();
  await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: '' });
  const r = await w.recognize(c).catch(() => null);
  const text = r ? r.data.text.replace(/\s+/g, ' ').trim() : '';
  if (info && (!info.pic || clubFromScreen(text))) { try { info.pic = c.toDataURL('image/png'); } catch {} Object.assign(info, { x: x0 + gx[0], y: y0 + ty0, w: gx[1] - gx[0] + 1, h: tth }); }
  return text;
  }
}
export function playSpeed(t) { const m = String(t || '').match(/1\s*:\s*([248])/); return m ? +m[1] : 0; }
// The club read on each frame -> one club. Sure when it is read the same on at least two frames and on more than
// half of the frames where anything club-like was read; a single frame is never enough (6 and 8 look alike that small).
export function voteClub(texts) {
  const n = {}, txt = {};
  for (const t of texts) { const c = clubFromScreen(t); if (c) { n[c] = (n[c] || 0) + 1; txt[c] ||= t; } }
  const all = Object.values(n).reduce((a, b) => a + b, 0), best = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  if (!best) return { club: '', sure: false, text: texts.find(Boolean) || '' };
  // likely: every read that named a club named this one (often only one frame's club text is legible on a phone)
  return { club: best[0], sure: best[1] >= 2 && best[1] * 2 > all, likely: best[1] === all, text: txt[best[0]], votes: best[1], of: all };
}
// RangeX's club names -> the app's ("Wedge 56 (S)" -> 56°, "Iron 7" -> 7i, "Driver"). '' when unreadable.
export function clubFromScreen(t) {
  // OCR slips on this tiny text: a dropped first letter ("ron 7"), M for H ("Mybrid"), 0 for o ("W00d")
  const s = String(t || '').toLowerCase().replace(/[()\[\]|]/g, ' ').replace(/(?<=[a-z])0|0(?=[a-z])/g, 'o');
  let m;
  if (/dri?ver|\bdr\b/.test(s)) return 'Driver';
  if ((m = s.match(/w?edge\s*(\d{2})/) || s.match(/(\d{2})\s*(?:°|deg)?\s*w?edge/))) return +m[1] >= 44 && +m[1] <= 64 ? m[1] + '°' : '';
  if (/\bpw\b|pitching/.test(s)) return 'PW';
  if (/\bsw\b|sand/.test(s)) return 'SW';
  if ((m = s.match(/i?r[oa]n\s*(\d)\b/) || s.match(/\b(\d)\s*-?\s*i?r[oa]n/) || s.match(/\b(\d)\s*i\b/))) return m[1] + 'i';
  if ((m = s.match(/w[oa]{1,2}d\s*(\d)\b/) || s.match(/\b(\d)\s*-?\s*w[oa]{1,2}d/) || s.match(/\b(\d)\s*w\b/))) return m[1] + 'W';
  if ((m = s.match(/(?:[hm]?ybr?id|utility)\s*(\d)\b/) || s.match(/\b(\d)\s*-?\s*(?:[hm]ybr?id|utility|h)\b/))) return m[1] + 'H';
  return '';
}

// The two replays above the shot panel, in grid units (columns, rows of the label grid): RangeX's front camera
// (face on) and back camera (down the line).
export const PANES = { front: { c: [-1.22, 1.3], r: [-5.02, -1.32], view: 'fo' }, back: { c: [1.8, 4.25], r: [-4.85, -1.42], view: 'dtl' } };
// t -> [x, y, w, h] of a replay in the video, following the screen as the phone moves; the size stays fixed.
export function paneCrop(track, pane, vw, vh) {
  const P = PANES[pane];
  const rect = ([, gx, gy]) => {
    const at = (c, r) => [gx[0] * c + gx[1] * r + gx[2], gy[0] * c + gy[1] * r + gy[2]];
    const pts = [at(P.c[0], P.r[0]), at(P.c[1], P.r[0]), at(P.c[0], P.r[1]), at(P.c[1], P.r[1])];
    const x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    return [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0];
  };
  const rs = track.map(k => [k[0], ...rect(k)]);
  const med = i => rs.map(r => r[i]).sort((a, b) => a - b)[rs.length >> 1];
  const w = Math.round(med(3)), h = Math.round(med(4));
  const fn = t => {
    let a = rs[0], b = rs[rs.length - 1];
    for (let i = 0; i < rs.length - 1; i++) if (rs[i][0] <= t && rs[i + 1][0] >= t) { a = rs[i]; b = rs[i + 1]; break; }
    const q = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    const cx = a[1] + (b[1] - a[1]) * q, cy = a[2] + (b[2] - a[2]) * q;
    return [Math.round(Math.max(0, Math.min(vw - w, cx - w / 2))), Math.round(Math.max(0, Math.min(vh - h, cy - h / 2))), w, h];
  };
  fn.keys = rs.map(r => [r[0], ...fn(r[0])]); // stored with the clip, so the replay can cut the same window
  return fn;
}
// A stored window list -> the same t -> [x, y, w, h] function.
export function cropFromKeys(keys) {
  return t => {
    let a = keys[0], b = keys[keys.length - 1];
    for (let i = 0; i < keys.length - 1; i++) if (keys[i][0] <= t && keys[i + 1][0] >= t) { a = keys[i]; b = keys[i + 1]; break; }
    const q = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    return [Math.round(a[1] + (b[1] - a[1]) * q), Math.round(a[2] + (b[2] - a[2]) * q), a[3], a[4]];
  };
}

// Open a picture as something drawable. createImageBitmap first; else an <img> (Safari opens iPhone HEIC photos that
// way where createImageBitmap may not). Throws a plain message when the browser can't open the format.
export async function openPicture(file) {
  try { return await createImageBitmap(file); } catch {}
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.decoding = 'async'; img.src = url;
    await img.decode();
    if (!img.naturalWidth) throw new Error('empty');
    return img;
  } catch {
    throw new Error(/\.hei[cf]$/i.test(file.name || '') || /hei[cf]/i.test(file.type || '') ? 'this browser can\'t open HEIC photos (Safari on the iPhone can)' : 'this picture couldn\'t be opened');
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
// Share of blue panel and orange label pixels in a small copy: the same cheap check as for videos.
export function screenColours(canvas) {
  const k = 384 / Math.max(canvas.width, canvas.height), c = OffscreenCanvasOr(canvas.width * k, canvas.height * k), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data; let blue = 0, orange = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    if (b > 90 && b > r + 30 && b > gg + 10) blue++;
    else if (r > gg && r > 90 && r - b > 60 && gg - b > 25) orange++;
  }
  freeCanvas(c);
  const n = d.length / 4;
  return { blue: +(blue / n).toFixed(3), orange: +(orange / n).toFixed(4), yes: blue / n > 0.08 && orange / n > 0.003 };
}
// A photo or screenshot of the screen: the numbers and the club, in the same shape readVideo returns (one frame, so
// the club is at best "likely"). { none, colours } when it isn't the RangeX shot screen.
// A picture as a canvas, longest side at most 1920 px.
export async function pictureCanvas(file) {
  const bmp = await openPicture(file);
  const bw = bmp.width || bmp.naturalWidth, bh = bmp.height || bmp.naturalHeight;
  const s = Math.min(1, 1920 / Math.max(bw, bh));
  const canvas = OffscreenCanvasOr(bw * s, bh * s);
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas;
}
export async function readImage(file, { hint, shape, canvas } = {}) {
  canvas ||= await pictureCanvas(file);
  const colours = screenColours(canvas), size = [canvas.width, canvas.height];
  // the label pattern decides (a dark or distant screen has too little blue for the colour check); the text reader is
  // only worth its time when the colours look right
  let r = readFrame.old ? null : await readExact(canvas), err = null;
  if (r) { colours.yes = true; readGrid.last = { size, panel: r.found }; }
  else if (!colours.yes) { freeCanvas(canvas); return { none: true, colours, size }; }
  else {
    readGrid.shape = shape || null; readGrid.hint = hint || null;
    try { r = await readFrame(canvas); } catch (e) { err = String(e && e.message || e); }
  }
  const tries = [{ t: 0, a: readGrid.last, ok: !!r, ...(err ? { error: err } : {}) }];
  if (!r) { freeCanvas(canvas); return { none: true, colours, tries, size }; }
  const ci = {};
  const clubText = await readClubText(canvas, r.grid, { info: ci }).catch(() => '');
  const cv = voteClub([clubText]);
  const region = panelBox(canvas, r.grid, 0.5);
  const panel = [region[0] / canvas.width, region[1] / canvas.height, region[2] / canvas.width, region[3] / canvas.height].map(x => +x.toFixed(4));
  const out = { colours, tries, panel, values: r.cand ? settleReadings([r.cand]) : vote([r.readings]), exact: !!r.cand, frames: 1, pic: panelPicture(canvas, r.grid), club: cv.club, clubSure: false, clubLikely: !!cv.likely, clubText: cv.text, clubTexts: [clubText], clubPic: { strip: ci.pic, area: ci.area, miss: ci.miss } };
  freeCanvas(canvas);
  return out;
}
