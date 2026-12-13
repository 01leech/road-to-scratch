// Synthetic golfer for engine tests. Motion is defined in continuous time and sampled at `fps` with an
// optional sub-frame `phase`, so timing estimates can be checked against the exact truth.
//
// makeFrames(opts) -> frames (same format as pose.js: { p: Float32Array(99) [x,y,vis], w: null } | null)
// Options:
//   fps, swings, view ('dtl'|'fo'), backT, downT (s), ee (early extension 0..), ott (over the top 0..1),
//   handed ('right'|'left': left = mirrored body with anatomical labels), mirror (flip the image only,
//   labels unchanged, like a front-camera selfie video), noise (px sigma), dropout (prob. a frame has no pose),
//   burst (frames lost right after the top of every swing), waggle (null|'pause'|'flow'), phase (0..1 frame),
//   sequence ([{ backT, downT, theta, vis }] per swing, overrides swings/backT/downT), knee (trail knee
//   straightening 0..1 in the backswing), kneeVis (visibility of knees/ankles), lowVisSwing (index of a swing
//   whose landmarks all have visibility 0.35), walkIn / walkOut (golfer walks into / out of the frame), seed.
// makeWalk(opts) -> a person walking across the frame and standing around, no swing.

const W = 800, L = 200;
const D2R = Math.PI / 180;

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---- body model: state -> landmark array ----
// st: { view, th (hand angle, rad; 0 = address/impact, + backswing, - follow-through), hipDX, spine (deg),
//       kneeU, dx (extra hand x), hands (explicit [x,y], overrides th), bodyX (offset for walking), legPhase }
function body(st) {
  const p = new Float32Array(99);
  const set = (i, x, y, v = 0.9) => { p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = v; };
  const fo = st.view === 'fo';
  const base = fo ? 400 : 300, ox = st.bodyX || 0;
  const hip = [base + (st.hipDX || 0) + ox, 500], s = (st.spine || 0) * D2R;
  const sh = [hip[0] + L * Math.sin(s), hip[1] - L * Math.cos(s)];
  let hands = st.hands;
  if (!hands) {
    const th = st.th || 0, y = 580 - 187.6 * (1 - Math.cos(th));
    let x;
    if (fo) x = 400 - 130 * Math.sin(th) + (th >= 0 ? -1 : 1) * 40 * (1 - Math.cos(th));
    else x = th >= 0 ? 390 - 150 * Math.sin(th) - 29.5 * (1 - Math.cos(th)) : 390 - 45 * Math.sin(th) - 85 * (1 - Math.cos(th));
    hands = [x + (st.dx || 0) + ox, y];
  }
  const kv = st.kneeVis ?? 0.9;
  if (fo) {
    // camera faces the golfer: a right-hander's left side (lead, target side) is image right
    set(23, hip[0] + 48, hip[1]); set(24, hip[0] - 48, hip[1]);
    set(11, sh[0] + 80, sh[1]); set(12, sh[0] - 80, sh[1]);
    set(0, sh[0], sh[1] - 60);
    set(15, hands[0] + 3, hands[1]); set(16, hands[0] - 3, hands[1]);
    set(13, (sh[0] + 80 + hands[0]) / 2, (sh[1] + hands[1]) / 2); set(14, (sh[0] - 80 + hands[0]) / 2, (sh[1] + hands[1]) / 2);
    set(25, 465 + ox, 620, kv); set(26, 335 + ox, 620, kv); set(27, 470 + ox, 740, kv); set(28, 330 + ox, 740, kv);
  } else {
    set(23, hip[0] - 10, hip[1]); set(24, hip[0] + 10, hip[1]);
    set(11, sh[0] - 12, sh[1]); set(12, sh[0] + 12, sh[1]);
    set(0, sh[0] + 40, sh[1] - 60);
    set(15, hands[0], hands[1]); set(16, hands[0] + 5, hands[1]);
    set(13, (sh[0] + hands[0]) / 2, (sh[1] + hands[1]) / 2); set(14, (sh[0] + hands[0]) / 2, (sh[1] + hands[1]) / 2);
    const kx = 300 + ox + 30 * (1 - (st.kneeU || 0)), lp = st.legPhase;
    const ank = lp === undefined ? [300 + ox, 300 + ox] : [300 + ox + 40 * Math.sin(lp), 300 + ox - 40 * Math.sin(lp)];
    // trail (right) knee is nearer the camera from down the line
    set(25, lp === undefined ? kx : ank[0] + 15, 620, kv * 0.8); set(26, lp === undefined ? kx : ank[1] + 15, 620, kv);
    set(27, ank[0], 740, kv * 0.8); set(28, ank[1], 740, kv);
  }
  return p;
}

