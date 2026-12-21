// SVG charts for the Practice and My game screens. Each returns an <svg> string with a fixed viewBox that
// scales to its container. Text is English (the i18n module translates it on screen); data labels are escaped.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fin = Number.isFinite;
const C = { good: 'var(--ok)', bad: 'var(--red)', main: 'var(--green2)', ink: 'var(--ink)', muted: 'var(--muted)', line: 'var(--line)', amber: 'var(--amber)' };
const nice = (lo, hi, n = 4) => { const span = hi - lo || 1, step0 = span / n, p = Math.pow(10, Math.floor(Math.log10(step0))); const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(s => s >= step0) || p * 10; const a = Math.floor(lo / step) * step, out = []; for (let v = a; out.length < 50; v += step) { out.push(+v.toFixed(6)); if (v >= hi - 1e-9) break; } return { ticks: out, step }; };
const svg = (w, h, body, label) => `<svg class="pchart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
const dotColour = (s, latest) => s.session === latest ? C.main : 'color-mix(in srgb, var(--green2) 40%, transparent)';

// Top-down view of where the shots landed: carry up the screen, offline left/right, 1-SD ellipse.
export function dispersion(shots, { label = 'Where your shots land', unit = 'yd' } = {}) {
  const pts = shots.filter(s => fin(s.carry) && fin(s.side));
  if (pts.length < 2) return '';
  const W = 320, H = 300, P = { l: 34, r: 12, t: 14, b: 26 };
  const carries = pts.map(s => s.carry), sides = pts.map(s => s.side);
  const cLo = Math.min(...carries), cHi = Math.max(...carries), sMax = Math.max(15, ...sides.map(Math.abs)) * 1.15;
  const yr = nice(Math.max(0, cLo - (cHi - cLo) * 0.25 - 5), cHi + (cHi - cLo) * 0.15 + 5);
  const y0 = yr.ticks[0], y1 = yr.ticks[yr.ticks.length - 1];
  const X = v => P.l + (v + sMax) / (2 * sMax) * (W - P.l - P.r), Y = v => P.t + (y1 - v) / (y1 - y0) * (H - P.t - P.b);
  let b = '';
  for (const t of yr.ticks) b += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${C.line}"/><text x="${P.l - 4}" y="${Y(t) + 3}" text-anchor="end" class="pc-t">${Math.round(t)}</text>`;
  b += `<line x1="${X(0)}" x2="${X(0)}" y1="${P.t}" y2="${H - P.b}" stroke="${C.amber}" stroke-dasharray="5 4" stroke-width="1.5"/>`;
  const mx = sides.reduce((a, v) => a + v, 0) / sides.length, my = carries.reduce((a, v) => a + v, 0) / carries.length;
  const sdx = Math.sqrt(sides.reduce((a, v) => a + (v - mx) ** 2, 0) / Math.max(1, sides.length - 1)), sdy = Math.sqrt(carries.reduce((a, v) => a + (v - my) ** 2, 0) / Math.max(1, carries.length - 1));
  if (pts.length >= 3) b += `<ellipse cx="${X(mx)}" cy="${Y(my)}" rx="${Math.max(3, X(mx + sdx) - X(mx))}" ry="${Math.max(3, Y(my - sdy) - Y(my))}" fill="color-mix(in srgb, var(--green2) 12%, transparent)" stroke="${C.main}" stroke-dasharray="3 3"/>`;
  const latest = Math.max(...pts.map(s => s.session ?? 0));
  for (const s of pts) b += `<circle cx="${X(s.side)}" cy="${Y(s.carry)}" r="5" fill="${dotColour(s, latest)}" stroke="var(--card)" stroke-width="1.5"/>`;
  b += `<path d="M${X(mx) - 6},${Y(my)}h12M${X(mx)},${Y(my) - 6}v12" stroke="${C.ink}" stroke-width="2"/>`;
  b += `<text x="${P.l + 2}" y="${H - 8}" class="pc-t">← Left</text><text x="${W - P.r}" y="${H - 8}" text-anchor="end" class="pc-t">Right →</text><text x="${X(0)}" y="${H - 8}" text-anchor="middle" class="pc-t">Target</text>`;
  b += `<text x="8" y="${P.t + 4}" class="pc-t" transform="rotate(-90 8 ${P.t + 4})" text-anchor="end">Carry (${unit})</text>`;
  return svg(W, H, b, label);
}

