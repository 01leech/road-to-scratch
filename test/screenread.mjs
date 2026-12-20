// Pure helpers of the RangeX screen reader: node test/screenread.mjs
import * as r from '../js/screenread.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

// labels laid out like the bay screen, slightly tilted, with OCR slips and one label missing
const pos = (col, row) => [300 + col * 135 - row * 4, 1200 + row * 125 - col * 8];
const word = (t, x, y, w = 60) => ({ text: t, x0: x, x1: x + w, y0: y, y1: y + 15 });
const words = [];
const put = (txt, col, row) => { const [x, y] = pos(col, row); let cx = x - 40; for (const t of txt.split(' ')) { words.push(word(t, cx, y, t.length * 9)); cx += t.length * 9 + 8; } };
put('HEIGHT', 0, 0); put('CARRY', 1, 0); put('TOTAL', 2, 0); put('CLUB SPEFD', 3, 0);
put('LAUNCH AN6.', 0, 1); put('BACK SPIN', 2, 1); put('BALL SPEED', 3, 1);
put('SMASH FAC.', 0, 2); put('CLUB PATH', 1, 2); put('FACE AND', 2, 2); put('LAUNCH DIR.', 3, 2);
put('SIDE SPIN', 0, 3); put('FACE TOPATH', 1, 3);
words.push(word('DRIVING', 100, 300), word('RANGE', 170, 300));
const found = r.matchLabels(words);
ok(Object.keys(found).length === 13 && !found.attack, 'labels found despite slips, ATTACK missing: ' + Object.keys(found).length);
ok(found.faceToPath && found.face && found.path && found.clubSpeed && found.ballSpeed && found.launch && found.launchDir, 'two-word labels told apart');
const g = r.fitGrid(found);
ok(g && g.cells.attack.guessed && Math.abs(g.cells.attack.cx - (pos(1, 1)[0] + 4)) < 25 && Math.abs(g.cells.attack.cy - pos(1, 1)[1]) < 25, 'missing ATTACK placed from the grid');
ok(r.fitGrid({ carry: { cx: 0, cy: 0, h: 10 }, total: { cx: 100, cy: 0, h: 10 } }) === null, 'too few labels: no grid');
const scattered = { height: { cx: 0, cy: 0, h: 15 }, carry: { cx: 500, cy: 40, h: 15 }, total: { cx: 90, cy: 600, h: 15 }, launch: { cx: 20, cy: 125, h: 15 }, spin: { cx: 700, cy: 50, h: 15 } };
ok(r.fitGrid(scattered) === null, 'labels that are not in a grid: no panel');

ok(r.parseValue('397', 'launch').v === 39.7, 'dropped decimal point put back');
ok(r.parseValue('5.0L', 'path').v === -5 && r.parseValue('1.5R', 'face').v === 1.5, 'L is negative, R positive');
ok(r.parseValue('-4.9', 'attack').v === -4.9 && r.parseValue('101', 'smash').v === 1.01 && r.parseValue('1605', 'spin').v === 1605, 'attack, smash, spin');
ok(r.parseValue('9', 'attack') === null, 'too few digits rejected (RangeX shows 0.9, not 9)');
ok(r.parseValue('6.5', 'faceToPath').noSide, 'direction missing L/R is not trusted');
ok(r.parseValue('9999', 'carry') === null, 'out of range rejected');

const good = { carry: 15.1, total: 25.8, ballSpeed: 27.6, clubSpeed: 27.2, smash: 1.01, path: -5, face: 1.5, faceToPath: 6.5 };
ok(r.checks(good).size === 0, 'real shot passes the checks');
ok(r.checks({ ...good, smash: 1.31 }).has('smash'), 'smash vs speeds');
ok(r.checks({ ...good, faceToPath: 3.5 }).has('faceToPath'), 'face to path vs face and path');
ok(r.checks({ ...good, total: 12 }).has('total'), 'total shorter than carry');

const R = (v, conf = 95) => ({ v, conf });
let vt = r.vote([{ carry: R(15.1), smash: R(1.31), ballSpeed: R(27.6), clubSpeed: R(27.2) }, { carry: R(15.1), smash: R(1.01), ballSpeed: R(27.6), clubSpeed: R(27.2) }, { carry: R(15.7), smash: R(1.31), ballSpeed: R(27.6), clubSpeed: R(27.2) }]);
ok(vt.carry.v === 15.1 && vt.carry.sure, 'majority over frames');
ok(vt.smash.v === 1.01, 'runner-up taken when it makes the checks pass');
vt = r.vote([{ carry: R(15.1, 96), launch: R(20.7, 55) }]);
ok(vt.carry.sure && !vt.launch.sure, 'single picture: low-confidence reading marked to check');

