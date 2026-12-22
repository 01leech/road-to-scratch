// Real shot or practice swing?
// Several signals, each honest about when it can't tell, added up in judge():
//  1. Sound: a ball strike is a sharp click (a few ms) that stands far above the noise around it. A practice
//     swing makes a swish, which rises slowly, or a duller, quieter thud on the turf.
//  2. The ball: every small, white, round spot on the ground is followed through the swing (camera drift and the golfer's
//     shadow allowed for). A struck ball leaves its spot at the very frame of impact; a practice swing moves nothing.
//  3. The ball that is struck later in the video was already lying there during this swing.
//  4. The routine: a practice swing is slower than the swing next to it, made a step away, and comes before the shot.
// If none can tell, the swing counts as a shot.
// The pure parts (transients, spotMap, drift, followSpots, judge) have no DOM and are tested in test/shot.mjs.

// ---------- Sound ----------
// x: mono samples, rate: Hz. Returns [{ t, level, ratio }] for sharp onsets.
export function transients(x, rate) {
  const win = Math.max(1, Math.round(rate * 0.002)); // 2 ms
  const n = Math.floor(x.length / win);
  if (n < 50) return [];
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) { // energy of the first difference (a crude high-pass) per 2 ms window
    let e = 0; const a = i * win;
    for (let k = 1; k < win; k++) { const d = x[a + k] - x[a + k - 1]; e += d * d; }
    env[i] = Math.sqrt(e / win);
  }
  // background: mean of the 200 ms before each window, skipping the 10 ms right before it
  const B = Math.round(0.2 / 0.002), G = 5;
  const cum = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + env[i];
  let max = 0; for (const v of env) if (v > max) max = v;
  if (max < 1e-5) return []; // silent track
  const out = [];
  for (let i = B + G; i < n - 1; i++) {
    if (env[i] < env[i - 1] || env[i] < env[i + 1]) continue; // local peak
    const bg = (cum[i - G] - cum[i - G - B]) / B;
    const ratio = env[i] / (bg + max * 1e-3);
    if (ratio < 6 || env[i] < max * 0.05) continue;
    // the rise must be fast: the peak is reached within 6 ms of leaving the background
    const rise = env[i - 3] < env[i] * 0.5 || env[i - 2] < env[i] * 0.35;
    if (!rise) continue;
    const t = (i + 0.5) * win / rate;
    if (out.length && t - out[out.length - 1].t < 0.08) { if (env[i] > out[out.length - 1].level) out[out.length - 1] = { t, level: env[i], ratio }; continue; }
    out.push({ t, level: env[i], ratio });
  }
  return out;
}

// Decode the audio track of a video file. Returns { x, rate } or null (no audio, too big, or not decodable).
export async function audioOf(file) {
  try {
    if (!file || file.size > 400e6) return null;
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AC) return null;
    const buf = await file.arrayBuffer();
    const ctx = new AC(1, 1, 44100);
    const ab = await new Promise((res, rej) => { const p = ctx.decodeAudioData(buf, res, rej); if (p && p.then) p.then(res, rej); });
    if (!ab || !ab.length) return null;
    const x = new Float32Array(ab.length);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += d[i] / ab.numberOfChannels; }
    return { x, rate: ab.sampleRate };
  } catch { return null; }
}

// ---------- The ball ----------
const LM = { LS: 11, RS: 12, LW: 15, RW: 16, LH: 23, RH: 24, LA: 27, RA: 28 };
const P = (f, k) => [f.p[k * 3], f.p[k * 3 + 1]];
function nearestFrame(frames, i) { for (let d = 0; d < 8; d++) { if (frames[i - d]) return frames[i - d]; if (frames[i + d]) return frames[i + d]; } return null; }

