// "My game": one verdict from everything the app knows: on-course numbers (Arccos, entered by the golfer), the
// swing videos analysed in the app, and practice shots from the launch monitor (js/practice.js).
// Pure functions, no DOM. Tested in test/practice.mjs.
import { rangeVsCourse } from './practice.js';

const fin = Number.isFinite;
const sgn = v => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

export const AREAS = [
  { id: 'tee', name: 'Driving', sg: 'sg_tee' },
  { id: 'approach', name: 'Approach', sg: 'sg_approach' },
  { id: 'short', name: 'Short game', sg: 'sg_short' },
  { id: 'putting', name: 'Putting', sg: 'sg_putting' },
];

// Specific practice for the areas the launch monitor and the videos can't see.
const GREEN_WORK = {
  short: { title: 'Up and down more often', feel: 'One stock chip: ball back, weight forward, hands lead, the club barely leaves the ground.', drill: 'Up-and-down ladder: 9 balls from 3 spots off the green, play each out; count saves.', check: '5 of 9 saved (scratch level is about half).' },
  putting: { title: 'Fewer three-putts', feel: 'Roll it to finish 30–50 cm past the hole; pace first, line second.', drill: 'Lag ladder: 3 balls each from 6, 9 and 12 m, every one must finish inside a 1 m circle.', check: 'No three-putts in 9 holes of practice-green play; under 32 putts a round.' },
};

const level = hcp => !fin(hcp) ? '' : hcp <= 0 ? 'Scratch or better' : hcp < 5 ? 'Low single figures' : hcp < 10 ? 'Single figures' : hcp < 19 ? 'Mid handicap' : 'Higher handicap';

