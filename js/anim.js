// Animated swing diagrams: "yours vs the fix" for each fault, and each drill acted out with its props.
// A jointed 3D golfer seen down the line (DTL: from behind, facing right toward the ball) or face on
// (FO: facing the camera, target to the right). The golfer is a real body mesh drawn with WebGL (human3d.js); a simple
// SVG figure stands in when that can't run. One shared animation loop that only runs for diagrams on screen. Right-handed figure (the diagrams are teaching pictures, not your video).

import { loadBody, renderer as glRenderer, fitRect, track } from './human3d.js';
const NS = 'http://www.w3.org/2000/svg';
const D2R = Math.PI / 180;
const ease = s => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, s)))) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
const bump = s => Math.sin(Math.PI * Math.min(1, Math.max(0, s)));
const C = { fault: '#D2553F', fix: '#2E8A55', club: '#5B6067', clubHead: '#33373C', guide: '#D9A21B', prop: '#A89F90', ground: '#CFC4B0' };

// ---------------- timeline ----------------
// A motion is a list of segments; each gives the swing state at s in [0,1].
// State: { th (hand angle: + backswing, - follow-through, radians), d (downswing progress 0..1 or null), b, f }
function timeline(o) {
  const TH = (o.top ?? 150) * D2R, FT = (o.finish ?? 150) * D2R, slow = o.slow ?? 2.2;
  const backT = (o.backT ?? 0.9) * slow, downT = (o.downT ?? 0.3) * slow;
  const seg = [];
  const add = (dur, at, extra = {}) => seg.push({ dur, at, ...extra });
  const back = (from = 0, to = 1, dur = backT) => add(dur * (to - from), s => ({ ph: 'back', b: lerp(from, to, s), th: TH * ease(lerp(from, to, s)) }));
  const down = (dur = downT, from = 0) => add(dur * (1 - from), s => { const d = lerp(from, 1, s); return { ph: 'down', d, th: TH * Math.cos(Math.PI * d / 2) }; });
  const follow = (dur = downT * 1.4) => add(dur, s => ({ ph: 'follow', f: s, th: -FT * Math.sin(Math.PI * s / 2) }));
  const hold = (dur, st) => add(dur, () => st());
  const address = () => ({ ph: 'address', th: 0 });
  const top = () => ({ ph: 'top', b: 1, th: TH });
  const fin = () => ({ ph: 'finish', f: 1, th: -FT });
  const m = o.motion || 'swing';
  hold(0.7, m === 'spine' ? () => ({ ph: 'hinge', hinge: 0, th: 0 }) : address);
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
  if (m === 'trailDown') add(1.4, s => ({ ph: 'down', d: 0.6 * s, th: TH * Math.cos(Math.PI * 0.6 * s / 2) }));
  if (m === 'pump') for (let k = 0; k < 2; k++) { add(0.7, s => ({ ph: 'down', d: 0.45 * ease(s), th: TH * Math.cos(Math.PI * 0.45 * ease(s) / 2) })); add(0.7, s => ({ ph: 'down', d: 0.45 * (1 - ease(s)), th: TH * Math.cos(Math.PI * 0.45 * (1 - ease(s)) / 2) })); }
  if (m === 'turn') { hold(0.8, top); add(backT, s => ({ ph: 'back', b: 1 - ease(s), th: TH * (1 - ease(s)) })); return seg; }
  if (m === 'leadPump') for (let k = 0; k < 2; k++) add(0.9, s => ({ ph: 'top', b: 1, th: TH, pump: bump(s) }));
  down(downT, m === 'trailDown' ? 0.6 : 0); follow(); // the slow rehearsal carries on from where it got to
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

// ---------------- 3D body ----------------
// A jointed golfer in metres: x toward the target, y up, z from the golfer toward the ball (feet at z = 0).
// The pelvis and chest turn about the spine, the hands travel on a tilted swing plane with the lead arm kept
// long, the wrists hinge and release the club, and the legs and arms are solved as two-bone chains. A camera
// (down the line or face on) projects it into the diagram's 2D space, and the parts are shaded and drawn
// back to front so the turn reads as depth.
// Fault params (0..1 each) bend the model swing: ee, postureLoss, ott, stuck, upright, hunched, headDip, headRise,
// headToward, knee, sway, headSway, reversePivot, hangBack, hipSlide, finishBack, leadArm, reverseTilt.
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
// turn about an axis; positive = the backswing direction (lead side toward the ball) for the vertical axis
function rot(v, axis, ang) {
  const k = V.norm(axis), a = -ang, c = Math.cos(a), s = Math.sin(a), d = V.dot(k, v), x = V.cross(k, v);
  return [v[0] * c + x[0] * s + k[0] * d * (1 - c), v[1] * c + x[1] * s + k[1] * d * (1 - c), v[2] * c + x[2] * s + k[2] * d * (1 - c)];
}
// two-bone chain from a to target t, the middle joint bent toward pole direction p
function ik(a, t, l1, l2, p) {
  const dv = V.sub(t, a), d0 = V.len(dv), dir = V.norm(dv), d = Math.min(d0, l1 + l2 - 1e-4);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const q = V.norm(V.sub(p, V.mul(dir, V.dot(p, dir))));
  return V.add(V.add(a, V.mul(dir, x)), V.mul(q, h));
}
const SEG = { thigh: 0.45, shin: 0.45, upper: 0.29, fore: 0.29, spine: 0.5 };
const ALPHA = 58 * D2R, PX = [1, 0, 0], PV = [0, Math.sin(ALPHA), -Math.cos(ALPHA)]; // swing plane axes
const inPlane = ang => V.add(V.mul(PX, -Math.sin(ang)), V.mul(PV, -Math.cos(ang))); // 0 = straight down the plane

function body3(st, P = {}, o = {}) {
  const th = st.th || 0, deg = th / D2R, ph = st.ph, top = o.top ?? 150;
  const back = ph === 'back' || ph === 'top';
  const qB = back ? Math.min(1, deg / 150) : 0;                                   // backswing progress
  const d = ph === 'down' ? st.d : 0;
  const f = ph === 'follow' ? st.f : ph === 'finish' ? 1 : ph === 'return' ? st.f : 0;
  const after = ph === 'follow' || ph === 'finish' || ph === 'return';
  const dImp = ph === 'down' ? ease(st.d) : after ? (ph === 'return' ? st.f : 1) : 0; // 0 at the top, 1 from impact on
  const inBack = back ? ease(st.b ?? 1) : ph === 'down' ? 1 - st.d : 0;
  const topQ = Math.min(1, top / 150);
  const squat = (st.squat || 0) + (st.pump || 0) * 0.6, step = st.step || 0;
  // ---- rotations (degrees): pelvis leads the chest down, both face the target at the finish
  let pelvis, chest;
  if (back) { pelvis = 50 * ease(qB); chest = 88 * ease(Math.min(1, qB * 1.12)); }
  else if (ph === 'down') { const tp = 50 * ease(topQ), tc = 88 * ease(topQ); pelvis = lerp(tp, -40, ease(Math.min(1, d * 1.25))); chest = lerp(tc, -24, ease(d ** 1.5)); }
  else if (ph === 'return') { { const q = x => { x = Math.min(1, x); return x * x * (3 - 2 * x); }; pelvis = -90 * q(f * 1.2); chest = -118 * q(f * 1.3); } } // finish back to address
  else if (after) { { const q = x => 1 - (1 - Math.min(1, x)) ** 2; pelvis = lerp(-40, -90, q(f * 1.25)); chest = lerp(-24, -118, q(f * 1.05)); } }
  else { pelvis = 0; chest = 0; }
  // ---- posture
  let bend = 34 - (P.upright || 0) * 15 + (P.hunched || 0) * 8, side = 7;
  if (ph === 'hinge') bend = 34 * st.hinge;
  bend -= (P.postureLoss || 0) * 15 * inBack;
  bend -= (P.ee || 0) * 18 * dImp;
  bend += (P.headDip || 0) * 9 * dImp * (1 - f * 0.7);
  bend -= (P.headRise || 0) * 12 * dImp;
  bend += (P.headToward || 0) * 6 * dImp;
  bend += 3 * dImp;
  if (f > 0) bend = lerp(bend, 8 + (P.ee || 0) * 4, ease(f));
  side += -7 * inBack + (ph === 'down' ? 8 * ease(d) : ph === 'return' ? -6 * ease(f) : after ? 8 * (1 - ease(f)) - 6 * ease(f) : 0);
  side -= (P.reversePivot || 0) * 22 * inBack;
  if (P.hangBack) side += 10 * P.hangBack * dImp * (1 - f);
  if (P.hipSlide) side += 8 * P.hipSlide * dImp * (1 - f);
  if (P.finishBack) side += 22 * P.finishBack * f;
  side -= (P.reverseTilt || 0) * 22 * dImp * (1 - f);
  // ---- pelvis position
  const pel = [0, 0.9 - squat * 0.07 + 0.022 * dImp * (1 - f), -0.13 + 0.03 * dImp];
  pel[1] -= 0.03 * inBack * (1 - (P.knee || 0)); // the trail knee keeps its flex as the hips turn
  pel[0] += -0.005 * inBack * (back ? 1 : 0) + 0.08 * dImp + 0.06 * f;
  pel[0] -= (P.sway || 0) * 0.2 * inBack;
  if (P.hangBack) pel[0] = lerp(pel[0], -0.02, P.hangBack * dImp);
  if (P.hipSlide) pel[0] += 0.17 * P.hipSlide * dImp;
  if (P.finishBack) pel[0] = lerp(pel[0], 0.0, P.finishBack * f);
  if (st.pump) pel[0] += 0.05 * st.pump;
  pel[2] += (P.ee || 0) * 0.2 * dImp + (P.headToward || 0) * 0.08 * dImp;
  pel[1] -= (P.headDip || 0) * 0.04 * dImp * (1 - f);
  pel[1] += (P.headRise || 0) * 0.03 * dImp + 0.03 * f;
  if (ph === 'hinge') { pel[2] = lerp(-0.02, -0.13, st.hinge); pel[1] = lerp(0.95, 0.9, st.hinge); }
  // ---- spine and shoulders
  const b = bend * D2R, s = side * D2R;
  const spineDir = V.norm([-Math.sin(s) * Math.cos(b), Math.cos(s) * Math.cos(b), Math.sin(b)]);
  const lat0 = V.norm(V.sub([1, 0, 0], V.mul(spineDir, spineDir[0]))), latC = rot(lat0, spineDir, (chest - 6 * Math.max(0, 1 - Math.abs(chest) / 60) * (1 - dImp)) * D2R); // the shoulders tilt with the spine
  const tiltP = 0.2 * dImp - 0.3 * (P.knee || 0) * inBack; // trail knee straightening pushes that hip up
  const latP = rot([Math.cos(tiltP), Math.sin(tiltP) * (1 - 0.6 * f), 0], [0, 1, 0], pelvis * D2R); // the lead hip rises as that leg straightens
  const shC = V.add(V.add(pel, V.mul(spineDir, SEG.spine)), [-(P.sway || 0) * 0.06 * inBack - (P.headSway || 0) * 0.14 * inBack, 0, 0]);
  const shL = V.add(shC, V.mul(latC, 0.19)), shR = V.add(shC, V.mul(latC, -0.19));
  const hipL = V.add(pel, V.mul(latP, 0.11)), hipR = V.add(pel, V.mul(latP, -0.11));
  const fwdC = V.norm(V.cross(latC, spineDir));
  // head stays looking at the ball until the follow-through lets it rotate up
  const neck = V.add(shC, V.mul(spineDir, 0.09));
  const hu = P.hunched || 0;
  const head = V.add(V.add(neck, V.mul(spineDir, 0.13 - hu * 0.03)), [0.0, -0.01, 0.06 + hu * 0.06]);
  // ---- hands on the swing plane, lead arm kept at length
  const armR = 0.56;
  let ang;
  if (back) ang = deg * 0.9 * D2R; else if (ph === 'down') ang = th * 0.9; else if (after) ang = th * 0.95; else ang = 0;
  const O = V.add(shC, [0, 0, 0]);
  let radial = inPlane(ang);
  let R = armR;
  if (after) R -= 0.2 * Math.pow(f, 2);
  if (P.leadArm) R -= 0.17 * P.leadArm * inBack * inBack * (back || ph === 'down' ? 1 : 0);
  const rel = V.sub(O, shL), bb = V.dot(radial, rel), cc = V.dot(rel, rel) - R * R, disc = bb * bb - cc;
  let hand = V.add(O, V.mul(radial, disc > 0 ? -bb + Math.sqrt(disc) : Math.max(0.2, -bb)));
  // the downswing shallows: hands drop a little inside the backswing path
  if (ph === 'down') hand = V.add(hand, [0, -0.05 * bump(d), -0.05 * bump(d)]);
  // ---- wrist hinge: sets going back, holds the lag, releases through impact, refolds in the finish
  const hingeBack = dg => 118 * D2R * ease(Math.min(1, Math.max(0, (dg - 15) / 105)));
  let hinge;
  if (back) hinge = hingeBack(deg);
  else if (ph === 'down') hinge = hingeBack(top) * (1 - Math.pow(d, 2.6)); // starts from where the backswing stopped
  else if (after) hinge = -100 * D2R * ease(Math.min(1, f * 1.3));
  else hinge = 0;
  let club = inPlane(ang + hinge);
  if (ph === 'down') { // over the top: hands out toward the ball and the club steep; stuck: hands behind, club flat
    const w = bump(d);
    hand = V.add(hand, [0, (P.ott || 0) * 0.06 * w - (P.stuck || 0) * 0.06 * w, (P.ott || 0) * 0.26 * w - (P.stuck || 0) * 0.17 * w]);
    club = V.norm(V.add(club, [0, -(P.ott || 0) * 0.35 * w + (P.stuck || 0) * 0.3 * w, (P.ott || 0) * 0.5 * w - (P.stuck || 0) * 0.35 * w]));
  }
  if (ph === 'hinge') { hand = V.add(pel, [0.02, -0.12, 0.18]); }
  if (o.arms === 'chest') hand = V.add(V.add(shC, V.mul(fwdC, 0.16)), V.mul(spineDir, -0.12));
  const clubLen = 0.94;
  const clubHead = V.add(hand, V.mul(club, clubLen));
  // ---- arms
  const down = [0, -1, 0];
  const trailHand = o.arms === 'chest' ? hand : V.add(hand, V.mul(club, 0.07));
  const elL = ik(shL, hand, SEG.upper, SEG.fore, V.add(V.mul(latC, 0.6), V.mul(down, 1)));
  const elR = ik(shR, trailHand, SEG.upper, SEG.fore, V.add(V.mul(latC, -0.12), down)); // trail elbow points at the ground
  // ---- legs
  const fw = o.feet === 'together' ? 0.07 : 0.2;
  let ankL = [fw, 0.08, 0], ankR = [-fw, 0.08, 0];
  const trailUp = Math.max(f * (P.finishBack ? 1 - P.finishBack : 1), 0.27 * dImp * (ph === 'down' ? dImp : ph === 'return' ? 0 : 1));
  ankR = [ankR[0] + 0.1 * trailUp + step * 0.45, 0.08 + 0.13 * trailUp * (1 - step), 0.03 * trailUp];
  if (o.heelLift) ankL = [ankL[0] - 0.02 * inBack, 0.08 + 0.05 * inBack, 0];
  const poleK = [0, 0, 1];
  let kneeL = ik(hipL, ankL, SEG.thigh, SEG.shin, V.add(poleK, [-0.25 - squat * 0.3, 0, 0]));
  let kneeR = ik(hipR, ankR, SEG.thigh, SEG.shin, V.add(poleK, [0.3 + 0.9 * trailUp + squat * 0.3, 0, 0]));
  if (P.knee) { const k = P.knee * inBack; kneeR = V.lerp(kneeR, V.lerp(hipR, ankR, 0.5), k * 0.85); }
  const toeL = V.add(ankL, [0.06, -0.06, 0.2]), toeR = trailUp > 0 ? V.add(ankR, [0.03 * trailUp, -0.06 - 0.08 * trailUp * (1 - step), 0.2 - 0.14 * trailUp * (1 - step)]) : V.add(ankR, [-0.03, -0.06, 0.2]);
  return { pel, shC, shL, shR, hipL, hipR, neck, head, hand, trailHand, club, clubHead, elL, elR, kneeL, kneeR, ankL, ankR, toeL, toeR,
    latC, fwdC, spineDir, inBack, ph };
}

// ---------------- camera ----------------
const CAM = {
  dtl: { eye: [-4.6, 1.35, 0.55], at: [0, 0.85, 0.3], origin: [304, 752] },
  fo: { eye: [0.25, 1.3, 4.6], at: [0.05, 0.85, 0.1], origin: [400, 752] },
};
const PXM = 300; // diagram units per metre at the golfer
// A perspective camera at eye looking at at; the floor point (0,0,0) lands on origin, pxm units per metre there.
export function makeCam(eye, at, origin, pxm = PXM) {
  const f = V.norm(V.sub(at, eye)), r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
  const ref = (p) => { const q = V.sub(p, eye); return [V.dot(q, r), V.dot(q, u), V.dot(q, f)]; };
  const o = ref([0, 0, 0]), F = pxm * o[2];
  const ox = origin[0] - F * o[0] / o[2], oy = origin[1] + F * o[1] / o[2];
  return { proj: p => { const q = ref(p); return [ox + F * q[0] / Math.max(0.2, q[2]), oy - F * q[1] / Math.max(0.2, q[2]), q[2]]; }, scale: z => F / Math.max(0.2, z), params: { eye, r, u, f, F, ox, oy } };
}
// Turn round the golfer: yaw 0 = down the line (from behind the hands), π/2 = face on.
export function orbitCam(yaw, origin, pxm, { dist = 4.6, height = 1.35, at = [0, 0.95, 0.25] } = {}) {
  return makeCam([at[0] - dist * Math.cos(yaw), height, at[2] + dist * Math.sin(yaw)], at, origin, pxm);
}
const camera = view => makeCam(CAM[view].eye, CAM[view].at, CAM[view].origin);
const CAMS = { dtl: camera('dtl'), fo: camera('fo') };

// 2D joints in diagram space for guides, props and the hand trail (same names as before)
function pose(view, st, P = {}, o = {}, G = null) { // G: the fitted golfer (golferFor)
  const B = G ? G.fit(st) : body3(st, P, o), cam = CAMS[view], p2 = v => { const q = cam.proj(v); return [q[0], q[1]]; };
  const J = { B, cam, fo: view === 'fo' };
  J.hip = p2(B.pel); J.sh = p2(B.shC); J.head = p2(B.head); J.hand = p2(B.hand);
  J.hipL = p2(B.hipL); J.hipR = p2(B.hipR);
  J.head2 = !B.clubHead || o.noClub || st.ph === 'hinge' || o.arms === 'chest' ? null : p2(B.clubHead);
  J.spine = Math.atan2(J.sh[0] - J.hip[0], J.hip[1] - J.sh[1]) / D2R;
  J.ball = p2(G ? G.ball : BALL3);
  return J;
}
const BALL3 = (() => { const B = body3({ ph: 'address', th: 0 }); return [B.clubHead[0], 0.021, B.clubHead[2]]; })();

// ---------------- the mesh golfer's motion ----------------
// body3's joints plus what the mesh needs: hands that are off the club, a club held across the chest or down the back.
function meshJoints(st, P, o) {
  const B = Object.assign(body3(st, P, o), { b: st.b, d: st.d, f: st.f });
  const at = (from, l, u, f) => V.add(V.add(V.add(from, V.mul(B.latC, l)), V.mul(B.spineDir, u)), V.mul(B.fwdC, f));
  if (P.leadArm) B.leadBent = true;
  if (o.split) B.split = 0.17;
  if (o.leadArmOnly) B.free = { R: { at: V.add(B.hipR, [-0.02, -0.06, 0.13]), elbow: [-0.8, 0.1, -0.6] } }; // trail hand rests on the thigh
  if (o.arms === 'chest') { // club held across the chest, arms crossed
    B.clubHead = null; B.free = { L: { at: at(B.shC, -0.1, -0.1, 0.2), elbow: [0.5, -1, 0.3] }, R: { at: at(B.shC, 0.1, -0.13, 0.24), elbow: [-0.5, -1, 0.3] } };
    B.stick = [at(B.shC, 0.5, -0.07, 0.2), at(B.shC, -0.5, -0.07, 0.2)];
  }
  if (o.motion === 'spine') { // club held along the back: one hand behind the neck, one behind the waist
    B.clubHead = null; B.free = { R: { at: at(B.neck, -0.07, 0.02, -0.15), elbow: [-1, 0.6, 0.1] }, L: { at: at(B.pel, 0.1, 0.1, -0.2), elbow: [1, -0.2, -0.5] } };
    B.stick = [at(B.neck, 0, 0.24, -0.13), at(B.pel, 0, -0.12, -0.17)];
  }
  return B;
}
const fitted = new Map();
// The golfer for one motion, arms and club solved to the mesh. Cached: most faults share the same "fix" swing.
function golferFor(body, P, o, seg) {
  const key = JSON.stringify([P, o.top, o.finish, o.motion, o.arms, o.leadArmOnly, o.split, o.feet, o.heelLift, !!o.static]);
  if (!fitted.has(key)) {
    const states = []; for (const s of seg) for (let i = 0; i <= 30; i++) states.push(s.at(i / 30));
    const make = st => meshJoints(st, P, o);
    fitted.set(key, make({ ph: 'address', th: 0, hinge: 0 }).clubHead ? track(body, make, o.static ? [] : states)
      : { ball: golferFor(body, {}, { static: true }, []).ball, fit: st => { const B = make(st); B.ball = [0.02, 0.021, 0.63]; return B; } }); // no swing to solve: the hands are placed directly
  }
  return fitted.get(key);
}

// ---------------- drawing ----------------
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
const set = (e, a) => { for (const k in a) e.setAttribute(k, a[k]); };
const L = (e, p, q) => set(e, { x1: p[0], y1: p[1], x2: q[0], y2: q[1] });
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (h, k, to = [20, 18, 14]) => { const c = hex(h); return `rgb(${c.map((v, i) => Math.round(v + (to[i] - v) * k)).join(',')})`; };
let gid = 0;

// Each limb is a capsule (a thick round-capped line) with a soft highlight; parts are re-stacked by depth.
const LIMBS = [['thighL', 'hipL', 'kneeL', 0.065], ['shinL', 'kneeL', 'ankL', 0.05], ['footL', 'ankL', 'toeL', 0.04],
  ['thighR', 'hipR', 'kneeR', 0.065], ['shinR', 'kneeR', 'ankR', 0.05], ['footR', 'ankR', 'toeR', 0.04],
  ['upperL', 'shL', 'elL', 0.047], ['foreL', 'elL', 'hand', 0.038], ['upperR', 'shR', 'elR', 0.047], ['foreR', 'elR', 'trailHand', 0.038],
  ['neck', 'shC', 'neck', 0.05], ['pelvis', 'hipL', 'hipR', 0.1]];
function makeFigure(g, color, opts) {
  const F = { color, pts: [], parts: {} };
  const id = 'fg' + (++gid);
  const defs = el('defs', {}, g);
  const rg = el('radialGradient', { id: id + 'h', cx: '35%', cy: '30%', r: '75%' }, defs);
  el('stop', { offset: '0', 'stop-color': mix(color, -0.45, [255, 255, 255]) }, rg); el('stop', { offset: '1', 'stop-color': mix(color, 0.3) }, rg);
  F.shadow = el('ellipse', { fill: 'rgba(40,30,15,.16)' }, g);
  F.trail = el('polyline', { fill: 'none', stroke: color, 'stroke-width': 4, 'stroke-opacity': 0.45, 'stroke-linejoin': 'round' }, g);
  F.fig = el('g', {}, g);
  const part = (name, mk) => { const pg = el('g', {}, F.fig); F.parts[name] = { g: pg, ...mk(pg) }; };
  for (const [n] of LIMBS) part(n, pg => ({ ol: el('line', { 'stroke-linecap': 'round', stroke: 'rgba(30,22,12,.35)' }, pg), main: el('line', { 'stroke-linecap': 'round' }, pg), hi: el('line', { 'stroke-linecap': 'round', stroke: '#fff', 'stroke-opacity': 0.22 }, pg) }));
  part('torso', pg => ({ main: el('path', { 'stroke-linejoin': 'round' }, pg), hi: el('path', { fill: 'none', stroke: '#fff', 'stroke-opacity': 0.18, 'stroke-linecap': 'round' }, pg) }));
  part('head', pg => ({ main: el('circle', { fill: `url(#${id}h)`, stroke: 'rgba(30,22,12,.35)', 'stroke-width': 1.5 }, pg) }));
  part('handL', pg => ({ main: el('circle', {}, pg) })); part('handR', pg => ({ main: el('circle', {}, pg) }));
  part('club', pg => ({ main: el('line', { stroke: C.club, 'stroke-linecap': 'round' }, pg), hi: el('line', { stroke: C.clubHead, 'stroke-linecap': 'round' }, pg) }));
  part('chestClub', pg => ({ main: el('line', { stroke: C.club, 'stroke-linecap': 'round' }, pg) }));
  F.splitHand = el('circle', { fill: color, opacity: 0 }, F.fig);
  return F;
}

function drawFigure(F, J, o, P) {
  if (o.trail) { F.pts.push(J.hand.map(Math.round).join(',')); if (F.pts.length > 70) F.pts.shift(); set(F.trail, { points: F.pts.join(' ') }); }
  if (F.hidden) return; // the mesh golfer is drawn instead
  const B = J.B, cam = J.cam, pr = {};
  for (const k of ['pel', 'shC', 'shL', 'shR', 'hipL', 'hipR', 'neck', 'head', 'hand', 'trailHand', 'clubHead', 'elL', 'elR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR']) pr[k] = cam.proj(B[k]);
  const zs = Object.values(pr).map(p => p[2]), zMin = Math.min(...zs), zMax = Math.max(...zs), zr = Math.max(0.3, zMax - zMin);
  const shade = z => Math.max(0, Math.min(1, (z - zMin) / zr)) * 0.38; // farther = darker
  const order = [];
  const trailOff = o.leadArmOnly;
  if (trailOff) { const t = V.add(B.hipR, [0.03, -0.14, 0.13]); pr.trailHand = cam.proj(t); pr.elR = cam.proj(ik(B.shR, t, SEG.upper, SEG.fore, [0.3, 0, -1])); } // trail hand rests on the thigh
  for (const [n, a, b, r] of LIMBS) {
    const pa = pr[a], pb = pr[b], z = (pa[2] + pb[2]) / 2, w = 2 * r * cam.scale(z), part = F.parts[n];
    L(part.ol, pa, pb); set(part.ol, { 'stroke-width': (w + 2.5).toFixed(1) });
    L(part.main, pa, pb); set(part.main, { stroke: mix(F.color, shade(z) + (n === 'pelvis' ? 0.12 : 0)), 'stroke-width': w.toFixed(1) });
    const off = w * 0.18; L(part.hi, [pa[0] - off, pa[1] - off], [pb[0] - off, pb[1] - off]); set(part.hi, { 'stroke-width': (w * 0.32).toFixed(1) });
    order.push([z, part.g]);
  }
  { // torso: a rounded quad from the shoulders to the hips
    const p = [pr.shL, pr.shR, pr.hipR, pr.hipL], z = (pr.shC[2] + pr.pel[2]) / 2, w = 0.06 * cam.scale(z);
    const hu = P.hunched || 0, mid = [(pr.shC[0] + pr.pel[0]) / 2, (pr.shC[1] + pr.pel[1]) / 2];
    const back = J.fo ? 0 : hu * 18;
    const d = `M${p[0][0]},${p[0][1]} L${p[1][0]},${p[1][1]} L${p[2][0]},${p[2][1]} Q${mid[0] - back},${mid[1] - back} ${p[3][0]},${p[3][1]} Z`;
    const t = F.parts.torso; set(t.main, { d, fill: mix(F.color, shade(z) + 0.05), stroke: mix(F.color, shade(z) + 0.05), 'stroke-width': w.toFixed(1) });
    set(t.hi, { d: `M${lerp(pr.shL[0], pr.shR[0], 0.3)},${lerp(pr.shL[1], pr.shR[1], 0.3) + 4} L${lerp(pr.hipL[0], pr.hipR[0], 0.35)},${lerp(pr.hipL[1], pr.hipR[1], 0.35) - 4}`, 'stroke-width': (w * 0.35).toFixed(1) });
    order.push([z, t.g]);
  }
  { const z = pr.head[2], r = 0.105 * cam.scale(z); set(F.parts.head.main, { cx: pr.head[0], cy: pr.head[1], r: r.toFixed(1) }); order.push([z - 0.02, F.parts.head.g]); }
  for (const [n, k] of [['handL', 'hand'], ['handR', 'trailHand']]) { const q = pr[k]; set(F.parts[n].main, { cx: q[0], cy: q[1], r: (0.042 * cam.scale(q[2])).toFixed(1), fill: mix(F.color, shade(q[2]) * 0.6) }); order.push([q[2] - 0.05, F.parts[n].g]); }
  { // club: shaft plus a short, thicker head
    const c = F.parts.club;
    if (J.head2) {
      c.g.style.display = '';
      const h = pr.hand, e = pr.clubHead, z = (h[2] + e[2]) / 2;
      L(c.main, h, e); set(c.main, { 'stroke-width': (0.014 * cam.scale(z) + 1).toFixed(1) });
      const toe = cam.proj(V.add(B.clubHead, V.mul(V.norm(V.cross(B.club, [0, 1, 0.0001])), -0.07)));
      L(c.hi, e, toe); set(c.hi, { 'stroke-width': (0.035 * cam.scale(e[2])).toFixed(1) });
      order.push([Math.min(h[2], e[2]) - 0.01, c.g]);
    } else c.g.style.display = 'none';
  }
  { const c = F.parts.chestClub;
    if (o.arms === 'chest') { c.g.style.display = ''; const m = V.add(V.add(B.shC, V.mul(B.fwdC, 0.13)), V.mul(B.spineDir, -0.08)); const a = cam.proj(V.add(m, V.mul(B.latC, 0.48))), b = cam.proj(V.add(m, V.mul(B.latC, -0.48))); L(c.main, a, b); set(c.main, { 'stroke-width': 5 }); order.push([Math.min(a[2], b[2]) - 0.02, c.g]); }
    else c.g.style.display = 'none'; }
  order.sort((a, b) => b[0] - a[0]);
  // re-stack only when the depth order changes
  const key = order.map(o2 => o2[1].__i ?? (o2[1].__i = ++gid)).join(',');
  if (key !== F.key) { for (const [, g] of order) F.fig.appendChild(g); F.key = key; F.fig.appendChild(F.splitHand); }
  // ground shadow under the body
  const sp = cam.proj([B.pel[0], 0, B.pel[2] + 0.1]);
  set(F.shadow, { cx: sp[0], cy: Math.min(752, sp[1]) + 2, rx: (0.42 * cam.scale(sp[2])).toFixed(1), ry: J.fo ? 9 : 14 });
  if (o.split && J.head2) { const q = [lerp(J.hand[0], J.head2[0], 0.12), lerp(J.hand[1], J.head2[1], 0.12)]; set(F.splitHand, { cx: q[0], cy: q[1], r: 9, opacity: 1 }); }
}

// The mannequin (human3d.js) on a photo of a range at sunrise, under the SVG: the SVG keeps the guides and props.
// Returns null when WebGL2 isn't there; the SVG figure is used then.
const WIDE = { dtl: [101, 125, 528, 660], fo: [114, 130, 572, 715] }; // what img/range-<view>.webp shows, in diagram units
const pics = {};
const picture = view => pics[view] ??= new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete pics[view]; ok(null); }; i.src = `img/range-${view}.webp`; });
function glLayer(stage, svg, view, body) {
  const R = body && glRenderer(body); if (!R) return null;
  const [bg, c] = ['anim-bg', 'anim-gl'].map(k => { const x = document.createElement('canvas'); x.className = k; stage.insertBefore(x, svg); return x; });
  stage.classList.add('photo');
  const g2 = c.getContext('2d'); let photo = null, painted = '', sharp = 1, last = 0, pace = 16;
  const lay = {
    vb: null, panels: [], // the whole diagram, and each figure's part of it: [its own rect, its shift]
    begin(t) { // t: the player's clock, seconds; size to the stage, clear; returns the diagram-to-pixel mapping
      const r = stage.getBoundingClientRect(), gap = t * 1000 - last; last = t * 1000;
      if (gap > 0 && gap < 250) { pace += (gap - pace) * 0.06; if (pace > 42 && sharp > 0.55) { sharp *= 0.8; pace = 16; } } // a phone that can't keep up gets fewer pixels, not a stutter
      const d = Math.min(1.5, window.devicePixelRatio || 1) * sharp;
      const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else g2.clearRect(0, 0, w, h);
      const m = { d, now: t * 1000, f: fitRect(r.width, r.height, lay.vb) }; lay.backdrop(r, m.f);
      return m;
    },
    backdrop(r, f) { // painted once per size and layout
      const d = Math.min(2, window.devicePixelRatio || 1), w = Math.round(r.width * d), h = Math.round(r.height * d), key = [w, h, lay.vb].join();
      if (!photo || painted === key) return;
      painted = key; bg.width = w; bg.height = h;
      const g = bg.getContext('2d'), W = WIDE[view]; g.imageSmoothingQuality = 'high';
      for (const [vb, ox] of lay.panels) {
        const X = v => (f.x + (v + ox - lay.vb[0]) * f.s) * d, Y = v => (f.y + (v - lay.vb[1]) * f.s) * d;
        g.save(); g.beginPath(); g.rect(X(vb[0]), Y(vb[1]), vb[2] * f.s * d, vb[3] * f.s * d); g.clip();
        g.drawImage(photo, X(W[0]), Y(W[1]), W[2] * f.s * d, W[3] * f.s * d); g.restore();
      }
    },
    figure(m, ox, vb, side, J, st, club) { // vb: this figure's own diagram rect; ox: its shift inside the SVG
      const { d, f } = m; if (R.lost) return;
      const X = x => (f.x + (x + ox - lay.vb[0]) * f.s) * d, Y = y => (f.y + (y - lay.vb[1]) * f.s) * d;
      R.draw(g2, X(vb[0]), Y(vb[1]), vb[2] * f.s * d, vb[3] * f.s * d, vb, J.cam, J.B, { club, ball: ballAt(side, st) });
      // motion blur: the club sweeps a fading fan between frames
      const tr = side.sweep ??= [], now = m.now, fast = (st.ph === 'down' || st.ph === 'follow') && J.head2;
      if (!fast || (tr[0] && Math.abs(now - tr[0].t) > 150)) tr.length = 0;
      if (fast) {
        tr.unshift({ t: now, h: J.hand, e: J.head2 }); tr.length = Math.min(tr.length, 4);
        g2.save(); g2.beginPath(); g2.rect(X(vb[0]), Y(vb[1]), vb[2] * f.s * d, vb[3] * f.s * d); g2.clip();
        for (let i = 1; i < tr.length; i++) {
          const a = tr[i - 1], b = tr[i], q = (p, k) => [lerp(p.h[0], p.e[0], k), lerp(p.h[1], p.e[1], k)];
          if (Math.hypot(a.e[0] - b.e[0], a.e[1] - b.e[1]) < 8) continue;
          const gr = g2.createRadialGradient(X(a.h[0]), Y(a.h[1]), 0, X(a.h[0]), Y(a.h[1]), Math.hypot(a.e[0] - a.h[0], a.e[1] - a.h[1]) * f.s * d);
          gr.addColorStop(0.2, 'rgba(235,235,240,0)'); gr.addColorStop(0.9, `rgba(235,235,240,${[0, 0.26, 0.15, 0.07][i]})`); gr.addColorStop(1, `rgba(255,255,255,${[0, 0.5, 0.28, 0.12][i]})`);
          g2.fillStyle = gr; g2.beginPath(); [q(a, 0.1), q(a, 1), q(b, 1), q(b, 0.1)].forEach((p, k) => g2[k ? 'lineTo' : 'moveTo'](X(p[0]), Y(p[1]))); g2.fill();
        }
        g2.restore();
      }
    },
  };
  lay.ready = picture(view).then(i => { photo = i; painted = ''; });
  return lay;
}
// The ball waits on the grass, leaves at impact and is back for the next swing.
function ballAt(side, st) {
  if (side.tmp.noClub) return null;
  const b = side.G.ball, f = st.f || 0;
  if (st.ph === 'follow' && !side.tmp.leadArmOnly) return f < 0.45 ? [b[0] + 16 * f, b[1] + 5 * f, b[2]] : null;
  return st.ph === 'finish' || st.ph === 'return' || st.ph === 'follow' ? null : b;
}
function hideSvgBody(F) { for (const k in F.parts) F.parts[k].g.style.display = 'none'; F.shadow.style.display = 'none'; F.hidden = true; }

