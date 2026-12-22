// The example golfer in the coaching diagrams: a real human body mesh, dressed as a golfer, posed from the diagrams'
// joints (anim.js) and drawn with WebGL2 (soft shadow map, cloth folds, glove, club).
// Body: MakeHuman base mesh (makehumancommunity.org), CC0. Stored small in models/golfer.bin.
// Arms and timing: checked against recorded full swings, CMU Graphics Lab Motion Capture Database, subject 64. The data
// used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
// Pure up to "the renderer": track() can run in Node. It is a teaching figure, not the user's own body.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len = a => Math.hypot(...a),
  norm = a => mul(a, 1 / (len(a) || 1)),
  mix = (a, b, t) => add(mul(a, 1 - t), mul(b, t));
const orth = (v, n) => norm(sub(v, mul(n, dot(v, n))));
// matrices as 3 columns [x,y,z]
const frame = (y, x) => {
  y = norm(y);
  x = orth(x, y);
  return [x, y, cross(x, y)];
};
const mmul = (A, B) => B.map(c => app(A, c)),
  app = (A, v) => add(add(mul(A[0], v[0]), mul(A[1], v[1])), mul(A[2], v[2]));
const tr = A => [0, 1, 2].map(i => [A[0][i], A[1][i], A[2][i]]);
const m2q = A => {
  const m = (r, c) => A[c][r],
    t = m(0, 0) + m(1, 1) + m(2, 2);
  let q;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4];
  } else {
    const i = m(0, 0) > m(1, 1) && m(0, 0) > m(2, 2) ? 0 : m(1, 1) > m(2, 2) ? 1 : 2,
      j = (i + 1) % 3,
      k = (i + 2) % 3,
      s = Math.sqrt(1 + m(i, i) - m(j, j) - m(k, k)) * 2;
    q = [0, 0, 0, (m(k, j) - m(j, k)) / s];
    q[i] = s / 4;
    q[j] = (m(j, i) + m(i, j)) / s;
    q[k] = (m(k, i) + m(i, k)) / s;
  }
  return q;
};
const q2m = ([x, y, z, w]) => [
  [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
  [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
  [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
];
const slerp = (A, B, t) => {
  let a = m2q(A),
    b = m2q(B),
    d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) {
    b = b.map(v => -v);
    d = -d;
  }
  const o = Math.acos(Math.min(1, d)),
    s = Math.sin(o);
  let p = s < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / s,
    q = s < 1e-4 ? t : Math.sin(t * o) / s;
  const r = a.map((v, i) => v * p + b[i] * q),
    l = Math.hypot(...r);
  return q2m(r.map(v => v / l));
};
const ik = (a, t, l1, l2, p) => {
  const dv = sub(t, a),
    dir = norm(dv),
    d = Math.min(len(dv), l1 + l2 - 1e-4),
    x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  return add(add(a, mul(dir, x)), mul(orth(p, dir), h));
};
const I = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
// The club's frame: a = down the shaft, N = the way the face looks, T = the side the thumbs lie on (at address: up, toward the golfer).
export function clubFrame(club, roll) {
  const a = norm(club),
    T0 = orth(PN0, a),
    N0 = cross(T0, a),
    c = Math.cos(roll),
    s = Math.sin(roll);
  return { a, N: add(mul(N0, c), mul(T0, s)), T: add(mul(T0, c), mul(N0, -s)) };
}
const AL = (58 * Math.PI) / 180,
  PN0 = [0, Math.cos(AL), Math.sin(AL)]; // normal of the swing plane, upper side: thumbs and toe side at address
// Which way each elbow points, seen from the chest (toward the target side, up, out of the chest): the middle of
// ten recorded full swings, CMU Graphics Lab Motion Capture Database, subject 64 (mocap.cs.cmu.edu).
const EL = {
  ad: [[0, 0.84, -0.38, -0.39, -0.02, -0.29, -0.96]],
  back: [
    [0, 0.84, -0.38, -0.39, -0.02, -0.29, -0.96],
    [0.25, 0.93, -0.37, -0.03, 0, -0.34, -0.94],
    [0.5, 0.73, -0.64, 0.21, 0.13, -0.71, -0.7],
    [0.75, 0.39, -0.67, 0.63, -0.17, -0.97, -0.14],
    [1, 0.26, -0.58, 0.77, -0.41, -0.91, 0],
  ],
  down: [
    [0, 0.26, -0.58, 0.77, -0.41, -0.91, 0],
    [0.25, 0.29, -0.63, 0.71, -0.35, -0.94, -0.05],
    [0.5, 0.35, -0.75, 0.56, -0.17, -0.97, -0.18],
    [0.7, 0.42, -0.87, 0.28, 0.03, -0.89, -0.45],
    [0.85, 0.56, -0.82, -0.1, 0.07, -0.65, -0.75],
    [1, 0.72, -0.57, -0.35, -0.09, -0.33, -0.94],
  ],
  follow: [
    [0, 0.72, -0.57, -0.35, -0.09, -0.33, -0.94],
    [0.12, 0.54, -0.53, -0.66, -0.38, -0.56, -0.73],
    [0.25, 0.22, -0.9, -0.37, -0.51, -0.83, 0.18],
    [0.4, 0.24, -0.87, 0.43, -0.31, -0.51, 0.81],
    [0.6, 0.46, -0.54, 0.7, -0.14, -0.14, 0.98],
    [1, 0.69, -0.59, 0.4, -0.26, -0.43, 0.86],
  ],
};
EL.top = [EL.back[4]];
EL.finish = [EL.follow[5]];
EL.return = EL.follow;
function elbowDir(B, s) {
  const t = EL[B.ph] || EL.ad,
    x = B.ph === 'back' ? (B.b ?? 0) : B.ph === 'down' ? (B.d ?? 1) : (B.f ?? 1),
    o = s === 'L' ? 1 : 4;
  let i = 0;
  while (i < t.length - 2 && x > t[i + 1][0]) i++;
  const a = t[i],
    b = t[Math.min(i + 1, t.length - 1)],
    k = b[0] > a[0] ? Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))) : 0;
  return norm([0, 1, 2].map(j => a[o + j] + (b[o + j] - a[o + j]) * k));
}
const UPW = 0.9;
const CLL = 20,
  CLR = 22;
