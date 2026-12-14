// Guided replay: the swing video with its skeleton on the left, a "studio" view on the right (the golfer cut out
// of the background, or a 3D skeleton you can turn), three live measurements with a graph that follows the
// playhead, and one coaching line per moment (setup, top, pre-impact, finish). In guided mode the replay stops at
// each moment and shows that position as an inset.
// The clubhead path is an estimate from the hands and arms (the pose model tracks the body, not the club), and is
// drawn dashed and labelled as such. Pure helpers (series, estimateClub, phaseCoach) are tested in test/replay.mjs.

const LM = { NOSE: 0, LS: 11, RS: 12, LE: 13, RE: 14, LW: 15, RW: 16, LI: 19, RI: 20, LH: 23, RH: 24, LK: 25, RK: 26, LA: 27, RA: 28 };
const X = (f, k) => f.p[k * 3], Y = (f, k) => f.p[k * 3 + 1];
const mid = (f, a, b) => [(X(f, a) + X(f, b)) / 2, (Y(f, a) + Y(f, b)) / 2];
const torso = f => { const s = mid(f, LM.LS, LM.RS), h = mid(f, LM.LH, LM.RH); return Math.hypot(s[0] - h[0], s[1] - h[1]) || 1; };
export const COLORS = ['#D9772B', '#2E7A4B', '#9A3B4B'];

// ---------- measurements per frame ----------
// Three numbers that change through the swing, relative to address. Torso ≈ 50 cm, so TL fractions are shown as
// approximate centimetres.
export function series(frames, sw, view, handed = 'right') {
  const a0 = frames[sw.address] || frames.find(Boolean);
  if (!a0) return null;
  const L = torso(a0), cm = v => v / L * 50;
  const toT = (handed === 'left' ? -1 : 1);
  let defs;
  if (view === 'fo') {
    const hip0 = mid(a0, LM.LH, LM.RH)[0], head0 = X(a0, LM.NOSE);
    defs = [
      { key: 'hipShift', label: 'Hip shift', unit: 'cm', f: f => cm((mid(f, LM.LH, LM.RH)[0] - hip0) * toT) },
      { key: 'headShift', label: 'Head shift', unit: 'cm', f: f => cm((X(f, LM.NOSE) - head0) * toT) },
      { key: 'shoulderTilt', label: 'Shoulder tilt', unit: '°', f: f => Math.atan2(Y(f, LM.RS) - Y(f, LM.LS), Math.abs(X(f, LM.RS) - X(f, LM.LS)) || 1) * 180 / Math.PI * (handed === 'left' ? -1 : 1) },
    ];
  } else {
    const gap = f => Math.abs(mid(f, LM.LW, LM.RW)[0] - mid(f, LM.LK, LM.RK)[0]);
    const g0 = gap(a0) || 1, head0 = Y(a0, LM.NOSE);
    defs = [
      { key: 'gripKnee', label: 'Grip–knee gap', unit: '%', f: f => (gap(f) / g0 - 1) * 100 },
      { key: 'torsoLean', label: 'Torso lean', unit: '°', f: f => { const s = mid(f, LM.LS, LM.RS), h = mid(f, LM.LH, LM.RH); return Math.atan2(Math.abs(s[0] - h[0]), h[1] - s[1]) * 180 / Math.PI; } },
      { key: 'headHeight', label: 'Head height', unit: 'cm', f: f => cm(head0 - Y(f, LM.NOSE)) },
    ];
  }
  const i0 = sw.start, i1 = sw.end;
  return defs.map(d => {
    const v = [];
    for (let i = i0; i <= i1; i++) { const f = frames[i]; v.push(f ? d.f(f) : null); }
    for (let k = 0; k < v.length; k++) if (v[k] === null) v[k] = k ? v[k - 1] : (v.find(x => x !== null) ?? 0); // hold through gaps
    // light smoothing so the numbers don't flicker
    const sm = v.map((_, k) => { let s = 0, n = 0; for (let j = Math.max(0, k - 2); j <= Math.min(v.length - 1, k + 2); j++) { s += v[j]; n++; } return s / n; });
    return { ...d, f: undefined, i0, values: sm };
  });
}
export const fmtVal = (d, v) => d.unit === '%' ? `${v > 0 ? '+' : ''}${Math.round(v)}%` : d.unit === '°' ? `${Math.round(v)}°` : `${v > 0 ? '+' : ''}${Math.round(v)} cm`;