// guides: drawn once from the address pose of the fixed swing
function drawGuides(g, view, kind, A, T) {
  const dash = { stroke: C.guide, 'stroke-width': 3, 'stroke-dasharray': '10 8', fill: 'none' };
  const vline = x => el('line', { x1: x, y1: 250, x2: x, y2: 760, ...dash }, g);
  switch (kind) {
    case 'wallBehind': vline(A.hip[0] - 31); break;
    case 'spineLine': el('line', { x1: A.hip[0] - (A.sh[0] - A.hip[0]) * 0.2, y1: A.hip[1] + (A.hip[1] - A.sh[1]) * 0.2, x2: A.head[0] + 20, y2: A.head[1] - 40, ...dash }, g); break;
    case 'headRing': el('circle', { cx: A.head[0], cy: A.head[1], r: 40, ...dash }, g); break;
    case 'plane': { const ball = A.ball, dx = A.hand[0] - ball[0], dy = A.hand[1] - ball[1]; el('line', { x1: ball[0] - dx * 0.15, y1: ball[1] - dy * 0.15, x2: ball[0] + dx * 2.6, y2: ball[1] + dy * 2.6, ...dash }, g); break; }
    case 'trailHip': vline(A.hipR[0] - 22); break;
    case 'leadHip': vline(A.hipL[0] + 22); break;
    case 'headLine': vline(A.head[0]); break;
    case 'ballLine': vline(A.ball[0]); break;
  }
}