const HS = 0.072;
const KR = 0.62;
const TURN = { L: 0.35, R: 0.25 }; // grip strength: the lead hand sits a little on top, the trail hand a little under
function handOn(body, B, s, roll) {
  const g = body.grip[s],
    { a, N, T } = clubFrame(B.club, roll),
    k = TURN[s],
    sg = s === 'L' ? 1 : -1;
  // fingers go under (-T), the lead palm looks away from the target, the trail palm toward it
  const w = norm(add(mul(T, -Math.cos(k)), mul(N, Math.sin(k)))),
    H = mmul(frame(a, w), tr(frame(g.axis, g.wrap)));
  const at = s === 'L' ? B.hand : B.trailHand === B.hand && B.oneGrip ? B.hand : add(B.hand, mul(a, B.split || HS));
  return { H, at, wr: add(at, app(H, sub(body.joints['hand' + s], g.center))) };
}
// wrist angles in degrees: dev + = hinged toward the thumb, ext + = bent toward the back of the hand
export function wrist(body, s, H, fd) {
  const g = body.grip[s],
    v = app(tr(H), fd),
    f = dot(v, g.knuckle);
  return { dev: (-Math.atan2(dot(v, g.side), f) * 180) / Math.PI, ext: (Math.atan2(dot(v, g.palm), f) * 180) / Math.PI };
}
// shortest rotation from unit vector a to unit vector b
const turnTo = (a, b) => {
  const c = cross(a, b), d = dot(a, b), K = 1 / (1 + d);
  return [
    [d + c[0] * c[0] * K, c[0] * c[1] * K + c[2], c[0] * c[2] * K - c[1]],
    [c[0] * c[1] * K - c[2], d + c[1] * c[1] * K, c[1] * c[2] * K + c[0]],
    [c[0] * c[2] * K + c[1], c[1] * c[2] * K - c[0], d + c[2] * c[2] * K],
  ];
};
const NECK = [-0.043, -0.019]; // where the mesh's neck sits from the diagram's at address: along the spine, and forward (metres)
export function pose(body, B) {
  const AS = 1.05,
    R0 = body.joints,
    M = {},
    set = (b, R, at) => {
      M[b] = { R, t: sub(at, app(R, R0[b])) };
    };
  const map = (b, v) => add(app(M[b].R, v), M[b].t);
  const latP = norm(sub(B.hipL, B.hipR)),
    upP = orth(mix([0, 1, 0], B.spineDir, 0.62), latP),
    PV = [latP, upP, cross(latP, upP)];
  const CH = [B.latC, orth(B.spineDir, B.latC), null];
  CH[2] = cross(CH[0], CH[1]);
  set('pelvis', PV, B.pel);
  // the spine shares the turn between pelvis and chest; its natural curve comes from the mesh itself
  let S1 = slerp(PV, CH, 0.42),
    C1 = slerp(PV, CH, 0.95);
  const base = map('pelvis', R0.spine),
    place = () => {
      set('spine', S1, base);
      set('chest', C1, map('spine', R0.chest));
    };
  place();
  { // the mesh's curved back swings the neck round as it turns: lean the trunk so the neck stays where the diagram has it
    const to = add(add(B.neck, mul(B.spineDir, NECK[0])), mul(orth([0, 0, 1], B.spineDir), NECK[1])),
      Q = turnTo(norm(sub(map('chest', R0.neck), base)), norm(sub(to, base)));
    S1 = mmul(Q, S1); C1 = mmul(Q, C1); CH.forEach((v, i) => (CH[i] = app(Q, v))); place();
  }
  // head: eyes on the ball until the follow-through lets them go
  const f = B.ph === 'follow' || B.ph === 'finish' || B.ph === 'return' ? (B.f ?? 1) : 0,
    rel = Math.max(0, (f - 0.35) / 0.65),
    nk0 = map('chest', R0.neck);
  const look = norm(mix(sub(B.ball, B.head), [2.4, 0.15, 0.5], rel)),
    upH = mix(B.spineDir, [0, 1, 0], 0.35 + 0.5 * rel);
  let fw = norm(add(mul(look, 0.62), mul(CH[2], 0.38 * (1 - rel) + 0.1)));
  const xH = norm(cross(upH, fw)),
    HD = [xH, cross(fw, xH), fw];
  set('neck', slerp(M.chest.R, HD, 0.5), nk0);
  set('head', HD, map('neck', R0.head));
  const joints = {};
  for (const s of ['L', 'R']) {
    const sg = s === 'L' ? 1 : -1;
    const g = body.grip[s],
      off = B.free && B.free[s],
      on = off ? null : handOn(body, B, s, B.roll || 0),
      hand = off ? off.at : on.at,
      wr = off ? off.at : on.wr;
    let H = on && on.H;
    // shoulder blades follow the arms a little
    const s0 = map('chest', R0['clav' + s]),
      r0 = map('chest', R0['uarmA' + s]),
      a = norm(sub(r0, s0)),
      want = norm(sub(hand, s0)),
      k = 0.12 + (s === 'R' ? KR : 0.45) * Math.min(1, Math.max(0, (len(sub(hand, r0)) - 0.5) / 0.14)),
      to = (() => {
        const an = Math.acos(Math.max(-1, Math.min(1, dot(a, want)))),
          q = Math.min(an * k, ((s === 'L' ? CLL : CLR) * Math.PI) / 180);
        return norm(add(mul(a, Math.cos(q)), mul(orth(want, a), Math.sin(q))));
      })();
    const Rr = turnTo(a, to);
    const CL = mmul(Rr, M.chest.R);
    set('clav' + s, CL, s0);
    const sh = map('clav' + s, R0['uarmA' + s]);
    const l1 = len(sub(R0['farmA' + s], R0['uarmA' + s])),
      l2 = len(sub(R0['hand' + s], R0['farmA' + s]));
    // hand on the grip: the fist's axis is the shaft, the forearm decides the roll
    const po = (off && off.elbow) || elbowDir(B, s),
      uw = orth(mix(CH[1], [0, 1, 0], UPW), CH[0]),
      pole = add(add(mul(CH[0], po[0]), mul(uw, po[1])), mul(cross(CH[0], uw), po[2]));
    const el = ik(sh, wr, l1, l2, pole);
    const reach = norm(sub(wr, el)),
      wr2 = add(el, mul(reach, l2));
    const ur = norm(sub(R0['farmA' + s], R0['uarmA' + s])),
      fr = norm(sub(R0['hand' + s], R0['farmA' + s])),
      hr = norm(cross(ur, fr));
    const ud = norm(sub(el, sh)),
      fd = norm(sub(wr2, el));
    let hn = cross(ud, fd);
    const sn = len(hn);
    const pn = norm(cross(ud, orth(pole, norm(sub(wr2, sh)))));
    hn = sn > 0.02 ? norm(hn) : mul(pn, -1);
    if (dot(hn, mul(pn, -1)) < 0) hn = mul(hn, -1);
    const U = mmul(frame(ud, hn), tr(frame(ur, hr))),
      F = mmul(frame(fd, hn), tr(frame(fr, hr)));
    set('uarmA' + s, slerp(mmul(CL, I), U, 0.75), sh);
    set('uarmB' + s, U, map('uarmA' + s, R0['uarmB' + s]));
    {
      const e = map('uarmB' + s, R0['farmA' + s]);
      set('uarmB' + s, U, add(map('uarmA' + s, R0['uarmB' + s]), mul(sub(el, e), 0.5)));
    }
    // forearm: the roll toward the hand is spread down its length
    if (!H) H = mmul(frame(fd, hn), tr(frame(fr, hr)));
    const swing = mmul(frame(fd, app(H, hr)), tr(frame(fr, hr)));
    set('farmA' + s, slerp(F, swing, 0.3), el);
    set('farmB' + s, slerp(F, swing, 0.8), add(el, app(F, sub(R0['farmB' + s], R0['farmA' + s]))));
    set('hand' + s, H, wr2);
    joints['wr' + s] = wr2;
    joints['wrT' + s] = wr;
    joints['el' + s] = el;
    joints['w' + s] = wrist(body, s, H, fd);
    joints['sh' + s] = sh;
    joints['m' + s] = len(sub(wr, wr2));
    joints['d' + s] = len(sub(wr, sh)) / (l1 + l2);
    // legs
    const hp = map('pelvis', R0['thighA' + s]),
      an = B['ank' + s],
      t1 = len(sub(R0['shin' + s], R0['thighA' + s])),
      t2 = len(sub(R0['foot' + s], R0['shin' + s])),
      toe = norm(sub(B['toe' + s], an));
    const pk = norm(add(mul(sub(B['knee' + s], mix(B['hip' + s], an, 0.5)), 1), mul([toe[0], 0, toe[2]], 0.12))),
      kn = ik(hp, an, t1, t2, pk);
    const td = norm(sub(kn, hp)),
      sd = norm(sub(add(kn, mul(norm(sub(an, kn)), t2)), kn)),
      side = v => orth(cross(v, pk), v);
    const tr0 = norm(sub(R0['shin' + s], R0['thighA' + s])),
      sr0 = norm(sub(R0['foot' + s], R0['shin' + s])),
      fz = [0, 0, 1],
      sr = v => orth(cross(v, fz), v);
    const TH = mmul(frame(td, side(td)), tr(frame(tr0, sr(tr0)))),
      SH = mmul(frame(sd, side(sd)), tr(frame(sr0, sr(sr0))));
    set('thighA' + s, slerp(M.pelvis.R, TH, 0.65), hp);
    set('thighB' + s, TH, map('thighA' + s, R0['thighB' + s]));
    {
      const e = map('thighB' + s, R0['shin' + s]);
      set('thighB' + s, TH, add(map('thighA' + s, R0['thighB' + s]), mul(sub(kn, e), 0.6)));
    }
    set('shin' + s, SH, kn);
    const ank = map('shin' + s, R0['foot' + s]);
    const flat = norm([toe[0], 0, toe[2]]),
      lift = Math.max(0, an[1] - 0.083),
      pitch = Math.min(1.15, lift * 4.2),
      fz2 = add(mul(flat, Math.cos(pitch)), [0, -Math.sin(pitch), 0]),
      fx = norm(cross([0, 1, 0], flat)),
      FT = [fx, cross(fz2, fx), fz2];
    set('foot' + s, FT, ank);
    set('toe' + s, slerp(FT, [fx, [0, 1, 0], flat], Math.min(1, lift * 7)), map('foot' + s, R0['toe' + s]));
  }
  const out = new Float32Array(body.bones.length * 12);
  body.bones.forEach((b, i) => {
    const { R, t } = M[b];
    for (let r = 0; r < 3; r++) {
      out[i * 12 + r * 4] = R[0][r];
      out[i * 12 + r * 4 + 1] = R[1][r];
      out[i * 12 + r * 4 + 2] = R[2][r];
      out[i * 12 + r * 4 + 3] = t[r];
    }
  });
  return { bones: out, joints };
}
// Fit arms, hands and club to this body for one moment of the swing. The lead arm has its true length and hangs
// under the shoulder at setup, the club keeps one length, the head meets the ball, the forearms roll the club
// open going back and closed after the ball, and both wrists stay inside human limits.
const cl01 = x => Math.min(1, Math.max(0, x)),
  sm = x => {
    x = cl01(x);
    return x * x * (3 - 2 * x);
  },
  DG = Math.PI / 180;
