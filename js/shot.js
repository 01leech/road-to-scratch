// Real shot or practice swing?
// Two independent signals, each honest about when it can't tell:
//  1. Sound: a ball strike is a sharp click (a few ms) that stands far above the noise around it. A practice
//     swing makes at most a swish, which rises slowly. We look for a click within ±0.12 s of the measured impact.
//  2. The ball: a small, bright, round spot on the ground near the clubhead at address that is gone a quarter
//     of a second after impact. A practice swing leaves it (or there was no ball to begin with).
//  3. The routine (only when 1 and 2 can't tell): a practice swing is slower than the real swing next to it
//     (rehearsal before or after the shot), or taken away from where the next swing is hit, then the golfer
//     steps in. Only swings in the same video within 40 s of each other are compared.
// If none can tell (one swing, muted, no visible ball), the swing counts as a shot.
// The pure parts (transients, ballBlobs, classify) have no DOM and are tested in test/synthetic.mjs.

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
// lum: Uint8 luminance, sat: Uint8 (max-min of RGB), w x h. r: expected ball radius in pixels.
// Returns bright, compact, roughly round blobs of about ball size: [{ x, y, r, area }].
export function ballBlobs(lum, sat, w, h, r) {
  let hist = new Uint32Array(256);
  for (let i = 0; i < lum.length; i++) hist[lum[i]]++;
  let acc = 0, p97 = 255;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= lum.length * 0.03) { p97 = v; break; } }
  const thr = Math.max(150, p97 - 10);
  const seen = new Uint8Array(w * h), out = [];
  const aMin = Math.max(3, Math.PI * r * r * 0.25), aMax = Math.PI * r * r * 4;
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || lum[s] < thr || sat[s] > 60) continue;
    const st = [s]; seen[s] = 1; let area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (st.length) {
      const q = st.pop(), qx = q % w, qy = (q - qx) / w;
      area++; sx += qx; sy += qy; if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
      if (area > aMax * 3) break;
      for (const nb of [q - 1, q + 1, q - w, q + w]) {
        if (nb < 0 || nb >= w * h || seen[nb]) continue;
        if ((nb === q - 1 && qx === 0) || (nb === q + 1 && qx === w - 1)) continue;
        if (lum[nb] >= thr && sat[nb] <= 60) { seen[nb] = 1; st.push(nb); }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (area < aMin || area > aMax) continue;
    if (Math.max(bw, bh) / Math.min(bw, bh) > 2.2) continue; // long and thin: a line, a shoe stripe, a shaft
    if (area / (bw * bh) < 0.45) continue;
    out.push({ x: sx / area, y: sy / area, r: Math.sqrt(area / Math.PI), area });
  }
  return out;
}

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

