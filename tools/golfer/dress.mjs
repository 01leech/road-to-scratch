// Turns the MakeHuman body into the app's mannequin: a smooth head without a face or cap, straight-leg trousers, a looser
// shirt and real golf shoes. Bones, joints and hands are left alone, so every pose stays the same.
//   node tools/golfer/dress.mjs undressed.bin models/golfer.bin
// undressed.bin is models/golfer.bin as of commit 68eeb71 (git show 68eeb71:models/golfer.bin).
import fs from 'fs';
import { parseBody } from '../../js/human3d.js';
const [src, dst] = process.argv.slice(2), raw = fs.readFileSync(src);
const body = parseBody(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), J = body.joints;
const lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const at = (K, x) => { for (let i = 1; i < K.length; i++) if (x <= K[i][0] || i === K.length - 1) { const t = Math.min(1, Math.max(0, (x - K[i - 1][0]) / (K[i][0] - K[i - 1][0]))), s = t * t * (3 - 2 * t); return K[i - 1].slice(1).map((v, k) => lerp(v, K[i][k + 1], s)); } };
let P = [], N = [], W = [], I = [], K = [], F = [];
{ // keep skin (0), clothes (1), collar (5); drop feet, cap and eyes
  const map = new Int32Array(body.verts).fill(-1);
  for (let i = 0; i < body.verts; i++) if ([0, 1, 5].includes(body.part[i])) {
    map[i] = K.length; K.push(body.part[i]); for (let k = 0; k < 3; k++) { P.push(body.p[i * 3 + k]); N.push(body.n[i * 3 + k] / 127); }
    for (let k = 0; k < 4; k++) { W.push(body.ww[i * 4 + k]); I.push(body.wi[i * 4 + k]); }
  }
  for (let i = 0; i < body.f.length; i += 3) { const t = [0, 1, 2].map(k => map[body.f[i + k]]); if (t.every(v => v >= 0)) F.push(...t); }
}
const nv = K.length, smooth = new Map(); // head points: their exact normal and how far they belong to the smooth head
{ // head: every point moves out (or in) to one smooth shape, a skull melted into a jaw, so the face and ears disappear
  const C = [0, 0.80, 0.052], egg = [[[0, 0.832, 0.036], [0.0775, 0.094, 0.099]], [[0, 0.768, 0.070], [0.057, 0.074, 0.065]]];
  const reach = (d, [c, r]) => { let A = 0, B = 0, D = -1; for (let k = 0; k < 3; k++) { const o = (C[k] - c[k]) / r[k], v = d[k] / r[k]; A += v * v; B += 2 * o * v; D += o * o; } return (-B + Math.sqrt(Math.max(0, B * B - 4 * A * D))) / (2 * A); };
  for (let i = 0; i < nv; i++) {
    if (K[i] !== 0 || P[i * 3 + 1] < 0.68 || Math.abs(P[i * 3]) > 0.12) continue;
    const d = [0, 1, 2].map(k => P[i * 3 + k] - C[k]), r = Math.hypot(...d); for (let k = 0; k < 3; k++) d[k] /= r;
    const [u, v] = egg.map(e => reach(d, e)), R = Math.log(Math.exp(u * 90) + Math.exp(v * 90)) / 90 - 0.003;
    const t = ss(0.685, 0.735, P[i * 3 + 1] + 0.45 * Math.max(0, P[i * 3 + 2] - 0.02)); // blends into the neck
    for (let k = 0; k < 3; k++) P[i * 3 + k] = lerp(P[i * 3 + k], C[k] + d[k] * R, t);
    const w = 1 / (1 + Math.exp((v - u) * 90)), n = [0, 1, 2].map(k => egg.reduce((a, [c, r], e) => a + (e ? 1 - w : w) * (C[k] + d[k] * R - c[k]) / r[k] ** 2 * r[0], 0)), l = Math.hypot(...n); smooth.set(i, [n.map(x => x / l), t]);
  }
}
{ // clothes
  const el = J.farmAL, sh = J.uarmAL, ad = [0, 1, 2].map(k => el[k] - sh[k]), al = ad[0] ** 2 + ad[1] ** 2 + ad[2] ** 2;
  // straight-leg trousers: [height, radius to the side, to the back, to the front]
  const LEG = [[-0.80, 0.066, 0.078, 0.074], [-0.70, 0.066, 0.074, 0.068], [-0.52, 0.068, 0.078, 0.066], [-0.32, 0.071, 0.074, 0.076], [-0.14, 0.080, 0.084, 0.086], [0.04, 0.086, 0.09, 0.09]];
  for (let i = 0; i < nv; i++) {
    if (K[i] !== 1) continue;
    const j = i * 3, x = P[j], y = P[j + 1], z = P[j + 2], s = Math.sign(x) || 1, q = [Math.abs(x), y, z];
    if (y < 0.05) {
      const [ax, az] = at([[J.footL[1], J.footL[0], J.footL[2]], [J.shinL[1], J.shinL[0], J.shinL[2] - 0.008], [0.03, 0.104, 0.0]], y);
      const dx = q[0] - ax, dz = z - az, r = Math.hypot(dx, dz) || 1e-6, [rs, rb, rf] = at(LEG, y), c = dz / r, rz = c > 0 ? rf : rb;
      const R = 1 / Math.sqrt((1 - c * c) / rs ** 2 + c * c / rz ** 2), nr = R > r ? R + 0.002 : r + 0.006 * Math.exp(-(r - R) / 0.02), t = ss(0.05, -0.09, y);
      const k = lerp(r, nr, t) / r; let X = ax + dx * k; if (dx < 0) X = Math.max(X, 0.004); // the legs stay apart
      P[j] = s * X; P[j + 2] = az + dz * k;
    } else {
      const u = [0, 1, 2].reduce((v, k) => v + (q[k] - sh[k]) * ad[k], 0) / al, arm = q[0] > 0.2 && y > 0;
      const off = arm ? 0.004 + 0.013 * ss(0.1, 0.7, u) : y > 0.146 ? 0.004 + 0.004 * Math.exp(-(((y - 0.195) / 0.035) ** 2)) + 0.005 * ss(0.5, 0.3, y) * ss(0.146, 0.2, y) : 0;
      const g = y > 0.146 ? off * ss(0.146, 0.165, y) * ss(0.63, 0.55, y) : 0; for (let k = 0; k < 3; k++) P[j + k] += N[j + k] * g;
    }
  }
}
{ // normals again, from the new shape (vertices on a seam share theirs)
  const key = i => `${K[i]}:${[0, 1, 2].map(k => Math.round(P[i * 3 + k] * 5000)).join()}`, S = new Map();
  for (let i = 0; i < F.length; i += 3) { const [a, b, c] = [F[i], F[i + 1], F[i + 2]], g = (p, k) => P[p * 3 + k], e = [0, 1, 2].map(k => g(b, k) - g(a, k)), f = [0, 1, 2].map(k => g(c, k) - g(a, k));
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const v of [a, b, c]) { const h = key(v), o = S.get(h) || [0, 0, 0]; n.forEach((x, k) => (o[k] += x)); S.set(h, o); } }
  let flip = 0; for (let i = 0; i < nv; i++) { const n = S.get(key(i)); if (n) flip += Math.sign(n[0] * N[i * 3] + n[1] * N[i * 3 + 1] + n[2] * N[i * 3 + 2]); }
  const sg = Math.sign(flip); for (let i = 0; i < nv; i++) { if (!(K[i] === 1 || P[i * 3 + 1] > 0.69)) continue; const n = S.get(key(i)); if (!n) continue; const l = Math.hypot(...n) || 1; n.forEach((x, k) => (N[i * 3 + k] = sg * x / l)); }
  for (const [i, [n, t]] of smooth) for (let k = 0; k < 3; k++) N[i * 3 + k] = lerp(N[i * 3 + k], n[k], t);
}
{ // shoes: rings from heel to toe. [z, half width, height of the upper, how far the ring's middle sits outside]
  const G = -0.8306, SOLE = 0.021, bi = n => body.bones.indexOf(n);
  const PR = [[-0.062, 0.006, 0.040], [-0.056, 0.022, 0.066], [-0.044, 0.031, 0.084], [-0.02, 0.0355, 0.094], [0.012, 0.0365, 0.098], [0.045, 0.037, 0.094], [0.08, 0.040, 0.079], [0.115, 0.0455, 0.064], [0.15, 0.0485, 0.055], [0.18, 0.047, 0.050], [0.205, 0.041, 0.045], [0.224, 0.030, 0.039], [0.234, 0.018, 0.033], [0.239, 0.006, 0.027]];
  const NR = 44, M = 30;
  for (const s of [1, -1]) {
    const o = K.length, foot = bi(s > 0 ? 'footL' : 'footR'), toe = bi(s > 0 ? 'toeL' : 'toeR'), rings = [];
    for (let r = 0; r <= NR; r++) { const z = lerp(PR[0][0], PR.at(-1)[0], 0.5 - 0.5 * Math.cos(Math.PI * r / NR)); const [w, h] = at(PR, z), cx = 0.1955 + 0.10 * z + 0.010 * ss(0.05, 0.16, z) * -1 + 0.012 * ss(0.14, 0.24, z) * -1;
      rings.push(Array.from({ length: M }, (_, i) => { let X, Y; // 0..7 under and round the sole, the rest over the top
        const lift = 0.010 * ss(0.17, 0.24, z) + 0.004 * ss(-0.03, -0.062, z);
        if (i < 8) { const t = i / 7 * 2 - 1; X = -t * (w + 0.0045); Y = lift; if (i === 0 || i === 7) Y = SOLE * 0.85 + lift * 0.6; if (i === 1 || i === 6) { X = -Math.sign(t) * (w + 0.004); Y = lift + 0.002; } }
        else { const a = (i - 8) / (M - 9) * Math.PI, c = Math.cos(a), e = Math.sin(a), top = Math.max(h, SOLE + 0.004); X = -(w + 0.0005) * Math.sign(c) * Math.abs(c) ** 0.72 * (1 - 0.18 * ss(0.4, 1, e) * ss(0.12, 0.02, z)); Y = SOLE + (top - SOLE) * e ** 0.82; }
        return [s * (cx + X), G + Y, z]; })); }
    for (const [r, R] of rings.entries()) for (const [i, p] of R.entries()) {
      const a = rings[Math.min(NR, r + 1)][i], b = rings[Math.max(0, r - 1)][i], c = R[(i + 1) % M], d = R[(i + M - 1) % M], e = a.map((v, k) => v - b[k]), f = c.map((v, k) => v - d[k]);
      let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1, out = p[0] - s * (0.1955 + 0.1 * p[2]), sgn = Math.sign(n[0] * out + n[1] * (p[1] - G - 0.03) + n[2] * (p[2] - 0.09)) || 1;
      P.push(...p); N.push(...n.map(v => sgn * v / l)); K.push(2); const t = Math.round(255 * ss(0.13, 0.17, p[2])); W.push(255 - t, t, 0, 0); I.push(foot, toe, 0, 0);
    }
    for (let r = 0; r < NR; r++) for (let i = 0; i < M; i++) { const j = (i + 1) % M, a = o + r * M + i, b = o + r * M + j, c = a + M, d = b + M; s > 0 ? F.push(a, b, d, a, d, c) : F.push(a, d, b, a, c, d); }
  }
}
const verts = K.length, scale = Math.max(...P.map(Math.abs)) / 32767, { v, bones, joints, grip } = body;
const head = Buffer.from(JSON.stringify({ v, scale, verts, idx: F.length, bones, joints, grip }).padEnd(4 * Math.ceil(JSON.stringify({ v, scale, verts, idx: F.length, bones, joints, grip }).length / 4)));
const len = Buffer.alloc(4); len.writeUInt32LE(head.length); const pad = b => Buffer.concat([b, Buffer.alloc(-b.length & 3)]), buf = a => pad(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
fs.writeFileSync(dst, Buffer.concat([len, head, buf(Int16Array.from(P, x => Math.round(x / scale))), buf(Int8Array.from(N, x => Math.round(x * 127))), buf(Uint8Array.from(W)), buf(Uint8Array.from(I)), buf(Uint8Array.from(K)), buf(Uint16Array.from(F))]));
console.log(verts, F.length / 3, fs.statSync(dst).size);