const over = (v, a, b) => (v < a ? a - v : v > b ? v - b : 0);
export function wristCost(j, B) {
  const L = j.wL,
    R = j.wR;
  return (
    (L.ext - 6) ** 2 * 0.25 +
    over(L.ext, -15, 25) ** 2 * 3 +
    over(L.dev, -38, 30) ** 2 * 3 +
    (B.free && B.free.R ? 0 : (R.ext - 28) ** 2 * 0.12 + over(R.ext, -8, 60) ** 2 * RW + over(R.dev, -38, 30) ** 2 * RW) +
    ((B.roll - B.rollWant) / DG) ** 2 * (B.square ? 2.5 : 0.35)
  );
}
export function solveRoll(body, B) {
  const c = r => {
    B.roll = r;
    return wristCost(pose(body, B).joints, B);
  };
  let best = [1e18, 0];
  const m = B.rollWant;
  for (let r = -60; r <= 60; r += 12) {
    const v = c(m + r * DG);
    if (v < best[0]) best = [v, m + r * DG];
  }
  let s = 6 * DG;
  while (s > 0.006) {
    for (const d of [-s, s]) {
      const v = c(best[1] + d);
      if (v < best[0]) best = [v, best[1] + d];
    }
    s /= 2;
  }
  B.roll = best[1];
  return best[0];
}
const phase = B => ({
  f: B.ph === 'follow' || B.ph === 'finish' || B.ph === 'return' ? (B.f ?? 1) : 0,
  d: B.ph === 'down' ? (B.d ?? 1) : 0,
  b: B.ph === 'back' ? (B.b ?? 0) : B.ph === 'top' ? 1 : 0,
});
function rollWant(B, p) {
  const s = body0,
    q = Math.acos(Math.max(-1, Math.min(1, dot(norm(B.club), s)))) / DG;
  if (B.ph === 'address') return 0;
  if (B.ph === 'back' || B.ph === 'top' || B.ph === 'down') return 80 * (p.b > 0.6 || B.ph === 'top' || (B.ph === 'down' && p.d < 0.5) ? 1 : sm(q / 95)) * DG;
  return -(p.f > 0.45 ? 112 + 22 * sm((p.f - 0.4) / 0.6) : 112 * sm(q / 120)) * DG;
}
const body0 = [0, -0.85, 0.53];
// hands on both the reach of the lead arm (R from the shoulder) and the length of the club (L from the ball)
function meet(sh, ball, R, L, x) {
  const v = sub(ball, sh),
    D = Math.min(len(v), R + L - 1e-4),
    u = norm(v),
    q = (R * R - L * L + D * D) / (2 * D),
    h = Math.sqrt(Math.max(0, R * R - q * q)),
    c = add(sh, mul(u, q));
  const e1 = orth([0, -1, -0.6], u);
  let e2 = cross(u, e1);
  if (e2[0] < 0) e2 = mul(e2, -1);
  const s = Math.min(0.95, Math.max(-0.95, (x - c[0]) / (h * e2[0] || 1)));
  return add(c, mul(add(mul(e1, Math.sqrt(1 - s * s)), mul(e2, s)), h));
}
const RW = 10,
  DFADE = 0.3,
  BFW = 0.04,
  FARK = 0.988,
  RISE = 0.05,
  TOPX = 0.98,
  ADE = 0.992,
  LOW = 0.035,
  PMAX = 0.012,
  ADX = -0.01,
  DEEP = 3,
  LIMT = 84,
  LIMH = 58;