// ---------- clubhead estimate ----------
// The club points roughly away from the centre of the swing (between the shoulders) through the hands, and lags
// behind the hands' motion while the wrists are hinged (most at the top and early downswing, none at address and
// impact). Calibrated so the head sits at the ball at address when the ball was found.
export function estimateClub(frames, sw, ball) {
  const out = [], a0 = frames[sw.address];
  if (!a0) return out;
  const L = torso(a0);
  const H0 = mid(a0, LM.LW, LM.RW), C0 = mid(a0, LM.LS, LM.RS);
  const len = ball ? Math.hypot(ball[0] - H0[0], ball[1] - H0[1]) : 1.9 * L;
  const ang0 = Math.atan2(H0[1] - C0[1], H0[0] - C0[0]);
  const off = ball ? Math.atan2(ball[1] - H0[1], ball[0] - H0[0]) - ang0 : 0;
  const hinge = i => { // 0 at address and impact, up to ~1.4 rad at the top, some lag early down, refolds in the finish
    if (i <= sw.address) return 0;
    if (i <= sw.top) { const q = (i - sw.address) / Math.max(1, sw.top - sw.address); return 1.45 * Math.min(1, q * 1.4); }
    if (i <= sw.impact) { const q = (i - sw.top) / Math.max(1, sw.impact - sw.top); return 1.45 * (1 - Math.pow(q, 2.2)); }
    const q = (i - sw.impact) / Math.max(1, sw.finish - sw.impact); return 1.1 * Math.min(1, Math.max(0, (q - 0.35) / 0.65));
  };
  let prevV = [0, -1];
  for (let i = sw.start; i <= sw.end; i++) {
    const f = frames[i];
    if (!f) { out.push(out.length ? out[out.length - 1] : null); continue; }
    const H = mid(f, LM.LW, LM.RW), C = mid(f, LM.LS, LM.RS);
    const fn = frames[i + 1] || f, fp = frames[i - 1] || f;
    const v = [(mid(fn, LM.LW, LM.RW)[0] - mid(fp, LM.LW, LM.RW)[0]), (mid(fn, LM.LW, LM.RW)[1] - mid(fp, LM.LW, LM.RW)[1])];
    const sp = Math.hypot(v[0], v[1]); if (sp > L * 0.01) prevV = [v[0] / sp, v[1] / sp];
    const radial = Math.atan2(H[1] - C[1], H[0] - C[0]) + off * (1 - Math.min(1, hinge(i) / 1.45));
    const back = Math.atan2(-prevV[1], -prevV[0]); // the club trails the hands' motion
    let d = back - radial; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const a = radial + Math.sign(d) * Math.min(Math.abs(d), hinge(i));
    out.push([H[0] + len * Math.cos(a), H[1] + len * Math.sin(a)]);
  }
  // smooth
  return out.map((p, k) => { if (!p) return p; let x = 0, y = 0, n = 0; for (let j = Math.max(0, k - 2); j <= Math.min(out.length - 1, k + 2); j++) if (out[j]) { x += out[j][0]; y += out[j][1]; n++; } return [x / n, y / n]; });
}

// ---------- coaching per moment ----------
const PHASE_FAULTS = {
  setup: ['setup_upright', 'setup_hunched'],
  top: ['posture_loss_backswing', 'trail_knee_straightens', 'hip_sway', 'head_sway', 'reverse_pivot', 'lead_arm_collapse', 'limited_turn', 'tempo_quick', 'tempo_slow', 'tempo_inconsistent'],
  impact: ['early_extension', 'over_the_top', 'stuck_inside', 'head_dip', 'head_rise', 'head_toward_ball', 'hanging_back', 'hip_slide', 'reverse_tilt_impact'],
  finish: ['finish_on_back_foot'],
};
const GOOD = {
  setup: ['Good setup.', 'Your posture at address is inside the normal range. Watch the three numbers: they start from here.'],
  top: ['Solid position at the top.', 'Nothing measured at the top is outside the normal range for this camera angle.'],
  impact: ['You keep your posture into impact.', 'Nothing measured on the way down is outside the normal range for this camera angle.'],
  finish: ['Balanced finish.', 'You finish without falling back. Hold it for a two-count on every swing.'],
};
export const PHASES = [['setup', 'Setup', 'At setup'], ['top', 'Top', 'At the top'], ['impact', 'Pre-impact', 'Before impact'], ['finish', 'Finish', 'At the finish']];
export function phaseCoach(faults, FAULTS) {
  const out = {};
  for (const [ph] of PHASES) {
    const hit = faults.filter(f => PHASE_FAULTS[ph].includes(f.id)).sort((a, b) => b.severity - a.severity)[0];
    const F = hit && FAULTS[hit.id];
    out[ph] = F ? { id: hit.id, head: (F.feels && F.feels[0]) || F.name, body: hit.evidence, name: F.name } : { head: GOOD[ph][0], body: GOOD[ph][1] };
  }
  return out;
}