// Face angle against club path. On the diagonal the face matches the path (no curve); above it the face is
// open to the path (curves right), below it closed (curves left). flip mirrors the curve words for a left-hander.
export function facePath(shots, { flip = 1 } = {}) {
  const pts = shots.filter(s => fin(s.path) && fin(s.face));
  if (pts.length < 2) return '';
  const W = 300, H = 300, P = 30, m = Math.max(6, ...pts.flatMap(s => [Math.abs(s.path), Math.abs(s.face)])) * 1.15;
  const X = v => P + (v + m) / (2 * m) * (W - 2 * P), Y = v => P + (m - v) / (2 * m) * (H - 2 * P);
  let b = `<rect x="${P}" y="${P}" width="${W - 2 * P}" height="${H - 2 * P}" fill="none" stroke="${C.line}"/>`;
  b += `<polygon points="${X(-m)},${Y(-m)} ${X(m)},${Y(m)} ${X(-m)},${Y(m)}" fill="color-mix(in srgb, var(--amber) 8%, transparent)"/>`;
  b += `<line x1="${X(-m)}" y1="${Y(-m)}" x2="${X(m)}" y2="${Y(m)}" stroke="${C.muted}" stroke-dasharray="4 4"/>`;
  b += `<line x1="${X(0)}" x2="${X(0)}" y1="${P}" y2="${H - P}" stroke="${C.line}"/><line x1="${P}" x2="${W - P}" y1="${Y(0)}" y2="${Y(0)}" stroke="${C.line}"/>`;
  const openWord = flip > 0 ? 'Curves right' : 'Curves left', closedWord = flip > 0 ? 'Curves left' : 'Curves right';
  b += `<text x="${X(-m) + 6}" y="${Y(m) + 14}" class="pc-t">${openWord}</text><text x="${X(m) - 6}" y="${Y(-m) - 6}" text-anchor="end" class="pc-t">${closedWord}</text>`;
  const latest = Math.max(...pts.map(s => s.session ?? 0));
  for (const s of pts) b += `<circle cx="${X(s.path)}" cy="${Y(s.face)}" r="5" fill="${dotColour(s, latest)}" stroke="var(--card)" stroke-width="1.5"/>`;
  b += `<text x="${W / 2}" y="${H - 8}" text-anchor="middle" class="pc-t">Club path: out-to-in ← → in-to-out</text>`;
  b += `<text x="10" y="${H / 2}" text-anchor="middle" class="pc-t" transform="rotate(-90 10 ${H / 2})">Face: left ← → right</text>`;
  return svg(W, H, b, 'Face angle against club path');
}

// Strike: smash factor against club speed, with the centred-strike band.
export function strike(shots, band) {
  const pts = shots.filter(s => fin(s.smash) && fin(s.clubSpeed));
  if (pts.length < 2) return '';
  const W = 320, H = 220, P = { l: 40, r: 12, t: 12, b: 30 };
  const xs = pts.map(s => s.clubSpeed), ys = pts.map(s => s.smash);
  const xr = nice(Math.min(...xs) - 3, Math.max(...xs) + 3), yLo = Math.min(...ys, band ? band[1] : 9) - 0.04, yHi = Math.max(...ys, band ? band[0] + 0.05 : 0) + 0.03;
  const x0 = xr.ticks[0], x1 = xr.ticks[xr.ticks.length - 1];
  const X = v => P.l + (v - x0) / (x1 - x0) * (W - P.l - P.r), Y = v => P.t + (yHi - v) / (yHi - yLo) * (H - P.t - P.b);
  let b = '';
  if (band) b += `<rect x="${P.l}" width="${W - P.l - P.r}" y="${Y(Math.min(yHi, band[0] + 0.06))}" height="${Math.max(0, Y(band[0]) - Y(Math.min(yHi, band[0] + 0.06)))}" fill="color-mix(in srgb, var(--ok) 16%, transparent)"/><text x="${W - P.r - 4}" y="${Y(band[0]) - 4}" text-anchor="end" class="pc-t">Centred strike</text>`;
  for (const t of xr.ticks) b += `<text x="${X(t)}" y="${H - 14}" text-anchor="middle" class="pc-t">${xr.step % 1 ? t.toFixed(1) : Math.round(t)}</text>`;
  for (const t of nice(yLo, yHi, 3).ticks.filter(t => t >= yLo && t <= yHi)) b += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${C.line}"/><text x="${P.l - 4}" y="${Y(t) + 3}" text-anchor="end" class="pc-t">${t.toFixed(2)}</text>`;
  const latest = Math.max(...pts.map(s => s.session ?? 0));
  for (const s of pts) b += `<circle cx="${X(s.clubSpeed)}" cy="${Y(s.smash)}" r="5" fill="${band && s.smash < band[1] ? C.bad : dotColour(s, latest)}" stroke="var(--card)" stroke-width="1.5"/>`;
  b += `<text x="${(P.l + W - P.r) / 2}" y="${H - 2}" text-anchor="middle" class="pc-t">Club speed (mph) · smash factor up the side</text>`;
  return svg(W, H, b, 'Smash factor against club speed');
}