export function settle(body, B, o) {
  if (B.fitted || !B.clubHead) return B;
  B.fitted = true;
  const J = body.joints,
    full = len(sub(J.farmAL, J.uarmAL)) + len(sub(J.handL, J.farmAL));
  const p = phase(B),
    h0 = B.hand,
    sh0 = B.shL,
    rel = sub(h0, sh0),
    ratio = Math.min(1, Math.max(B.leadBent || B.ph === 'follow' || B.ph === 'finish' || B.ph === 'return' ? 0 : TOPX, len(rel) / 0.56)),
    set = body.setup;
  const shift = dy => {
    for (const k of ['pel', 'shC', 'shL', 'shR', 'hipL', 'hipR', 'neck', 'head']) B[k] = add(B[k], [0, dy, 0]);
  };
  shift(0.018);
  let low1 = 0;
  if (B.ph === 'address') {
    const q = 4 * DG,
      [a, b, e] = norm(add(B.club, [BFW, 0, 0]));
    B.club = [a, b * Math.cos(q) + e * Math.sin(q), -b * Math.sin(q) + e * Math.cos(q)];
  } // a little flatter than the old drawing
  if (B.ph === 'back') {
    const q = 22 * DG * sm(p.b / 0.14) * (1 - sm((p.b - 0.24) / 0.2)),
      u = orth([-1, 0, 0], B.club);
    B.club = norm(add(mul(B.club, Math.cos(q)), mul(u, Math.sin(q))));
  } // club and arms leave together
  let c0 = (B.c0 = B.club);
  B.rollWant = rollWant(B, p);
  B.roll = B.rollWant;
  let dir = norm(rel);
  const low = sm(-dir[1] / 0.75),
    t = -26 * DG * low,
    c = Math.cos(t),
    s = Math.sin(t);
  dir = [dir[0], dir[1] * c + dir[2] * s, -dir[1] * s + dir[2] * c]; // hang the arms: steeper than the shaft at the bottom
  {
    const q = DEEP * DG * (B.ph === 'back' ? sm((p.b - 0.35) / 0.5) : B.ph === 'top' ? 1 : B.ph === 'down' ? 1 - sm(p.d / DFADE) : 0);
    if (q) {
      const u = orth(norm(sub(B.shR, B.shL)), dir);
      dir = norm(add(mul(dir, Math.cos(q)), mul(u, Math.sin(q))));
    }
  }
  const adr = B.ph === 'address',
    w = !set || adr ? 0 : B.ph === 'back' ? 1 - sm(p.b / 0.22) : B.ph === 'down' ? sm((p.d - 0.72) / 0.28) : B.ph === 'top' ? 0 : 1 - sm(p.f / 0.16);
  B.square = adr || w > 0.5 || (B.ph === 'back' && p.b < 0.38) || (B.ph === 'follow' && p.f < 0.15);
  const lean = B.ph === 'address' ? 0.03 : B.ph === 'back' ? 0.03 : 0.085;
  let R = full * ratio + 0.02,
    sh = sh0,
    pull = 0;
  const ext = ratio > 0.985 ? (B.ph === 'address' ? ADE : 0.996) : ratio;
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < (k < 5 ? 8 : 16); i++) {
      if (adr) {
        const x = (ADX - sh[0]) / R,
          m = Math.hypot(dir[1], dir[2]),
          q = Math.sqrt(1 - x * x) / m;
        dir = [x, dir[1] * q, dir[2] * q];
      }
      const free = add(sh, mul(dir, R));
      let hand = free;
      if (w > 0) hand = mix(free, meet(sh, set.ball, R, set.len, set.ball[0] + lean), w);
      if (w > 0) {
        const far = len(sub(set.ball, sh)) - (R + set.len) * FARK;
        {
          const q = Math.max(-RISE - low1, Math.min(LOW - low1, far * (far > 0 ? 1.15 : 0.8) * w));
          low1 += q;
          shift(-q);
        }
      }
      B.hand = hand;
      B.club = w > 0 ? norm(mix(c0, norm(sub(set.ball, hand)), w)) : c0;
      const { joints } = pose(body, B);
      sh = joints.shL;
      if (w < 1) {
        const fd = norm(sub(joints.wrL, joints.elL)),
          lim = (B.ph === 'back' ? (p.b < 0.5 ? LIMH - 22 * (1 - sm((p.b - 0.3) / 0.2)) : LIMH + (LIMT - LIMH) * sm((p.b - 0.55) / 0.4)) : LIMT) * DG;
        const was = c0;
        c0 = B.c0;
        if (Math.acos(Math.max(-1, Math.min(1, dot(fd, c0)))) > lim) c0 = add(mul(fd, Math.cos(lim)), mul(orth(c0, fd), Math.sin(lim)));
        c0 = norm(mix(was, c0, 0.4));
      }
      if (k && !(B.free && B.free.R)) pull = Math.max(0, Math.min(p.f > 0.02 ? 0.2 : B.split ? 0.12 : PMAX, pull + (joints.dR - 0.985) * (p.f > 0.02 ? 0.8 : 0.25)));
      const e = full * ext - pull - len(sub(joints.wrTL, sh));
      if (Math.abs(e) < 0.0008 && i > 5) break;
      R += e * 0.9;
    }
    if (k < 5) solveRoll(body, B);
  } // the last pass only refits the arm length to the settled grip
  const L = set ? set.len : (B.hand[1] - 0.02) / -B.club[1];
  B.clubHead = add(B.hand, mul(B.club, L));
  B.trailHand = add(B.hand, mul(B.club, B.split || HS));
  if (set) B.ball = set.ball;
  B.low = low1;
  B.rel = sub(B.hand, sh);
  return B;
}

