// Your swing in 3D, from MediaPipe's world landmarks (33 joints, metres, centred on the hips, camera-aligned).
// The raw points jitter, their depth is a guess, limbs change length from frame to frame and the hips are always
// at the origin, so drawn as-is the figure looks wrong when turned. This cleans them for display:
//   1. one body frame for the whole swing, taken at address: x toward the target, y up, z toward the ball
//      (left-handers are mirrored so the figure always swings right-handed);
//   2. smoothing over time, scaled to the frame rate so impact isn't blurred more at 240 fps than at 30;
//   3. every bone held at its median length, rebuilt outward from the pelvis;
//   4. the feet planted: the body is moved so the lead ankle stays where it was at address (this restores the hip
//      shift that hip-centred landmarks lose), and the lower foot touches the floor.
// It also estimates the club (the pose model doesn't see it): along the lead forearm at address, pointed at the
// ground in front, hinging back against the hands' motion through the swing. Display only: the measurements in
// analysis.js do not use any of this.
// Output per frame: the joint names used by the 3D mannequin in anim.js (metres, feet on y = 0).

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
// rotate v about unit axis k by angle a (right-hand rule)
const rotA = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = dot(k, v), x = cross(k, v); return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)]; };

// bones rebuilt from the pelvis outward: [parent, child]. Pelvis = 33 (between the hips), shoulder centre = 34.
const TREE = [[33, 23], [33, 24], [33, 34], [34, 11], [34, 12], [11, 13], [13, 15], [15, 19], [12, 14], [14, 16], [16, 20],
  [34, 0], [0, 7], [0, 8], [23, 25], [25, 27], [27, 29], [27, 31], [24, 26], [26, 28], [28, 30], [28, 32]];
const SWAP = [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32], [1, 4], [2, 5], [3, 6], [7, 8], [9, 10]];

