// Animated swing diagrams: "yours vs the fix" for each fault, and each drill acted out with its props.
// A 2D stick golfer seen down the line (DTL: from behind, facing right toward the ball) or face on
// (FO: facing the camera, target to the right). Pure SVG, no assets; one shared animation loop that only
// runs for diagrams on screen. Right-handed figure (the diagrams are teaching pictures, not your video).

const NS = 'http://www.w3.org/2000/svg';
const D2R = Math.PI / 180;
const ease = s => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, s)))) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
const bump = s => Math.sin(Math.PI * Math.min(1, Math.max(0, s)));
const C = { body: '#E8F1EC', fault: '#F87171', fix: '#4ADE80', club: '#CBD5E1', guide: '#F5C518', prop: '#94A3B8', ground: '#2E5446' };

// ---------------- timeline ----------------
// A motion is a list of segments; each gives the swing state at s in [0,1].
// State: { th (hand angle: + backswing, - follow-through, radians), d (downswing progress 0..1 or null), b, f }
function timeline(o) {
  const TH = (o.top ?? 150) * D2R, FT = (o.finish ?? 150) * D2R, slow = o.slow ?? 2.2;
  const backT = (o.backT ?? 0.9) * slow, downT = (o.downT ?? 0.3) * slow;
  const seg = [];
  const add = (dur, at, extra = {}) => seg.push({ dur, at, ...extra });
  const back = (from = 0, to = 1, dur = backT) => add(dur * (to - from), s => ({ ph: 'back', b: lerp(from, to, s), th: TH * ease(lerp(from, to, s)) }));
  const down = (dur = downT, to = 1) => add(dur * to, s => { const d = s * to; return { ph: 'down', d, th: TH * Math.cos(Math.PI * d / 2) }; });
  const follow = (dur = downT * 1.4) => add(dur, s => ({ ph: 'follow', f: s, th: -FT * Math.sin(Math.PI * s / 2) }));
  const hold = (dur, st) => add(dur, () => st());
  const address = () => ({ ph: 'address', th: 0 });
  const top = () => ({ ph: 'top', b: 1, th: TH });
  const fin = () => ({ ph: 'finish', f: 1, th: -FT });
  const m = o.motion || 'swing';
  hold(0.7, address);
  if (m === 'spine') { // hinge from standing with a club down the spine
    add(1.6, s => ({ ph: 'hinge', hinge: ease(s), th: 0 })); add(1.2, () => ({ ph: 'hinge', hinge: 1, th: 0 }));
    add(1.2, s => ({ ph: 'hinge', hinge: 1 - ease(s), th: 0 })); return seg;
  }
  if (m === 'continuous') {
    for (let k = 0; k < 3; k++) { back(); down(); follow(); add(backT * 1.1, s => ({ ph: 'return', f: 1 - s, th: -FT * (1 - ease(s)) })); }
    return seg;
  }
  back();
  if (m === 'pause' || m === 'squat' || m === 'pump' || m === 'trailDown') hold(m === 'pause' ? 1.3 : 0.5, top);
  if (m === 'squat') { add(0.8, s => ({ ph: 'top', b: 1, th: TH, squat: ease(s) })); hold(0.3, () => ({ ph: 'top', b: 1, th: TH, squat: 1 })); }
  if (m === 'trailDown') add(1.4, s => ({ ph: 'down', d: 0.6 * s, th: TH * Math.cos(Math.PI * 0.6 * s / 2), squat: 0 }));
  if (m === 'pump') for (let k = 0; k < 2; k++) { add(0.7, s => ({ ph: 'down', d: 0.45 * ease(s), th: TH * Math.cos(Math.PI * 0.45 * ease(s) / 2) })); add(0.7, s => ({ ph: 'down', d: 0.45 * (1 - ease(s)), th: TH * Math.cos(Math.PI * 0.45 * (1 - ease(s)) / 2) })); }
  if (m === 'turn') { hold(0.8, top); add(backT, s => ({ ph: 'back', b: 1 - ease(s), th: TH * (1 - ease(s)) })); return seg; }
  if (m === 'leadPump') for (let k = 0; k < 2; k++) add(0.9, s => ({ ph: 'top', b: 1, th: TH, pump: bump(s) }));
  down(); follow();
  if (m === 'step') add(0.9, s => ({ ph: 'finish', f: 1, th: -FT, step: ease(s) }));
  hold(m === 'hold' ? 2.4 : 0.9, m === 'step' ? () => ({ ...fin(), step: 1 }) : fin);
  add(1.0, s => ({ ph: 'return', f: 1 - s, th: -FT * (1 - ease(s)), step: m === 'step' ? 1 - ease(s) : 0 }));
  return seg;
}
const total = seg => seg.reduce((a, s) => a + s.dur, 0);
function stateAt(seg, t) {
  let t0 = 0;
  for (const s of seg) { if (t < t0 + s.dur) return s.at((t - t0) / s.dur); t0 += s.dur; }
  return seg[seg.length - 1].at(1);
}