// A whole motion. make(state) gives the diagram's joints for one moment; the grip is solved at the key positions
// only, and the frames between follow the diagram's own motion plus a smooth correction, so nothing jumps and a
// frame costs next to nothing. Returns { fit(state) -> joints with the arms, hands, club and ball settled, ball }.
const KEYS = { back: [0, 0.2, 0.3, 0.4, 0.5, 0.7, 1], down: [0, 0.3, 0.6, 0.8, 1], follow: [0, 0.12, 0.22, 0.34, 0.5, 0.75, 1], return: [1, 0.75, 0.5, 0.32, 0.18, 0] },
  vof = st => (st.ph === 'back' ? st.b : st.ph === 'down' ? st.d : st.f);
export function track(body, make, states) {
  body.setup = null;
  {
    const B = make({ ph: 'address', th: 0 });
    B.ball = B.clubHead;
    settle(body, B);
    body.setup = { ball: [B.clubHead[0], 0.0213, B.clubHead[2]], len: len(sub(B.clubHead, B.hand)) };
  }
  const mine = body.setup,
    find = {};
  for (const st of states) if (KEYS[st.ph]) (find[st.ph] ??= []).push(st);
  const solve = st => {
    const B = make(st);
    B.ball = mine.ball;
    const h = mul(sub(B.hand, B.shL), 1.12),
      c = B.club;
    settle(body, B);
    return [...sub(B.rel, h), ...sub(B.club, c), B.roll, B.low];
  };
  const adr = solve({ ph: 'address', th: 0 }),
    tr = {};
  for (const ph in find) {
    const L = find[ph],
      lo = Math.min(...L.map(vof)),
      hi = Math.max(...L.map(vof)),
      K = KEYS[ph].filter(v => v <= hi + 0.05 && v >= lo - 0.05);
    tr[ph] = K.map(v => {
      if ((ph === 'back' || ph === 'return') && v === 0) return [v, adr];
      const st = L.reduce((a, b) => (Math.abs(vof(b) - v) < Math.abs(vof(a) - v) ? b : a));
      return [v, solve({ ...st })];
    });
  }
  if (tr.down && tr.back) tr.down[0][1] = tr.back.at(-1)[1];
  if (tr.follow && tr.down && tr.down.at(-1)[0] === 1) tr.follow[0][1] = tr.down.at(-1)[1];
  if (tr.return && tr.follow) tr.return[0][1] = tr.follow.at(-1)[1];
  for (const ph in tr) tr[ph].sort((a, b) => a[0] - b[0]);
  const at = (K, x) => {
    if (K.length < 2) return K[0][1];
    let i = 0;
    while (i < K.length - 2 && x > K[i + 1][0]) i++;
    const [x0, a] = K[i],
      [x1, b] = K[i + 1],
      h = x1 - x0,
      u = cl01((x - x0) / h),
      p = K[i - 1],
      n = K[i + 2];
    return a.map((v, k) => {
      const s = (b[k] - v) / h,
        m = (q, w) => (q * w <= 0 ? 0 : (2 * q * w) / (q + w)),
        m0 = p ? m((v - p[1][k]) / (x0 - p[0]), s) : 0,
        m1 = n ? m(s, (n[1][k] - b[k]) / (n[0] - x1)) : 0,
        u2 = u * u,
        u3 = u2 * u;
      return v * (2 * u3 - 3 * u2 + 1) + m0 * h * (u3 - 2 * u2 + u) + b[k] * (3 * u2 - 2 * u3) + m1 * h * (u3 - u2);
    });
  };
  return {
    ball: mine.ball,
    fit(st) {
      const B = make(st),
        K = tr[st.ph],
        q = K ? at(K, vof(st)) : st.ph === 'finish' && tr.follow ? tr.follow.at(-1)[1] : st.ph === 'top' && tr.back ? tr.back.at(-1)[1] : adr;
      const rel = add(mul(sub(B.hand, B.shL), 1.12), q.slice(0, 3)),
        c = norm(add(B.club, q.slice(3, 6))),
        dy = 0.018 - q[7];
      for (const k of ['pel', 'shC', 'shL', 'shR', 'hipL', 'hipR', 'neck', 'head']) B[k] = add(B[k], [0, dy, 0]);
      B.fitted = true;
      B.roll = q[6];
      B.club = c;
      B.ball = mine.ball;
      B.hand = add(B.shL, rel);
      let P;
      for (let i = 0; i < 3; i++) {
        P = pose(body, B);
        B.hand = add(P.joints.shL, rel);
      }
      B.clubHead = add(B.hand, mul(c, mine.len));
      B.trailHand = add(B.hand, mul(c, B.split || HS));
      return B;
    },
  };
}
const SKIN = `uniform vec4 uB[81];mat4x3 bone(int i){vec4 a=uB[i*3],b=uB[i*3+1],c=uB[i*3+2];return mat4x3(a.x,b.x,c.x,a.y,b.y,c.y,a.z,b.z,c.z,a.w,b.w,c.w);}
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec4 aW;layout(location=3) in uvec4 aI;layout(location=4) in float aK;
mat4x3 skin(){return aK>9.?mat4x3(1,0,0,0,1,0,0,0,1,0,0,0):bone(int(aI.x))*aW.x+bone(int(aI.y))*aW.y+bone(int(aI.z))*aW.z+bone(int(aI.w))*aW.w;}`;
const VS = `#version 300 es
precision highp float;${SKIN}
uniform mat4 uVP,uL;out vec3 vP,vN,vR,vRn;out vec4 vS;flat out int vK;
void main(){mat4x3 m=skin();vec3 p=m*vec4(aP,1.);vP=p;vN=mat3(m)*aN;vR=aP;vRn=aN;vK=int(aK+.5);vS=uL*vec4(p+normalize(vN)*.006,1.);gl_Position=uVP*vec4(p,1.);}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 vP,vN,vR,vRn;in vec4 vS;flat in int vK;out vec4 o;uniform vec3 uEye,uShirt,uPants,uSkin,uCap;uniform sampler2DShadow uSh;uniform int uPass;uniform vec3 uElb,uShd;
float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float folds(vec3 r){float a=ns(vec3(r.x*9.+ns(r*7.)*2.,r.y*22.,r.z*9.));float b=ns(vec3(r.x*16.,r.y*9.+r.x*10.,r.z*16.)+5.);return a*.6+b*.4;}
float line(float d,float w){return 1.-smoothstep(w*.6,w,abs(d));}
void main(){
 vec3 q=vec3(abs(vR.x),vR.yz),ad=uElb-uShd;float at=dot(q-uShd,ad)/dot(ad,ad);bool arm=q.x>.2&&vR.y>.0;
 vec3 c=uSkin;float gloss=.12,rough=22.,sss=.0;vec3 n=normalize(vN);float fold=0.;
 if(vK==1){
  if(arm&&at>.70)discard;
  float cr=length(vec2(q.x,(vR.z-.012)));if(dot(vR-vec3(0.,.637,.008),vec3(0.,.93,.36))>.002&&length(vec2(q.x,vR.z-.008))<.086)discard;
  if(vR.y<-.757)discard;
  if(arm||vR.y>.146){c=uShirt;fold=arm?.55:.75*(1.-smoothstep(.2,.5,vR.y))+.28;
   if(arm)c*=1.-.32*line(at-.66,.008);
   if(!arm&&vR.z>0.&&vR.y>.45){c*=1.-.28*line(vR.x-.014,.0022)-.28*line(vR.x+.014,.0022);
     float b1=length(vec2(vR.x,vR.y-.50)),b2=length(vec2(vR.x,vR.y-.545));if(min(b1,b2)<.0052)c=mix(uShirt,vec3(1),.75);}
   float sm=0.;}
  else if(vR.y>.120){c=vec3(.075,.062,.055);gloss=.3;rough=30.;if(vR.z>0.&&q.x<.021){c=vec3(.62,.62,.6);gloss=.8;rough=50.;}}
  else{c=uPants;fold=.35+.5*exp(-pow((vR.y+.33)/.09,2.))+.6*smoothstep(-.55,-.75,vR.y)+.4*exp(-pow((vR.y-.02)/.06,2.));
   c*=1.-.25*line(q.x-.155+.35*max(0.,.08-vR.y)*step(-.1,vR.y),.0022)*step(-.05,vR.y)*step(0.,vR.z);
   c*=1.+.10*line(q.x-.135-.08*(-vR.y),.006)*step(0.,vR.z)*step(vR.y,0.);}
 }else if(vK==5){c=mix(uShirt,vec3(1),.10);gloss=.06;fold=.0;}
 else if(vK==2){c=vec3(.93,.93,.91);gloss=.35;rough=40.;if(vR.y<-.812)c=vec3(.22,.24,.26);else if(vR.y<-.803)c=vec3(.75);
   if(vR.z<.0&&vR.y>-.79)c=mix(c,uPants*1.2,.8);if(vR.z>.045&&vR.z<.125&&vRn.y>.45){float l=fract((vR.z)*62.);c*=1.-.35*smoothstep(.55,.7,l)*step(abs(q.x-.19),.026);}}
 else if(vK==3){if(vR.y<.838+(vR.z-.12)*.20&&vR.z<.115&&abs(vR.y-.84)>-1.&&vRn.y>-.9&&vR.y<.84&&!(vR.z>.07&&vRn.y>.75))discard;c=uCap;c*=1.-.12*line(vR.y-(.852+(vR.z-.12)*.20),.0015);gloss=.05;if(vR.y>.856){float a=atan(vR.x,vR.z-.03);c*=1.-.14*line(sin(a*3.),.03);} }
 else if(vK==4){vec2 e=vec2(q.x-.0295,vR.y-.8030);float r=length(e);c=vec3(.9,.88,.85);if(r<.0068)c=vec3(.23,.13,.07);if(r<.003)c=vec3(.02);gloss=.8;rough=90.;}
 else if(vK==0){
  sss=1.;if(q.x<.2&&dot(vR-vec3(0.,.637,.008),vec3(0.,.93,.36))<-.006)discard;
  float gl=dot(vR-vec3(0.5058,0.2439,0.2076),vec3(0.5033,-0.4813,0.7176));if(vR.x>.3&&gl>-.012){c=vec3(.95,.95,.93);sss=0.;fold=.15;gloss=.05;c*=1.-.25*line(gl+.006,.003);}            // glove on the lead hand
  else if(vR.y>.74){
   float back=smoothstep(.035,.005,vR.z);float side=q.x>.058?1.:0.;
   float ear=smoothstep(.074,.079,q.x)*step(-.02,vR.z)*step(vR.z,.05);
   float hair=max(back*smoothstep(.755,.775,vR.y+.35*max(0.,-.02-vR.z)*.0),side*step(.800,vR.y)*step(vR.z,.062))*(1.-ear);
   c=mix(c,vec3(.055,.04,.032),hair);gloss=mix(gloss,.2,hair);sss=1.-hair;
   if(vR.z>.1&&hair<.5){float br=smoothstep(.0045,.0025,abs(vR.y-.8235+.18*pow(max(0.,q.x-.034),1.)-.0))*step(.012,q.x)*step(q.x,.052);c=mix(c,vec3(.09,.06,.045),br*.8);
     float lip=1.-smoothstep(.6,1.,length(vec2(q.x/.024,(vR.y-.7345)/.0075)));c=mix(c,uSkin*vec3(.86,.56,.52),lip*.75);
     float stub=smoothstep(.77,.74,vR.y)*smoothstep(.08,.1,vR.z);c*=1.-.06*stub;}
   c*=mix(vec3(1),vec3(1.05,.93,.9),smoothstep(.02,.0,length(vec2(q.x-.045,vR.y-.775)))*step(.09,vR.z)*.6);}
 }else if(vK==10){c=vec3(.62,.64,.67);gloss=1.;rough=70.;}else if(vK==11){c=vec3(.09);gloss=.1;}else if(vK==12){c=vec3(.33,.35,.38);gloss=1.;rough=60.;}else if(vK==13){c=vec3(.97);gloss=.3;}
 else if(vK==20){ // floor
 }
 if(!gl_FrontFacing&&(vK==1||vK==5||vK==3)){n=-n;c*=.45;}
 if(fold>0.){float e=.0035;vec3 r=vR;float f0=folds(r);vec3 g=vec3(folds(r+vec3(e,0,0))-f0,folds(r+vec3(0,e,0))-f0,folds(r+vec3(0,0,e))-f0)/e;g-=vRn*dot(g,vRn);n=normalize(n-g*.020*fold);}
 vec3 L=normalize(vec3(-.55,1.15,.75)),V=normalize(uEye-vP),H=normalize(L+V);
 vec3 s=vS.xyz/vS.w*.5+.5;float sh=0.;for(int i=0;i<16;i++){float a=float(i)*2.4,r=sqrt(float(i)+.5)*.00075;sh+=texture(uSh,vec3(s.xy+vec2(cos(a),sin(a))*r,s.z-.0012));}sh/=16.;
 if(vK==20){float d=length(vP.xz-vec2(0.,.15));float a=.40*(1.-sh)*smoothstep(1.7,.7,d);float ct=0.;o=vec4(vec3(.10,.10,.07),a);return;}
 float nl=dot(n,L),dif=max(0.,nl);vec3 key=vec3(1.0,.955,.89)*2.25;
 vec3 wrap=vec3(smoothstep(-.35,1.,nl),smoothstep(-.18,1.,nl),smoothstep(-.12,1.,nl));
 vec3 lit=key*mix(vec3(dif),wrap,sss*.6)*mix(sh,1.,sss*.05);
 float up=n.y*.5+.5;vec3 amb=mix(vec3(.30,.27,.22),vec3(.58,.65,.76),up)*.82;
 vec3 fill=vec3(.30,.33,.38)*max(0.,dot(n,normalize(vec3(.8,.25,.35))))+vec3(.18)*max(0.,dot(n,normalize(vec3(-.9,.1,-.3))));
 c=pow(c,vec3(2.2));float fr=pow(1.-max(0.,dot(n,V)),4.);
 vec3 col=c*(lit/3.14159*2.0+amb+fill)+gloss*key*pow(max(0.,dot(n,H)),rough)*sh*.35+fr*vec3(.10,.12,.14)*(.4+gloss);
 col=col*(1.+col*.12)/(1.+col*.55);o=vec4(pow(col*1.12,vec3(1./2.2)),1.);
}`;
const m4 = (a, b) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const view = (e, a) => {
  const f = norm(sub(a, e)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, e), -dot(u, e), dot(f, e), 1]);
};
const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);