const ease = s => (1 - Math.cos(Math.PI * s)) / 2;

// Timeline of segments { dur, at(s) -> state }; sampled later.
function swingSegments(o, k, sw) {
  const fo = o.view === 'fo', th = (sw.theta ?? 150) * D2R, thF = 150 * D2R;
  const backT = sw.backT ?? o.backT, downT = sw.downT ?? o.downT, ft = thF * downT / th;
  const ee = o.ee, v = o.view, extra = { kneeVis: o.kneeVis, vis: sw.vis };
  const st = (x) => ({ view: v, ...extra, ...x });
  // face-on body: spine tilt away from target and hip shift
  const foB = (spine, hipDX) => (fo ? { spine, hipDX } : {});
  const dtl = (u) => (fo ? {} : { spine: 35 - ee * 40 * u, hipDX: ee * L * u });
  const seg = [];
  seg.push({ dur: 1.5, at: () => st({ th: 0, ...dtl(0), ...foB(-5, 0) }) });
  if (o.waggle) {
    seg.push({ dur: 1.0, at: s => st({ th: 0.25 * Math.sin(2 * Math.PI * s) ** 2, ...dtl(0), ...foB(-5, 0) }) });
    if (o.waggle === 'pause') seg.push({ dur: 0.25, at: () => st({ th: 0, ...dtl(0), ...foB(-5, 0) }) });
  }
  seg.push({ dur: backT, truth: 'address', at: s => st({ th: th * ease(s), kneeU: o.knee * ease(s), ...dtl(0), ...foB(-5 - 3 * ease(s), -6 * ease(s)) }) });
  seg.push({ dur: downT, truth: 'top', at: s => {
    const u = Math.cos(Math.PI * s / 2), bump = Math.sin(Math.PI * s);
    return st({ th: th * u, kneeU: o.knee * u, dx: fo ? 0 : (o.ott ? o.ott * 120 * bump : -16 * bump), ...dtl(s), ...foB(-8 - 7 * s, -6 + 30 * s) });
  } });
  seg.push({ dur: ft, truth: 'impact', at: s => st({ th: -thF * Math.sin(Math.PI * s / 2), ...dtl(1), ...foB(-15 + 10 * s, 24 + 39 * s) }) });
  seg.push({ dur: 0.8, at: () => st({ th: -thF, ...dtl(1), ...foB(-5, 63) }) });
  seg.push({ dur: 1.2, at: s => st({ th: -thF * (1 - ease(s)), ...dtl(1 - ease(s)), ...foB(-5, 63 * (1 - ease(s))) }) });
  return seg;
}

function walkSeg(o, from, to, dur, setupAfter) {
  return { dur, at: s => {
    const t = s * dur, bx = from + (to - from) * s, phi = 25 * D2R * Math.sin(2 * Math.PI * t);
    const shY = 300, hands = [bx + 300 + 230 * Math.sin(phi), shY + 230 * Math.cos(phi)];
    return { view: o.view, spine: 0, bodyX: bx, hands, legPhase: 2 * Math.PI * t, kneeVis: o.kneeVis, out: bx < -300 || bx > W - 300 };
  }, setupAfter };
}