// stats: Arccos numbers ({handicap, sg_tee, …}); faults: latest video faults [{id, severity, evidence}];
// FAULTS: the fault library (js/coach.js); practice: practiceReport(); clubs: course club distances;
// video: { sessions, swings, latest }.
export function gameVerdict({ stats = {}, faults = [], FAULTS = {}, practice = null, clubs = [], video = {}, handed = 'right' } = {}) {
  const hasCourse = AREAS.some(a => fin(stats[a.sg])) || ['fairways', 'gir', 'up_down', 'putts'].some(k => fin(stats[k]));
  const pc = practice?.clubs || [];
  const drv = pc.find(c => c.kind === 'driver');
  const appr = pc.filter(c => c.kind === 'iron' || c.kind === 'wood' || c.kind === 'wedge');
  const flip = handed === 'left' ? -1 : 1;

  const areas = AREAS.map(a => {
    const ev = [], sg = stats[a.sg];
    let course = '';
    if (fin(sg)) { ev.push({ src: 'course', tone: sg >= 0.3 ? 'good' : sg <= -0.5 ? 'bad' : 'info', text: `Strokes gained ${sgn(sg)} per round` }); course = sg >= 0.3 ? 'strength' : sg <= -0.5 ? 'leak' : 'ok'; }
    const proxy = (k, goodAt, badAt, label, lowerIsBetter = false) => {
      const v = stats[k]; if (!fin(v)) return;
      const good = lowerIsBetter ? v <= goodAt : v >= goodAt, bad = lowerIsBetter ? v > badAt : v < badAt;
      ev.push({ src: 'course', tone: good ? 'good' : bad ? 'bad' : 'info', text: label(v) });
      if (!fin(sg)) course = course === 'leak' || bad ? 'leak' : good && course !== 'ok' ? 'strength' : 'ok';
    };
    let range = null, vids = [];
    if (a.id === 'tee') {
      proxy('fairways', 55, 45, v => `${v}% of fairways hit`);
      const L = stats.miss_left, R = stats.miss_right;
      if (fin(L) && fin(R)) ev.push({ src: 'course', tone: Math.max(L, R) > 30 ? 'bad' : 'info', text: `Misses ${L}% left, ${R}% right` });
      if (drv) range = { good: drv.good, work: drv.work, n: drv.n, clubs: [drv.club] };
    }
    if (a.id === 'approach') {
      proxy('gir', 55, 35, v => `${v}% greens in regulation`);
      if (appr.length) {
        const work = appr.flatMap(c => c.work.map(w => ({ ...w, club: c.club }))).sort((x, y) => y.score - x.score);
        const good = appr.flatMap(c => c.good.map(g => ({ ...g, club: c.club })));
        range = { good, work, n: appr.reduce((s, c) => s + c.n, 0), clubs: appr.map(c => c.club) };
      }
    }
    if (a.id === 'short') proxy('up_down', 50, 35, v => `Up and down ${v}% of the time`);
    if (a.id === 'putting') proxy('putts', 30, 33, v => `${v} putts per round`, true);
    if (range) {
      for (const w of range.work.slice(0, 2)) ev.push({ src: 'range', tone: 'bad', text: `${w.club ? w.club + ': ' : ''}${w.title}` });
      for (const g of range.good.slice(0, 2)) ev.push({ src: 'range', tone: 'good', text: `${g.club ? g.club + ': ' : ''}${g.title}` });
    }
    if (a.id === 'tee' || a.id === 'approach') {
      vids = faults.filter(f => (FAULTS[f.id]?.stats || []).includes(a.id === 'tee' ? 'sg_tee' : 'sg_approach')).sort((x, y) => y.severity - x.severity).slice(0, 2);
      for (const f of vids) ev.push({ src: 'video', tone: 'bad', text: FAULTS[f.id]?.name || f.id });
    }
    // rating: the course decides when there is course data; the range and video can only suggest
    let rating = course, basis = course ? 'course' : '';
    if (!rating && range) {
      const top = range.work[0]?.score || 0;
      rating = top >= 4 ? 'leak' : !range.work.length && range.good.length >= 2 ? 'strength' : 'ok'; basis = 'range';
    }
    if (!rating) rating = 'unknown';
    const loss = fin(sg) ? Math.max(0, -sg) : rating === 'leak' ? 0.6 : rating === 'ok' ? 0.2 : 0;
    return { ...a, sg: fin(sg) ? sg : null, rating, basis, evidence: ev, loss, range, vids };
  });

  // what to work on: the leaks first, biggest loss first; within an area, the best-supported fix
  const priorities = [];
  for (const a of areas.slice().sort((x, y) => y.loss - x.loss)) {
    if (priorities.length >= 3 || a.rating === 'strength' || a.rating === 'unknown' || (a.loss < 0.15 && priorities.length)) continue;
    if (a.id === 'short' || a.id === 'putting') { const g = GREEN_WORK[a.id]; priorities.push({ area: a.name, ...g, why: a.evidence.filter(e => e.tone === 'bad').map(e => e.text) }); continue; }
    const w = a.range?.work[0], f = a.vids[0];
    if (w) priorities.push({ area: a.name, title: `${w.club ? w.club + ': ' : ''}${w.title}`, text: w.text, feel: w.feel, drill: w.drill, check: w.check,
      why: [...a.evidence.filter(e => e.tone === 'bad' && e.src !== 'range').map(e => e.text)], fault: f?.id || null });
    else if (f) priorities.push({ area: a.name, title: FAULTS[f.id]?.name || f.id, text: f.evidence || '', fault: f.id, why: a.evidence.filter(e => e.tone === 'bad').map(e => e.text) });
  }
  // practice-only: rank by the issues themselves
  if (!priorities.length) {
    const all = pc.flatMap(c => c.work.map(w => ({ ...w, club: c.club }))).sort((x, y) => y.score - x.score);
    for (const w of all.slice(0, 3)) priorities.push({ area: w.club, title: `${w.club}: ${w.title}`, text: w.text, feel: w.feel, drill: w.drill, check: w.check, why: [] });
  }

  // range and course agree?
  const notes = [];
  if (drv && fin(stats.miss_left) && fin(stats.miss_right) && drv.missL + drv.missR >= 5) {
    const rangeSide = drv.missL > drv.missR * 1.5 ? 'left' : drv.missR > drv.missL * 1.5 ? 'right' : 'both';
    const courseSide = stats.miss_left > stats.miss_right * 1.5 ? 'left' : stats.miss_right > stats.miss_left * 1.5 ? 'right' : 'both';
    if (rangeSide === courseSide) notes.push({ tone: 'info', text: `Range and course agree: your driver misses go ${rangeSide === 'both' ? 'both ways' : rangeSide} in both. Fixing it at the range should show up on the course.` });
    else notes.push({ tone: 'bad', text: `Range and course disagree: driver misses go ${rangeSide === 'both' ? 'both ways' : rangeSide} at the range but ${courseSide === 'both' ? 'both ways' : courseSide} on the course. Aim, alignment or pressure on the course may be adding to the swing pattern.` });
  }
  for (const d of rangeVsCourse(pc, clubs)) {
    if (Math.abs(d.diff) >= Math.max(6, 0.06 * d.course)) notes.push({ tone: 'info', text: `${d.club} carries ${d.range} yd at the range and ${d.course} yd on the course (${d.diff > 0 ? '+' : ''}${d.diff}). Use the course number for club choice.` });
  }
  if (drv?.speedStrike && drv.speedStrike.slow - drv.speedStrike.fast >= 0.05) notes.push({ tone: 'info', text: 'Your best driver strikes come from your easier swings: speed is not what limits your distance right now, strike is.' });

  const strengths = areas.filter(a => a.rating === 'strength').map(a => a.name);
  const hcp = stats.handicap;
  const sgAll = AREAS.every(a => fin(stats[a.sg])) ? AREAS.reduce((s, a) => s + stats[a.sg], 0) : null;
  const coverage = {
    course: hasCourse, courseUpdated: stats._updated || null,
    video: video.sessions || 0, videoLatest: video.latest || null,
    practice: practice?.total || 0, practiceSessions: practice?.sessions || 0, practiceLatest: practice?.lastDate || null,
  };
  const sources = [coverage.course, coverage.video > 0, coverage.practice >= 10].filter(Boolean).length;
  const confidence = sources >= 3 ? 'high' : sources === 2 ? 'medium' : 'low';
  const worst = areas.filter(a => a.rating === 'leak').sort((x, y) => y.loss - x.loss)[0];
  const headline = worst ? `${worst.name} is costing you the most${fin(worst.sg) ? ` (${sgn(worst.sg)} strokes a round)` : ''}.` : strengths.length ? `No clear leak in what the app can see; ${strengths.join(' and ')} ${strengths.length > 1 ? 'are' : 'is a'} strength${strengths.length > 1 ? 's' : ''}.` : 'Not enough data for a verdict yet.';
  return { handicap: fin(hcp) ? hcp : null, level: level(hcp), toScratch: fin(hcp) ? Math.max(0, hcp) : null, sgAll, headline, areas, priorities, strengths, notes, coverage, confidence };
}
