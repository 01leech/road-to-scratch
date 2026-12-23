// Practice analysis: launch-monitor shots (RangeX and others) grouped by club, checked against targets for that
// kind of club, turned into "doing well" and "work on" lists with a drill and a measurable checkpoint each.
// Pure functions, no DOM. Shots are in yards and mph, right = positive (see js/imports.js).
// Tested in test/practice.mjs.

import { dayKey } from './imports.js';

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const sd = a => { if (a.length < 2) return NaN; const m = avg(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
const fin = Number.isFinite;
const r1 = v => fin(v) ? Math.round(v * 10) / 10 : v;

// ---------- clubs ----------
export function clubKind(club) {
  const c = String(club || '');
  if (/^driver$/i.test(c)) return 'driver';
  if (/^\d+[WH]$/.test(c)) return 'wood';
  if (/^\d+i$/.test(c)) return 'iron';
  if (/^(PW|GW|SW|LW|AW)$/.test(c) || /^\d{2}°$/.test(c)) return 'wedge';
  return 'other';
}
// Longest to shortest, unknown last.
export function clubOrder(club) {
  const c = String(club || ''), k = clubKind(c);
  if (k === 'driver') return 0;
  if (k === 'wood') return (/W$/.test(c) ? 10 : 20) + parseInt(c, 10);
  if (k === 'iron') return 30 + parseInt(c, 10);
  if (k === 'wedge') { const deg = { PW: 46, GW: 50, AW: 50, SW: 56, LW: 60 }[c] ?? parseInt(c, 10); return 40 + deg / 10; }
  return 99;
}

// Targets for a solid amateur heading to scratch. good: at or better than this; poor: worse than this.
export const TARGETS = {
  driver: { smash: [1.45, 1.40], attack: [0, -2], spin: [2000, 2800], launch: [11, 16], sideSd: [15, 25], carryCv: [0.05, 0.08] },
  wood: { smash: [1.43, 1.37], attack: [1, -4], spin: [3000, 4500], launch: [10, 16], sideSd: [12, 22], carryCv: [0.05, 0.08] },
  iron: { smash: [1.33, 1.27], attack: [-2, 0], sideCv: [0.07, 0.11], carryCv: [0.04, 0.07] },
  wedge: { smash: [1.18, 1.08], attack: [-3, -1], sideSd: [6, 10], carrySd: [4, 7] },
  other: {},
};
const CLUB_KEYS = ['clubSpeed', 'smash', 'attack', 'path', 'face', 'faceToPath', 'dynLoft'];

// A shot whose club numbers can't be right (the launch monitor misread the club): keep its ball flight, drop
// its club data. Returns a reason or ''.
export function clubDataCheck(s, medSpeed) {
  if (fin(s.smash) && (s.smash > 1.56 || s.smash < 0.85)) return `smash factor ${s.smash} is outside what a real strike makes`;
  const sl = fin(s.dynLoft) && fin(s.attack) ? s.dynLoft - s.attack : NaN;
  if (fin(sl) && sl < 4 && fin(s.spin) && s.spin > 4500) return `${s.spin} rpm of spin from a ${sl.toFixed(1)}° spin loft is not possible`;
  if (fin(s.faceToPath) && Math.abs(s.faceToPath) > 20) return `face-to-path of ${Math.abs(s.faceToPath)}° is beyond a real strike`;
  if (fin(s.clubSpeed) && fin(medSpeed) && s.clubSpeed < medSpeed * 0.75) return `club speed ${s.clubSpeed} mph is far below this club's usual ${Math.round(medSpeed)}`;
  return '';
}

// Strike location from ball flight: when the curve goes against the face-to-path, gear effect is the usual
// cause (a heel strike puts fade spin on the ball, a toe strike draw spin). flip = -1 for a left-hander.
export function strikeSide(s, flip = 1) {
  if (!fin(s.faceToPath) || !fin(s.spinAxis)) return '';
  const ftp = s.faceToPath * flip, ax = s.spinAxis * flip;
  if (Math.abs(ftp) < 2 || Math.abs(ax) < 4 || Math.sign(ftp) === Math.sign(ax)) return '';
  return ftp < 0 ? 'heel' : 'toe';
}

const median = a => { const s = a.filter(fin).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const stat = (list, k) => { const v = list.map(s => s[k]).filter(fin); return { n: v.length, mean: v.length ? avg(v) : NaN, sd: sd(v) }; };

// ---------- one club ----------
// shots: that club's shots (each may carry .session / .date). handed: 'right' | 'left'.
export function clubReport(club, shots, handed = 'right') {
  const kind = clubKind(club), T = TARGETS[kind] || {}, flip = handed === 'left' ? -1 : 1;
  const med = median(shots.map(s => s.clubSpeed));
  const checked = shots.map(s => { const why = clubDataCheck(s, med); return why ? { ...s, _bad: why } : s; });
  const clean = checked.map(s => { if (!s._bad) return s; const c = { ...s }; for (const k of CLUB_KEYS) delete c[k]; return c; });
  const S = {};
  for (const k of ['carry', 'total', 'side', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'spin', 'spinAxis', 'attack', 'path', 'face', 'faceToPath', 'dynLoft', 'height']) S[k] = stat(clean, k);
  if (!S.smash.n && S.ballSpeed.n && S.clubSpeed.n) S.smash = { n: Math.min(S.ballSpeed.n, S.clubSpeed.n), mean: S.ballSpeed.mean / S.clubSpeed.mean, sd: NaN };
  // face-to-path from face and path when the monitor didn't give it
  if (!S.faceToPath.n) S.faceToPath = stat(clean.map(s => ({ v: fin(s.face) && fin(s.path) ? s.face - s.path : NaN })), 'v');
  const carry = S.carry.mean, n = shots.length;
  const strikes = clean.map(s => strikeSide(s, flip)).filter(Boolean);
  const heel = strikes.filter(x => x === 'heel').length, toe = strikes.filter(x => x === 'toe').length;
  const curveN = clean.filter(s => fin(s.faceToPath) && fin(s.spinAxis)).length;
  // misses: beyond 8 yd or 6% of carry, whichever is bigger
  const wide = Math.max(8, 0.06 * (carry || 0));
  const sides = clean.map(s => s.side).filter(fin);
  const missL = sides.filter(v => v * flip < -wide).length, missR = sides.filter(v => v * flip > wide).length;
  // harder swings, worse strike? split at the median club speed
  let speedStrike = null;
  const ss = clean.filter(s => fin(s.smash) && fin(s.clubSpeed));
  if (ss.length >= 5) {
    const m = median(ss.map(s => s.clubSpeed)), slow = ss.filter(s => s.clubSpeed < m), fast = ss.filter(s => s.clubSpeed >= m);
    if (slow.length && fast.length) speedStrike = { slow: avg(slow.map(s => s.smash)), fast: avg(fast.map(s => s.smash)), slowSpeed: avg(slow.map(s => s.clubSpeed)), fastSpeed: avg(fast.map(s => s.clubSpeed)) };
  }
  const rep = {
    club, kind, n, shots: clean, flagged: checked.filter(s => s._bad).map(s => ({ link: s.link, why: s._bad })),
    stats: Object.fromEntries(Object.entries(S).map(([k, v]) => [k, { n: v.n, mean: r1(v.mean), sd: r1(v.sd) }])),
    heel, toe, curveN, missL, missR, wide: Math.round(wide), speedStrike, early: n < 10,
    good: [], work: [],
  };
  rep.stats.smash.mean = fin(S.smash.mean) ? Math.round(S.smash.mean * 100) / 100 : NaN;
  judge(rep, T, flip, handed);
  return rep;
}

// ---------- the judgement ----------
// Each item: { key, title, text } and for work items also { feel, drill, check } (specific, measurable).
function judge(rep, T, flip, handed) {
  const s = rep.stats, kind = rep.kind, good = rep.good, work = rep.work;
  const isLong = kind === 'driver' || kind === 'wood';
  const lr = v => (v * flip < 0 ? 'left' : 'right');
  const sm = s.smash.mean, carry = s.carry.mean;

  // strike
  if (fin(sm) && T.smash) {
    if (sm >= T.smash[0]) good.push({ key: 'strike', title: 'Centred strike', text: `Smash factor ${sm.toFixed(2)}: the ball is getting the speed your swing gives it.` });
    else if (sm < T.smash[1]) {
      const lost = fin(s.clubSpeed.mean) ? Math.round((T.smash[0] - sm) * s.clubSpeed.mean) : null;
      const side = rep.heel >= 2 && rep.heel > rep.toe * 2 ? 'heel' : rep.toe >= 2 && rep.toe > rep.heel * 2 ? 'toe' : '';
      work.push({ key: 'strike', title: side ? `Off-centre strike (${side})` : 'Off-centre strike', score: 3 + (T.smash[0] - sm) * 20,
        text: `Smash factor ${sm.toFixed(2)} against ${T.smash[0].toFixed(2)} for a centred hit${lost ? `: about ${lost} mph of ball speed lost` : ''}.${side ? ` ${side === 'heel' ? rep.heel : rep.toe} shots curved against the face-to-path, the sign of ${side} contact.` : ''}`,
        feel: side === 'heel' ? 'Chest stays over the ball and your backside stays back through impact; the hands swing out toward the ball less.' : side === 'toe' ? 'Arms hang relaxed at address and stay close to the body; turn through rather than reaching.' : 'Same posture from address to impact; swing at 80% and let the centre of the face meet the ball.',
        drill: side === 'heel' ? `Foot powder on the face and a headcover 2 cm outside the heel at address: 3 sets of 10 at 80% without touching it.` : side === 'toe' ? `Foot powder on the face and a tee pushed in 2 cm inside the toe: 3 sets of 10 at 80% missing the tee.` : `Foot powder on the face: 3 sets of 10 at 80% speed, checking the mark after every ball.`,
        check: `Smash ${T.smash[0].toFixed(2)} or better on 7 of 10 shots; add speed only after two sessions at that level.` });
    }
  }
  // gear effect without a low average (still worth knowing)
  if (rep.heel >= 3 && !work.some(w => w.key === 'strike') && rep.heel >= rep.curveN * 0.3) work.push({ key: 'heel', title: 'Heel strikes', score: 2.5,
    text: `${rep.heel} of ${rep.curveN} shots curved right against a closed face-to-path${handed === 'left' ? ' (mirrored for a left-hander)' : ''}: contact toward the heel.`,
    feel: 'Chest over the ball through impact; the club swings out toward the ball less.', drill: 'Headcover 2 cm outside the heel: 3 sets of 10 without touching it.', check: 'Spin axis curving the same way as face-to-path on 8 of 10 shots.' });
  // harder swings cost strike
  const st = rep.speedStrike;
  if (st && st.slow - st.fast >= 0.05 && isLong) work.push({ key: 'speed', title: 'Swinging harder costs strike', score: 2.5,
    text: `At about ${Math.round(st.slowSpeed)} mph your smash factor is ${st.slow.toFixed(2)}; at ${Math.round(st.fastSpeed)} mph it drops to ${st.fast.toFixed(2)}. The extra speed is not reaching the ball.`,
    feel: 'Same rhythm at every speed: count "one" back, "two" through.', drill: `Hit 10 at ${Math.round(st.slowSpeed)} mph, then 5 at ${Math.round(st.slowSpeed) + 3} mph; go back down whenever smash drops.`, check: `Smash within 0.03 of your slow-swing number at ${Math.round(st.slowSpeed) + 3} mph or more.` });

  // attack angle
  const at = s.attack.mean;
  if (fin(at) && T.attack) {
    if (kind === 'driver' || kind === 'wood') {
      if (at >= T.attack[0]) good.push({ key: 'attack', title: kind === 'driver' ? 'Hitting up on the driver' : 'Good attack angle', text: `Attack angle ${at > 0 ? '+' : ''}${at.toFixed(1)}°${kind === 'driver' ? ': free distance and lower spin.' : '.'}` });
      else if (at < T.attack[1]) work.push({ key: 'attack', title: 'Hitting down on the driver', score: 2,
        text: `Attack angle ${at.toFixed(1)}°: that adds spin and costs carry.`, feel: 'Ball off the lead heel, tee it so half the ball is above the crown, lead shoulder higher than the trail at address.', drill: '10 drives with a headcover 30 cm in front of the ball on the target line: miss it by swinging up.', check: 'Attack angle 0° or more on 7 of 10.' });
    } else {
      if (at <= T.attack[0]) good.push({ key: 'attack', title: 'Ball-first contact', text: `Attack angle ${at.toFixed(1)}°: you are hitting down on the ball.` });
      else if (at > T.attack[1]) work.push({ key: 'attack', title: kind === 'wedge' ? 'Wedges not descending' : 'Irons not descending', score: 2.5,
        text: `Attack angle ${at > 0 ? '+' : ''}${at.toFixed(1)}°: the club is not hitting down, which usually means the hands flip or the weight stays back.`, feel: 'Weight on the lead foot at impact, hands ahead of the ball, chest covering the ball.', drill: 'Towel 10 cm behind the ball: 3 sets of 10 without touching it.', check: `Attack angle ${T.attack[0]}° or steeper on 7 of 10.` });
    }
  }
  // curve: face to path
  const ftp = s.faceToPath.mean, ftpSd = s.faceToPath.sd;
  if (fin(ftp) && s.faceToPath.n >= 3) {
    const closed = ftp * flip < 0;
    if (Math.abs(ftp) <= 2 && !(ftpSd > 4)) good.push({ key: 'curve', title: 'Controlled curve', text: `Face-to-path averages ${Math.abs(ftp).toFixed(1)}° ${closed ? 'closed' : 'open'}: a playable ${closed ? 'draw' : 'fade'}.` });
    else if (Math.abs(ftp) > 4) work.push({ key: 'curve', title: closed ? 'Face shut to the path (hook)' : 'Face open to the path (slice)', score: 2 + Math.min(3, Math.abs(ftp) / 3),
      text: `Face-to-path averages ${Math.abs(ftp).toFixed(1)}° ${closed ? 'closed' : 'open'}, so the ball curves hard ${closed ? 'left' : 'right'}${handed === 'left' ? ' (as a left-hander)' : ''}.${closed && rep.heel >= 2 ? ` Heel strikes hid some of it: ${rep.heel} of those shots curved right instead.` : !closed && rep.toe >= 2 ? ` Toe strikes hid some of it: ${rep.toe} of those shots curved left instead.` : ''}`,
      feel: closed ? 'Lead wrist flat, not bowed, at the top; chest keeps turning through impact so the hands don\'t roll over.' : 'Lead wrist flat or slightly bowed at the top; let the forearms rotate through impact.',
      drill: closed ? 'Hit 10 holding your finish with the clubface pointing at the sky at waist height, then 10 normal swings.' : 'Split-hand drill: hands 5 cm apart, 10 half swings feeling the toe turn over, then 10 normal swings.',
      check: 'Face-to-path within 2° on 7 of 10 shots.' });
    else if (ftpSd > 4) work.push({ key: 'curve', title: 'Two-way curve', score: 2.5, text: `Face-to-path swings by ±${ftpSd.toFixed(1)}°: the ball curves both ways.`, feel: 'One shape only: pick the draw or the fade and commit to it on every ball.', drill: 'Alternate: 5 balls aiming to curve your chosen way only, score how many do.', check: 'Face-to-path spread under ±3° over 10 shots.' });
  }
  // path
  const path = s.path.mean;
  if (fin(path) && s.path.n >= 3) {
    const p = path * flip;
    if (p < -3) work.push({ key: 'path', title: 'Out-to-in path', score: 3, text: `Club path averages ${Math.abs(path).toFixed(1)}° out-to-in, the over-the-top pattern.`, feel: 'Start the downswing with the lead hip, trail elbow drops toward the trail pocket.', drill: 'Headcover just outside and behind the ball: 3 sets of 10 swinging under it.', check: 'Path between 0° and +3° in-to-out on 7 of 10.' });
    else if (p > 5) work.push({ key: 'path', title: 'Path too far from the inside', score: 2, text: `Club path averages ${Math.abs(path).toFixed(1)}° in-to-out: pushes and hooks follow.`, feel: 'More turn, less arms: the chest leads the club through impact.', drill: 'Alignment stick on the ground 1 m ahead pointing 2° right of target: swing along it, not across it, 3 sets of 10.', check: 'Path between +1° and +4° on 7 of 10.' });
    else if (Math.abs(p) <= 3) good.push({ key: 'path', title: 'Neutral path', text: `Club path averages ${path > 0 ? '+' : ''}${path.toFixed(1)}°.` });
  }
  // start line
  const fsd = s.face.sd;
  if (fin(fsd) && s.face.n >= 5) {
    if (fsd <= 2) good.push({ key: 'start', title: 'Reliable start line', text: `Face angle varies only ±${fsd.toFixed(1)}°.` });
    else if (fsd > 4) work.push({ key: 'start', title: 'Start line varies', score: 2, text: `Face angle at impact varies ±${fsd.toFixed(1)}°, so the ball starts in different places.`, feel: 'Same grip pressure and the same takeaway every time.', drill: 'Gate of two tees 1 m ahead, a ball-width apart wider than the ball: 20 balls through the gate.', check: 'Face angle within ±2.5° over 10 shots.' });
  }
  // dispersion
  const sideSd = s.side.sd, sideLim = T.sideSd || (T.sideCv && fin(carry) ? T.sideCv.map(c => c * carry) : null);
  if (fin(sideSd) && sideLim && s.side.n >= 4) {
    if (sideSd <= sideLim[0]) good.push({ key: 'dispersion', title: 'Tight dispersion', text: `Shots land within ±${Math.round(sideSd)} yd of their average line.` });
    else if (sideSd > sideLim[1]) work.push({ key: 'dispersion', title: 'Wide dispersion', score: 2 + Math.min(2, (sideSd - sideLim[1]) / 10),
      text: `Shots spread ±${Math.round(sideSd)} yd left and right (target ±${Math.round(sideLim[0])} yd).${rep.missL + rep.missR ? ` Misses: ${rep.missL} left, ${rep.missR} right.` : ''}`,
      feel: 'Three-quarter swing, full finish.', drill: 'Pick a 30-yd-wide "fairway" between two targets: 10 balls, score the ones that finish inside.', check: `±${Math.round(sideLim[0])} yd over 10 shots, or 8 of 10 inside the fairway.` });
  }
  // distance control
  const cSd = s.carry.sd, cLim = T.carrySd || (T.carryCv && fin(carry) ? T.carryCv.map(c => c * carry) : null);
  if (fin(cSd) && cLim && s.carry.n >= 4) {
    if (cSd <= cLim[0]) good.push({ key: 'distance', title: 'Consistent carry', text: `Carry varies only ±${Math.round(cSd)} yd around ${Math.round(carry)} yd.` });
    else if (cSd > cLim[1]) work.push({ key: 'distance', title: kind === 'wedge' ? 'Wedge distance control' : 'Carry distance varies', score: kind === 'wedge' || kind === 'iron' ? 3 : 1.5,
      text: `Carry varies ±${Math.round(cSd)} yd around ${Math.round(carry)} yd (target ±${Math.round(cLim[0])} yd).`,
      feel: kind === 'wedge' ? 'Same tempo for every length; change the length of the backswing, not its speed.' : 'Same tempo and the same strike: distance follows strike.',
      drill: kind === 'wedge' ? 'Clock drill: 5 balls each with the lead arm at 8, 9 and 10 o\'clock; write down each carry.' : '10 balls at one target, pausing to reset your setup between each.',
      check: `Carry within ±${Math.round(cLim[0])} yd on 7 of 10.` });
  }
  // launch and spin windows (long clubs)
  if (isLong && T.spin && fin(s.spin.mean) && s.spin.n >= 3) {
    const sp = s.spin.mean, ln = s.launch.mean;
    if (sp > T.spin[1] + 300) work.push({ key: 'spin', title: 'Too much spin', score: 1.5, text: `Spin averages ${Math.round(sp)} rpm (window ${T.spin[0]}–${T.spin[1]}): the ball balloons and loses carry and roll.`,
      feel: 'Hit up and through; let the club\'s loft do the work, don\'t add to it with the hands.', drill: 'Tee it higher, ball off the lead heel: 10 drives checking dynamic loft and spin.', check: `Spin under ${T.spin[1]} rpm on 6 of 10.` });
    else if (sp >= T.spin[0] && sp <= T.spin[1] && fin(ln) && ln >= T.launch[0] && ln <= T.launch[1]) good.push({ key: 'spin', title: 'Launch and spin in the window', text: `${ln.toFixed(1)}° launch with ${Math.round(sp)} rpm.` });
  }
  work.sort((a, b) => b.score - a.score);
}

// ---------- all clubs ----------
// rangeSessions: [{ id, date, name, shots }]. opts.last: use only the last N sessions (by date).
export function practiceReport(rangeSessions = [], handed = 'right', { last = 0 } = {}) {
  const sess = rangeSessions.slice().sort((a, b) => a.date - b.date);
  const use = last ? sess.slice(-last) : sess;
  const by = {};
  use.forEach((r, si) => { for (const s of r.shots || []) (by[s.club || 'Unknown'] ||= []).push({ ...s, session: si, date: r.date }); });
  const clubs = Object.entries(by).map(([club, shots]) => clubReport(club, shots, handed)).sort((a, b) => clubOrder(a.club) - clubOrder(b.club));
  const total = clubs.reduce((a, c) => a + c.n, 0);
  return { clubs, total, sessions: use.length, first: use[0]?.date, lastDate: use[use.length - 1]?.date, gaps: gapping(clubs) };
}

// Gaps between neighbouring clubs (carry), longest first.
export function gapping(clubs) {
  const list = clubs.filter(c => c.kind !== 'other' && c.club !== 'Unknown' && fin(c.stats.carry.mean)).sort((a, b) => b.stats.carry.mean - a.stats.carry.mean);
  const out = [];
  for (let i = 1; i < list.length; i++) out.push({ from: list[i - 1].club, to: list[i].club, gap: Math.round(list[i - 1].stats.carry.mean - list[i].stats.carry.mean) });
  return out;
}

// Practice carry against the on-course (Arccos) distance for the same club.
export function rangeVsCourse(clubs, courseClubs = []) {
  const out = [];
  for (const c of clubs) {
    const k = courseClubs.find(x => String(x.club).toLowerCase() === c.club.toLowerCase() || String(x.club).toLowerCase() === c.club.toLowerCase().replace('i', ' iron'));
    const course = k && +k.carry > 0 ? +k.carry : NaN;
    if (fin(course) && fin(c.stats.carry.mean)) out.push({ club: c.club, range: Math.round(c.stats.carry.mean), course: Math.round(course), diff: Math.round(c.stats.carry.mean - course) });
  }
  return out;
}

// ---------- numbers that can't be right ----------
// The fields of a stored shot (yards, mph) that are way off, whatever the shot was like: physics, not taste, so a real
// duff or shank is never flagged. Returns { key: reason }.
export function wayOff(s) {
  const out = {}, has = (...k) => k.every(x => fin(s[x])), kind = clubKind(s.club);
  if (has('carry', 'total') && s.total < s.carry * 0.97) out.total = 'shorter than the carry';
  // how far a ball with this speed and launch can fly: v² sin(2a) / g, more with lift at higher speed
  const reach = has('ballSpeed', 'launch') && s.launch < 70 ? (v => [v * v * Math.sin(Math.max(0, s.launch) * Math.PI / 90) / 9.81 * 1.094, 1.4 + 1.2 * (v / 67) ** 2])(s.ballSpeed * 0.44704) : null;
  if (reach && fin(s.carry)) {
    const most = reach[0] * reach[1] + 9, least = reach[0] * 0.33 - 6;
    if (s.carry > most) out[s.launch < 6 && !(has('total') && s.total < s.carry) ? 'launch' : 'carry'] = 'does not fit the ball speed and carry';
    else if (s.carry < least && !(fin(s.total) && s.total < least * 1.6)) out.carry = 'far too short for the ball speed and launch';
    else if (s.carry < least) out.ballSpeed = 'does not fit the distance';
  }
  if (!Object.keys(out).length && has('carry', 'total') && s.total > s.carry * 1.7 + 60) out.total = 'far longer than the carry';
  if (has('smash', 'ballSpeed', 'clubSpeed') && s.clubSpeed > 0 && Math.abs(s.ballSpeed / s.clubSpeed - s.smash) > 0.05) out.smash = 'does not match ball speed and club speed';
  else if (fin(s.smash) && s.smash > 1.58) out.smash = 'higher than any club can give';
  if (has('faceToPath', 'face', 'path') && Math.abs(s.face - s.path - s.faceToPath) > 0.6) out.faceToPath = 'does not match face and path';
  if (fin(s.spin) && s.carry > 20 && s.launch > 8 && s.spin < (kind === 'driver' || kind === 'wood' ? 300 : 700)) out.spin = 'too low for this shot';
  if (fin(s.attack) && Math.abs(s.attack) > 15) out.attack = 'steeper than a golf swing';
  return out;
}

// ---------- day by day ----------
// One entry per practice day, newest first: how the day went on three things (strike, direction, distance control) as
// shots out of shots, each club against the last day it was hit, the best shot, what went well and what to work on.
const LEVEL = p => !fin(p) ? '' : p >= 0.7 ? 'good' : p >= 0.4 ? 'ok' : 'work';
const DIR = 4; // degrees: start line and face-to-path within this = on line
export function practiceDays(rangeSessions = [], handed = 'right') {
  const by = new Map();
  for (const r of rangeSessions) { const k = dayKey(r.date); if (!r.shots?.length) continue; if (!by.has(k)) by.set(k, { key: k, date: r.date, shots: [] }); const d = by.get(k); d.date = Math.max(d.date, r.date); for (const s of r.shots) d.shots.push(s); }
  const days = [...by.values()].sort((a, b) => a.key < b.key ? -1 : 1), last = {};
  for (const d of days) {
    const clean = d.shots.map(s => { const odd = wayOff(s), c = { ...s, _of: s }; for (const k in odd) delete c[k]; return c; });
    d.odd = d.shots.map(s => ({ shot: s, why: wayOff(s) })).filter(x => Object.keys(x.why).length);
    const groups = {}; clean.forEach(s => (groups[s.club || 'Unknown'] ||= []).push(s));
    d.clubs = Object.entries(groups).map(([club, shots]) => clubReport(club, shots, handed)).sort((a, b) => clubOrder(a.club) - clubOrder(b.club));
    const mark = (list, ok) => ({ n: list.length, hit: list.filter(ok).length });
    const T = s => TARGETS[clubKind(s.club)] || {};
    const strike = mark(clean.filter(s => fin(s.smash) && T(s).smash), s => s.smash >= T(s).smash[1]);
    const ftp = s => fin(s.faceToPath) ? s.faceToPath : fin(s.face) && fin(s.path) ? s.face - s.path : NaN;
    const direction = mark(clean.filter(s => fin(s.launchDir) || fin(ftp(s))), s => !(Math.abs(s.launchDir) > DIR) && !(Math.abs(ftp(s)) > DIR));
    const dist = Object.values(groups).map(g => g.filter(s => fin(s.carry))).filter(g => g.length >= 3).flatMap(g => { const m = median(g.map(s => s.carry)); return g.map(s => ({ s, ok: Math.abs(s.carry - m) <= Math.max(5, m * 0.07) })); });
    const distance = mark(dist, x => x.ok);
    d.marks = { strike, direction, distance };
    for (const m of Object.values(d.marks)) { m.pct = m.n ? m.hit / m.n : NaN; m.level = LEVEL(m.pct); }
    const rated = Object.entries(d.marks).filter(([, m]) => m.n >= 3), mean = rated.length ? avg(rated.map(([, m]) => m.pct)) : NaN;
    d.level = LEVEL(mean); d.pct = mean;
    const order = rated.slice().sort((a, b) => b[1].pct - a[1].pct);
    d.top = order[0] && order[0][1].level !== 'work' ? order[0][0] : '';
    d.low = order.length && order[order.length - 1][1].level !== 'good' && !(order.length > 1 && order[order.length - 1][1].pct === order[0][1].pct) && order[order.length - 1][0] !== d.top ? order[order.length - 1][0] : '';
    // against the last day the same club was hit
    d.versus = {};
    for (const c of d.clubs) { const p = last[c.club]; if (p && c.club !== 'Unknown' && c.n >= 3 && p.rep.n >= 3) { const df = k => { const a = c.stats[k].mean, b = p.rep.stats[k].mean; return fin(a) && fin(b) ? a - b : NaN; };
      d.versus[c.club] = { key: p.key, date: p.date, carry: df('carry'), smash: df('smash'), curve: fin(c.stats.faceToPath.mean) && fin(p.rep.stats.faceToPath.mean) ? Math.abs(c.stats.faceToPath.mean) - Math.abs(p.rep.stats.faceToPath.mean) : NaN }; }
      last[c.club] = { key: d.key, date: d.date, rep: c }; }
    // the best shot: strike against the target, less for curve and start line
    const rank = clean.filter(s => fin(s.smash) && T(s).smash && fin(s.carry)).map(s => ({ s, v: Math.min(1.02, s.smash / T(s).smash[0]) - (Math.abs(ftp(s)) || 0) / 30 - (Math.abs(s.launchDir) || 0) / 30 })).sort((a, b) => b.v - a.v);
    d.best = rank.length > 1 ? rank[0].s._of : null;
    const seen = new Set(), many = d.clubs.some(c => c.n >= 2), flat = k => d.clubs.filter(c => c.n >= 2 || !many).flatMap(c => c[k].map(x => ({ ...x, club: c.club, n: c.n }))).sort((a, b) => k === 'work' ? b.score - a.score : b.n - a.n).filter(x => !seen.has(k + x.key) && seen.add(k + x.key));
    d.good = flat('good').slice(0, 3); d.work = flat('work').slice(0, 3); d.n = d.shots.length;
  }
  return days.reverse();
}