// ---------- 3D view ----------
// Your swing as the shaded mannequin of the coaching diagrams, driven by the cleaned world landmarks (body3d.js),
// with a floor, the ball and the target line. Drag to turn it. The club is an estimate.
function mount3D(pane, ctx, sw, fps) {
  const { swingWorld, mannequinFrame } = ctx.body3d, A = ctx.anim;
  const S = swingWorld(ctx.world, sw, fps, ctx.handed);
  if (!S) return null;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '40 190 520 700'); svg.setAttribute('class', 'rp-3dv'); svg.setAttribute('aria-hidden', 'true');
  pane.appendChild(svg);
  const floor = A.svgEl('g', {}, svg), R = A.glRenderer();
  // the smooth GPU golfer on a canvas above the floor; the SVG mannequin if WebGL2 isn't available
  let man = null, cv = null, c2 = null;
  if (R) { cv = document.createElement('canvas'); cv.className = 'rp-3dh'; pane.appendChild(cv); c2 = cv.getContext('2d'); }
  else man = A.createMannequin(svg, '#2E8A55', { clubDash: true });
  const B0 = mannequinFrame(S, sw, sw.address, fps), ball = [B0.clubHead[0], 0.02, B0.clubHead[2]];
  const ring = (cam, c, r) => { let d = ''; for (let a = 0; a <= 48; a++) { const t = a / 48 * Math.PI * 2, q = cam.proj([c[0] + Math.cos(t) * r, 0, c[2] + Math.sin(t) * r]); d += (a ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1); } return d; };
  return {
    svg,
    draw(i, yaw) {
      const cam = A.orbitCam(yaw, [300, 752], 230);
      const c = [(B0.ankL[0] + B0.ankR[0]) / 2, 0, (B0.ankL[2] + B0.ankR[2]) / 2 + 0.15];
      const tl0 = cam.proj([ball[0] - 0.6, 0, ball[2]]), tl1 = cam.proj([ball[0] + 2.2, 0, ball[2]]), bp = cam.proj(ball);
      floor.innerHTML = `<path d="${ring(cam, c, 0.55)}" fill="rgba(70,50,20,.05)" stroke="rgba(70,50,20,.16)" stroke-width="1.5"/><path d="${ring(cam, c, 1.05)}" fill="none" stroke="rgba(70,50,20,.10)" stroke-width="1.5"/>`
        + `<line x1="${tl0[0]}" y1="${tl0[1]}" x2="${tl1[0]}" y2="${tl1[1]}" stroke="#D9A21B" stroke-width="3" stroke-dasharray="10 8"/>`
        + (i <= sw.impact ? `<circle cx="${bp[0]}" cy="${bp[1]}" r="${(0.022 * cam.scale(bp[2]) + 2).toFixed(1)}" fill="#fff" stroke="#B9AE9C" stroke-width="1.5"/>` : '');
      const B = mannequinFrame(S, sw, i, fps);
      if (man) { man.draw(B, cam); return; }
      const r = pane.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1), VB = [40, 190, 520, 700];
      const w = Math.round(r.width * d), h = Math.round(r.height * d);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } else c2.clearRect(0, 0, w, h);
      const f = A.fitRect(r.width, r.height, VB);
      R.draw(c2, f.x * d, f.y * d, VB[2] * f.s * d, VB[3] * f.s * d, VB, cam, B, { shirt: '#2E7A4B' });
    },
    show(on) { svg.style.display = on ? '' : 'none'; if (cv) cv.style.display = on ? '' : 'none'; },
  };
}

