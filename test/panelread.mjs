// The RangeX panel reader (js/panelread.js): finding the panel from its orange labels, reading a value, and choosing
// between readings. Pictures are drawn here or by the training generator (test/digits.json); no real photos in the repo.
// Run: node test/panelread.mjs (exits 1 on any failure)
import fs from 'node:fs';
import { CELLS, orangeWords, findPanel, loadNet, runNet, decode, settle, smashFits, valueOf, SW, SH } from '../js/panelread.js';
import { settleReadings } from '../js/screenread.js';
let bad = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${i ? ' · ' + i : ''}`); if (!c) bad++; };

// a blue panel with a block of orange letters per label, seen at an angle
function scene(map, { skip = [], W = 900, H = 1200, wall = false } = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) { const x = i % W; d[i * 4] = wall && x > 780 ? 215 : 25; d[i * 4 + 1] = wall && x > 780 ? 150 : 30; d[i * 4 + 2] = wall && x > 780 ? 80 : 95; d[i * 4 + 3] = 255; }
  for (const [key, c, r, , len] of CELLS) { if (skip.includes(key)) continue;
    for (let q = 0; q < len; q++) { const [x, y] = map(c + (q - (len - 1) / 2) * 0.0655, r); for (let a = -6; a <= 6; a++) for (let b = -3; b <= 3; b++) { if (a > -5 && a < 5 && b > -2 && b < 2) continue; const p = (Math.round(y + a) * W + Math.round(x + b)) * 4; if (p < 0 || p >= d.length) continue; d[p] = 235; d[p + 1] = 160; d[p + 2] = 70; } } }
  return { data: d, width: W, height: H };
}
const tilt = (deg, k = 0) => (c, r) => { const a = deg * Math.PI / 180, x = c * 130, y = r * 124, w = 1 + k * r; return [200 + (x * Math.cos(a) - y * Math.sin(a)) / w, 420 + (x * Math.sin(a) + y * Math.cos(a)) / w]; };
const off = (g, map) => Math.max(...CELLS.map(([k, c, r]) => { const [x, y] = map(c, r); return Math.hypot(g.cells[k].cx - x, g.cells[k].cy - y); }));
for (const [name, map, o] of [['straight on', tilt(0)], ['turned 7°', tilt(-7)], ['in perspective', tilt(4, 0.03)], ['four labels hidden', tilt(3), { skip: ['launch', 'spin', 'sideSpin', 'height'] }], ['a warm wall beside it', tilt(-3), { wall: true }]]) {
  const g = findPanel(orangeWords(scene(map, o))); ok('panel found, ' + name, g && off(g, map) < 5, g ? off(g, map).toFixed(1) + ' px off at most' : 'not found'); }
ok('no panel in a picture without one', !findPanel(orangeWords(scene(tilt(0), { skip: CELLS.map(c => c[0]) }))));
ok('half a panel is not a panel', !findPanel(orangeWords(scene(tilt(0), { skip: CELLS.slice(5).map(c => c[0]) }))));

// the network on drawn numbers
const buf = fs.readFileSync(new URL('../lib/rangex-digits.bin', import.meta.url)), net = loadNet(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
for (const f of JSON.parse(fs.readFileSync(new URL('./digits.json', import.meta.url)))) {
  const u = Buffer.from(f.rgb, 'base64'), g = Float32Array.from({ length: SW * SH }, (_, i) => (u[i * 3] + u[i * 3 + 1] + u[i * 3 + 2]) / 3).sort(), lo = g[g.length * 0.02 | 0], hi = g[g.length * 0.98 | 0];
  const got = decode(runNet(net, Float32Array.from(u, v => (v - lo) / Math.max(hi - lo, 25) - 0.4)), f.key); ok(`reads ${f.text} (${f.key})`, got[0]?.[0] === f.text, got[0] && `${got[0][0]} ${got[0][1].toFixed(2)}`); }

// choosing: tied fields settle a doubtful digit
const c = (...l) => l, tie = settle({ ballSpeed: c(['53.6', -0.1]), clubSpeed: c(['56.2', -0.6], ['55.2', -0.8]), smash: c(['0.97', -0.1]), face: c(['3.0R', -0.1]), path: c(['0.1R', -0.2]), faceToPath: c(['3.0L', -0.5], ['3.0R', -0.9]) });
ok('smash corrects the club speed', tie.values.clubSpeed.v === 55.2 && tie.tied.smash === true);
ok('face and path correct the side', tie.values.faceToPath.v === 3 && tie.tied.ftp === true);
ok('what does not add up is not sure', !settleReadings([{ ballSpeed: c(['53.6', -0.3]), clubSpeed: c(['66.2', -0.3]), smash: c(['0.97', -0.3]) }]).smash.sure);
ok('smash rounding allowed', smashFits(55, 55.4, 0.99) && smashFits(27.6, 27.2, 1.01) && !smashFits(53.6, 56.2, 0.97));
ok('left is negative', valueOf('1.5L') === -1.5 && valueOf('204R') === 204 && valueOf('-2.4') === -2.4);
process.exit(bad ? 1 : 0);
