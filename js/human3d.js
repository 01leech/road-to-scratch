// A smooth 3D golfer, rendered on the GPU (WebGL2) by ray marching a signed-distance body: rounded limbs blended
// into a torso, glutes, neck and head, with a cap, polo shirt, trousers, shoes, a glove and the club, lit with a
// key light, sky fill, rim light, soft shadows and ambient occlusion. No assets or libraries; the body is posed
// from joint positions each frame (the diagrams' model swing, or your cleaned swing in the replay).
// One shared GL canvas renders into any number of 2D canvases. If WebGL2 isn't available, renderer() returns
// null and callers keep the SVG figure.

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform vec4 uVB; uniform vec4 uBox;
uniform vec3 uEye, uR, uU, uF; uniform float uFoc; uniform vec2 uO;
uniform vec3 J[20];
uniform vec4 uSph;
uniform vec3 uShirt, uPants, uCap;
uniform float uClub, uTrail;
out vec4 o;

float sdRC(vec3 p, vec3 a, vec3 b, float r1, float r2) { // round cone (Inigo Quilez)
  vec3 ba = b - a; float l2 = max(dot(ba, ba), 1e-6); float rr = r1 - r2; float a2 = l2 - rr * rr; float il2 = 1.0 / l2;
  vec3 pa = p - a; float y = dot(pa, ba); float z = y - l2;
  vec3 xv = pa * l2 - ba * y; float x2 = dot(xv, xv); float y2 = y * y * l2; float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
vec2 U(vec2 a, vec2 b, float k) { float h = max(k - abs(a.x - b.x), 0.0) / k; return vec2(min(a.x, b.x) - h * h * k * 0.25, a.x < b.x ? a.y : b.y); }

// ellipsoid with radii r in the frame (X, Y, Z) round c (Inigo Quilez's bound)
float E(vec3 p, vec3 c, vec3 X, vec3 Y, vec3 Z, vec3 r) { vec3 v = p - c, q = vec3(dot(v, X), dot(v, Y), dot(v, Z));
  float k0 = length(q / r), k1 = length(q / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-5); }

// materials: 1 skin, 2 shirt, 3 trousers, 4 shoes, 5 cap, 6 glove, 7 shaft, 8 clubhead, 9 belt
vec2 map(vec3 p) {
  vec3 pel = J[0], shC = J[1], shL = J[2], shR = J[3], elL = J[4], elR = J[5], hL = J[6], hR = J[7];
  vec3 hipL = J[8], hipR = J[9], kL = J[10], kR = J[11], aL = J[12], aR = J[13], tL = J[14], tR = J[15], hd = J[16], nk = J[17];
  // frames: chest (la, sp, fw), hips (lh, sp, fh), waist between them
  vec3 sp = normalize(shC - pel);
  vec3 la = normalize(shL - shR); la = normalize(la - sp * dot(la, sp)); vec3 fw = cross(la, sp);
  vec3 lh = normalize(hipL - hipR); lh = normalize(lh - sp * dot(lh, sp)); vec3 fh = cross(lh, sp);
  vec3 lm = normalize(la + lh), fm = cross(lm, sp);
  // torso: ribcage, waist, pelvis and glutes, with the shoulder girdle across the top
  float t = E(p, shC - sp * 0.155 + fw * 0.008, la, sp, fw, vec3(0.158, 0.2, 0.112));
  t = smin(t, E(p, pel + sp * 0.2, lm, sp, fm, vec3(0.138, 0.15, 0.094)), 0.08);
  t = smin(t, E(p, pel + sp * 0.03, lh, sp, fh, vec3(0.158, 0.12, 0.108)), 0.07);
  t = smin(t, min(length(p - (hipL - fh * 0.045 - sp * 0.035)), length(p - (hipR - fh * 0.045 - sp * 0.035))) - 0.068, 0.05);
  t = smin(t, sdRC(p, shL - sp * 0.02 - fw * 0.005, shR - sp * 0.02 - fw * 0.005, 0.052, 0.052), 0.08);
  // trapezius: the slope from the neck down to each shoulder
  vec3 tb = shC + sp * 0.045 - fw * 0.025;
  t = smin(t, min(sdRC(p, tb, shL - sp * 0.005 - fw * 0.01, 0.052, 0.042), sdRC(p, tb, shR - sp * 0.005 - fw * 0.01, 0.052, 0.042)), 0.06);
  // thighs and shins (trousers), blended into the pelvis
  float lg = min(sdRC(p, hipL, kL, 0.09, 0.062), sdRC(p, hipR, kR, 0.09, 0.062));
  lg = smin(lg, min(sdRC(p, kL, aL + vec3(0.0, 0.01, 0.0), 0.058, 0.048), sdRC(p, kR, aR + vec3(0.0, 0.01, 0.0), 0.058, 0.048)), 0.06);
  t = smin(t, lg, 0.05);
  // shirt above the waist, a belt, trousers below
  float ws = dot(p - (pel + sp * 0.115), sp);
  vec2 d = vec2(t, ws > 0.016 ? 2.0 : ws > -0.014 ? 9.0 : 3.0);
  // short polo sleeves with the deltoids under them
  float sl = min(sdRC(p, shL, mix(shL, elL, 0.48), 0.054, 0.05), sdRC(p, shR, mix(shR, elR, 0.48), 0.054, 0.05));
  sl = smin(sl, min(length(p - (shL - sp * 0.01)), length(p - (shR - sp * 0.01))) - 0.05, 0.06);
  d = U(d, vec2(sl, 2.0), 0.06);
  // bare arms: upper arm, forearm (fuller near the elbow), trail hand with a thumb
  vec3 dl = normalize(hL - elL), dr = normalize(hR - elR);
  float ar = min(sdRC(p, shL, elL, 0.045, 0.037), sdRC(p, shR, elR, 0.045, 0.037));
  vec3 mL = mix(elL, hL, 0.32), mR = mix(elR, hR, 0.32);
  ar = smin(ar, min(sdRC(p, elL, mL, 0.037, 0.04), sdRC(p, elR, mR, 0.037, 0.04)), 0.02);
  ar = smin(ar, min(sdRC(p, mL, hL - dl * 0.01, 0.04, 0.026), sdRC(p, mR, hR - dr * 0.01, 0.04, 0.026)), 0.02);
  float hn = sdRC(p, hR - dr * 0.01, hR + dr * 0.06, 0.032, 0.029);
  ar = smin(ar, hn, 0.02);
  // neck and head; the face looks at the ball, between where the hips and the chest point
  vec3 hu = normalize(mix(sp, normalize(hd - nk), 0.6)), hf0 = normalize(fh * 0.6 + fw * 0.4);
  vec3 hl = normalize(cross(hu, hf0)), hf = cross(hl, hu);
  float n = sdRC(p, shC - fw * 0.012, nk + (hd - nk) * 0.35, 0.058, 0.05);
  float hd0 = E(p, hd + hu * 0.01 - hf * 0.01, hl, hu, hf, vec3(0.077, 0.1, 0.094));
  hd0 = smin(hd0, E(p, hd - hu * 0.048 + hf * 0.03, hl, hu, hf, vec3(0.06, 0.058, 0.064)), 0.04); // jaw and chin
  hd0 = smin(hd0, length(p - (hd + hf * 0.092 - hu * 0.018)) - 0.016, 0.02); // nose
  hd0 = smin(hd0, min(E(p, hd + hl * 0.076 - hf * 0.006, hl, hu, hf, vec3(0.013, 0.028, 0.02)), E(p, hd - hl * 0.076 - hf * 0.006, hl, hu, hf, vec3(0.013, 0.028, 0.02))), 0.012); // ears
  ar = smin(ar, smin(n, hd0, 0.04), 0.001);
  d = U(d, vec2(ar, 1.0), 0.025);
  // shoes, flat on the floor
  vec3 heL = aL - vec3(0.0, 0.035, 0.0) - normalize(vec3(tL.x - aL.x, 0.0, tL.z - aL.z)) * 0.045;
  vec3 heR = aR - vec3(0.0, 0.035, 0.0) - normalize(vec3(tR.x - aR.x, 0.0, tR.z - aR.z)) * 0.045;
  float s = min(sdRC(p, heL, tL + vec3(0.0, 0.008, 0.0), 0.046, 0.038), sdRC(p, heR, tR + vec3(0.0, 0.008, 0.0), 0.046, 0.038));
  s = max(s, -p.y + min(min(heL.y, heR.y), 0.0) - 0.005);
  d = U(d, vec2(s, 4.0), 0.015);
  // glove on the lead hand
  d = U(d, vec2(sdRC(p, hL - dl * 0.01, hL + dl * 0.06, 0.034, 0.03), 6.0), 0.02);
  // cap: a dome over the top of the head and a brim at the front
  float cap = max(E(p, hd + hu * 0.022 - hf * 0.008, hl, hu, hf, vec3(0.085, 0.1, 0.1)), -dot(p - hd, hu) + 0.022);
  vec3 bc = hd + hu * 0.03 + hf * 0.1;
  float brim = max(abs(dot(p - bc, hu)) - 0.006, length((p - bc) - hu * dot(p - bc, hu)) - 0.068);
  d = U(d, vec2(min(cap, brim), 5.0), 0.004);
  if (uClub > 0.5) {
    vec3 ch = J[18], ct = J[19];
    d = U(d, vec2(sdRC(p, hL - normalize(ch - hL) * 0.05, ch, 0.009, 0.0055), 7.0), 0.001); // grip in the lead hand
    d = U(d, vec2(sdRC(p, ch, ct, 0.02, 0.015), 8.0), 0.002);
  }
  return d;
}
vec3 nrm(vec3 p) { vec2 e = vec2(0.0008, -0.0008);
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x); }
float shadow(vec3 ro, vec3 rd, float k) { float r = 1.0, t = 0.02;
  for (int i = 0; i < 28; i++) { float h = map(ro + rd * t).x; r = min(r, k * h / t); t += clamp(h, 0.012, 0.18); if (r < 0.003 || t > 2.6) break; }
  return clamp(r, 0.0, 1.0); }
