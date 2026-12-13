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
// tracer
const T = await import('../js/tracer.js');
ok(T.describe({ start: -1, curve: 2 }).name === 'Pull-slice' && /out-to-in/.test(T.describe({ start: -1, curve: 2 }).text), 'pull-slice reads as out-to-in path');
ok(T.describe({ start: 1, curve: -1 }).name === 'Push-draw' && /in-to-out/.test(T.describe({ start: 1, curve: -1 }).text), 'push-draw reads as in-to-out path');
const tr3 = T.trajectory({ start: 0, curve: 2, height: 1 }, '7i');
ok(tr3[0].every(v => Math.abs(v) < 1e-9) && tr3.at(-1)[1] < 1 && tr3.at(-1)[0] > 5 && Math.max(...tr3.map(p => p[1])) > 20, 'slice lands right of the line, rises and comes down');
const cam = T.camera({ ball: [500, 900], L: 200, hipY: 600, view: 'dtl', handed: 'right' });
const pr = T.project(tr3, cam);
ok(Math.abs(pr[0][0] - 500) < 1e-6 && Math.abs(pr[0][1] - 900) < 1e-6 && pr.at(-1)[1] < 900 && pr.at(-1)[1] > 560 && pr.at(-1)[0] > 500, 'down the line: starts at the ball, lands near the horizon, right of the start');
const prL = T.project(tr3, { ...cam, side: -1 });
ok(prL.at(-1)[0] < 500, 'left-hander: mirrored');
process.exit(fail ? 1 : 0);