// ---------------- body ----------------
// Fault params (0..1 each) bend the model swing: ee, postureLoss, ott, stuck, upright, hunched, headDip, headRise,
// headToward, knee, sway, headSway, reversePivot, hangBack, hipSlide, finishBack, leadArm, reverseTilt.
const ARM = 250;
function elbow(sh, hand, dirSign, len = ARM) {
  const mx = (sh[0] + hand[0]) / 2, my = (sh[1] + hand[1]) / 2, dx = hand[0] - sh[0], dy = hand[1] - sh[1];
  const d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2));
  return [mx - dy / d * h * dirSign, my + dx / d * h * dirSign];
}
// Hands and clubhead through the ten checkpoints of a real swing (P1 address, P2 shaft parallel, P3 lead arm
// parallel, P4 top, P5 lead arm parallel down, P6 shaft parallel down, P7 impact, P8 shaft parallel through,
// P9 trail arm parallel, P10 finish), traced from tour swings and scaled to this figure. The downswing has its
// own path (hands drop inside and the club shallows), so it doesn't retrace the backswing.
// Each key: [hand x, hand y, clubhead x, clubhead y].
const KEYS = {
  dtl: {
    back: [[0, [390, 580, 482, 746]], [0.33, [376, 548, 352, 592]], [0.62, [355, 420, 288, 248]], [1, [322, 222, 440, 238]]],
    down: [[0, [322, 222, 440, 238]], [0.45, [318, 440, 236, 318]], [0.75, [332, 532, 270, 500]], [1, [402, 590, 472, 744]]],
    follow: [[0, [402, 590, 472, 744]], [0.35, [372, 536, 452, 492]], [0.65, [345, 395, 302, 222]], [1, [332, 252, 214, 336]]],
  },
  fo: {
    back: [[0, [400, 580, 428, 752]], [0.33, [332, 560, 150, 552]], [0.62, [292, 420, 272, 236]], [1, [300, 254, 478, 252]]],
    down: [[0, [300, 254, 478, 252]], [0.45, [298, 420, 250, 248]], [0.75, [345, 540, 172, 520]], [1, [420, 585, 432, 752]]],
    follow: [[0, [420, 585, 432, 752]], [0.35, [482, 556, 620, 548]], [0.65, [512, 412, 534, 232]], [1, [472, 268, 332, 332]]],
  },
};
// Catmull-Rom through the keys, by fraction q of the segment (keys are [q, [values]]).
function path(keys, q) {
  q = Math.min(1, Math.max(0, q));
  let i = 1; while (i < keys.length - 1 && q > keys[i][0]) i++;
  const [qa, a] = keys[i - 1], [qb, b] = keys[i];
  const p0 = (keys[i - 2] || keys[i - 1])[1], p3 = (keys[i + 1] || keys[i])[1];
  const t = (q - qa) / (qb - qa || 1), t2 = t * t, t3 = t2 * t;
  return a.map((_, k) => 0.5 * ((2 * a[k]) + (-p0[k] + b[k]) * t + (2 * p0[k] - 5 * a[k] + 4 * b[k] - p3[k]) * t2 + (-p0[k] + 3 * a[k] - 3 * b[k] + p3[k]) * t3));
}
// Two-bone arm: the elbow on the side given by pick (a function choosing between the two solutions).
function elbowPick(sh, hand, len, pick) {
  const mx = (sh[0] + hand[0]) / 2, my = (sh[1] + hand[1]) / 2, dx = hand[0] - sh[0], dy = hand[1] - sh[1];
  const d = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, (len / 2) ** 2 - (d / 2) ** 2));
  const a = [mx - dy / d * h, my + dx / d * h], b = [mx + dy / d * h, my - dx / d * h];
  return pick(a, b) ? a : b;
}