float ao(vec3 p, vec3 n) { float a = 0.0, w = 1.0;
  for (int i = 1; i <= 4; i++) { float h = 0.025 * float(i); a += w * (h - map(p + n * h).x); w *= 0.6; }
  return clamp(1.0 - 2.6 * a, 0.0, 1.0); }
vec2 sph(vec3 ro, vec3 rd, vec4 s) { vec3 oc = ro - s.xyz; float b = dot(oc, rd), c = dot(oc, oc) - s.w * s.w, h = b * b - c;
  if (h < 0.0) return vec2(-1.0); h = sqrt(h); return vec2(-b - h, -b + h); }

void main() {
  vec2 fc = gl_FragCoord.xy;
  float vx = uVB.x + fc.x / uRes.x * uVB.z, vy = uVB.y + (1.0 - fc.y / uRes.y) * uVB.w;
  if (vx < uBox.x || vx > uBox.z || vy < uBox.y || vy > uBox.w) { o = vec4(0.0); return; }
  vec3 rd = normalize(uR * (vx - uO.x) / uFoc + uU * (uO.y - vy) / uFoc + uF), ro = uEye;
  float px = uVB.z / uRes.x / uFoc; // world size of one pixel per unit distance
  vec3 L = normalize(-uR * 0.45 + uU * 0.8 - uF * 0.45 + vec3(0.0, 0.3, 0.0));
  float tFloor = rd.y < 0.0 ? -ro.y / rd.y : 1e9;
  vec2 se = sph(ro, rd, uSph);
  float t = max(se.x, 0.0), tMax = min(se.y, tFloor), minR = 1e9, hit = -1.0, mat = 0.0;
  if (se.y > 0.0) for (int i = 0; i < 96; i++) {
    vec2 m = map(ro + rd * t);
    minR = min(minR, m.x / (px * t));
    if (m.x < px * t * 0.5) { hit = t; mat = m.y; break; }
    t += m.x * 0.92; if (t > tMax) break;
  }
  if (hit > 0.0) {
    vec3 p = ro + rd * hit, n = nrm(p);
    vec3 alb = mat < 1.5 ? vec3(0.70, 0.48, 0.36) : mat < 2.5 ? uShirt : mat < 3.5 ? uPants : mat < 4.5 ? vec3(0.92) : mat < 5.5 ? uCap : mat < 6.5 ? vec3(0.95) : mat < 7.5 ? vec3(0.62, 0.64, 0.67) : mat < 8.5 ? vec3(0.12, 0.13, 0.15) : vec3(0.08, 0.065, 0.055);
    float dif = clamp((dot(n, L) + 0.2) / 1.2, 0.0, 1.0), sha = dif > 0.0 ? shadow(p + n * 0.004, L, 9.0) : 0.0, occ = ao(p, n);
    float sky = 0.55 + 0.45 * n.y, bounce = clamp(-n.y, 0.0, 1.0);
    float rim = pow(clamp(1.0 + dot(n, rd), 0.0, 1.0), 3.0);
    bool metal = mat > 6.5 && mat < 8.5;
    float spw = metal ? 60.0 : mat < 1.5 ? 18.0 : 10.0, spk = metal ? 0.6 : mat < 1.5 ? 0.12 : 0.05;
    float spec = pow(clamp(dot(reflect(rd, n), L), 0.0, 1.0), spw) * spk * sha;
    vec3 col = alb * (vec3(1.05, 1.0, 0.94) * dif * (0.35 + 0.65 * sha) + vec3(0.36, 0.38, 0.42) * sky * occ + vec3(0.16, 0.12, 0.08) * bounce * occ);
    col += vec3(1.0, 0.97, 0.9) * rim * 0.22 * occ + spec;
    col = pow(col / (1.0 + col * 0.25), vec3(1.0 / 2.2));
    o = vec4(col, 1.0);
  } else {
    float a = 0.0;
    if (tFloor < 1e8) {
      vec3 p = ro + rd * tFloor;
      vec2 ft = (J[12].xz + J[13].xz) * 0.5;
      float near = length(p.xz - ft);
      if (near < 1.4) {
        float s = shadow(p + vec3(0.0, 0.002, 0.0), normalize(vec3(-uF.x * 0.5 + uR.x * 0.2, 1.0, -uF.z * 0.5 + uR.z * 0.2)), 2.5);
        float c = 1.0 - s, contact = 1.0 - smoothstep(0.15, 0.95, near);
        a = c * 0.34 * contact;
        float edge = min(min(vx - uVB.x, uVB.x + uVB.z - vx), min(vy - uVB.y, uVB.y + uVB.w - vy) * 3.0);
        a *= smoothstep(0.0, 40.0, edge); // no hard cut where this figure's area ends
      }
    }
    o = vec4(vec3(0.25, 0.19, 0.12) * a, a);
  }
}`;

let R; // the shared renderer, or false when unavailable
export function renderer() {
  if (R !== undefined) return R || null;
  try {
    const c = document.createElement('canvas'); c.width = 4; c.height = 4;
    const gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('no webgl2');
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = {}; for (const n of ['uRes', 'uVB', 'uBox', 'uEye', 'uR', 'uU', 'uF', 'uFoc', 'uO', 'J', 'uSph', 'uShirt', 'uPants', 'uCap', 'uClub', 'uTrail']) u[n] = gl.getUniformLocation(pr, n);
    let lost = false; c.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
    R = { gl, c, u, get lost() { return lost; } };
    R.draw = draw;
    return R;
  } catch (e) { console.warn('3D golfer unavailable:', e.message || e); R = false; return null; }
}

const hex = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
const NAMES = ['pel', 'shC', 'shL', 'shR', 'elL', 'elR', 'hand', 'trailHand', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR', 'head', 'neck', 'clubHead'];

// Draw the golfer with joints B (metres) seen by cam (anim.js makeCam) into ctx at the device-pixel rect
// [dx, dy, dw, dh], which shows the diagram-space rect vb = [x, y, w, h].
// opts: { shirt, pants, cap (hex colours), club (bool) }
function draw(ctx, dx, dy, dw, dh, vb, cam, B, opts = {}) {
  const { gl, c, u } = this;
  dw = Math.max(1, Math.round(dw)); dh = Math.max(1, Math.round(dh));
  if (c.width !== dw || c.height !== dh) { c.width = dw; c.height = dh; }
  gl.viewport(0, 0, dw, dh);
  const club = opts.club !== false && B.clubHead && B.club;
  const toe = club ? (() => { const cx = B.club, up = [0, 1, 0], k = [cx[1] * up[2] - cx[2] * up[1], cx[2] * up[0] - cx[0] * up[2], cx[0] * up[1] - cx[1] * up[0]], l = Math.hypot(...k) || 1; return B.clubHead.map((v, i) => v - k[i] / l * 0.075); })() : [0, 0, 0];
  const J = new Float32Array(60);
  NAMES.forEach((n, i) => { const v = B[n] || B.hand; J.set(v, i * 3); });
  J.set(toe, 57);
  // bounds: a sphere round the body (and club), and the screen box of it plus the floor shadow
  let cx = 0, cy = 0, cz = 0; const pts = NAMES.slice(0, 18).map(n => B[n]); if (club) pts.push(B.clubHead);
  pts.forEach(p => { cx += p[0]; cy += p[1]; cz += p[2]; }); cx /= pts.length; cy /= pts.length; cz /= pts.length;
  let r = 0; pts.forEach(p => { r = Math.max(r, Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)); }); r += 0.16;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (p, m) => { const q = cam.proj(p), s = m * cam.scale(q[2]); box[0] = Math.min(box[0], q[0] - s); box[1] = Math.min(box[1], q[1] - s); box[2] = Math.max(box[2], q[0] + s); box[3] = Math.max(box[3], q[1] + s); };
  pts.forEach(p => grow(p, 0.16));
  for (let a = 0; a < 6.28; a += 0.785) grow([B.pel[0] + Math.cos(a) * 1.4, 0, B.pel[2] + Math.sin(a) * 1.4], 0.02); // the floor shadow's reach
  const C = cam.params;
  gl.uniform2f(u.uRes, dw, dh); gl.uniform4f(u.uVB, vb[0], vb[1], vb[2], vb[3]); gl.uniform4f(u.uBox, box[0], box[1], box[2], box[3]);
  gl.uniform3fv(u.uEye, C.eye); gl.uniform3fv(u.uR, C.r); gl.uniform3fv(u.uU, C.u); gl.uniform3fv(u.uF, C.f);
  gl.uniform1f(u.uFoc, C.F); gl.uniform2f(u.uO, C.ox, C.oy);
  gl.uniform3fv(u.J, J); gl.uniform4f(u.uSph, cx, cy, cz, r);
  gl.uniform3fv(u.uShirt, hex(opts.shirt || '#2E8A55')); gl.uniform3fv(u.uPants, hex(opts.pants || '#2E3440')); gl.uniform3fv(u.uCap, hex(opts.cap || '#F4F1EA'));
  gl.uniform1f(u.uClub, club ? 1 : 0); gl.uniform1f(u.uTrail, 0);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(c, dx, dy, dw, dh);
}

// Map a diagram-space rect onto an element's box the way SVG's default "xMidYMid meet" does.
export function fitRect(boxW, boxH, vb) {
  const s = Math.min(boxW / vb[2], boxH / vb[3]);
  return { s, x: (boxW - vb[2] * s) / 2, y: (boxH - vb[3] * s) / 2 };
}