// Launch against spin with the target window (long clubs).
export function launchSpin(shots, win) {
  const pts = shots.filter(s => fin(s.launch) && fin(s.spin));
  if (pts.length < 2 || !win) return '';
  const W = 320, H = 220, P = { l: 44, r: 12, t: 12, b: 30 };
  const xs = pts.map(s => s.spin), ys = pts.map(s => s.launch);
  const xr = nice(Math.min(...xs, win.spin[0]) - 300, Math.max(...xs, win.spin[1]) + 300), yr = nice(Math.min(...ys, win.launch[0]) - 2, Math.max(...ys, win.launch[1]) + 2, 3);
  const x0 = xr.ticks[0], x1 = xr.ticks[xr.ticks.length - 1], y0 = yr.ticks[0], y1 = yr.ticks[yr.ticks.length - 1];
  const X = v => P.l + (v - x0) / (x1 - x0) * (W - P.l - P.r), Y = v => P.t + (y1 - v) / (y1 - y0) * (H - P.t - P.b);
  let b = `<rect x="${X(win.spin[0])}" y="${Y(win.launch[1])}" width="${X(win.spin[1]) - X(win.spin[0])}" height="${Y(win.launch[0]) - Y(win.launch[1])}" fill="color-mix(in srgb, var(--ok) 16%, transparent)" stroke="${C.good}" stroke-dasharray="4 3"/>`;
  b += `<text x="${X(win.spin[1]) - 4}" y="${Y(win.launch[1]) + 12}" text-anchor="end" class="pc-t">Target window</text>`;
  for (const t of xr.ticks) b += `<text x="${X(t)}" y="${H - 14}" text-anchor="middle" class="pc-t">${Math.round(t)}</text>`;
  for (const t of yr.ticks) b += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="${C.line}"/><text x="${P.l - 4}" y="${Y(t) + 3}" text-anchor="end" class="pc-t">${Math.round(t)}°</text>`;
  const latest = Math.max(...pts.map(s => s.session ?? 0));
  for (const s of pts) b += `<circle cx="${X(s.spin)}" cy="${Y(s.launch)}" r="5" fill="${dotColour(s, latest)}" stroke="var(--card)" stroke-width="1.5"/>`;
  b += `<text x="${(P.l + W - P.r) / 2}" y="${H - 2}" text-anchor="middle" class="pc-t">Spin (rpm) · launch angle up the side</text>`;
  return svg(W, H, b, 'Launch angle against spin');
}

// Every club's carry: bar to the average, whisker for ± one standard deviation, tick for total.
export function gapping(clubs) {
  const rows = clubs.filter(c => fin(c.stats.carry.mean));
  if (!rows.length) return '';
  const W = 320, rowH = 26, P = { l: 52, r: 40, t: 8, b: 22 }, H = P.t + P.b + rows.length * rowH;
  const max = Math.max(...rows.map(c => Math.max(c.stats.total.mean || 0, c.stats.carry.mean + (c.stats.carry.sd || 0)))) * 1.05;
  const X = v => P.l + v / max * (W - P.l - P.r);
  let b = '';
  for (const t of nice(0, max, 4).ticks.filter(t => t <= max)) b += `<line x1="${X(t)}" x2="${X(t)}" y1="${P.t}" y2="${H - P.b}" stroke="${C.line}"/><text x="${X(t)}" y="${H - 6}" text-anchor="middle" class="pc-t">${Math.round(t)}</text>`;
  rows.forEach((c, i) => {
    const y = P.t + i * rowH + rowH / 2, s = c.stats.carry;
    b += `<text x="${P.l - 6}" y="${y + 4}" text-anchor="end" class="pc-l">${esc(c.club)}</text>`;
    b += `<rect x="${P.l}" y="${y - 7}" width="${Math.max(0, X(s.mean) - P.l)}" height="14" rx="4" fill="color-mix(in srgb, var(--green2) 55%, transparent)"/>`;
    if (fin(s.sd)) b += `<path d="M${X(s.mean - s.sd)},${y}H${X(s.mean + s.sd)}M${X(s.mean - s.sd)},${y - 5}v10M${X(s.mean + s.sd)},${y - 5}v10" stroke="${C.ink}" stroke-width="1.5"/>`;
    if (fin(c.stats.total.mean)) b += `<line x1="${X(c.stats.total.mean)}" x2="${X(c.stats.total.mean)}" y1="${y - 9}" y2="${y + 9}" stroke="${C.amber}" stroke-width="2.5"/>`;
    b += `<text x="${W - 4}" y="${y + 4}" text-anchor="end" class="pc-l">${Math.round(s.mean)}</text>`;
  });
  return svg(W, H, b, 'Carry by club');
}

// Average carry and smash per practice session, oldest to newest.
export function sessionTrend(shots, key, { label = '', band = null, digits = 0 } = {}) {
  const by = new Map();
  for (const s of shots) if (fin(s[key])) { const k = s.session ?? 0; if (!by.has(k)) by.set(k, { date: s.date, v: [] }); by.get(k).v.push(s[key]); }
  const pts = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, o]) => ({ date: o.date, y: o.v.reduce((a, v) => a + v, 0) / o.v.length }));
  if (pts.length < 2) return '';
  const W = 320, H = 140, P = { l: 40, r: 12, t: 12, b: 24 };
  const ys = pts.map(p => p.y); let lo = Math.min(...ys, band ? band : Infinity), hi = Math.max(...ys, band ? band : -Infinity); const pad = (hi - lo || 1) * 0.2; lo -= pad; hi += pad;
  const X = i => P.l + i / (pts.length - 1) * (W - P.l - P.r), Y = v => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b);
  let b = '';
  if (band) b += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(band)}" y2="${Y(band)}" stroke="${C.good}" stroke-dasharray="4 3"/>`;
  b += `<polyline points="${pts.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ')}" fill="none" stroke="${C.main}" stroke-width="2.5"/>`;
  pts.forEach((p, i) => { b += `<circle cx="${X(i)}" cy="${Y(p.y)}" r="4" fill="${C.main}"/><text x="${X(i)}" y="${Y(p.y) - 8}" text-anchor="middle" class="pc-t">${p.y.toFixed(digits)}</text>`; });
  const f = d => d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  b += `<text x="${P.l}" y="${H - 6}" class="pc-t">${esc(f(pts[0].date))}</text><text x="${W - P.r}" y="${H - 6}" text-anchor="end" class="pc-t">${esc(f(pts[pts.length - 1].date))}</text>`;
  return svg(W, H, b, label);
}