// Grab the ground area near the clubhead at a given video time, scaled so a ball is ~4 px in radius.
async function groundPatch(v, t, box, scale, seek) {
  await seek(v, t);
  const w = Math.max(8, Math.round(box.w * scale)), h = Math.max(8, Math.round(box.h * scale));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(v, box.x, box.y, box.w, box.h, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h), sat = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
    lum[i] = (r * 77 + gg * 150 + b * 29) >> 8; sat[i] = Math.max(r, gg, b) - Math.min(r, gg, b);
  }
  return { lum, sat, w, h };
}

// How much brighter a ball-sized disc is than the ring around it, at every pixel (0 near the edges). A ball is white all
// the way round: the darkest-to-disc difference over 8 directions must hold too, so lines, shoes and divot smears score low.
export function spotMap(p, r) {
  const { lum, sat, w, h } = p, out = new Float32Array(w * h), R = Math.ceil(r * 2.2), disc = [], ring = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (Math.hypot(x, y) <= r * 0.8) disc.push(y * w + x);
  for (let k = 0; k < 8; k++) ring.push([1.75, 2.15].map(q => Math.round(Math.sin(k * Math.PI / 4) * r * q) * w + Math.round(Math.cos(k * Math.PI / 4) * r * q)));
  const v = new Float32Array(w * h); for (let i = 0; i < v.length; i++) v[i] = lum[i] - Math.max(0, sat[i] - 40) * 0.8; // coloured things are not a ball
  for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
    const i = y * w + x; if (v[i] < 45) continue;
    let d = 0; for (const o of disc) d += v[i + o]; d /= disc.length;
    let lo = Infinity, sum = 0;
    for (const [a, b] of ring) { const e = d - (v[i + a] + v[i + b]) / 2; if (e < lo) lo = e; sum += e; }
    // relative to the ground's own brightness: the golfer's shadow falling over a spot must not make it fade
    const ringLum = Math.max(12, d - sum / 8);
    out[i] = Math.max(0, Math.min(sum / 8, lo * 2.5)) * 90 / (ringLum + 30);
  }
  return out;
}
// The camera's drift between two patches of the same ground, in pixels (a phone in the hand or on a soft bag).
export function drift(a, b, M = 16) {
  const { w, h } = a, G = p => { const g = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; g[i] = Math.min(60, Math.abs(p.lum[i + 1] - p.lum[i - 1]) + Math.abs(p.lum[i + w] - p.lum[i - w])); } return g; };
  const soft = g => { const o = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = (g[i] * 2 + g[i - 1] + g[i + 1] + g[i - w] + g[i + w]) / 6; } return o; }; // blurred, so a coarse step still sees the match
  const A = G(a), B = G(b), sA = soft(A), sB = soft(B), Mx = Math.min(M, (w >> 2)), My = Math.min(M, (h >> 2));
  const cost = (p, q, dx, dy, st) => {
    let s = 0, n = 0; const x0 = Math.max(1, 1 - dx), x1 = Math.min(w - 1, w - 1 - dx), y0 = Math.max(1, 1 - dy), y1 = Math.min(h - 1, h - 1 - dy);
    for (let y = y0; y < y1; y += st) for (let x = x0; x < x1; x += st) { s += Math.min(25, Math.abs(p[y * w + x] - q[(y + dy) * w + x + dx])); n++; }
    return s / (n || 1) + Math.hypot(dx, dy) * 0.02;
  };
  const c = []; for (let dy = -My; dy <= My; dy += 2) for (let dx = -Mx; dx <= Mx; dx += 2) c.push([cost(sA, sB, dx, dy, 3), dx, dy]);
  c.sort((p, q) => p[0] - q[0]);
  let best = Infinity, at = [0, 0];
  for (const [, cx, cy] of c.slice(0, 4)) for (let dy = cy - 1; dy <= cy + 1; dy++) for (let dx = cx - 1; dx <= cx + 1; dx++) { const s = cost(A, B, dx, dy, 2); if (s < best) { best = s; at = [dx, dy]; } }
  return at;
}
// Follows every ball-like spot on the ground. before, after: patches ({ lum, sat, w, h }) from the backswing and from after
// impact, in time order; r: ball radius; ok(x, y): false where a spot can't be the ball (the shoes and legs). Returns
// { gone: [spot], stay: [spot] }, brightest first, spot = { x, y, c (contrast), left (how much of it is left after) }.
// Spots the golfer's shadow falls on are not called gone: the ground around them must keep its brightness.
export function followSpots(before, after, r, ok = () => true) {
  if (before.length < 2 || !after.length) return { gone: [], stay: [] };
  const ref = before[0], { w, h } = ref, mv = [...before, ...after].map((p, i) => i ? drift(ref, p) : [0, 0]);
  const maps = [...before, ...after].map(p => spotMap(p, r)), S = Math.max(2, Math.round(r * 0.6));
  const near = (k, x, y) => { let m = 0; for (let j = -S; j <= S; j++) for (let i = -S; i <= S; i++) { const u = x + mv[k][0] + i, t = y + mv[k][1] + j; if (u >= 0 && t >= 0 && u < w && t < h) m = Math.max(m, maps[k][t * w + u]); } return m; };
  // the patch must still hold this spot after the camera drift, or "gone" means nothing
  const E = Math.ceil(r * 2.2) + S, inside = (k, x, y) => { const u = x + mv[k][0], t = y + mv[k][1]; return u >= E && t >= E && u < w - E && t < h - E; };
  const light = (k, x, y) => { const p = [...before, ...after][k], R = Math.round(r * 2); let s = 0, n = 0; for (let q = 0; q < 12; q++) { const u = x + mv[k][0] + Math.round(Math.cos(q * Math.PI / 6) * R), t = y + mv[k][1] + Math.round(Math.sin(q * Math.PI / 6) * R); if (u >= 0 && t >= 0 && u < w && t < h) { s += p.lum[t * w + u]; n++; } } return n ? s / n : 0; };
  const spots = [];
  for (let k = 0; k < before.length; k++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, c = maps[k][i]; if (c < 18) continue;
    let top = true; for (let q = -2; q <= 2 && top; q++) for (let s = -2; s <= 2; s++) if (maps[k][i + q * w + s] > c) { top = false; break; }
    if (!top) continue;
    const X = x - mv[k][0], Y = y - mv[k][1];
    if (!ok(X, Y) || spots.some(s => Math.hypot(s.x - X, s.y - Y) < r * 1.5)) continue;
    const b = before.map((_, q) => near(q, X, Y)).sort((p, q) => q - p); // the club or its shadow may hide it in one of them
    const c0 = b[1]; if (c0 < 18) continue;
    const lit = before.map((_, q) => light(q, X, Y)).sort((p, q) => p - q)[before.length >> 1];
    const seen = after.map((_, q) => before.length + q).filter(q => inside(q, X, Y)).map(q => ({ v: near(q, X, Y) / c0, fair: Math.abs(light(q, X, Y) - lit) < 0.3 * lit }));
    if (!seen.length) continue;
    const fair = seen.filter(q => q.fair).slice(0, 2); // the first two: some ranges put a new ball up within a second
    spots.push({ x: X, y: Y, c: c0, left: fair.length > 1 ? Math.max(...fair.map(q => q.v)) : null, last: seen.at(-1).v });
  }
  spots.sort((p, q) => q.c - p.c); const max = spots[0]?.c || 0;
  // one strike moves one ball: when most of the ground changed at once, the camera moved too far to compare
  if (spots.length > 2 && spots.filter(s => s.left !== null && s.left < 0.35).length > spots.length * 0.5) return { gone: [], stay: [] };
  return { gone: spots.filter(s => s.left !== null && s.left < 0.35 && s.c >= Math.max(20, max * 0.25)), stay: spots.filter(s => s.last > 0.6 && s.c >= 20) };
}