// A body-shaped mask from the joints (for videos without a stored outline, e.g. analysed on iPhone): rounded limbs,
// torso and head sized from the torso length. Drawn opaque on g (an empty canvas) in studio coordinates (x*s + ox);
// apply it to the picture in one destination-in draw.
const MASK_LIMBS = [[11, 13, 0.24], [13, 15, 0.2], [12, 14, 0.24], [14, 16, 0.2], [15, 19, 0.16], [16, 20, 0.16],
  [23, 25, 0.38], [25, 27, 0.28], [24, 26, 0.38], [26, 28, 0.28], [27, 31, 0.2], [28, 32, 0.2], [29, 31, 0.2], [30, 32, 0.2]];
export function bodyMask(g, f, s, ox, oy) {
  const L = torso(f), P = k => [ox + X(f, k) * s, oy + Y(f, k) * s], ok = k => f.p[k * 3 + 2] >= 0.2;
  g.fillStyle = g.strokeStyle = '#000'; g.lineCap = g.lineJoin = 'round';
  for (const [a, b, w] of MASK_LIMBS) { if (!ok(a) || !ok(b)) continue; const p = P(a), q = P(b); g.lineWidth = w * L * s; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
  const t = [P(11), P(12), P(24), P(23)]; g.lineWidth = 0.3 * L * s; g.beginPath(); t.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke();
  const sh = [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2], ears = ok(7) && ok(8) ? [(X(f, 7) + X(f, 8)) / 2 * s + ox, (Y(f, 7) + Y(f, 8)) / 2 * s + oy] : P(0);
  const hd = [(ears[0] * 2 + P(0)[0]) / 3, (ears[1] * 2 + P(0)[1]) / 3];
  g.lineWidth = 0.26 * L * s; g.beginPath(); g.moveTo(sh[0], sh[1]); g.lineTo(hd[0], hd[1]); g.stroke(); // neck
  g.beginPath(); g.arc(hd[0], hd[1], 0.31 * L * s, 0, 7); g.fill();
}

// ---------- the component ----------
// ctx: { v (video element, already has its src), frames, world (array|null), masks ({w,h,rle}|null), sw, clip, view,
//        handed, faults, FAULTS, esc, onFrame(g, t, scale) (extra drawing in video pixels × scale, e.g. the tracer; drawn on the video and on the scan), drawSkeleton, drawPath, maskImage }
export function mountReplay(root, ctx) {
  const { v, frames, sw, clip, esc } = ctx, fps = clip.fps;
  const ser = series(frames, sw, ctx.view, ctx.handed) || [];
  const ball = ctx.ball || null;
  const club = estimateClub(frames, sw, ball);
  const coach = phaseCoach(ctx.faults || [], ctx.FAULTS);
  const stopF = { setup: sw.address, top: sw.top, impact: Math.max(sw.top + 1, sw.impact - Math.max(1, Math.round(fps * 0.03))), finish: sw.finish };
  const t0 = sw.start / fps, t1 = (sw.end + 1) / fps, tf = i => (i + 0.5) / fps;
  const has3D = !!(ctx.world && ctx.world.some((w, i) => w && i >= sw.start && i <= sw.end));
  const hasMask = !!(ctx.masks && ctx.masks.rle && ctx.masks.rle.some((m, i) => m && i >= sw.start && i <= sw.end));
  root.innerHTML = `<div class="rp">
    <div class="rp-top"><div class="seg" id="rpMode" role="group" aria-label="Replay mode"><button data-m="guided" class="on" aria-pressed="true">▶ Guided replay</button><button data-m="full" aria-pressed="false">Full swing</button></div></div>
    <div class="rp-stage" style="--ar:${clip.w}/${clip.h}">
      <div class="rp-pane rp-video"><span class="rp-pill">Scan on</span><video playsinline muted preload="auto"></video><canvas class="rp-ov"></canvas></div>
      <div class="rp-pane rp-studio"><button class="rp-pill rp-3d" id="rp3d" ${has3D ? '' : 'disabled title="Re-analyse the video to get the 3D view"'}>Rotate 3D ↻</button><canvas class="rp-st"></canvas>
        <figure class="rp-inset" hidden><img alt=""><figcaption></figcaption></figure>
        <div class="rp-legend"><span><i style="border-color:${COLORS[0]}"></i>Clubhead (estimate)</span><span><i class="dot"></i>Ball</span></div><div class="rp-legend rp-legend3" hidden><span>Drag to turn · club and depth are estimates</span></div></div>
    </div>
    <div class="rp-chips">${ser.map((d, k) => `<div class="rp-chip"><i style="background:${COLORS[k]}"></i><span>${esc(d.label)}</span><b id="rpv${k}">–</b></div>`).join('')}</div>
    <svg class="rp-graph" id="rpGraph" preserveAspectRatio="none" role="img" aria-label="The three measurements through the swing"></svg>
    <div class="rp-bar"><button class="rp-play" id="rpPlay" aria-label="Play">▶</button><span class="rp-time" id="rpTime">0.00 s</span>
      <div class="seg rp-phases" id="rpPh">${PHASES.map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</div>
      <button class="rp-pill rp-speed" id="rpSpd">¼×</button><button class="rp-pill" id="rpSnd">Sound off</button></div>
    <div class="rp-coach" aria-live="polite"><h3 id="rpHead"></h3><p id="rpBody" class="muted"></p></div>
  </div>`;
  const $ = s => root.querySelector(s);
  const vEl = $('video'); vEl.replaceWith(v); v.className = ''; v.muted = true; v.playsInline = true; v.loop = false;
  const ov = $('.rp-ov'), og = ov.getContext('2d'), st = $('.rp-st'), sg = st.getContext('2d');
  let mode = 'guided', speeds = [0.25, 0.5, 1], spd = 0, show3D = false, yaw = ctx.view === 'fo' ? Math.PI / 2 - 0.35 : 0.45, drag = null, touched = false, v3 = null, phase = 'setup', holdUntil = 0, nextStop = 0, lastT = -1, alive = true;
  const stops = PHASES.map(([k]) => k);

  // studio crop: the golfer plus the club path, from the whole swing
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (let i = sw.start; i <= sw.end; i++) { const f = frames[i]; if (!f) continue; for (let k = 0; k < 33; k++) { if (f.p[k * 3 + 2] < 0.3) continue; bx0 = Math.min(bx0, X(f, k)); bx1 = Math.max(bx1, X(f, k)); by0 = Math.min(by0, Y(f, k)); by1 = Math.max(by1, Y(f, k)); } }
  for (const p of club) if (p) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
  if (!Number.isFinite(bx0)) { bx0 = 0; by0 = 0; bx1 = clip.w; by1 = clip.h; }
  const padX = (bx1 - bx0) * 0.08, padY = (by1 - by0) * 0.06;
  const crop = { x: bx0 - padX, y: by0 - padY, w: bx1 - bx0 + 2 * padX, h: by1 - by0 + 2 * padY };

  const maskC = document.createElement('canvas'), mg = maskC.getContext('2d');
  const cutC = document.createElement('canvas'), cg = cutC.getContext('2d');
  let maskIdx = -1;
  const fit = (c) => { const r = c.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); const w = Math.round(r.width * d), h = Math.round(r.height * d); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return d; };

  // graph
  const G = $('#rpGraph'), n = ser[0] ? ser[0].values.length : 0;
  const drawGraph = () => {
    if (!n) { G.innerHTML = ''; return; }
    const W = 1000, H = 120, px = i => (i / Math.max(1, n - 1)) * W;
    let h = '';
    for (const [k, l] of PHASES) { const x = px(stopF[k] - sw.start); h += `<line x1="${x}" x2="${x}" y1="0" y2="${H}" class="rp-tick"/>`; }
    ser.forEach((d, k) => { const lo = Math.min(...d.values), hi = Math.max(...d.values), r = hi - lo || 1; h += `<polyline fill="none" stroke="${COLORS[k]}" stroke-width="3" vector-effect="non-scaling-stroke" points="${d.values.map((y, i) => `${px(i).toFixed(1)},${(H - 10 - (y - lo) / r * (H - 20)).toFixed(1)}`).join(' ')}"/>`; });
    h += `<rect id="rpHead2" x="0" y="0" width="14" height="${H}" class="rp-play-band"/><line id="rpHeadL" x1="0" x2="0" y1="0" y2="${H}" class="rp-head"/>`;
    G.setAttribute('viewBox', `0 0 ${W} ${H}`); G.innerHTML = h;
  };
  drawGraph();
  G.addEventListener('pointerdown', e => { const r = G.getBoundingClientRect(), q = (e.clientX - r.left) / r.width; v.pause(); setPlayIcon(); v.currentTime = t0 + q * (t1 - t0); holdUntil = 0; });

  const setPlayIcon = () => { const b = $('#rpPlay'); b.textContent = v.paused ? '▶' : '❚❚'; b.setAttribute('aria-label', v.paused ? 'Play' : 'Pause'); };
  const showCoach = ph => {
    phase = ph; const c = coach[ph];
    $('#rpHead').textContent = c.head; $('#rpBody').textContent = c.body;
    root.querySelectorAll('#rpPh button').forEach(b => { const on = b.dataset.k === ph; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  };
  const showInset = ph => {
    const fig = $('.rp-inset'), img = ctx.shots && ctx.shots[{ setup: 'address', top: 'top', impact: 'impact', finish: 'finish' }[ph]];
    if (!img || show3D) { fig.hidden = true; return; }
    fig.querySelector('img').src = img; fig.querySelector('figcaption').textContent = PHASES.find(p => p[0] === ph)[2]; fig.hidden = false;
  };
  const phaseAt = i => i < stopF.top - 2 ? 'setup' : i < stopF.impact - 1 ? 'top' : i < stopF.finish - 2 ? 'impact' : 'finish';

  function render() {
    if (!alive || !root.isConnected) { alive = false; return; }
    const t = v.currentTime, i = Math.min(sw.end, Math.max(sw.start, Math.round(t * fps - 0.5)));
    // guided stops
    if (mode === 'guided' && !v.paused && nextStop < stops.length && i >= stopF[stops[nextStop]]) {
      const ph = stops[nextStop]; v.pause(); v.currentTime = tf(stopF[ph]); showCoach(ph); showInset(ph);
      holdUntil = performance.now() + (ph === 'finish' ? 3200 : 2600); nextStop++;
    }
    if (mode === 'guided' && v.paused && holdUntil && performance.now() > holdUntil) {
      holdUntil = 0; $('.rp-inset').hidden = true;
      if (nextStop >= stops.length) { nextStop = 0; v.currentTime = t0; }
      v.play().catch(() => {});
    }
    if (!v.paused && t >= t1 - 0.01) { if (mode === 'full') v.currentTime = t0; else { nextStop = 0; v.currentTime = t0; } }
    if (mode === 'full' && phaseAt(i) !== phase) showCoach(phaseAt(i));
    setPlayIcon();
    // left: video overlay
    const d = fit(ov), sc = ov.width / clip.w;
    og.clearRect(0, 0, ov.width, ov.height);
    const f = frames[i];
    if (f) {
      ctx.drawPath(og, sw.handPath, sc, i - sw.address);
      ctx.drawSkeleton(og, f, sc, '#FFFFFF');
      if (ctx.view !== 'fo') { // grip–knee bracket
        const hx = (X(f, LM.LW) + X(f, LM.RW)) / 2, kx = (X(f, LM.LK) + X(f, LM.RK)) / 2, ky = (Y(f, LM.LK) + Y(f, LM.RK)) / 2;
        og.strokeStyle = COLORS[0]; og.lineWidth = 2.5 * d; og.beginPath(); og.moveTo(kx * sc, (ky - 14 * d / sc) * sc); og.lineTo(kx * sc, ky * sc); og.lineTo(hx * sc, ky * sc); og.lineTo(hx * sc, (ky - 14 * d / sc) * sc); og.stroke();
      }
    }
    if (ctx.onFrame) ctx.onFrame(og, t, sc);
    // chips + graph head
    const k = i - sw.start;
    ser.forEach((dd, j) => { const el = root.querySelector('#rpv' + j); if (el) el.textContent = fmtVal(dd, dd.values[Math.max(0, Math.min(n - 1, k))]); });
    const hx = n ? (k / Math.max(1, n - 1)) * 1000 : 0, hl = root.querySelector('#rpHeadL'), hb = root.querySelector('#rpHead2');
    if (hl) { hl.setAttribute('x1', hx); hl.setAttribute('x2', hx); hb.setAttribute('x', hx - 7); }
    $('#rpTime').textContent = `${Math.max(0, t - t0).toFixed(2)} s`;
    // right: studio
    const d2 = fit(st), W = st.width, H = st.height;
    sg.clearRect(0, 0, W, H);
    if (show3D) {
      if (!drag && !touched) yaw += 0.003; // a slow turn until you drag it yourself
      if (v3) v3.draw(i, yaw);
    } else {
      // widen the view to take in the shot tracer (only the part inside the camera frame)
      const fp = (ctx.flightPts && ctx.flightPts()) || [], cr = { ...crop };
      if (fp.length) {
        let x0 = cr.x, y0 = cr.y, x1 = cr.x + cr.w, y1 = cr.y + cr.h;
        for (const [x, y] of fp) { const cx = Math.max(0, Math.min(clip.w, x)), cy = Math.max(0, Math.min(clip.h, y)); x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); }
        Object.assign(cr, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
      const s = Math.min(W / cr.w, H / cr.h), ox = (W - cr.w * s) / 2 - cr.x * s, oy = (H - cr.h * s) / 2 - cr.y * s;
      // floor grid
      sg.strokeStyle = 'rgba(70,50,20,.08)'; sg.lineWidth = 1;
      const gy = H * 0.84; for (let y = gy; y < H; y += 10 * d2) { sg.beginPath(); sg.moveTo(0, y); sg.lineTo(W, y); sg.stroke(); }
      for (let x = 0; x < W; x += 18 * d2) { sg.beginPath(); sg.moveTo(x, gy); sg.lineTo(W / 2 + (x - W / 2) * 1.6, H); sg.stroke(); }
      const m = hasMask && ctx.masks.rle[i];
      if ((m || f) && v.readyState >= 2) {
        cutC.width = W; cutC.height = H;
        cg.drawImage(v, ox, oy, clip.w * s, clip.h * s);
        cg.globalCompositeOperation = 'destination-in';
        if (m) { // stored outline from segmentation
          if (maskIdx !== i) { maskC.width = ctx.masks.w; maskC.height = ctx.masks.h; mg.putImageData(ctx.maskImage(m, ctx.masks.w, ctx.masks.h), 0, 0); maskIdx = i; }
          cg.filter = 'blur(1px)'; cg.drawImage(maskC, ox, oy, clip.w * s, clip.h * s);
        } else { // outline drawn from the tracked joints, on its own canvas, then applied once
          maskC.width = W; maskC.height = H; maskIdx = -1; bodyMask(mg, f, s, ox, oy);
          cg.filter = `blur(${2 * d2}px)`; cg.drawImage(maskC, 0, 0);
        }
        cg.filter = 'none'; cg.globalCompositeOperation = 'source-atop';
        cg.strokeStyle = 'rgba(255,255,255,.22)'; cg.lineWidth = 1; // scan mesh
        for (let y = 0; y < H; y += 6 * d2) { cg.beginPath(); cg.moveTo(0, y); cg.lineTo(W, y); cg.stroke(); }
        for (let x = 0; x < W; x += 6 * d2) { cg.beginPath(); cg.moveTo(x, 0); cg.lineTo(x, H); cg.stroke(); }
        cg.globalCompositeOperation = 'source-over';
        sg.drawImage(cutC, 0, 0);
      } else if (f) { // no outline stored: a solid figure from the skeleton
        sg.save(); sg.translate(ox, oy); sg.scale(s, s);
        ctx.drawSkeleton(sg, f, 1, '#2E5E3E', 7 / s * d2);
        sg.restore();
      }
      // club path (estimate) up to now, then ball
      const upto = Math.max(0, Math.min(club.length, k + 1));
      sg.setLineDash([6 * d2, 5 * d2]); sg.strokeStyle = COLORS[0]; sg.lineWidth = 2.2 * d2; sg.beginPath();
      let started = false;
      for (let j = 0; j < upto; j++) { const p = club[j]; if (!p) continue; const x = ox + p[0] * s, y = oy + p[1] * s; started ? sg.lineTo(x, y) : sg.moveTo(x, y); started = true; }
      sg.stroke(); sg.setLineDash([]);
      const cp = club[Math.min(club.length - 1, Math.max(0, k))];
      if (cp && f) { const hx2 = ox + (X(f, LM.LW) + X(f, LM.RW)) / 2 * s, hy2 = oy + (Y(f, LM.LW) + Y(f, LM.RW)) / 2 * s; sg.strokeStyle = '#3A2F25'; sg.lineWidth = 2 * d2; sg.beginPath(); sg.moveTo(hx2, hy2); sg.lineTo(ox + cp[0] * s, oy + cp[1] * s); sg.stroke(); sg.fillStyle = COLORS[0]; sg.beginPath(); sg.arc(ox + cp[0] * s, oy + cp[1] * s, 3.5 * d2, 0, 7); sg.fill(); }
      const bp = ball || (club[sw.address - sw.start] || null);
      if (bp && i <= sw.impact) { sg.fillStyle = '#2E7A4B'; sg.beginPath(); sg.arc(ox + bp[0] * s, oy + bp[1] * s, 4 * d2, 0, 7); sg.fill(); }
      if (ctx.onFrame) { sg.save(); sg.translate(ox, oy); ctx.onFrame(sg, t, s); sg.restore(); } // shot tracer on the scan too
    }
    lastT = t;
    'requestVideoFrameCallback' in v && !v.paused ? v.requestVideoFrameCallback(render) : requestAnimationFrame(render);
  }

  // controls
  $('#rpPlay').addEventListener('click', () => { if (v.paused) { holdUntil = 0; $('.rp-inset').hidden = true; if (v.currentTime >= t1 - 0.02) { v.currentTime = t0; nextStop = 0; } v.play().catch(() => {}); } else { v.pause(); holdUntil = 0; } setPlayIcon(); });
  $('#rpPh').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const ph = b.dataset.k; v.pause(); holdUntil = 0; v.currentTime = tf(stopF[ph]); showCoach(ph); showInset(ph); nextStop = stops.indexOf(ph) + 1; setPlayIcon(); });
  $('#rpSpd').addEventListener('click', () => { spd = (spd + 1) % speeds.length; v.playbackRate = speeds[spd]; $('#rpSpd').textContent = ['¼×', '½×', '1×'][spd]; });
  $('#rpSnd').addEventListener('click', () => { v.muted = !v.muted; $('#rpSnd').textContent = v.muted ? 'Sound off' : 'Sound on'; });
  $('#rpMode').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.m; root.querySelectorAll('#rpMode button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); holdUntil = 0; $('.rp-inset').hidden = true; nextStop = stops.findIndex(k => stopF[k] > Math.round(v.currentTime * fps)); if (nextStop < 0) nextStop = stops.length; if (v.paused) v.play().catch(() => {}); });
  const b3 = $('#rp3d');
  b3.addEventListener('click', () => {
    if (!has3D) return;
    if (!v3 && !show3D) { try { v3 = mount3D($('.rp-studio'), ctx, sw, fps); } catch (e) { console.error(e); v3 = null; } if (!v3) return; }
    show3D = !show3D; v3.show(show3D);
    b3.textContent = show3D ? 'Cut-out view' : 'Rotate 3D ↻'; $('.rp-inset').hidden = true; root.querySelector('.rp-legend').hidden = show3D; root.querySelector('.rp-legend3').hidden = !show3D;
    if (v.paused) requestAnimationFrame(render);
  });
  st.addEventListener('pointerdown', e => { if (!show3D) return; touched = true; drag = { x: e.clientX, yaw }; st.setPointerCapture(e.pointerId); });
  st.addEventListener('pointermove', e => { if (drag) yaw = drag.yaw + (e.clientX - drag.x) * 0.012; });
  st.addEventListener('pointerup', () => { drag = null; });
  v.addEventListener('seeked', () => { if (v.paused) requestAnimationFrame(render); });
  v.playbackRate = speeds[spd];
  showCoach('setup');
  const start = () => { v.currentTime = t0; nextStop = 0; v.play().catch(() => {}); render(); };
  if (v.readyState >= 1) start(); else v.addEventListener('loadedmetadata', start, { once: true });
  return { stop: () => { alive = false; v.pause(); } };
}