// The diagram's own camera (anim.js makeCam) as a matrix, for the diagram rect vb = [x, y, w, h].
function camMat(C, vb, n = 0.3, f = 14) {
  const [x, y, w, h] = vb,
    ax = (2 * C.F) / w,
    bx = (2 * (C.ox - x)) / w - 1,
    ay = (2 * C.F) / h,
    by = 1 - (2 * (C.oy - y)) / h,
    k = (f + n) / (f - n),
    m = (-2 * f * n) / (f - n),
    e = C.eye,
    R = C.r,
    U = C.u,
    F = C.f,
    o = new Float32Array(16);
  const rows = [
    [...mix3(R, F, ax, bx), -ax * dot(R, e) - bx * dot(F, e)],
    [...mix3(U, F, ay, by), -ay * dot(U, e) - by * dot(F, e)],
    [F[0] * k, F[1] * k, F[2] * k, -k * dot(F, e) + m],
    [F[0], F[1], F[2], -dot(F, e)],
  ];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = rows[r][c];
  return o;
}
const mix3 = (a, b, p, q) => [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];

// ---------------- the body file ----------------
// models/golfer.bin: a small JSON header (bones, joints, grips) and the mesh in short numbers.
let bodyP;
export function loadBody(url = 'models/golfer.bin') {
  return (bodyP ??= fetch(url)
    .then(r => {
      if (!r.ok) throw new Error('golfer ' + r.status);
      return r.arrayBuffer();
    })
    .then(parseBody)
    .catch(e => {
      bodyP = null;
      throw e;
    }));
}
export function parseBody(buf) {
  const n = new DataView(buf).getUint32(0, true),
    b = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n;
  const take = (T, len) => {
      const a = new T(buf, o, len);
      o += a.byteLength + (-a.byteLength & 3);
      return a;
    },
    v = b.verts;
  const q = take(Int16Array, v * 3);
  b.p = Float32Array.from(q, x => x * b.scale);
  b.n = take(Int8Array, v * 3);
  b.ww = take(Uint8Array, v * 4);
  b.wi = take(Uint8Array, v * 4);
  b.part = take(Uint8Array, v);
  b.f = take(Uint16Array, b.idx);
  return b;
}