function pose(view, st, P = {}, o = {}) {
  const fo = view === 'fo', th = st.th || 0, deg = th / D2R;
  const ph = st.ph, b = st.b ?? (ph === 'address' ? 0 : ph === 'back' || ph === 'top' ? 1 : 1);
  const d = ph === 'down' ? st.d : ph === 'follow' || ph === 'finish' || ph === 'return' ? 1 : 0; // downswing done
  const inBack = ph === 'back' || ph === 'top' ? ease(b) : ph === 'down' ? 1 - st.d : 0; // how far "into" the backswing
  const f = ph === 'follow' ? st.f : ph === 'finish' ? 1 : ph === 'return' ? st.f : 0;
  const dImp = ph === 'down' ? ease(st.d) : ph === 'follow' || ph === 'finish' ? 1 : ph === 'return' ? st.f : 0; // 0 at top, 1 from impact on
  const J = {};
  let hipDX = 0, hipDY = 0, spine, shDX = 0, headDX = 0, headDY = 0;
  const squat = (st.squat || 0) + (st.pump || 0) * 0.6;
  if (!fo) {
    spine = 35 - (P.upright || 0) * 15 + (P.hunched || 0) * 10;
    if (ph === 'hinge') spine = 35 * st.hinge;
    spine -= (P.postureLoss || 0) * 14 * inBack;
    spine -= (P.ee || 0) * 18 * dImp; hipDX += (P.ee || 0) * 62 * dImp;
    spine += (P.headDip || 0) * 10 * dImp * (1 - f * 0.7); hipDY += (P.headDip || 0) * 12 * dImp * (1 - f);
    spine -= (P.headRise || 0) * 12 * dImp; hipDY -= (P.headRise || 0) * 10 * dImp;
    hipDX += (P.headToward || 0) * 28 * dImp; spine += (P.headToward || 0) * 5 * dImp;
    hipDY += squat * 14; hipDX -= squat * 6;
    if (f > 0) { spine -= 22 * f * (1 - (P.ee || 0)); hipDX += 8 * f; } // stand up into the finish
  } else {
    // face on: hips shift toward the target (image right) through the swing, spine tilts away from it
    hipDX = -6 * inBack + (dImp * 30 + f * 33) * (ph === 'back' || ph === 'top' ? 0 : 1);
    spine = -5 - 3 * inBack - 7 * dImp * (1 - f) + 10 * f * 0;
    if (ph === 'back' || ph === 'top') hipDX = -6 * ease(b);
    hipDX -= (P.sway || 0) * 62 * inBack;
    shDX -= (P.sway || 0) * 30 * inBack + (P.headSway || 0) * 55 * inBack;
    spine += (P.reversePivot || 0) * 20 * inBack;
    if (P.hangBack) { hipDX = lerp(hipDX, -6 + 4 * dImp, P.hangBack); spine -= 14 * P.hangBack * dImp; }
    if (P.hipSlide) { hipDX += 60 * P.hipSlide * dImp; spine -= 12 * P.hipSlide * dImp * (1 - f); }
    if (P.finishBack) { hipDX = lerp(hipDX, 8 * dImp, P.finishBack * f); spine -= 18 * P.finishBack * f; }
    spine += (P.reverseTilt || 0) * 18 * dImp * (1 - f);
    hipDY += squat * 12;
    if (st.pump) hipDX += 14 * st.pump;
  }
  const s = spine * D2R, base = fo ? 400 : 300;
  const hip = [base + hipDX, 500 + hipDY];
  const sh = [hip[0] + 200 * Math.sin(s) + shDX, hip[1] - 200 * Math.cos(s)];
  J.hip = hip; J.sh = sh;
  // hands and clubhead from the checkpoint paths
  const K = KEYS[view], full = 150;
  let hc;
  if (ph === 'address' || ph === 'hinge') hc = K.back[0][1].slice();
  else if (ph === 'back' || ph === 'top') hc = path(K.back, deg / full);
  else if (ph === 'down') {
    const topQ = (o.top ?? 150) / full, from = path(K.back, topQ), dd = st.d;
    hc = path(K.down, dd);
    const k = Math.pow(1 - dd, 2); // a shorter backswing: start from where the hands actually are
    hc = hc.map((v, i) => v + (from[i] - K.down[0][1][i]) * k);
  } else hc = path(K.follow, (f || 0) * ((o.finish ?? 150) / full));
  let [hx, hy] = hc;
  let cx = hc[2] - hc[0], cy = hc[3] - hc[1]; // club vector, hands to head
  hx += hipDX * (fo ? 0.6 : 0.8) + shDX * 0.5; hy += hipDY;
  if (!fo && ph === 'down') { // over the top: hands out toward the ball, club steep; stuck: hands behind, club flat
    const w = bump(st.d);
    hx += ((P.ott || 0) * 95 - (P.stuck || 0) * 55) * w; hy += (-(P.ott || 0) * 20 + (P.stuck || 0) * 25) * w;
    const rot = (-(P.ott || 0) * 30 + (P.stuck || 0) * 24) * w * D2R, c = Math.cos(rot), sn = Math.sin(rot);
    [cx, cy] = [cx * c - cy * sn, cx * sn + cy * c];
  }
  if (fo && P.leadArm) { const k = P.leadArm * inBack ** 2 * 0.32; hx = lerp(hx, sh[0] + 40, k); hy = lerp(hy, sh[1] + 30, k); const r = 30 * P.leadArm * inBack ** 2 * D2R; [cx, cy] = [cx * Math.cos(r) - cy * Math.sin(r), cx * Math.sin(r) + cy * Math.cos(r)]; }
  if (ph === 'hinge') { hx = lerp(330, 390, st.hinge); hy = lerp(560, 580, st.hinge); }
  if (o.arms === 'chest') { hx = sh[0] + (fo ? 0 : 18); hy = sh[1] + 45; }
  J.hand = [hx, hy];
  // shoulders / head
  if (fo) { // shoulders look narrower as they turn away and back through; lead shoulder works down going back
    const turn = ph === 'back' || ph === 'top' ? 0.75 * ease(Math.min(1, deg / full)) : ph === 'down' ? 0.75 * (1 - ease(st.d)) * ((o.top ?? 150) / full) : 0.6 * (f || 0);
    const w = 80 * (1 - 0.55 * turn), tilt = (ph === 'back' || ph === 'top' ? 14 : ph === 'down' ? 14 * (1 - st.d) - 10 * st.d : -10 * (1 - (f || 0))) * turn / 0.75;
    J.shL = [sh[0] + w, sh[1] + tilt]; J.shR = [sh[0] - w, sh[1] - tilt]; J.head = [sh[0] + headDX, sh[1] - 62 + headDY]; }
  else {
    J.shL = [sh[0] - 10, sh[1]]; J.shR = [sh[0] + 10, sh[1]];
    const hu = P.hunched || 0;
    J.head = [sh[0] + 38 + hu * 14 + headDX, sh[1] - 58 + hu * 16 + headDY];
  }
  J.hipL = fo ? [hip[0] + 48, hip[1]] : [hip[0] - 8, hip[1]];
  J.hipR = fo ? [hip[0] - 48, hip[1]] : [hip[0] + 8, hip[1]];
  // legs
  const step = st.step || 0;
  if (fo) {
    const fw = o.feet === 'together' ? 0.3 : 1;
    J.ankL = [400 + 70 * fw, 740]; J.ankR = [400 - 70 * fw, 740];
    const trailUp = f * (P.finishBack ? 1 - P.finishBack : 1);
    J.ankR = [lerp(J.ankR[0], J.ankR[0] + 35, trailUp) + step * 150, 740 - 22 * trailUp];
    if (o.heelLift) J.ankL = [J.ankL[0] - 6 * inBack, 740 - 14 * inBack];
    J.kneeL = [lerp(J.hipL[0], J.ankL[0], 0.5) + 6 + squat * 18, lerp(J.hipL[1], J.ankL[1], 0.5)];
    J.kneeR = [lerp(J.hipR[0], J.ankR[0], 0.5) - 4 - squat * 18 + trailUp * 40, lerp(J.hipR[1], J.ankR[1], 0.5)];
  } else {
    const kneeU = (P.knee || 0) * inBack;
    J.ankL = [292, 740]; J.ankR = [300, 742];
    J.kneeL = [330 + hipDX * 0.3 + squat * 8, 620 + hipDY * 0.5]; J.kneeR = [300 + 30 * (1 - kneeU) + hipDX * 0.3 + squat * 8, 620 + hipDY * 0.5];
    if (f > 0) J.kneeR = [J.kneeR[0] + 22 * f, J.kneeR[1] - 4 * f];
  }
  // arms. Seen in 2D an arm looks shorter when it points toward or away from the camera, so the elbows don't
  // absorb distance: the lead arm stays straight through impact and folds only into the finish; the trail arm
  // folds going back (elbow pointing at the ground at the top), straightens through impact, folds again at the end.
  const qB = ph === 'back' || ph === 'top' ? ease(Math.min(1, deg / full)) : 0;
  const trailFold = ph === 'back' || ph === 'top' ? qB : ph === 'down' ? Math.pow(1 - st.d, 1.6) * ((o.top ?? 150) / full) : ph === 'follow' || ph === 'finish' || ph === 'return' ? Math.max(0, ((f || 0) - 0.55) / 0.45) * 0.8 : 0;
  const leadFold = ph === 'follow' || ph === 'finish' || ph === 'return' ? Math.pow(f || 0, 2) * 0.9 : 0;
  const lower = (a2, b2) => a2[1] > b2[1];
  const bent = (sh0, hand, fold) => { const dd = Math.hypot(hand[0] - sh0[0], hand[1] - sh0[1]); return elbowPick(sh0, hand, dd * (1 + 0.42 * fold) + 2, lower); };
  J.elL = bent(J.shL, J.hand, leadFold + (fo && P.leadArm ? P.leadArm * inBack ** 2 * 0.8 : 0));
  J.elR = bent(J.shR, [J.hand[0] + (fo ? -4 : 5), J.hand[1] + 4], trailFold);
  const len = Math.hypot(cx, cy);
  J.clubAng = Math.atan2(cy, cx) / D2R;
  J.head2 = [J.hand[0] + cx, J.hand[1] + cy];
  if (ph === 'hinge' || o.arms === 'chest') J.head2 = null;
  J.spine = spine; J.fo = fo;
  return J;
}