// Was there a ball on the ground, and did it leave at impact? Returns, in video pixels:
//   gone: true   the ball at x, y left its spot at the moment of impact (off = the frame it left)
//   gone: false  ball-like spots are there and none left
//   gone: null   no ball-like spot seen, or something went missing but not clearly at impact (weak: true)
//   stay: [[x, y]] spots that are still there after the swing
export async function ballCheck(v, frames, sw, fps, seek) {
  const A = nearestFrame(frames, sw.address), I = nearestFrame(frames, sw.impact), none = { found: false, gone: null };
  if (!A || !I) return none;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sh = mid(P(A, LM.LS), P(A, LM.RS)), hp = mid(P(A, LM.LH), P(A, LM.RH)), hd = mid(P(I, LM.LW), P(I, LM.RW));
  const L = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]);
  if (!(L > 20)) return none;
  const ground = Math.max(P(A, LM.LA)[1], P(A, LM.RA)[1]), W = v.videoWidth, H = v.videoHeight;
  // a practice swing is often made a step inside the ball, so look well past the hands
  const x0 = Math.max(0, hd[0] - 1.6 * L), x1 = Math.min(W, hd[0] + 1.6 * L);
  const y0 = Math.max(0, Math.min(hd[1] + 0.3 * L, ground - 0.5 * L)), y1 = Math.min(H, ground + 0.45 * L);
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  if (box.w < 10 || box.h < 10) return none;
  const ballR = 0.043 * L, scale = Math.min(1, 4 / ballR), r = ballR * scale;
  const T = i => (i + 0.5) / fps, end = (v.duration || Infinity) - 0.02, imp = T(sw.t.impact), top = T(sw.top ?? (sw.address + sw.impact) / 2);
  const at = async t => groundPatch(v, t, box, scale, seek);
  const before = [], after = [];
  for (const t of [top, T(sw.address), (T(sw.address) + top) / 2]) before.push(await at(t));
  for (const t of [0.25, 0.45, 0.7, 1]) if (imp + t <= end) after.push(await at(imp + t));
  const legs = [A, nearestFrame(frames, sw.top ?? sw.address), I].flatMap(f => [[25, 27], [26, 28], [29, 31], [30, 32], [27, 31], [28, 32]].map(q => q.map(k => P(f, k)))).filter(q => q.every(z => Number.isFinite(z[0])));
  const high = Math.min(P(A, LM.LA)[1], P(A, LM.RA)[1]) - 0.2 * L; // grass seen between the legs is not the ball
  const ok = (x, y) => { const X = box.x + x / scale, Y = box.y + y / scale; return Y > high && !legs.some(([p, q]) => segDist(X, Y, p, q) < 0.2 * L); };
  const q = followSpots(before, after, r, ok), px = s => ({ x: box.x + s.x / scale, y: box.y + s.y / scale, r: r / scale }), stay = q.stay.map(px).map(s => [s.x, s.y]);
  // where the spots are at impact: the phone may have moved since the top
  const mv = q.gone.length ? drift(before[0], await at(Math.max(0, imp - 0.12))) : [0, 0];
  for (const s of q.gone.slice(0, 4)) { const off = await ballLeaves(v, sw, fps, px({ x: s.x + mv[0], y: s.y + mv[1] }), seek); if (off !== null) return { found: true, gone: true, off, L, stay, ...px(s) }; }
  if (q.gone.length) return { found: true, gone: null, weak: true, L, stay, ...px(q.gone[0]) };
  return q.stay.length ? { found: true, gone: false, L, stay, ...px(q.stay[0]) } : none;
}
function segDist(x, y, [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }

// The frame of contact, from the ball itself: the last frame where the ball is still in its place. The lowest point of
// the hands is only close to impact (the hands start rising a frame or two before or after contact).
// ball: ballCheck result with gone = true. Returns a fractional frame index or null.
export async function ballLeaves(v, sw, fps, ball, seek) {
  const R = Math.max(6, ball.r * 4), box = { x: ball.x - R, y: ball.y - R, w: 2 * R, h: 2 * R };
  const scale = Math.min(1, 4 / ball.r) || 1, n = Math.max(3, Math.ceil(0.1 * fps)), seen = [];
  for (let k = -n; k <= n; k++) {
    const i = sw.impact + k, t = (i + 0.5) / fps; if (t < 0 || t > v.duration) continue;
    const a = await groundPatch(v, t, box, scale, seek);
    seen.push([i, patchChange(a, seen.ref ||= a)]);
  }
  return leaveFrame(seen);
}
// How different the ball's own spot looks from the first patch (mean luminance difference inside the ball), 0..255.
function patchChange(a, b) {
  const cx = a.w / 2, cy = a.h / 2, r = Math.min(a.w, a.h) / 8 * 0.9; let s = 0, n = 0;
  for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) { s += b.lum[y * b.w + x] - a.lum[y * a.w + x]; n++; }
  return n ? s / n : 0;
}
// seen: [[frame, darkening of the ball's spot]]. The spot must end clearly darker; contact is halfway into the first
// frame of the change that lasts. null when there is no clear single change.
export function leaveFrame(seen) {
  if (seen.length < 6) return null;
  const tail = seen.slice(-3).map(q => q[1]).sort((x, y) => x - y)[1];
  if (tail < 25) return null;
  let k = seen.length - 1;
  while (k > 0 && seen[k - 1][1] > tail * 0.5) k--;
  if (k < 2) return null; // already different at the start: not the ball
  return seen[k][0] - 0.5;
}
// The strike's click within 0.12 s of the measured impact, as a frame index (sound reaches the phone about 0.01 s late).
export function clickFrame(sw, fps, hits) {
  const t = (sw.t.impact + 0.5) / fps, h = (hits || []).filter(q => Math.abs(q.t - t) <= 0.12 && q.ratio >= 8).sort((p, q) => q.level - p.level)[0];
  return h ? (h.t - 0.01) * fps - 0.5 : null;
}