const s = r.toShot({ carry: 15.1, total: 25.8, height: 3.3, ballSpeed: 27.6, path: -5, spin: 1605, sideSpin: 204 }, { club: '56°', metres: true, date: '2026-12-15' });
ok(s.carry === 16.5 && s.total === 28.2 && s.height === 3.6 && s.ballSpeed === 27.6 && s.path === -5 && s.date === '2026-12-15' && s.club === '56°' && !('sideSpin' in s) && s.spinAxis === 7.2, 'shot in yards and mph, spin axis from side spin');
ok(r.toShot({ carry: 150 }, { metres: false }).carry === 150, 'yards kept');
// club name off the screen, voted over frames
ok(r.clubFromScreen('Wedge 56 (S)') === '56°' && r.clubFromScreen('Wedge 56 (5)') === '56°' && r.clubFromScreen('Iron 7') === '7i' && r.clubFromScreen('Driver') === 'Driver' && r.clubFromScreen('Wess)') === '', 'club names');
let cv = r.voteClub(['Wedge 56 (S)', 'Wedge 58 (S)', 'Wedge 56 (S)']);
ok(cv.club === '56°' && cv.sure, 'two of three frames agree: sure');
cv = r.voteClub(['Wedge 56 (S)', '', 'nf Wess)']);
ok(cv.club === '56°' && !cv.sure, 'one frame is never enough');
cv = r.voteClub(['Wedge 56 (S)', 'Wedge 58 (S)', 'Wedge 56 (S)', 'Wedge 58 (S)']);
ok(!cv.sure, 'a tie is not sure');
cv = r.voteClub(['Iron 7', 'mn Front']);
ok(cv.club === '7i' && !cv.sure && cv.likely, 'one clear read with nothing against it is likely (owner\'s IMG_5544)');
ok(!r.voteClub(['Iron 7', 'Wedge 56 (S)']).likely, 'two different clubs: not likely');
// labels as an iPhone read them (owner's diagnostics): SPEED as BREED, CARRY as Caney, CLUB as "C1 JB", SMASH FAC. as SMASHEAG
{
  const rows = [[['HEIGHT'], ['Caney'], ['Tova'], ['C1', 'JB', 'BREED']], [['LAUNCH', 'ANG.'], ['ATTA', 'ANG.'], ['BADE', 'BF'], ['BALL', 'BREED']],
    [['SMASHEAG'], ['DLUBRATI'], ['FACE', 'ANG'], ['LAUNCH', 'Din']], [['SIDE', 'SPIN'], ['FACE', 'TO', 'PAT']]];
  const words = [];
  rows.forEach((row, ri) => row.forEach((ws, ci) => { let x = 100 + ci * 140; for (const t of ws) { const w = t.length * 11; words.push({ text: t, x0: x, x1: x + w, y0: 1000 + ri * 125, y1: 1020 + ri * 125 }); x += w + 7; } }));
  const f = r.matchLabels(words);
  ok(Object.keys(f).length >= 11 && f.clubSpeed && f.carry && f.smash && f.ballSpeed && !f.path, 'iPhone misreads still place the labels: ' + Object.keys(f).length);
  const g = r.fitGrid(f);
  ok(g && Math.abs(g.cells.path.cx - (100 + 140 + 35)) < 30, 'and the grid fills in the one it missed');
}
// the grid's shape from an earlier video places the grid from two or three labels (phone moved and a bit closer)
{
  const W = 1080, cell = (c, r) => ({ cx: 200 + c * 140 + r * 3, cy: 1100 + r * 125 - c * 2, h: 20, w: 90 });
  const all = {}; for (const f of r.FIELDS) all[f.key] = cell(f.col, f.row);
  const g = r.fitGrid(all), shape = [g.gx[0], g.gx[1], g.gy[0], g.gy[1]].map(x => x / W);
  const moved = (c, rr) => { const p = cell(c, rr); return { ...p, cx: (p.cx - 200) * 1.1 + 260, cy: (p.cy - 1100) * 1.1 + 1050 }; };
  const two = r.fitGridPrior({ carry: moved(1, 0), ballSpeed: moved(3, 1) }, shape, W);
  const want = moved(1, 2);
  ok(two && Math.hypot(two.cells.path.cx - want.cx, two.cells.path.cy - want.cy) < 3, 'two labels and the remembered shape place the grid');
  const bad = r.fitGridPrior({ carry: moved(1, 0), ballSpeed: moved(3, 1), smash: { ...moved(0, 2), cx: 900 } }, shape, W);
  ok(bad && !bad.cells.smash.partial && Math.abs(bad.cells.smash.cx - moved(0, 2).cx) < 3, 'a label that doesn\'t fit is dropped');
  ok(r.fitGridPrior({ carry: moved(1, 0), total: { ...moved(2, 0), cx: moved(1, 0).cx + 20 } }, shape, W) === null, 'two labels that don\'t fit the shape: no grid');
  // a tilted phone: three labels fit a small turn too
  const turn = 0.05, rot = (c, rr) => { const p = cell(c, rr), x = p.cx - 200, y = p.cy - 1100; return { ...p, cx: 230 + Math.cos(turn) * x - Math.sin(turn) * y, cy: 1080 + Math.sin(turn) * x + Math.cos(turn) * y }; };
  const t3 = r.fitGridPrior({ carry: rot(1, 0), ballSpeed: rot(3, 1), smash: rot(0, 2) }, shape, W), wt = rot(1, 2);
  ok(t3 && Math.hypot(t3.cells.path.cx - wt.cx, t3.cells.path.cy - wt.cy) < 3, 'three labels on a tilted phone place the grid');
}
// no remembered shape: the built-in RangeX layout (measured from one of the owner's videos)
{
  const W = 1080, [a, b, d, e] = r.RANGEX_SHAPE.map(v => v * W), at = (c, rr) => ({ cx: 300 + 0.9 * (a * c + b * rr), cy: 1200 + 0.9 * (d * c + e * rr), h: 20, w: 90 });
  const g = r.fitGridPrior({ carry: at(1, 0), clubSpeed: at(3, 0), ballSpeed: at(3, 1) }, null, W), w = at(1, 2);
  ok(g && Math.hypot(g.cells.path.cx - w.cx, g.cells.path.cy - w.cy) < 3, 'three labels and the built-in layout place the grid');
}
console.log(fail ? `${fail} FAIL` : 'all ok');
process.exit(fail ? 1 : 0);