// ---------------- drawing ----------------
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }

function makeFigure(g, color, opts) {
  const F = {};
  const line = (w, c = color) => el('line', { stroke: c, 'stroke-width': w, 'stroke-linecap': 'round' }, g);
  F.trail = el('polyline', { fill: 'none', stroke: color, 'stroke-width': 4, 'stroke-opacity': 0.35, 'stroke-linejoin': 'round' }, g);
  F.club = line(5, C.club);
  F.legs = [line(15), line(15), line(13), line(13)];
  F.torso = el('path', { fill: 'none', stroke: color, 'stroke-width': 20, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
  F.hips = line(16);
  F.neck = line(12);
  F.feet = [line(10), line(10)];
  F.butt = el('circle', { r: 17, fill: color }, g);
  F.shoulders = line(16);
  F.arms = [line(11), line(10), line(11), line(10)];
  F.headC = el('circle', { r: 30, fill: color }, g);
  F.hand = el('circle', { r: 9, fill: color }, g);
  F.chestClub = line(5, C.club);
  F.splitHand = el('circle', { r: 8, fill: color, opacity: 0 }, g);
  F.hl = el('circle', { r: 0, fill: 'none', stroke: C.guide, 'stroke-width': 4, opacity: 0 }, g);
  F.color = color; F.pts = [];
  return F;
}
const set = (e, a) => { for (const k in a) e.setAttribute(k, a[k]); };
const L = (e, p, q) => set(e, { x1: p[0], y1: p[1], x2: q[0], y2: q[1] });

function drawFigure(F, J, o, P) {
  L(F.legs[0], J.hipL, J.kneeL); L(F.legs[1], J.hipR, J.kneeR); L(F.legs[2], J.kneeL, J.ankL); L(F.legs[3], J.kneeR, J.ankR);
  const mid = [(J.hip[0] + J.sh[0]) / 2, (J.hip[1] + J.sh[1]) / 2];
  const bulge = !J.fo ? (P.hunched || 0) * 26 + 6 : 0;
  set(F.torso, { d: `M${J.hip[0]},${J.hip[1]} Q${mid[0] - bulge * 0.4},${mid[1] - bulge} ${J.sh[0]},${J.sh[1]}` });
  L(F.hips, J.hipL, J.hipR); L(F.shoulders, J.shL, J.shR);
  L(F.neck, J.sh, [lerp(J.sh[0], J.head[0], 0.6), lerp(J.sh[1], J.head[1], 0.6)]);
  if (J.fo) { L(F.feet[0], J.ankL, [J.ankL[0] + 22, J.ankL[1] + 6]); L(F.feet[1], J.ankR, [J.ankR[0] - 22, J.ankR[1] + 6]); F.butt.style.display = 'none'; }
  else { L(F.feet[0], J.ankL, [J.ankL[0] + 40, J.ankL[1] + 4]); L(F.feet[1], J.ankR, [J.ankR[0] + 40, J.ankR[1] + 4]); set(F.butt, { cx: J.hip[0] - 12, cy: J.hip[1] + 4 }); }
  const trailOff = o.leadArmOnly;
  L(F.arms[0], J.shL, J.elL); L(F.arms[1], J.elL, J.hand);
  if (trailOff) { const c = [J.sh[0] + (J.fo ? -10 : 20), J.sh[1] + 50]; L(F.arms[2], J.shR, [lerp(J.shR[0], c[0], 0.5), c[1] - 10]); L(F.arms[3], [lerp(J.shR[0], c[0], 0.5), c[1] - 10], c); }
  else { L(F.arms[2], J.shR, J.elR); L(F.arms[3], J.elR, J.hand); }
  set(F.headC, { cx: J.head[0], cy: J.head[1] });
  set(F.hand, { cx: J.hand[0], cy: J.hand[1] });
  if (J.head2) { F.club.style.display = ''; L(F.club, J.hand, J.head2); } else F.club.style.display = 'none';
  if (o.arms === 'chest') { // club held across the chest: shows where the shoulders point
    const k = J.inBack ?? 0, a = J.fo ? lerp(0, 35, k) * D2R : lerp(0, 1, k), c = [J.sh[0] + (J.fo ? 0 : 8), J.sh[1] + 30];
    const v = J.fo ? [Math.cos(a) * 110, Math.sin(a) * 110] : [lerp(18, 80, k), lerp(4, 95, k)];
    F.chestClub.style.display = ''; L(F.chestClub, [c[0] - v[0], c[1] - v[1]], [c[0] + v[0], c[1] + v[1]]);
  } else F.chestClub.style.display = 'none';
  if (o.split && J.head2) { const p = [lerp(J.hand[0], J.head2[0], 0.12), lerp(J.hand[1], J.head2[1], 0.12)]; set(F.splitHand, { cx: p[0], cy: p[1], opacity: 1 }); }
  if (o.trail) { F.pts.push(J.hand.map(Math.round).join(',')); if (F.pts.length > 70) F.pts.shift(); set(F.trail, { points: F.pts.join(' ') }); }
}

// guides: drawn once from the address pose of the fixed swing
function drawGuides(g, view, kind, A, T) {
  const dash = { stroke: C.guide, 'stroke-width': 3, 'stroke-dasharray': '10 8', fill: 'none' };
  const vline = x => el('line', { x1: x, y1: 250, x2: x, y2: 760, ...dash }, g);
  switch (kind) {
    case 'wallBehind': vline(A.hip[0] - 31); break;
    case 'spineLine': el('line', { x1: A.hip[0] - (A.sh[0] - A.hip[0]) * 0.2, y1: A.hip[1] + (A.hip[1] - A.sh[1]) * 0.2, x2: A.head[0] + 20, y2: A.head[1] - 40, ...dash }, g); break;
    case 'headRing': el('circle', { cx: A.head[0], cy: A.head[1], r: 40, ...dash }, g); break;
    case 'plane': { const ball = view === 'fo' ? [430, 745] : [470, 745], dx = A.hand[0] - ball[0], dy = A.hand[1] - ball[1]; el('line', { x1: ball[0] - dx * 0.15, y1: ball[1] - dy * 0.15, x2: ball[0] + dx * 2.6, y2: ball[1] + dy * 2.6, ...dash }, g); break; }
    case 'trailHip': vline(A.hipR[0] - 22); break;
    case 'leadHip': vline(A.hipL[0] + 22); break;
    case 'headLine': vline(A.head[0]); break;
    case 'ballLine': vline(view === 'fo' ? 430 : 470); break;
  }
}

function drawProps(g, view, props = [], A) {
  const P = { stroke: C.prop, 'stroke-width': 6, fill: 'none', 'stroke-linecap': 'round' };
  const ball = view === 'fo' ? [430, 742] : [470, 742];
  for (const p of props) {
    switch (p) {
      case 'wall': el('rect', { x: A.hip[0] - 62, y: 280, width: 26, height: 480, fill: '#334155', stroke: C.prop, 'stroke-width': 2 }, g); break;
      case 'chair': el('path', { d: `M${A.hip[0] - 40},${A.hip[1] - 70} L${A.hip[0] - 40},740 M${A.hip[0] - 40},610 L${A.hip[0] - 110},610 L${A.hip[0] - 110},740`, ...P }, g); break;
      case 'headWall': { const x = A.head[0] + 34; el('rect', { x, y: 180, width: 24, height: 300, fill: '#334155', stroke: C.prop, 'stroke-width': 2 }, g); el('rect', { x: x - 10, y: A.head[1] - 18, width: 10, height: 36, rx: 4, fill: '#E2E8F0' }, g); break; }
      case 'wallToes': el('rect', { x: 372, y: 250, width: 22, height: 510, fill: '#334155', stroke: C.prop, 'stroke-width': 2 }, g); break;
      case 'stickTrail': el('line', { x1: A.hipR[0] - 34, y1: 360, x2: A.hipR[0] - 34, y2: 760, ...P, stroke: '#F5C518' }, g); break;
      case 'stickLead': el('line', { x1: A.hipL[0] + 34, y1: 360, x2: A.hipL[0] + 34, y2: 760, ...P, stroke: '#F5C518' }, g); break;
      case 'gateOut': el('rect', { x: ball[0] + 28, y: 722, width: 34, height: 22, rx: 9, fill: '#DC2626' }, g); break;
      case 'gateIn': el('rect', { x: ball[0] - 66, y: 726, width: 32, height: 20, rx: 8, fill: '#DC2626' }, g); break;
      case 'heelGate': el('circle', { cx: ball[0] - 34, cy: 744, r: 9, fill: '#fff', stroke: '#DC2626', 'stroke-width': 3 }, g); break;
      case 'towel': el('rect', { x: ball[0] - 80, y: 738, width: 44, height: 10, rx: 3, fill: '#F1F5F9' }, g); break;
      case 'teeFwd': el('path', { d: `M${ball[0] + 60},748 l0,-12 m-6,0 l12,0`, stroke: '#F5C518', 'stroke-width': 4 }, g); break;
      case 'lowLine': el('line', { x1: ball[0], y1: 752, x2: ball[0], y2: 736, stroke: '#F5C518', 'stroke-width': 4 }, g); el('rect', { x: ball[0] + 2, y: 746, width: 44, height: 6, rx: 3, fill: '#7C5A2B', opacity: 0.8 }, g); break;
      case 'ballFoot': el('circle', { cx: view === 'fo' ? 314 : 284, cy: 736, r: 8, fill: '#fff' }, g); break;
      case 'board': el('rect', { x: 296, y: 740, width: 60, height: 8, rx: 2, fill: '#A16207' }, g); break;
      case 'spineClub': break; // drawn per frame
      case 'circle': el('ellipse', { cx: A.head[0], cy: 760, rx: 50, ry: 12, stroke: '#F5C518', 'stroke-width': 3, fill: 'none' }, g); break;
    }
  }
}

// ---------------- specs ----------------
// Fault comparisons: P = the fault exaggerated just enough to see; guide = reference line; watch = caption.
const FAULT_ANIM = {
  early_extension: { view: 'dtl', P: { ee: 1 }, guides: ['wallBehind'], watch: 'Watch the hips against the line: yours move toward the ball and you stand up; the fix keeps the backside on the line.' },
  posture_loss_backswing: { view: 'dtl', P: { postureLoss: 1 }, guides: ['spineLine', 'headRing'], watch: 'Watch the spine line at the top: yours lifts off it; the fix keeps the same forward bend.' },
  over_the_top: { view: 'dtl', P: { ott: 1 }, guides: ['plane'], trail: true, watch: 'Watch the hands on the way down: yours come out over the line toward the ball; the fix drops them under it.' },
  stuck_inside: { view: 'dtl', P: { stuck: 1 }, guides: ['plane'], trail: true, watch: 'Watch the hands on the way down: yours drop far behind you; the fix comes down in front of the chest.' },
  tempo_quick: { view: 'dtl', P: {}, tempo: [0.5, 0.3], watch: 'Same downswing speed, different backswing: about 3 beats back to 1 down. Yours rushes the backswing.' },
  tempo_slow: { view: 'dtl', P: {}, tempo: [1.5, 0.3], watch: 'About 3 beats back to 1 down. Yours takes too long going back and loses rhythm.' },
  tempo_inconsistent: { view: 'dtl', P: {}, tempo: [0.6, 0.3], tempoAlt: [1.3, 0.3], watch: 'The fix repeats the same 3:1 rhythm every swing; yours changes from swing to swing.' },
  setup_upright: { view: 'dtl', P: { upright: 1 }, guides: ['spineLine'], static: true, watch: 'At address: bend forward from the hips until the arms hang straight down from the shoulders.' },
  setup_hunched: { view: 'dtl', P: { hunched: 1 }, guides: ['spineLine'], static: true, watch: 'At address: a straight back from tailbone to head, not a rounded upper back.' },
  head_dip: { view: 'dtl', P: { headDip: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours drops toward the ground on the way down.' },
  head_rise: { view: 'dtl', P: { headRise: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours lifts before impact.' },
  head_toward_ball: { view: 'dtl', P: { headToward: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours moves toward the ball in the downswing.' },
  trail_knee_straightens: { view: 'dtl', P: { knee: 1 }, guides: [], watch: 'Watch the trail (back) knee: yours straightens going back; the fix keeps its flex to the top.' },
  hip_sway: { view: 'fo', P: { sway: 1 }, guides: ['trailHip'], watch: 'Watch the trail hip against the line: yours slides past it; the fix turns in place.' },
  head_sway: { view: 'fo', P: { headSway: 1 }, guides: ['headLine'], watch: 'Watch the head against the line: yours drifts away from the target going back.' },
  reverse_pivot: { view: 'fo', P: { reversePivot: 1 }, guides: ['headLine'], watch: 'At the top: yours leans toward the target; the fix has the chest over the trail thigh.' },
  hanging_back: { view: 'fo', P: { hangBack: 1 }, guides: ['leadHip', 'ballLine'], watch: 'Through impact: the fix moves the hips toward the target; yours stays back.' },
  hip_slide: { view: 'fo', P: { hipSlide: 1 }, guides: ['leadHip'], watch: 'Watch the lead hip against the line: yours slides past it; the fix turns and posts up.' },
  finish_on_back_foot: { view: 'fo', P: { finishBack: 1 }, guides: ['leadHip'], watch: 'In the finish: the fix is balanced on the lead foot with the trail toe down; yours falls back.' },
  lead_arm_collapse: { view: 'fo', P: { leadArm: 1 }, guides: [], watch: 'Watch the lead (left) arm at the top: yours folds; the fix keeps it long.' },
  reverse_tilt_impact: { view: 'fo', P: { reverseTilt: 1 }, guides: ['headLine'], watch: 'At impact: the fix has the trail shoulder lower and the head behind the ball; yours tilts toward the target.' },
  limited_turn: { view: 'fo', P: {}, top: 105, fixTop: 150, guides: [], watch: 'Watch how far the hands go: yours stop short; the fix completes the turn.' },
};

// Drills, by name: motion + props (+ a figure option). Drills that are stretches or checklists have no animation.
const DRILL_ANIM = {
  'Chair / wall tush drill': { view: 'dtl', props: ['chair'], guides: ['wallBehind'] },
  'Lead-heel squat start': { view: 'fo', motion: 'squat' },
  'Wall-at-the-toes check': { view: 'dtl', props: ['wallToes'], motion: 'trailDown' },
  'Club across the chest turns': { view: 'dtl', motion: 'turn', arms: 'chest', guides: ['wallBehind'] },
  'Head-on-the-wall turns': { view: 'dtl', motion: 'turn', props: ['headWall'] },
  'Three-quarter ball striking': { view: 'dtl', top: 110, motion: 'pause' },
  'Headcover gate outside the ball': { view: 'dtl', props: ['gateOut'], trail: true, guides: ['plane'] },
  'Pump drill': { view: 'dtl', motion: 'pump', trail: true },
  'Feet-together swings': { view: 'fo', feet: 'together', top: 115 },
  'Inside gate': { view: 'dtl', props: ['gateIn'], trail: true, guides: ['plane'] },
  'Split-hand drill': { view: 'fo', split: true, top: 95, finish: 95 },
  'Hold-the-finish turns': { view: 'fo', motion: 'hold' },
  'Hold the finish': { view: 'fo', motion: 'hold' },
  'Metronome tempo': { view: 'dtl', metronome: true, slow: 1.6 },
  'Metronome block': { view: 'dtl', metronome: true, slow: 1.6 },
  'Pause at the top': { view: 'dtl', motion: 'pause' },
  'Continuous swings': { view: 'fo', motion: 'continuous', slow: 1.6 },
  'Club down the spine': { view: 'dtl', motion: 'spine', props: ['spineClub'] },
  'Head-on-the-wall downswings': { view: 'dtl', motion: 'trailDown', props: ['headWall'] },
  'Low-point line': { view: 'fo', props: ['lowLine'] },
  'Toes-up drill': { view: 'dtl', props: ['board'], top: 95, finish: 95 },
  'Heel-strike gate': { view: 'dtl', props: ['heelGate'] },
  'Ball under trail foot': { view: 'fo', props: ['ballFoot'], motion: 'turn', top: 150 },
  'Stick outside the trail hip': { view: 'fo', props: ['stickTrail'], motion: 'turn' },
  'Stick outside lead hip': { view: 'fo', props: ['stickLead'] },
  'Shadow drill': { view: 'fo', props: ['circle'], motion: 'turn', guides: ['headLine'] },
  'Club-across-shoulders tilt check': { view: 'fo', motion: 'turn', arms: 'chest' },
  'Step-through drill': { view: 'fo', motion: 'step' },
  'Towel behind the ball': { view: 'fo', props: ['towel'] },
  'Lead-foot pressure pump': { view: 'fo', motion: 'leadPump' },
  'Lead-leg post': { view: 'fo', top: 95, finish: 100, guides: ['leadHip'] },
  'Three-quarter "width" swings': { view: 'fo', top: 115, motion: 'pause' },
  'Lead-arm-only swings': { view: 'fo', leadArmOnly: true, top: 95, finish: 95 },
  'Tee-forward driver drill': { view: 'fo', props: ['teeFwd'], guides: ['headLine'] },
  'Trail-shoulder-down rehearsal': { view: 'fo', motion: 'trailDown', guides: ['headLine'] },
  'Lead-heel-lift turns': { view: 'fo', motion: 'turn', heelLift: true },
  'Trail-foot step-back': { view: 'fo', feet: 'together' },
  'Trail-foot flare': { view: 'fo', motion: 'turn' },
};

export const hasFaultAnim = id => !!FAULT_ANIM[id];
export const hasDrillAnim = name => !!DRILL_ANIM[name];

// ---------------- players ----------------
const VB = { dtl: [195, 150, 390, 625], fo: [205, 150, 410, 625] };
const players = new Set();
let raf = 0;
const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { for (const e of es) if (e.target.__anim) e.target.__anim.visible = e.isIntersecting; tick(); }) : null;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function tick() {
  if (raf) return;
  raf = requestAnimationFrame(function loop(now) {
    raf = 0; let any = false;
    for (const p of players) {
      if (!p.root.isConnected) { players.delete(p); io && io.unobserve(p.root); continue; }
      if (!p.visible || p.paused) continue;
      p.render(now / 1000); any = true;
    }
    if (any) tick();
  });
}

function player(root, build) {
  const p = build();
  p.root = root; p.visible = !io; p.paused = reduced(); p.t0 = null;
  root.__anim = p; players.add(p); io && io.observe(root);
  const btn = root.querySelector('.anim-play');
  const sync = () => { if (btn) btn.textContent = p.paused ? '▶ Play' : '❚❚ Pause'; };
  btn && btn.addEventListener('click', () => { p.paused = !p.paused; p.t0 = null; sync(); tick(); });
  sync(); p.render(p.stillT ?? 0, true); tick();
}

function buildScene(svg, view, ox, spec, P, color, label) {
  const g = el('g', { transform: `translate(${ox},0)` }, svg);
  el('line', { x1: VB[view][0] - 40, y1: 752, x2: VB[view][0] + VB[view][2] + 40, y2: 752, stroke: C.ground, 'stroke-width': 4 }, g);
  const ball = view === 'fo' ? [430, 742] : [470, 742];
  const A = pose(view, { ph: 'address', th: 0 }, P, spec);
  drawProps(g, view, spec.props, A);
  for (const k of spec.guides || []) drawGuides(g, view, k, A);
  el('circle', { cx: ball[0], cy: ball[1], r: 9, fill: '#fff' }, g);
  let spineClub = null;
  if ((spec.props || []).includes('spineClub')) spineClub = el('line', { stroke: '#F5C518', 'stroke-width': 6, 'stroke-linecap': 'round' }, g);
  const F = makeFigure(g, color, spec);
  if (label) el('text', { x: VB[view][0] + 16, y: VB[view][1] + 40, 'text-anchor': 'start', fill: color, 'font-size': 34, 'font-weight': 700, 'font-family': 'system-ui, sans-serif' }, g).textContent = label;
  return { F, spineClub, g };
}

function frameFor(seg, t) { const T = total(seg); return stateAt(seg, ((t % T) + T) % T); }

function mountFault(root, id) {
  const spec = FAULT_ANIM[id]; if (!spec) return;
  const view = spec.view, [x0, y0, w, h] = VB[view];
  root.innerHTML = `<svg viewBox="${x0} ${y0} ${w * 2} ${h}" role="img" aria-label="Animation: your swing with this fault next to the corrected swing"></svg><div class="anim-bar"><button class="btn small anim-play" type="button"></button><span class="muted small">${spec.watch.replace(/[&<>]/g, '')}</span></div>`;
  const svg = root.querySelector('svg');
  el('rect', { x: x0 + w - 1, y: y0 + 20, width: 2, height: h - 40, fill: '#ffffff22' }, svg);
  const mk = (P, color, label, ox, tmp) => ({ ...buildScene(svg, view, ox, { ...spec, ...tmp }, P, color, label), P, tmp: { ...spec, ...tmp } });
  const yours = mk(spec.P, C.fault, 'Yours', 0, spec.top ? { top: spec.top } : {});
  const fix = mk({}, C.fix, 'The fix', w, spec.fixTop ? { top: spec.fixTop } : {});
  const segOf = (s, tmp) => timeline({ ...s, ...tmp, backT: tmp.tempo ? tmp.tempo[0] : undefined, downT: tmp.tempo ? tmp.tempo[1] : undefined, slow: spec.tempo ? 1.4 : 2.2 });
  const segFix = segOf(spec, { top: spec.fixTop, tempo: spec.tempo ? [0.9, 0.3] : null });
  let segY = segOf(spec, { top: spec.top, tempo: spec.tempo });
  const segY2 = spec.tempoAlt ? segOf(spec, { top: spec.top, tempo: spec.tempoAlt }) : null;
  // both sides loop on the longer timeline so they start together
  const T = Math.max(total(segFix), total(segY), segY2 ? total(segY2) : 0) + 0.3;
  const stillSt = spec.static ? { ph: 'address', th: 0 } : null;
  const p = {
    stillT: 0,
    render(t, still) {
      if (this.t0 === null || still) this.t0 = t;
      const tt = (t - this.t0) % (segY2 ? 2 * T : T), alt = segY2 && tt >= T, lt = tt % T;
      const sY = stillSt || stateAt(alt ? segY2 : segY, Math.min(lt, total(alt ? segY2 : segY) - 1e-3));
      const sF = stillSt || stateAt(segFix, Math.min(lt, total(segFix) - 1e-3));
      for (const [side, st] of [[yours, sY], [fix, sF]]) { const J = pose(view, st, side.P, side.tmp); J.inBack = st.ph === 'back' ? ease(st.b) : st.ph === 'top' ? 1 : 0; drawFigure(side.F, J, side.tmp, side.P); }
      if (lt < 0.05) { yours.F.pts = []; fix.F.pts = []; }
    },
  };
  player(root, () => p);
}

function mountDrill(root, name) {
  const spec = DRILL_ANIM[name]; if (!spec) return;
  const view = spec.view, [x0, y0, w, h] = VB[view];
  root.innerHTML = `<svg viewBox="${x0} ${y0} ${w} ${h}" role="img" aria-label="Animation of the drill"></svg><div class="anim-bar"><button class="btn small anim-play" type="button"></button>${spec.metronome ? '<span class="beats" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : ''}<span class="muted small">${view === 'fo' ? 'Face on' : 'Down the line'}</span></div>`;
  const svg = root.querySelector('svg');
  const sc = buildScene(svg, view, 0, spec, {}, C.fix, '');
  const seg = timeline(spec), T = total(seg);
  const beats = [...root.querySelectorAll('.beats i')];
  const backT = 0.9 * (spec.slow ?? 2.2), downT = 0.3 * (spec.slow ?? 2.2);
  player(root, () => ({
    stillT: 0,
    render(t, still) {
      if (this.t0 === null || still) this.t0 = t;
      const lt = (t - this.t0) % T, st = stateAt(seg, Math.min(lt, T - 1e-3));
      const J = pose(view, st, {}, spec); J.inBack = st.ph === 'back' ? ease(st.b) : st.ph === 'top' ? 1 : st.ph === 'down' ? 1 - st.d : 0;
      drawFigure(sc.F, J, spec, {});
      if (sc.spineClub) { const ang = (90 + (J.spine)) * D2R, dir = [Math.sin(J.spine * D2R), -Math.cos(J.spine * D2R)], base = [J.hip[0] - 34 * Math.cos(J.spine * D2R) - 10, J.hip[1] - 34 * Math.sin(J.spine * D2R) + 30]; L(sc.spineClub, base, [base[0] + dir[0] * 330, base[1] + dir[1] * 330]); void ang; }
      if (beats.length) { // 3 beats back, 1 down: light the beat in progress
        const a = 0.7, k = lt < a ? -1 : lt < a + backT ? Math.floor((lt - a) / (backT / 3)) : lt < a + backT + downT ? 3 : -1;
        beats.forEach((b, i) => b.classList.toggle('on', i === k));
      }
      if (lt < 0.05) sc.F.pts = [];
    },
  }));
}

// Find [data-anim] placeholders under root and start them. "fault:<id>" or "drill:<name>".
export function mountAll(root) {
  for (const n of root.querySelectorAll('[data-anim]:not([data-mounted])')) {
    n.setAttribute('data-mounted', '1');
    const v = n.getAttribute('data-anim'), i = v.indexOf(':'), kind = v.slice(0, i), key = v.slice(i + 1);
    try { kind === 'fault' ? mountFault(n, key) : mountDrill(n, key); } catch (e) { console.error(e); n.remove(); }
  }
}