function drawProps(g, view, props = [], A) {
  const P = { stroke: C.prop, 'stroke-width': 6, fill: 'none', 'stroke-linecap': 'round' };
  const ball = A.ball, gy = view === 'fo' ? ball[1] + 8 : 752; // the ground at the ball (nearer the camera from face on)
  for (const p of props) {
    switch (p) {
      case 'wall': el('rect', { x: A.hip[0] - 62, y: 280, width: 26, height: 480, fill: '#B8AD9B', stroke: '#9C917F', 'stroke-width': 2 }, g); break;
      case 'chair': el('path', { d: `M${A.hip[0] - 40},${A.hip[1] - 70} L${A.hip[0] - 40},740 M${A.hip[0] - 40},610 L${A.hip[0] - 110},610 L${A.hip[0] - 110},740`, ...P }, g); break;
      case 'headWall': { const x = A.head[0] + 34; el('rect', { x, y: 180, width: 24, height: 300, fill: '#B8AD9B', stroke: '#9C917F', 'stroke-width': 2 }, g); el('rect', { x: x - 10, y: A.head[1] - 18, width: 10, height: 36, rx: 4, fill: '#E2E8F0' }, g); break; }
      case 'wallToes': el('rect', { x: A.head[0] + 44, y: 180, width: 22, height: 580, fill: '#B8AD9B', stroke: '#9C917F', 'stroke-width': 2 }, g); break;
      case 'stickTrail': el('line', { x1: A.hipR[0] - 34, y1: 360, x2: A.hipR[0] - 34, y2: 760, ...P, stroke: '#D9A21B' }, g); break;
      case 'stickLead': el('line', { x1: A.hipL[0] + 34, y1: 360, x2: A.hipL[0] + 34, y2: 760, ...P, stroke: '#D9A21B' }, g); break;
      case 'gateOut': el('rect', { x: ball[0] + 28, y: 722, width: 34, height: 22, rx: 9, fill: '#DC2626' }, g); break;
      case 'gateIn': el('rect', { x: ball[0] - 66, y: 726, width: 32, height: 20, rx: 8, fill: '#DC2626' }, g); break;
      case 'heelGate': el('circle', { cx: ball[0] - 34, cy: 744, r: 9, fill: '#fff', stroke: '#DC2626', 'stroke-width': 3 }, g); break;
      case 'towel': el('rect', { x: ball[0] - 80, y: gy - 14, width: 44, height: 10, rx: 3, fill: '#FFFFFF', stroke: '#B9AE9C' }, g); break;
      case 'teeFwd': el('path', { d: `M${ball[0] + 60},${gy - 4} l0,-12 m-6,0 l12,0`, stroke: '#D9A21B', 'stroke-width': 4 }, g); break;
      case 'lowLine': el('line', { x1: ball[0], y1: gy, x2: ball[0], y2: gy - 16, stroke: '#D9A21B', 'stroke-width': 4 }, g); el('rect', { x: ball[0] + 2, y: gy - 6, width: 44, height: 6, rx: 3, fill: '#7C5A2B', opacity: 0.8 }, g); break;
      case 'ballFoot': el('circle', { cx: view === 'fo' ? 314 : 284, cy: 736, r: 8, fill: '#fff' }, g); break;
      case 'board': el('rect', { x: 296, y: 740, width: 60, height: 8, rx: 2, fill: '#A16207' }, g); break;
      case 'spineClub': break; // drawn per frame
      case 'circle': el('ellipse', { cx: A.head[0], cy: 760, rx: 50, ry: 12, stroke: '#D9A21B', 'stroke-width': 3, fill: 'none' }, g); break;
    }
  }
}