// ---------- Decision ----------
// All signals are added up as points: above zero speaks for a real shot, below for a practice swing.
// swings: [{ t: { impact } (frames) }]; hits: transients() output or null; balls: ballCheck results or [];
// info per swing: { speed (peak hand speed), feet: [x, y] at address, L (torso length, px) } or [].
// Returns per swing { hit: true|false|null, by, pts, sure }: null = nothing to go by, and the swing counts.
export function judge(swings, fps, hits, balls = [], info = []) {
  const tol = Math.max(0.12, 5 / (fps || 30)), GAP = 40; // impact from the pose can be a frame or two off at low frame rates
  const T = swings.map(sw => (sw.t.impact + 0.5) / fps), n = swings.length;
  const click = T.map(t => (hits || []).filter(h => Math.abs(h.t - t) <= tol && h.ratio >= 8).sort((p, q) => q.level - p.level)[0] || null);
  const all = Math.max(0, ...(hits || []).map(h => h.level)), loud = Math.max(0, ...click.map(h => h ? h.level : 0));
  const heard = loud >= all * 0.2 && loud > 0; // only trust "no click" when the clip clearly records clicks at other impacts
  const struck = balls.map((b, i) => b?.gone === true ? i : -1).filter(i => i >= 0);
  const out = swings.map((sw, i) => {
    const why = [], add = (p, by) => { if (p) why.push([p, by]); }, b = balls[i];
    if (heard) add(!click[i] ? -3 : click[i].level >= loud * 0.35 ? 3.5 : click[i].level >= loud * 0.2 ? 0.5 : -2, 'sound');
    if (b?.gone === true) add(5, 'ball');
    else if (struck.some(j => j > i && b?.stay?.some(q => Math.hypot(q[0] - balls[j].x, q[1] - balls[j].y) < 0.25 * balls[j].L))) add(-6, 'waiting'); // the ball struck later lay there all along
    else if (b?.weak) add(1.5, 'ball');
    else if (struck.length) add(-3, 'ball'); // this video shows the ball leaving on another swing, but not here
    else if (b?.gone === false) add(-1, 'ball');
    return { why };
  });
  const sum = o => o.why.reduce((s, q) => s + q[0], 0), base = out.map(sum);
  for (let i = 0; i < n; i++) {
    const me = info[i] || {}; let slow = false, step = false;
    for (let j = 0; j < n; j++) {
      const o = info[j]; if (j === i || !o || Math.abs(T[j] - T[i]) > GAP || base[j] < -1.5) continue;
      if (me.speed > 0 && me.speed <= o.speed * 0.85) slow = true;
      const L = Math.max(me.L || 0, o.L || 0);
      if (j > i && L > 0 && me.feet && o.feet && Math.hypot(me.feet[0] - o.feet[0], me.feet[1] - o.feet[1]) >= 0.6 * L && me.speed <= o.speed) step = true;
    }
    if (slow) out[i].why.push([-2, 'slower']); if (step) out[i].why.push([-2, 'stepped']);
  }
  // Order: a rehearsal comes before its shot. Two or three swings close together with nothing else to tell them apart are
  // practice, then the shot. A longer run of swings is a range session, where every ball is hit.
  for (let a = 0; a < n;) {
    let z = a; while (z + 1 < n && T[z + 1] - T[z] <= 25) z++;
    if (z > a && z - a < 3) for (let i = a; i < z; i++) if (out.slice(i + 1, z + 1).some((o, k) => sum(o) > -1.5 && base[i + 1 + k] >= base[i] - 0.5)) out[i].why.push([-1.5, 'order']);
    a = z + 1;
  }
  const res = out.map(o => {
    const pts = +sum(o).toFixed(1), side = o.why.filter(q => q[0] * pts > 0).sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]));
    const hit = pts >= 1.5 ? true : pts <= -1.5 ? false : null, by = hit === null ? null : side.some(q => q[1] === 'sound') && side.some(q => q[1] === 'ball') ? 'sound+ball' : side[0]?.[1] || null;
    return { hit, by, pts, sure: Math.abs(pts) >= 3 };
  });
  // A video without any shot: keep the likeliest swing, unless there is clear proof it hit nothing.
  if (n && res.every(q => q.hit === false)) { const k = res.reduce((b, q, i) => q.pts >= res[b].pts ? i : b, 0); if (res[k].pts > -3) res[k] = { ...res[k], hit: null, by: null, sure: false }; }
  return res;
}