// ---------------- the renderer ----------------
let R;
// One shared WebGL2 canvas drawn into any number of 2D canvases. null when WebGL2 isn't there: callers keep the SVG figure.
export function renderer(body) {
  if (R !== undefined) return R || null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl2');
    const sh = (t, s) => {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x));
      return x;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const U = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace('[0]', '');
      U[n] = gl.getUniformLocation(p, n);
    }
    const f32 = a => (a instanceof Float32Array ? a : new Float32Array(a));
    // P positions, N normals, WW/WI bone weights and indices, K part number, F triangles
    const mesh = () => {
      const v = gl.createVertexArray(),
        B = [0, 1, 2, 3, 4, 5].map(() => gl.createBuffer());
      return {
        v,
        n: 0,
        set(P, N, WW, WI, K, F, use) {
          gl.bindVertexArray(v);
          const b = (l, d, s, type, nz) => {
            gl.bindBuffer(gl.ARRAY_BUFFER, B[l]);
            gl.bufferData(gl.ARRAY_BUFFER, d, use);
            gl.enableVertexAttribArray(l);
            type === 'int' ? gl.vertexAttribIPointer(l, s, gl.UNSIGNED_BYTE, 0, 0) : gl.vertexAttribPointer(l, s, type, nz, 0, 0);
          };
          b(0, f32(P), 3, gl.FLOAT, false);
          N instanceof Int8Array ? b(1, N, 3, gl.BYTE, true) : b(1, f32(N), 3, gl.FLOAT, false);
          b(2, WW, 4, gl.UNSIGNED_BYTE, true);
          b(3, WI, 4, 'int');
          b(4, f32(K), 1, gl.FLOAT, false);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, B[5]);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, F instanceof Uint16Array ? F : new Uint16Array(F), use);
          this.n = F.length;
          return this;
        },
      };
    };
    const man = mesh().set(body.p, body.n, body.ww, body.wi, body.part, body.f, gl.STATIC_DRAW),
      clubMesh = mesh(),
      floor = mesh().set(
        [-3, 0, -3, 3, 0, -3, 3, 0, 3, -3, 0, 3],
        [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
        new Uint8Array(16),
        new Uint8Array(16),
        [20, 20, 20, 20],
        [0, 2, 1, 0, 3, 2],
        gl.STATIC_DRAW,
      );
    const SZ = 1536,
      tx = gl.createTexture(),
      fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SZ, SZ);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tx, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('no shadow buffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let lost = false;
    c.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      lost = true;
    });
    const Lm = m4(ortho(1.5, 0.1, 8), view([-2.2, 5.4, 3.1], [0, 0.8, 0.1])),
      hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    // Draw the golfer with joints B (metres) seen by cam (anim.js makeCam) into ctx at the device-pixel rect
    // [dx, dy, dw, dh], which shows the diagram rect vb. opts: { shirt (hex colour), club (bool) }
    const draw = (ctx, dx, dy, dw, dh, vb, cam, B, opts = {}) => {
      dw = Math.max(1, Math.round(dw));
      dh = Math.max(1, Math.round(dh));
      if (c.width !== dw || c.height !== dh) {
        c.width = dw;
        c.height = dh;
      }
      const { bones } = pose(body, B),
        withClub = B.stick || (opts.club !== false && B.clubHead);
      if (withClub) clubMesh.set(...clubShape(B), gl.DYNAMIC_DRAW);
      gl.useProgram(p);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform4fv(U.uB, bones);
      gl.uniformMatrix4fv(U.uL, false, Lm);
      gl.uniform1i(U.uSh, 0);
      gl.uniform3fv(U.uElb, body.joints.farmAL);
      gl.uniform3fv(U.uShd, body.joints.uarmAL);
      gl.uniform3fv(U.uShirt, hex(opts.shirt || '#2E8A55'));
      gl.uniform3fv(U.uPants, hex('#39414f'));
      gl.uniform3fv(U.uSkin, hex('#d3a07c'));
      gl.uniform3fv(U.uCap, hex('#f3f1ea'));
      gl.uniform3fv(U.uEye, cam.params.eye);
      const part = o => {
          gl.bindVertexArray(o.v);
          gl.drawElements(gl.TRIANGLES, o.n, gl.UNSIGNED_SHORT, 0);
        },
        body2 = () => {
          part(man);
          if (withClub) part(clubMesh);
        };
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, SZ, SZ);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.uVP, false, Lm);
      body2();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.viewport(0, 0, dw, dh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.uVP, false, camMat(cam.params, vb));
      body2();
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      part(floor);
      gl.depthMask(true);
      ctx.drawImage(c, dx, dy, dw, dh);
    };
    R = {
      draw,
      get lost() {
        return lost;
      },
    };
    return R;
  } catch (e) {
    console.warn('3D golfer unavailable:', e.message || e);
    R = false;
    return null;
  }
}
// Shaft, grip and an iron head facing where the hands turn it.
function clubShape(B) {
  const P = [],
    N = [],
    K = [],
    F = [];
  const cyl = (a, b, r0, r1, k, m = 16) => {
    const d = norm(sub(b, a)),
      x = orth(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d),
      y = cross(d, x),
      o = P.length / 3;
    for (const [e, r] of [
      [a, r0],
      [b, r1],
    ])
      for (let i = 0; i < m; i++) {
        const t = (i / m) * 6.2832,
          n = add(mul(x, Math.cos(t)), mul(y, Math.sin(t)));
        P.push(...add(e, mul(n, r)));
        N.push(...n);
        K.push(k);
      }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      F.push(o + i, o + j, o + m + j, o + i, o + m + j, o + m + i);
    }
  };
  if (B.stick) { // a club held against the body in a drill
    const [a, b] = B.stick, m = mix(a, b, 0.28);
    cyl(a, m, 0.0125, 0.0095, 11); cyl(m, b, 0.0062, 0.005, 10);
    const n = P.length / 3; return [P, N, new Uint8Array(n * 4), new Uint8Array(n * 4), K, F];
  }
  const d = norm(B.club),
    h = B.hand,
    e = B.clubHead,
    gl = 0.18 + (B.split ? B.split - HS : 0);
  cyl(sub(h, mul(d, 0.075)), add(h, mul(d, gl)), 0.0125, 0.0095, 11);
  cyl(add(h, mul(d, gl)), e, 0.0062, 0.0045, 10);
  cyl(sub(e, mul(d, 0.05)), e, 0.0068, 0.0068, 12);
  const cf = clubFrame(d, B.roll || 0),
    o = P.length / 3,
    pr = [
      [-0.012, -0.012],
      [-0.006, 0.012],
      [0.03, 0.022],
      [0.066, 0.03],
      [0.074, 0.016],
      [0.066, -0.012],
      [0.03, -0.02],
    ];
  for (const t of [0.006, -0.012])
    for (const q of pr) {
      P.push(...add(add(add(e, mul(cf.T, q[0])), mul(d, -q[1])), mul(cf.N, t * (1 - (q[1] > 0 ? q[1] * 18 : 0)))));
      N.push(...mul(cf.N, Math.sign(t)));
      K.push(12);
    }
  for (let i = 1; i < 6; i++) F.push(o, o + i, o + i + 1, o + 7, o + 7 + i + 1, o + 7 + i);
  for (let i = 0; i < 7; i++) {
    const j = (i + 1) % 7;
    F.push(o + i, o + 7 + i, o + 7 + j, o + i, o + 7 + j, o + j);
  }
  const n = P.length / 3;
  return [P, N, new Uint8Array(n * 4), new Uint8Array(n * 4), K, F];
}

// Map a diagram-space rect onto an element's box the way SVG's default "xMidYMid meet" does.
export function fitRect(boxW, boxH, vb) {
  const s = Math.min(boxW / vb[2], boxH / vb[3]);
  return { s, x: (boxW - vb[2] * s) / 2, y: (boxH - vb[3] * s) / 2 };
}