// Was there a ball at address, and was it gone after impact? Returns
// { found: bool, gone: bool|null, x, y } in video pixels (x, y = where the ball was).
export async function ballCheck(v, frames, sw, fps, seek) {
  const A = nearestFrame(frames, sw.address), I = nearestFrame(frames, sw.impact);
  if (!A || !I) return { found: false, gone: null };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sh = mid(P(A, LM.LS), P(A, LM.RS)), hp = mid(P(A, LM.LH), P(A, LM.RH)), hd = mid(P(A, LM.LW), P(A, LM.RW));
  const L = Math.hypot(sh[0] - hp[0], sh[1] - hp[1]);
  if (!(L > 20)) return { found: false, gone: null };
  const ground = Math.max(P(A, LM.LA)[1], P(A, LM.RA)[1]);
  const W = v.videoWidth, H = v.videoHeight;
  const x0 = Math.max(0, hd[0] - 1.2 * L), x1 = Math.min(W, hd[0] + 1.2 * L);
  const y0 = Math.max(0, Math.min(hd[1] + 0.3 * L, ground - 0.5 * L)), y1 = Math.min(H, ground + 0.35 * L);
  const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  if (box.w < 10 || box.h < 10) return { found: false, gone: null };
  const ballR = 0.043 * L, scale = Math.min(1, 4 / ballR) || 1, r = ballR * scale;
  const tA = (sw.address + 0.5) / fps, tB = Math.min(v.duration - 0.01, (sw.t.impact + 0.5) / fps + 0.3);
  const a = await groundPatch(v, tA, box, scale, seek);
  const blobs = ballBlobs(a.lum, a.sat, a.w, a.h, r);
  if (!blobs.length) return { found: false, gone: null };
  // the ball is the blob nearest the hands' vertical line (the clubhead sits under the hands at address)
  const hx = (hd[0] - box.x) * scale;
  blobs.sort((p, q) => Math.abs(p.x - hx) - Math.abs(q.x - hx));
  const ball = blobs[0];
  const b = await groundPatch(v, tB, box, scale, seek);
  const after = ballBlobs(b.lum, b.sat, b.w, b.h, r);
  const still = after.some(q => Math.hypot(q.x - ball.x, q.y - ball.y) < Math.max(2.5, ball.r * 1.5));
  return { found: true, gone: !still, x: box.x + ball.x / scale, y: box.y + ball.y / scale, r: ball.r / scale };
}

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
// swings: [{ t: { impact } (frames) }], fps; hits: transients() output or null; balls: ballCheck results (per swing) or [].
// Returns per swing { hit: true|false|null, by: 'sound'|'ball'|'sound+ball'|null }.
export function classify(swings, fps, hits, balls = []) {
  const near = Math.max(0.12, 5 / (fps || 30)); // impact from pose can be a frame or two off at low frame rates
  const imp = swings.map(sw => (sw.t.impact + 0.5) / fps);
  let sound = swings.map(() => null);
  if (hits && hits.length) {
    const best = imp.map(t => hits.filter(h => Math.abs(h.t - t) <= near).sort((p, q) => q.level - p.level)[0] || null);
    const strongest = Math.max(...hits.map(h => h.level));
    const matched = best.map(h => !!h && h.level >= strongest * 0.2 && h.ratio >= 8);
    // only trust "no click" when the clip clearly records clicks at other impacts
    if (matched.some(Boolean)) sound = matched.map(m => m ? true : false);
  }
  return swings.map((sw, i) => {
    const s = sound[i], b = balls[i] && balls[i].found ? balls[i].gone : null;
    if (s === true || b === true) return { hit: true, by: s === true && b === true ? 'sound+ball' : s === true ? 'sound' : 'ball' };
    if (s === false || b === false) return { hit: false, by: s === false && b === false ? 'sound+ball' : s === false ? 'sound' : 'ball' };
    return { hit: null, by: null };
  });
}

// Third signal, for swings classify() could not decide. info per swing: { t (impact, s), speed (peak hand
// speed), feet: [x, y] (ankle midpoint at address, px), L (torso length at address, px) }. cls: classify() output.
// Returns a new list; decided swings are kept as they are.
export function routine(cls, info) {
  const SLOW = 0.85, STEP = 0.6, GAP = 40;
  return cls.map((c, i) => {
    if (c.hit !== null) return c;
    const me = info[i];
    if (!me || !(me.speed > 0)) return c;
    for (let j = 0; j < info.length; j++) {
      const o = info[j];
      if (j === i || !o || !(o.speed > 0) || Math.abs(o.t - me.t) > GAP || cls[j].hit === false) continue;
      if (me.speed <= o.speed * SLOW) return { hit: false, by: 'slower' };
      const L = Math.max(me.L || 0, o.L || 0);
      if (j > i && L > 0 && me.feet && o.feet && Math.hypot(me.feet[0] - o.feet[0], me.feet[1] - o.feet[1]) >= STEP * L && me.speed <= o.speed)
        return { hit: false, by: 'stepped' };
    }
    return c;
  });
}

// A swing counts toward averages unless it was found to be a practice swing (or the user said so).
export const isPractice = sw => sw.practice === true || (sw.practice !== false && sw.shot && sw.shot.hit === false);