// The four parts of the game: strokes gained when known (0 = the Arccos benchmark), otherwise the rating.
export function areaBars(areas) {
  const W = 320, rowH = 34, P = { l: 92, r: 16, t: 10, b: 22 }, H = P.t + P.b + areas.length * rowH;
  const withSg = areas.filter(a => fin(a.sg));
  const m = Math.max(1, ...withSg.map(a => Math.abs(a.sg))) * 1.15;
  const X = v => P.l + (v + m) / (2 * m) * (W - P.l - P.r);
  const tone = r => r === 'strength' ? C.good : r === 'leak' ? C.bad : r === 'ok' ? C.amber : C.line;
  const word = { strength: 'Strength', ok: 'OK', leak: 'Leak', unknown: 'No data' };
  let b = `<line x1="${X(0)}" x2="${X(0)}" y1="${P.t}" y2="${H - P.b}" stroke="${C.muted}"/>`;
  if (withSg.length) b += `<text x="${X(-m) + 2}" y="${H - 6}" class="pc-t">Losing strokes</text><text x="${X(m) - 2}" y="${H - 6}" text-anchor="end" class="pc-t">Gaining</text>`;
  areas.forEach((a, i) => {
    const y = P.t + i * rowH + rowH / 2;
    b += `<text x="${P.l - 8}" y="${y + 4}" text-anchor="end" class="pc-l">${esc(a.name)}</text>`;
    if (fin(a.sg)) {
      const x = X(a.sg);
      b += `<rect x="${Math.min(x, X(0))}" y="${y - 9}" width="${Math.abs(x - X(0))}" height="18" rx="4" fill="${tone(a.rating)}"/>`;
      b += `<text x="${a.sg < 0 ? X(0) + 6 : X(0) - 6}" y="${y + 4}" text-anchor="${a.sg < 0 ? 'start' : 'end'}" class="pc-l">${a.sg > 0 ? '+' : ''}${a.sg.toFixed(1)}</text>`;
    } else {
      b += `<rect x="${X(0) - 34}" y="${y - 9}" width="68" height="18" rx="9" fill="color-mix(in srgb, ${tone(a.rating)} 25%, transparent)" stroke="${tone(a.rating)}"/><text x="${X(0)}" y="${y + 4}" text-anchor="middle" class="pc-l">${word[a.rating]}</text>`;
    }
  });
  return svg(W, H, b, 'Your game by area');
}
