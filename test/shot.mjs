// Practice-swing detection: impact clicks in audio, the ball leaving, and the decision.
import { transients, followSpots, drift, judge, isPractice } from '../js/shot.js';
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
const hits = (sws, h, b, i) => judge(sws, fps, h, b, i).map(q => q.hit), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const G = { found: true, gone: true, x: 500, y: 900, L: 200, stay: [] }, S = (stay = [[620, 910]]) => ({ found: true, gone: false, x: 620, y: 910, L: 200, stay }), N = { found: false, gone: null };
const inf = (speed, fx = 500) => ({ speed, feet: [fx, 900], L: 200 });
ok(same(hits([sw(1.5), sw(3.02), sw(4.75)], tr), [false, true, true]), 'practice swing (no click) vs two shots, by sound');
ok(same(hits([sw(1.5)], []), [null]) && same(hits([sw(1.5)], null, [N]), [null]), 'nothing to go by: cannot tell, so it counts');
ok(same(hits([sw(1.5)], null, [G]), [true]), 'ball gone: a shot');
ok(same(hits([sw(1.5)], null, [S()]), [null]), 'one swing, only white marks seen: counts, but not sure');
ok(judge([sw(1.5)], fps, null, [S()])[0].sure === false, 'and it is marked as not sure');
ok(same(hits([sw(5), sw(15)], null, [S([[505, 902]]), G]), [false, true]), 'the ball hit later was already lying there: practice');
ok(judge([sw(5), sw(15)], fps, null, [S([[505, 902]]), G])[0].by === 'waiting', 'and the reason is given');
ok(same(hits([sw(5), sw(12), sw(20)], null, [S(), S(), G]), [false, false, true]), 'two practice swings, then the shot');
ok(same(hits([sw(5), sw(15)], null, [G, S()]), [true, false]), 'a swing after the shot is practice');
ok(same(hits([sw(5), sw(15)], null, [N, N], [inf(24), inf(25)]), [false, null]), 'no sound, no ball: the first of two is the rehearsal');
ok(same(hits([sw(5), sw(20)], null, [], [inf(18), inf(25)]), [false, null]), 'slow rehearsal before the shot');
ok(same(hits([sw(5), sw(15)], null, [], [inf(25), inf(19)]), [null, false]), 'slow swing after the shot is practice');
ok(same(hits([sw(5), sw(35)], null, [], [inf(24), inf(25, 700)]), [false, null]), 'swing beside the ball, then stepped in');
ok(same(hits([5, 12, 19, 26, 33].map(sw), null, [], [24, 25, 23.5, 25, 24].map(v => inf(v))), [null, null, null, null, null]), 'range session of similar swings: all count');
ok(same(hits([5, 12, 19].map(sw), null, [G, G, G], [24, 25, 20].map(v => inf(v))), [true, true, true]), 'three balls hit in a row: all count');
ok(same(hits([sw(5), sw(90)], null, [], [inf(15), inf(25)]), [null, null]), 'swings far apart are not compared');
const thud = [{ t: 5, level: 0.1, ratio: 12 }, { t: 15, level: 1, ratio: 60 }];
ok(same(hits([sw(5), sw(15)], thud, [S(), S()]), [false, true]), 'a thud on the turf, then the strike');
ok(judge([1.5, 3.15].map(t => ({ t: { impact: t * 30 - 0.5 } })), 30, tr)[1].hit === true, 'at 30 fps a click 0.15 s from the measured impact still matches');
ok(isPractice({ shot: { hit: false } }) && !isPractice({ shot: { hit: false }, practice: false }) && isPractice({ practice: true }) && !isPractice({ shot: { hit: null } }), 'user override wins');
// the ground: grass, white marks, a ball; the camera drifts and a shadow moves over it
const w = 150, h = 70, base = Float32Array.from({ length: (w + 60) * (h + 60) }, () => 95 + rnd() * 40);
const patch = ({ ball, dx = 0, dy = 0, shade = 0 }) => {
  const lum = new Uint8Array(w * h), sat = new Uint8Array(w * h), marks = [[30, 20, 3.4], [70, 50, 4.4], [125, 30, 3], [100, 56, 3.8]];
  for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
    const X = q - dx, Y = y - dy, i = y * w + q; let v = base[(Y + 30) * (w + 60) + X + 30], s = 80;
    marks.forEach(([a, b, r], k) => { if (((X - a) / (k % 2 ? 1.6 : 1)) ** 2 + (Y - b) ** 2 <= r * r) { v = 190; s = 40; } });
    if (Math.abs(Y - 8) < 1 && X > 40 && X < 110) { v = 240; s = 5; } // a painted line
    if (ball && (X - 90) ** 2 + (Y - 35) ** 2 <= 16) { v = 235; s = 8; }
    if (X < shade) v *= 0.45;
    lum[i] = v; sat[i] = s;
  }
  return { lum, sat, w, h };
};
const D = drift(patch({ ball: 1 }), patch({ ball: 1, dx: 11, dy: -6 }));
ok(D[0] === 11 && D[1] === -6, `camera drift measured (${D})`);
const before = [patch({ ball: 1 }), patch({ ball: 1, dx: 2 }), patch({ ball: 1, dx: 1, dy: 1 })], at = q => q && Math.hypot(q.x - 90, q.y - 35) < 2;
let f = followSpots(before, [patch({ dx: -3, dy: 4 }), patch({ dx: -5, dy: 5 }), patch({ dx: 9, dy: 5 })], 4);
ok(f.gone.length === 1 && at(f.gone[0]), `only the struck ball is gone among the white marks (${f.gone.length} gone, ${f.stay.length} stay)`);
f = followSpots(before, [patch({ ball: 1, dx: -3, dy: 4 }), patch({ ball: 1, dx: 6 })], 4);
ok(!f.gone.length && f.stay.some(at), 'practice swing: nothing gone, the ball is still seen');
f = followSpots(before, [patch({ ball: 1, shade: 100 }), patch({ ball: 1, shade: 110 })], 4);
ok(!f.gone.length, "the golfer's shadow over the ball is not a strike");
f = followSpots(before, [patch({ dx: 2 }), patch({ dx: 2 }), patch({ ball: 1, dx: 2 })], 4);
ok(f.gone.some(at), 'a new ball put up a second later: still a shot');
process.exit(fail ? 1 : 0);