// ---------------- specs ----------------
// Fault comparisons: say = the caption of the miss and of the fix; P = the fault exaggerated just enough to see; guide = reference line; watch = caption.
const FAULT_ANIM = {
  early_extension: { say: ['Hips move toward the ball', 'Backside stays on the line'], view: 'dtl', P: { ee: 1 }, guides: ['wallBehind'], watch: 'Watch the hips against the line: yours move toward the ball and you stand up; the fix keeps the backside on the line.' },
  posture_loss_backswing: { say: ['The chest lifts going back', 'Same forward bend to the top'], view: 'dtl', P: { postureLoss: 1 }, guides: ['spineLine', 'headRing'], watch: 'Watch the spine line at the top: yours lifts off it; the fix keeps the same forward bend.' },
  over_the_top: { say: ['Hands come down over the line', 'Hands drop under the line'], view: 'dtl', P: { ott: 1 }, guides: ['plane'], trail: true, watch: 'Watch the hands on the way down: yours come out over the line toward the ball; the fix drops them under it.' },
  stuck_inside: { say: ['Hands drop too far behind you', 'Hands stay in front of the chest'], view: 'dtl', P: { stuck: 1 }, guides: ['plane'], trail: true, watch: 'Watch the hands on the way down: yours drop far behind you; the fix comes down in front of the chest.' },
  tempo_quick: { say: ['The backswing is rushed', '3 beats back, 1 beat down'], view: 'dtl', P: {}, tempo: [0.5, 0.3], watch: 'Same downswing speed, different backswing: about 3 beats back to 1 down. Yours rushes the backswing.' },
  tempo_slow: { say: ['The backswing takes too long', '3 beats back, 1 beat down'], view: 'dtl', P: {}, tempo: [1.5, 0.3], watch: 'About 3 beats back to 1 down. Yours takes too long going back and loses rhythm.' },
  tempo_inconsistent: { say: ['The rhythm changes every swing', 'The same 3 to 1 every swing'], view: 'dtl', P: {}, tempo: [0.6, 0.3], tempoAlt: [1.3, 0.3], watch: 'The fix repeats the same 3:1 rhythm every swing; yours changes from swing to swing.' },
  setup_upright: { say: ['Standing too tall', 'Bend from the hips, arms hang'], view: 'dtl', P: { upright: 1 }, guides: ['spineLine'], static: true, watch: 'At address: bend forward from the hips until the arms hang straight down from the shoulders.' },
  setup_hunched: { say: ['The upper back is rounded', 'Straight back, tailbone to head'], view: 'dtl', P: { hunched: 1 }, guides: ['spineLine'], static: true, watch: 'At address: a straight back from tailbone to head, not a rounded upper back.' },
  head_dip: { say: ['The head drops going down', 'The head stays in the ring'], view: 'dtl', P: { headDip: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours drops toward the ground on the way down.' },
  head_rise: { say: ['The head lifts before impact', 'The head stays in the ring'], view: 'dtl', P: { headRise: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours lifts before impact.' },
  head_toward_ball: { say: ['The head moves toward the ball', 'The head stays in the ring'], view: 'dtl', P: { headToward: 1 }, guides: ['headRing'], watch: 'Watch the head in the ring: yours moves toward the ball in the downswing.' },
  trail_knee_straightens: { say: ['The back knee straightens', 'The back knee stays flexed'], view: 'dtl', P: { knee: 1 }, guides: [], watch: 'Watch the trail (back) knee: yours straightens going back; the fix keeps its flex to the top.' },
  hip_sway: { say: ['The back hip slides past the line', 'The hip turns in place'], view: 'fo', P: { sway: 1 }, guides: ['trailHip'], watch: 'Watch the trail hip against the line: yours slides past it; the fix turns in place.' },
  head_sway: { say: ['The head drifts off the line', 'The head stays on the line'], view: 'fo', P: { headSway: 1 }, guides: ['headLine'], watch: 'Watch the head against the line: yours drifts away from the target going back.' },
  reverse_pivot: { say: ['The chest leans to the target', 'The chest is over the back thigh'], view: 'fo', P: { reversePivot: 1 }, guides: ['headLine'], watch: 'At the top: yours leans toward the target; the fix has the chest over the trail thigh.' },
  hanging_back: { say: ['Your weight stays back', 'The hips move to the target'], view: 'fo', P: { hangBack: 1 }, guides: ['leadHip', 'ballLine'], watch: 'Through impact: the fix moves the hips toward the target; yours stays back.' },
  hip_slide: { say: ['Lead hip slides past the line', 'Lead hip turns back, out of the way'], view: 'fo', P: { hipSlide: 1 }, guides: ['leadHip'], watch: 'Watch the lead hip against the line: yours slides past it; the fix turns and posts up.' },
  finish_on_back_foot: { say: ['You fall onto the back foot', 'Balanced on the lead foot'], view: 'fo', P: { finishBack: 1 }, guides: ['leadHip'], watch: 'In the finish: the fix is balanced on the lead foot with the trail toe down; yours falls back.' },
  lead_arm_collapse: { say: ['The lead arm folds', 'The lead arm stays long'], view: 'fo', P: { leadArm: 1 }, guides: [], watch: 'Watch the lead (left) arm at the top: yours folds; the fix keeps it long.' },
  reverse_tilt_impact: { say: ['You tilt toward the target', 'Head behind the ball'], view: 'fo', P: { reverseTilt: 1 }, guides: ['headLine'], watch: 'At impact: the fix has the trail shoulder lower and the head behind the ball; yours tilts toward the target.' },
  limited_turn: { say: ['The turn stops short', 'The turn is complete'], view: 'fo', P: {}, top: 105, fixTop: 150, guides: [], watch: 'Watch how far the hands go: yours stop short; the fix completes the turn.' },
};

// Drills, by name: motion + props (+ a figure option). Drills that are stretches or checklists have no animation.
const DRILL_ANIM = {
  'Chair / wall tush drill': { view: 'dtl', props: ['chair'], guides: ['wallBehind'] },
  'Lead-heel squat start': { view: 'fo', motion: 'squat' },
  'Wall-at-the-toes check': { view: 'dtl', props: ['wallToes'], motion: 'trailDown', noClub: true },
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
const VB = { dtl: [155, 125, 420, 660], fo: [170, 130, 460, 715] };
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

function buildScene(svg, view, ox, spec, P, color, label, G) {
  const g = el('g', { transform: `translate(${ox},0)` }, svg);
  if (!G) el('line', { x1: VB[view][0] - 40, y1: 752, x2: VB[view][0] + VB[view][2] + 40, y2: 752, stroke: C.ground, 'stroke-width': 4 }, g);
  const A = pose(view, { ph: 'address', th: 0 }, P, spec, G), ball = A.ball;
  drawProps(el('g', { class: 'anim-props' }, g), view, spec.props, A);
  for (const k of spec.guides || []) drawGuides(g, view, k, A);
  if (!G && !spec.noClub) el('circle', { cx: ball[0], cy: ball[1], r: 8, fill: '#fff', stroke: '#B9AE9C', 'stroke-width': 1.5 }, g);
  let spineClub = null;
  if (!G && (spec.props || []).includes('spineClub')) spineClub = el('line', { stroke: '#D9A21B', 'stroke-width': 6, 'stroke-linecap': 'round' }, g);
  const F = makeFigure(g, color, spec);
  if (label) el('text', { x: VB[view][0] + 16, y: VB[view][1] + 40, 'text-anchor': 'start', fill: color, 'font-size': 34, 'font-weight': 700, 'font-family': 'system-ui, sans-serif' }, g).textContent = label;
  return { F, spineClub, g, G };
}

function frameFor(seg, t) { const T = total(seg); return stateAt(seg, ((t % T) + T) % T); }

// A fault as a short story, one big golfer at a time: 1 the miss, 2 the fix, over and over. A tap stays on one of
// them, or puts both side by side (the only layout without WebGL).
function mountFault(root, id, body) {
  const spec = FAULT_ANIM[id]; if (!spec) return;
  const view = spec.view, [x0, y0, w, h] = VB[view], bar = watch => `<div class="anim-bar"><button class="btn small anim-play" type="button"></button><span class="muted small">${watch.replace(/[&<>]/g, '')}</span></div>`;
  root.innerHTML = `<div class="anim-stage"><svg role="img" aria-label="Animation: your swing with this fault, then the corrected swing"></svg></div>
    <p class="anim-say" hidden></p><div class="anim-steps" role="group" hidden>${[['miss', '1', 'The miss'], ['fix', '2', 'The fix'], ['both', '', 'Side by side']].map(([k, n, t]) => `<button type="button" data-step="${k}" aria-pressed="false">${n ? `<i>${n}</i>` : ''}<span>${t}</span></button>`).join('')}</div>${bar(spec.watch)}`;
  const stage = root.querySelector('.anim-stage'), svg = root.querySelector('svg'), steps = root.querySelector('.anim-steps'), say = root.querySelector('.anim-say');
  const segOf = (s, tmp) => timeline({ ...s, ...tmp, backT: tmp.tempo ? tmp.tempo[0] : undefined, downT: tmp.tempo ? tmp.tempo[1] : undefined, slow: spec.tempo ? 1.4 : 2.2 });
  const segFix = segOf(spec, { top: spec.fixTop, tempo: spec.tempo ? [0.9, 0.3] : null });
  const segY = segOf(spec, { top: spec.top, tempo: spec.tempo }), segY2 = spec.tempoAlt ? segOf(spec, { top: spec.top, tempo: spec.tempoAlt }) : null;
  const stillSt = spec.static ? { ph: 'address', th: 0 } : null, gl = glLayer(stage, svg, view, body);
  const cap = document.createElement('div'); cap.className = 'anim-cap'; stage.appendChild(cap);
  let mode = gl ? 'story' : 'both', shown = null, yours, fix;
  function layout() { // the SVG for one golfer or for two
    const both = mode === 'both', one = WIDE[view], R0 = both ? [x0, y0, w, h] : one;
    svg.replaceChildren(); shown = null; cap.innerHTML = '';
    svg.setAttribute('viewBox', both ? `${x0} ${y0} ${w * 2} ${h}` : one.join(' ')); stage.style.aspectRatio = both ? `${w * 2} / ${h}` : `${one[2]} / ${one[3]}`;
    if (gl) { gl.vb = both ? [x0, y0, w * 2, h] : one; gl.panels = both ? [[R0, 0], [R0, w]] : [[R0, 0]]; }
    if (both) el('rect', { x: x0 + w - 1, y: gl ? y0 : y0 + 20, width: 2, height: gl ? h : h - 40, fill: gl ? '#ffffff66' : '#00000014' }, svg);
    const mk = (P, color, label, ox, tmp, seg) => { const o = { ...spec, ...tmp }; return { ...buildScene(svg, view, ox, o, P, color, gl ? '' : label, gl && golferFor(body, P, o, seg)), P, tmp: o, ox, rect: R0 }; };
    yours = mk(spec.P, C.fault, 'Yours', 0, spec.top ? { top: spec.top } : {}, segY);
    fix = mk({}, C.fix, 'The fix', both ? w : 0, spec.fixTop ? { top: spec.fixTop } : {}, segFix);
    if (gl) { hideSvgBody(yours.F); hideSvgBody(fix.F); }
    if (both && gl) cap.innerHTML = '<b class="tagl miss">Yours</b><b class="tagl fix">The fix</b>';
  }
  function show(k) { // which step is on: its scene, caption and button
    if (shown === k) return; shown = k;
    steps.querySelectorAll('button').forEach(b => { const on = b.dataset.step === k; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    say.hidden = k === 'both' || !gl; if (k === 'both') return;
    yours.g.style.display = k === 'miss' ? '' : 'none'; fix.g.style.display = k === 'fix' ? '' : 'none';
    cap.innerHTML = `<p class="${k}"><i>${k === 'miss' ? 1 : 2}</i><b>${k === 'miss' ? 'The miss' : 'The fix'}</b></p>`; say.textContent = spec.say[k === 'miss' ? 0 : 1];
  }
  const one = (m, side, st) => {
    const J = pose(view, st, side.P, side.tmp, side.G); J.inBack = st.ph === 'back' ? ease(st.b) : st.ph === 'top' ? 1 : 0; drawFigure(side.F, J, side.tmp, side.P);
    if (m) gl.figure(m, side.ox, side.rect, side, J, st, !!J.head2);
  };
  // the parts of the story: [step, its motion]; a still setup is held for a while
  const still = [{ dur: 3.5, at: () => stillSt }];
  const story = stillSt ? [['miss', still], ['fix', still]] : [['miss', segY], ...(segY2 ? [['miss', segY2]] : []), ['fix', segFix], ...(segY2 ? [['fix', segFix]] : [])];
  // side by side both loop on the longer timeline, so they start together
  const T = Math.max(total(segFix), total(segY), segY2 ? total(segY2) : 0) + 0.3;
  layout();
  const p = {
    stillT: 0,
    render(t, still) {
      if (this.t0 === null || still) this.t0 = t;
      const m = gl && gl.begin(t);
      if (mode === 'both') {
        show('both');
        const tt = (t - this.t0) % (segY2 ? 2 * T : T), sg = segY2 && tt >= T ? segY2 : segY, lt = tt % T;
        if (lt < 0.05) { yours.F.pts = []; fix.F.pts = []; }
        one(m, yours, stillSt || stateAt(sg, Math.min(lt, total(sg) - 1e-3))); one(m, fix, stillSt || stateAt(segFix, Math.min(lt, total(segFix) - 1e-3)));
        return;
      }
      const list = mode === 'story' ? story : story.filter(x => x[0] === mode);
      let lt = (t - this.t0) % list.reduce((a, x) => a + total(x[1]), 0), k = 0;
      while (k < list.length - 1 && lt >= total(list[k][1])) lt -= total(list[k++][1]);
      const [step, seg] = list[k], side = step === 'miss' ? yours : fix;
      show(step); if (lt < 0.05) side.F.pts = [];
      one(m, side, stateAt(seg, Math.min(lt, total(seg) - 1e-3)));
    },
  };
  player(root, () => p);
  if (!gl) return;
  steps.hidden = false;
  const again = () => { if (p.paused) p.render(0, true); };
  steps.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || mode === b.dataset.step) return; mode = b.dataset.step; p.t0 = null; layout(); show(mode); again(); });
  gl.ready.then(again);
}

function mountDrill(root, name, body) {
  const spec = DRILL_ANIM[name]; if (!spec) return;
  const view = spec.view, vb = WIDE[view];
  root.innerHTML = `<div class="anim-stage"><svg viewBox="${WIDE[view].join(' ')}" role="img" aria-label="Animation of the drill"></svg></div><div class="anim-bar"><button class="btn small anim-play" type="button"></button>${spec.metronome ? '<span class="beats" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' : ''}<span class="muted small">${view === 'fo' ? 'Face on' : 'Down the line'}</span></div>`;
  const svg = root.querySelector('svg');
  const seg = timeline(spec), T = total(seg);
  const stage = root.querySelector('.anim-stage'), gl = glLayer(stage, svg, view, body); stage.style.aspectRatio = `${vb[2]} / ${vb[3]}`;
  if (gl) { gl.vb = vb; gl.panels = [[vb, 0]]; }
  const sc = buildScene(svg, view, 0, spec, {}, C.fix, '', gl && golferFor(body, {}, spec, seg));
  sc.tmp = spec; if (gl) hideSvgBody(sc.F);
  const beats = [...root.querySelectorAll('.beats i')];
  const backT = 0.9 * (spec.slow ?? 2.2), downT = 0.3 * (spec.slow ?? 2.2);
  const p = {
    stillT: 0,
    render(t, still) {
      if (this.t0 === null || still) this.t0 = t;
      const lt = (t - this.t0) % T, st = stateAt(seg, Math.min(lt, T - 1e-3));
      const J = pose(view, st, {}, spec, sc.G); J.inBack = st.ph === 'back' ? ease(st.b) : st.ph === 'top' ? 1 : st.ph === 'down' ? 1 - st.d : 0;
      drawFigure(sc.F, J, spec, {});
      if (gl) {
        gl.figure(gl.begin(t), 0, vb, sc, J, st, !!J.head2 && !spec.noClub);
      }
      if (sc.spineClub) { const ang = (90 + (J.spine)) * D2R, dir = [Math.sin(J.spine * D2R), -Math.cos(J.spine * D2R)], base = [J.hip[0] - 34 * Math.cos(J.spine * D2R) - 10, J.hip[1] - 34 * Math.sin(J.spine * D2R) + 30]; L(sc.spineClub, base, [base[0] + dir[0] * 330, base[1] + dir[1] * 330]); void ang; }
      if (beats.length) { // 3 beats back, 1 down: light the beat in progress
        const a = 0.7, k = lt < a ? -1 : lt < a + backT ? Math.floor((lt - a) / (backT / 3)) : lt < a + backT + downT ? 3 : -1;
        beats.forEach((b, i) => b.classList.toggle('on', i === k));
      }
      if (lt < 0.05) sc.F.pts = [];
    },
  };
  player(root, () => p); gl && gl.ready.then(() => { if (p.paused) p.render(0, true); });
}

// The body file and WebGL, once. null = use the SVG figure.
let golfer;
const getGolfer = () => golfer ??= loadBody().then(b => (glRenderer(b) ? b : null)).catch(e => { console.warn('3D golfer unavailable:', e.message); golfer = null; return null; });
// Diagrams are built when they come near the screen, one at a time, so a report with many drills stays quick.
let queue = Promise.resolve();
const near = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); build(e.target); } }, { rootMargin: '300px' }) : null;
function build(n) {
  queue = queue.then(getGolfer).then(body => new Promise(done => setTimeout(() => {
    const v = n.getAttribute('data-anim'), i = v.indexOf(':'), kind = v.slice(0, i), key = v.slice(i + 1);
    try { if (n.isConnected) kind === 'fault' ? mountFault(n, key, body) : mountDrill(n, key, body); } catch (e) { console.error(e); n.remove(); }
    done();
  }, 0)));
}

// Find [data-anim] placeholders under root and start them. "fault:<id>" or "drill:<name>".
export function mountAll(root) {
  for (const n of root.querySelectorAll('[data-anim]:not([data-mounted])')) {
    n.setAttribute('data-mounted', '1');
    const v = n.getAttribute('data-anim'), i = v.indexOf(':'), fault = v.slice(0, i) === 'fault', spec = (fault ? FAULT_ANIM : DRILL_ANIM)[v.slice(i + 1)];
    if (!spec) { n.remove(); continue; }
    const vb = WIDE[spec.view]; // holds the space until the diagram is built
    n.innerHTML = `<div class="anim-stage"><svg viewBox="${vb.join(' ')}" aria-hidden="true"></svg></div><div class="anim-bar"><button class="btn small anim-play" type="button" disabled>…</button></div>`;
    near ? near.observe(n) : build(n);
  }
}
export const _test = { body3, timeline, stateAt, total, golferFor, FAULT_ANIM, DRILL_ANIM }; // for test/replay.mjs
