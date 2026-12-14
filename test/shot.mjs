// Practice-swing detection: impact clicks in audio, the ball leaving, and the decision.
import { transients, ballBlobs, classify, isPractice } from '../js/shot.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const rate = 44100, len = rate * 6, rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5; })();
const x = new Float32Array(len);
for (let i = 0; i < len; i++) x[i] = rnd() * 0.01; // room noise
// a swish at 1.5 s (slow 150 ms swell of noise) and clicks at 3.0 s and 4.8 s
for (let i = 0; i < rate * 0.3; i++) { const t = i / rate, a = Math.exp(-(((t - 0.15) / 0.06) ** 2)) * 0.12; x[Math.round(1.35 * rate) + i] += rnd() * a; }
for (const c of [3.0, 4.8]) for (let i = 0; i < rate * 0.03; i++) x[Math.round(c * rate) + i] += Math.sin(i * 0.9) * 0.6 * Math.exp(-i / (rate * 0.004));
const tr = transients(x, rate);
ok(tr.some(h => Math.abs(h.t - 3.0) < 0.01) && tr.some(h => Math.abs(h.t - 4.8) < 0.01), `clicks found at 3.0 and 4.8 s (${tr.map(h => h.t.toFixed(3)).join(', ')})`);
ok(!tr.some(h => Math.abs(h.t - 1.5) < 0.2), 'swish of a practice swing is not a click');
const fps = 60, sw = t => ({ t: { impact: t * fps - 0.5 } });
const c = classify([sw(1.5), sw(3.02), sw(4.75)], fps, tr, []);
ok(c[0].hit === false && c[1].hit === true && c[2].hit === true, 'practice swing (no click) vs two shots, by sound');
ok(classify([sw(1.5)], fps, [], [])[0].hit === null, 'silent clip: cannot tell');
ok(classify([sw(1.5)], fps, null, [{ found: true, gone: true }])[0].hit === true, 'ball gone: a shot');
ok(classify([sw(1.5)], fps, null, [{ found: true, gone: false }])[0].hit === false, 'ball still there: practice');
ok(classify([sw(1.5)], fps, null, [{ found: false, gone: null }])[0].hit === null, 'no ball seen, no sound: cannot tell');
ok(isPractice({ shot: { hit: false } }) && !isPractice({ shot: { hit: false }, practice: false }) && isPractice({ practice: true }) && !isPractice({ shot: { hit: null } }), 'user override wins');
// ball blobs: a white disc on grass is found; a white line is not
const w = 80, h = 50, lum = new Uint8Array(w * h).fill(90), sat = new Uint8Array(w * h).fill(80);
const disc = (cx, cy, r) => { for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if ((xx - cx) ** 2 + (y - cy) ** 2 <= r * r) { lum[y * w + xx] = 235; sat[y * w + xx] = 10; } };
disc(30, 25, 4); for (let xx = 50; xx < 78; xx++) for (let y = 10; y < 12; y++) { lum[y * w + xx] = 240; sat[y * w + xx] = 5; }
const bl = ballBlobs(lum, sat, w, h, 4);
ok(bl.length === 1 && Math.abs(bl[0].x - 30) < 1 && Math.abs(bl[0].y - 25) < 1, `one ball found at (30,25): ${JSON.stringify(bl.map(b => [b.x.toFixed(1), b.y.toFixed(1)]))}`);
// routine: when sound and ball can't tell
const { routine } = await import('../js/shot.js');
const U = { hit: null, by: null }, inf = (t, speed, fx = 500) => ({ t, speed, feet: [fx, 900], L: 200 });
let r = routine([U, U], [inf(5, 18), inf(20, 25)]);
ok(r[0].hit === false && r[0].by === 'slower' && r[1].hit === null, 'slow rehearsal before the shot is practice; the shot still counts');
r = routine([U, U], [inf(5, 25), inf(15, 19)]);
ok(r[0].hit === null && r[1].hit === false, 'slow rehearsal after the shot is practice');
r = routine([U, U], [inf(5, 24), inf(15, 25, 700)]);
ok(r[0].hit === false && r[0].by === 'stepped' && r[1].hit === null, 'swing beside the ball, then stepped in: practice');
r = routine([U, U, U], [inf(5, 24), inf(45, 25), inf(85, 23.5)]);
ok(r.every(c => c.hit === null), 'range session of similar full swings: all count');
r = routine([U, U], [inf(5, 15), inf(90, 25)]);
ok(r[0].hit === null, 'swings far apart are not compared');
r = routine([{ hit: true, by: 'sound' }, U], [inf(5, 25), inf(15, 30)]);
ok(r[0].hit === true, 'a heard shot is never overruled');
ok(classify([1.5, 3.15].map(t => ({ t: { impact: t * 30 - 0.5 } })), 30, tr, [])[1].hit === true, 'at 30 fps a click 0.15 s from the measured impact still matches');
process.exit(fail ? 1 : 0);