export function swingWorld(world, sw, fps, handed = 'right') {
  const i0 = sw.start, i1 = sw.end, n = i1 - i0 + 1;
  const get = i => world[Math.min(i1, Math.max(i0, i))];
  // nearest frame with data for each slot (gaps hold the last good frame)
  const raw = [];
  for (let i = i0, last = null; i <= i1; i++) { const w = world[i] || last; raw.push(w); if (world[i]) last = world[i]; }
  const first = raw.find(Boolean); if (!first) return null;
  for (let k = 0; k < n && !raw[k]; k++) raw[k] = first;
  // MediaPipe world: x right, y down, z away from the camera. Flip y and z: y up, still a right-handed frame.
  const P = (w, j) => [w[j * 3], -w[j * 3 + 1], -w[j * 3 + 2]];
  // ---- body frame at address: x from the trail side to the lead side (hips and shoulders together), y up,
  // z toward the ball. For a left-hander the ball is on the other side of that axis; using it as +z mirrors the
  // body, and swapping left/right labels then makes the lead side the figure's left, as for a right-hander.
  const A = get(sw.address) || first;
  const lefty = handed === 'left';
  const side = (w, l) => mid(P(w, l ? 23 : 24), P(w, l ? 11 : 12));
  let lat = lefty ? sub(side(A, false), side(A, true)) : sub(side(A, true), side(A, false));
  lat = norm([lat[0], 0, lat[2]]);
  let fwd = cross(lat, [0, 1, 0]);
  if (lefty) fwd = mul(fwd, -1);
  const toBody = p => [dot(p, lat), p[1], dot(p, fwd)];
  // guard: at address the hands hang in front of the hips; if the depth sign came out reversed, turn round
  if (toBody(sub(mid(P(A, 15), P(A, 16)), mid(P(A, 23), P(A, 24))))[2] < 0) { lat = mul(lat, -1); fwd = mul(fwd, -1); }
  const frames = raw.map(w => {
    const out = new Array(33);
    for (let j = 0; j < 33; j++) out[j] = toBody(P(w, j));
    if (lefty) for (const [a, b] of SWAP) { const t = out[a]; out[a] = out[b]; out[b] = t; }
    return out;
  });
  // ---- smoothing (gaussian over time, sigma ~ 25 ms)
  const sig = Math.max(0.6, 0.025 * fps), R = Math.ceil(sig * 2.5), wts = [];
  for (let k = -R; k <= R; k++) wts.push(Math.exp(-(k * k) / (2 * sig * sig)));
  const sm = frames.map((_, t) => {
    const o = new Array(33);
    for (let j = 0; j < 33; j++) {
      let x = 0, y = 0, z = 0, s = 0;
      for (let k = -R; k <= R; k++) { const f = frames[Math.min(n - 1, Math.max(0, t + k))][j], w = wts[k + R]; x += f[0] * w; y += f[1] * w; z += f[2] * w; s += w; }
      o[j] = [x / s, y / s, z / s];
    }
    o[33] = mid(o[23], o[24]); o[34] = mid(o[11], o[12]);
    return o;
  });
  // ---- bone lengths: median over the swing
  const L = TREE.map(([a, b]) => median(sm.map(f => len(sub(f[b], f[a])))));
  // heel and toe points that aren't near their ankle (not tracked) are replaced by a standard foot
  const FOOT = { 29: [0, -0.05, -0.06], 31: [0.04, -0.06, 0.2], 30: [0, -0.05, -0.06], 32: [-0.03, -0.06, 0.2] };
  const badFoot = TREE.some(([a, b], k) => FOOT[b] && !(L[k] < 0.35));
  const rebuilt = sm.map(f => {
    const o = f.slice();
    TREE.forEach(([a, b], k) => {
      if (badFoot && FOOT[b]) { o[b] = add(o[a], FOOT[b]); return; }
      const d = sub(f[b], f[a]); o[b] = add(o[a], mul(norm(d), L[k]));
    });
    return o;
  });
  // ---- plant the feet: hold the lead ankle at its address spot (horizontally), lower foot on the floor
  const ka = sw.address - i0;
  const leadAnk0 = rebuilt[Math.max(0, Math.min(n - 1, ka))][27];
  const out = rebuilt.map((f, t) => {
    const a = f[27], d = [leadAnk0[0] - a[0], 0, leadAnk0[2] - a[2]];
    const floor = Math.min(f[29][1], f[30][1], f[31][1], f[32][1]);
    d[1] = -floor;
    return f.map(p => add(p, d));
  });
  return { frames: out, i0, lengths: L };
}

// Joints for the mannequin, plus an estimated club, for frame i of the swing.
export function mannequinFrame(S, sw, i, fps) {
  const k = Math.max(0, Math.min(S.frames.length - 1, i - S.i0)), f = S.frames[k];
  const B = {};
  B.hipL = f[23]; B.hipR = f[24]; B.pel = mid(f[23], f[24]);
  B.shL = f[11]; B.shR = f[12]; B.shC = mid(f[11], f[12]);
  B.elL = f[13]; B.elR = f[14];
  B.kneeL = f[25]; B.kneeR = f[26]; B.ankL = f[27]; B.ankR = f[28]; B.toeL = f[31]; B.toeR = f[32];
  // noisy depth can bend a knee backward: put it back on the toe side of the hip-ankle line
  B.kneeL = kneeFront(B.hipL, B.kneeL, B.ankL, B.toeL); B.kneeR = kneeFront(B.hipR, B.kneeR, B.ankR, B.toeR);
  // the head stays on the neck: within 40 degrees of the spine, at a natural distance from the shoulders
  const ears = mid(f[7], f[8]), sp = norm(sub(B.shC, B.pel));
  let hu = sub(lerp(ears, f[0], 0.3), B.shC); const hl = Math.min(0.3, Math.max(0.2, Math.hypot(...hu)));
  hu = norm(hu); const c = dot(hu, sp);
  if (!(c >= Math.cos(0.7))) { const perp = norm(sub(hu, mul(sp, c))); hu = isFinite(perp[0]) ? add(mul(sp, Math.cos(0.7)), mul(perp, Math.sin(0.7))) : sp; }
  B.head = add(B.shC, mul(hu, hl));
  B.neck = lerp(B.shC, B.head, 0.35);
  const grip = f2 => lerp(mid(f2[15], f2[16]), mid(f2[19], f2[20]), 0.4);
  B.hand = grip(f);
  B.club = clubDir(S, sw, i, fps, grip);
  B.trailHand = add(B.hand, mul(B.club, 0.07));
  B.clubHead = add(B.hand, mul(B.club, 0.94));
  B.spineDir = norm(sub(B.shC, B.pel)); B.latC = norm(sub(B.shL, B.shR)); B.fwdC = norm(cross(B.latC, B.spineDir));
  return B;
}