function sample(segs, o) {
  const R = rng(o.seed ?? 1);
  const gauss = () => Math.sqrt(-2 * Math.log(R() || 1e-9)) * Math.cos(2 * Math.PI * R());
  const total = segs.reduce((a, s) => a + s.dur, 0);
  const n = Math.floor(total * o.fps - (o.phase || 0));
  const frames = [], truth = [];
  // truth times (seconds) of address/top/impact per swing
  let t0 = 0, cur = null;
  for (const s of segs) {
    if (s.truth === 'address') { cur = { address: t0 }; truth.push(cur); }
    if (s.truth === 'top') cur.top = t0;
    if (s.truth === 'impact') cur.impact = t0;
    s.t0 = t0; t0 += s.dur;
  }
  let si = 0;
  const swingIdxAt = t => { let k = -1; for (let i = 0; i < truth.length; i++) if (t >= truth[i].address - 2) k = i; return k; };
  for (let i = 0; i < n; i++) {
    const t = (i + (o.phase || 0)) / o.fps;
    while (si < segs.length - 1 && t >= segs[si].t0 + segs[si].dur) si++;
    const sg = segs[si], st = sg.at(clamp01((t - sg.t0) / sg.dur));
    if (st.out || R() < (o.dropout || 0)) { frames.push(null); continue; }
    let p = st.blend ? st.blend : body(st);
    p = p.slice();
    const k = swingIdxAt(t);
    const lowVis = (o.lowVisSwing === k && truth[k] && t > truth[k].address - 0.3 && t < truth[k].impact + 0.6) || st.vis;
    for (let j = 0; j < 33; j++) {
      if (o.noise) { p[j * 3] += gauss() * o.noise; p[j * 3 + 1] += gauss() * o.noise; }
      if (lowVis && p[j * 3 + 2] > 0) p[j * 3 + 2] = typeof st.vis === 'number' ? st.vis : 0.35;
    }
    if (o.mirror || o.handed === 'left') for (let j = 0; j < 33; j++) p[j * 3] = W - p[j * 3];
    if (o.handed === 'left') { // a left-hander is the mirror image of a right-hander with anatomical labels
      const q = p.slice();
      for (const [a, b] of [[11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28]]) for (let c = 0; c < 3; c++) { p[a * 3 + c] = q[b * 3 + c]; p[b * 3 + c] = q[a * 3 + c]; }
    }
    frames.push({ p, w: null });
  }
  // burst dropouts right after each top
  if (o.burst) for (const tr of truth) { const i0 = Math.ceil(tr.top * o.fps - (o.phase || 0)); for (let i = i0 + 1; i <= i0 + o.burst && i < n; i++) frames[i] = null; }
  frames.truth = truth;
  return frames;
}
const clamp01 = v => Math.max(0, Math.min(1, v));

const DEF = { fps: 60, swings: 3, ee: 0, ott: 0, view: 'dtl', backT: 0.9, downT: 0.3, handed: 'right', mirror: false,
  noise: 0, dropout: 0, burst: 0, waggle: null, phase: 0, sequence: null, knee: 0, kneeVis: 0.9, lowVisSwing: -1,
  walkIn: false, walkOut: false, seed: 1 };

export function makeFrames(opts = {}) {
  const o = { ...DEF, ...opts };
  const seq = o.sequence || Array.from({ length: o.swings }, () => ({}));
  const segs = [];
  if (o.walkIn) {
    const w = walkSeg(o, -450, 0, 3);
    segs.push(w);
    const from = body(w.at(1)), to = body({ view: o.view, th: 0, spine: o.view === 'fo' ? -5 : 35 });
    segs.push({ dur: 1.0, at: s => ({ blend: from.map((v, i) => (i % 3 === 2 ? v : v + (to[i] - v) * ease(s))) }) });
  }
  seq.forEach((sw, k) => segs.push(...swingSegments(o, k, sw)));
  segs.push({ dur: 1.0, at: () => ({ view: o.view, th: 0, spine: o.view === 'fo' ? -5 : 35, kneeVis: o.kneeVis }) });
  if (o.walkOut) {
    const w = walkSeg(o, 0, W, 3);
    const from = body({ view: o.view, th: 0, spine: o.view === 'fo' ? -5 : 35 }), to = body(w.at(0));
    segs.push({ dur: 1.0, at: s => ({ blend: from.map((v, i) => (i % 3 === 2 ? v : v + (to[i] - v) * ease(s))) }) });
    segs.push(w);
  }
  return sample(segs, o);
}

export function makeWalk(opts = {}) {
  const o = { ...DEF, ...opts };
  const segs = [walkSeg(o, -450, 0, 3)];
  // stand around for 2 s with arms hanging and fidgeting a little, then walk out
  segs.push({ dur: 2, at: s => ({ view: o.view, spine: 0, hands: [300 + 20 * Math.sin(6 * s), 530 + 10 * Math.sin(9 * s)] }) });
  segs.push(walkSeg(o, 0, W, 3));
  return sample(segs, o);
}