// Judges every swing of one video: sets sw.shot and returns the ball results. swings are checked against the video itself.
export async function judgeVideo(v, file, frames, fps, swings, seek) {
  const aud = await audioOf(file), hits = aud ? transients(aud.x, aud.rate) : null, balls = [];
  for (const sw of swings) balls.push(await ballCheck(v, frames, sw, fps, seek).catch(() => ({ found: false, gone: null })));
  const info = swings.map(sw => {
    const f = nearestFrame(frames, sw.address); if (!f) return {};
    const m = (a, b) => [(P(f, a)[0] + P(f, b)[0]) / 2, (P(f, a)[1] + P(f, b)[1]) / 2], s = m(LM.LS, LM.RS), h = m(LM.LH, LM.RH);
    return { speed: sw.quality?.speed, feet: m(LM.LA, LM.RA), L: Math.hypot(s[0] - h[0], s[1] - h[1]) };
  });
  const cls = judge(swings, fps, hits, balls, info), top = Math.max(0, ...(hits || []).map(h => h.level));
  swings.forEach((sw, i) => {
    const b = balls[i], t = (sw.t.impact + 0.5) / fps, h = (hits || []).slice().sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t))[0];
    sw.shot = { ...cls[i], ev: { t: +t.toFixed(2), speed: info[i].speed, click: h ? { dt: +(h.t - t).toFixed(3), ratio: Math.round(h.ratio), rel: +(h.level / top).toFixed(2) } : null, clicks: hits ? hits.length : null, ballGone: b.found ? b.gone : null, weak: b.weak }, sound: !!aud,
      ball: b.found ? { x: Math.round(b.x), y: Math.round(b.y), r: +b.r.toFixed(1) } : null };
  });
  return { hits, balls };
}

// A swing counts toward averages unless it was found to be a practice swing (or the user said so).
export const isPractice = sw => sw.practice === true || (sw.practice !== false && sw.shot && sw.shot.hit === false);