function kneeFront(hip, knee, ank, toe) {
  const ax = norm(sub(ank, hip)), fwd = [toe[0] - ank[0], 0, toe[2] - ank[2]];
  let n = sub(fwd, mul(ax, dot(fwd, ax))); const l = Math.hypot(...n); if (!(l > 1e-6)) return knee; n = mul(n, 1 / l);
  const off = dot(sub(knee, hip), n);
  return off < 0 ? sub(knee, mul(n, 2 * off)) : knee;
}

// Club direction estimate (unit vector from the hands toward the clubhead).
function clubDir(S, sw, i, fps, grip) {
  const fr = j => S.frames[Math.max(0, Math.min(S.frames.length - 1, j - S.i0))];
  const f = fr(i), h = grip(f), d0 = norm(sub(h, f[13])); // along the lead forearm
  // at address the club runs from the hands to the ground in front: find the turn from the forearm line to that
  const A = fr(sw.address), hA = grip(A), dA = norm(sub(hA, A[13]));
  const reach = Math.max(0.3, Math.min(0.93, hA[1] - 0.02));
  const horiz = [0, 0, 1], fl = Math.sqrt(Math.max(0, 0.94 * 0.94 - reach * reach)) / 0.94;
  const target = norm(add(mul(horiz, fl), [0, -reach / 0.94, 0]));
  // carry that turn in the forearm's own frame (forearm, across, up-ish), so it follows the arm through the swing
  const frame = d => { const e1 = norm(cross(d, [0, 1, 0])), e2 = cross(e1, d); return [d, e1, e2]; };
  const [a0, a1, a2] = frame(dA), coef = [dot(target, a0), dot(target, a1), dot(target, a2)];
  // wrist hinge through the swing (0 at address and impact), toward where the hands came from
  const hinge = j => {
    if (j <= sw.address) return 0;
    if (j <= sw.top) { const q = (j - sw.address) / Math.max(1, sw.top - sw.address); return 1.45 * Math.min(1, q * 1.4); }
    if (j <= sw.impact) { const q = (j - sw.top) / Math.max(1, sw.impact - sw.top); return 1.45 * (1 - Math.pow(q, 2.2)); }
    const q = (j - sw.impact) / Math.max(1, sw.finish - sw.impact); return 1.1 * Math.min(1, Math.max(0, (q - 0.35) / 0.65));
  };
  const hq = Math.min(1, hinge(i) / 1.45);
  const [b0, b1, b2] = frame(d0), off = norm(add(add(mul(b0, coef[0]), mul(b1, coef[1])), mul(b2, coef[2])));
  let c = norm(lerp(off, d0, hq));
  const dt = Math.max(1, Math.round(fps * 0.02));
  const v = sub(grip(fr(i + dt)), grip(fr(i - dt)));
  if (len(v) > 0.01 && hinge(i) > 0) {
    const back = norm(mul(v, -1)), perp = sub(back, mul(c, dot(back, c)));
    if (len(perp) > 1e-3) { const p = norm(perp), h = hinge(i); c = norm(add(mul(c, Math.cos(h)), mul(p, Math.sin(h)))); }
  }
  return norm(c);
}
