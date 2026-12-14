// 3D view clean-up (js/body3d.js) against a known swing. Run: node test/body3d.mjs (exits 1 on any failure)
// The truth is the diagram golfer from anim.js; it is turned into MediaPipe-style world landmarks (hip-centred,
// camera axes, y down) with jitter, then cleaned and compared.
import { _test as A } from '../js/anim.js';
import { swingWorld, mannequinFrame } from '../js/body3d.js';

let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info ? ' · ' + info : ''}`); if (!cond) bad++; };
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const sub = (a, b) => a.map((v, i) => v - b[i]), len = a => Math.hypot(...a), add = (a, b) => a.map((v, i) => v + b[i]);

const fps = 60, seg = A.timeline({ slow: 1 }), T = A.total(seg), n = Math.floor(T * fps);
const truth = [];
for (let i = 0; i < n; i++) truth.push(A.body3(A.stateAt(seg, i / fps), {}, {}));
// phases from the timeline (address hold 0.7 s, back 0.9, down 0.3, follow 0.42)
const sw = { start: 0, end: n - 1, address: Math.round(0.6 * fps), top: Math.round(1.6 * fps), impact: Math.round(1.9 * fps), finish: Math.round(2.35 * fps) };

function toWorld(B, noise, cam) { // body (x target, y up, z ball) -> MediaPipe-ish camera axes, hip-centred
  const J = new Array(33).fill(null), lat = B.latC;
  const m = { 23: B.hipL, 24: B.hipR, 11: B.shL, 12: B.shR, 13: B.elL, 14: B.elR, 15: B.hand, 16: B.trailHand, 25: B.kneeL, 26: B.kneeR, 27: B.ankL, 28: B.ankR, 31: B.toeL, 32: B.toeR };
  m[19] = add(B.hand, B.club.map(v => v * 0.05)); m[20] = add(B.trailHand, B.club.map(v => v * 0.05));
  m[29] = add(B.ankL, [0, -0.05, -0.06]); m[30] = add(B.ankR, [0, -0.05, -0.06]);
  m[0] = add(B.head, [0, -0.03, 0.09]); m[7] = add(B.head, lat.map(v => v * 0.07)); m[8] = add(B.head, lat.map(v => -v * 0.07));
  for (let j = 0; j < 33; j++) J[j] = m[j] || B.head;
  const pel = [(B.hipL[0] + B.hipR[0]) / 2, (B.hipL[1] + B.hipR[1]) / 2, (B.hipL[2] + B.hipR[2]) / 2];
  const w = new Float32Array(99);
  J.forEach((p, j) => {
    const q = sub(p, pel), c = cam(q);
    w[j * 3] = c[0] + rnd() * noise; w[j * 3 + 1] = c[1] + rnd() * noise; w[j * 3 + 2] = c[2] + rnd() * noise * 3; // depth is the worst
  });
  return w;
}
const cams = { dtl: q => [q[2], -q[1], q[0]], fo: q => [q[0], -q[1], -q[2]] }; // camera behind the hands / in front
for (const [name, cam] of Object.entries(cams)) {
  const world = truth.map(B => toWorld(B, 0.03, cam));
  const S = swingWorld(world, sw, fps, 'right');
  ok(`${name}: cleaned every frame`, S && S.frames.length === n);
  const Ls = [[23, 25], [25, 27], [11, 13], [13, 15]].map(([a, b]) => S.frames.map(f => len(sub(f[b], f[a]))));
  const spread = Math.max(...Ls.map(l => Math.max(...l) - Math.min(...l)));
  ok(`${name}: limbs keep one length`, spread < 1e-6, `spread ${spread.toExponential(1)}`);
  const minY = Math.min(...S.frames.map(f => Math.min(f[29][1], f[30][1], f[31][1], f[32][1])));
  ok(`${name}: feet on the floor`, Math.abs(minY) < 1e-6);
  const a0 = S.frames[sw.address][27], drift = Math.max(...S.frames.map(f => Math.hypot(f[27][0] - a0[0], f[27][2] - a0[2])));
  ok(`${name}: lead ankle planted`, drift < 1e-6);
  // compare with the truth after lining up the lead ankle (truth feet are fixed)
  let err = 0, cnt = 0;
  for (let i = sw.address; i <= sw.finish; i++) {
    const f = S.frames[i], B = truth[i], d = sub(B.ankL, f[27]);
    for (const [j, k] of [[11, 'shL'], [12, 'shR'], [23, 'hipL'], [24, 'hipR'], [13, 'elL'], [25, 'kneeL']]) { err += len(sub(add(f[j], d), B[k])); cnt++; }
  }
  ok(`${name}: joints near the truth`, err / cnt < 0.06, `mean error ${(100 * err / cnt).toFixed(1)} cm (3 cm jitter, 9 cm in depth)`);
  const hipShift = i => (S.frames[i][23][0] + S.frames[i][24][0]) / 2, truthShift = i => truth[i].pel[0];
  const got = hipShift(sw.impact) - hipShift(sw.address), want = truthShift(sw.impact) - truthShift(sw.address);
  ok(`${name}: hip shift toward the target kept`, Math.abs(got - want) < 0.04, `${(100 * got).toFixed(0)} cm vs ${(100 * want).toFixed(0)} cm`);
  const top = mannequinFrame(S, sw, sw.top, fps), adr = mannequinFrame(S, sw, sw.address, fps);
  ok(`${name}: club to the ball at address`, adr.clubHead[1] < 0.12 && Math.abs(adr.clubHead[0] - adr.hand[0]) < 0.12 && Math.abs(adr.clubHead[2] - truth[sw.address].clubHead[2]) < 0.2, adr.clubHead.map(v => v.toFixed(2)).join(' '));
  ok(`${name}: club up at the top`, top.clubHead[1] > 1.5, top.clubHead.map(v => v.toFixed(2)).join(' '));
}
// left-hander: mirror the swing (x -> -x and left/right swapped) and expect the same right-handed result
{
  const mir = q => [-q[0], q[1], q[2]];
  const world = truth.map(B => {
    const w = toWorld(B, 0, q => { const m = mir(q); return [m[2], -m[1], m[0]]; });
    const SW = [[11, 12], [13, 14], [15, 16], [19, 20], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32], [7, 8]];
    for (const [a, b] of SW) for (let c = 0; c < 3; c++) { const t = w[a * 3 + c]; w[a * 3 + c] = w[b * 3 + c]; w[b * 3 + c] = t; }
    return w;
  });
  const S = swingWorld(world, sw, fps, 'left');
  const f = S.frames[sw.address], B = truth[sw.address], d = sub(B.ankL, f[27]);
  const e = len(sub(add(f[11], d), B.shL));
  ok('left-hander shown as the mirror image', e < 0.03, `${(100 * e).toFixed(1)} cm`);
}
process.exit(bad ? 1 : 0);
