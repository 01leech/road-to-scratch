// A score out of 100 for one swing. 100 = every body position the camera can judge is inside the textbook range seen in
// tour players. Pure functions; `node test/score.mjs`.
//
// Each check scores 100 inside its range [lo, hi] and falls in a straight line to 0 at `zero` beyond it. An area (setup,
// backswing, downswing, finish, tempo) is half its average check and half its worst one, and the total is part weighted
// average, part weakest area: one big fault costs a swing real points, it can't hide behind five good measures.
// Only what this camera angle shows is scored; the club face, strike and ball flight are not in it.
export const AREAS = [
  { id: 'setup', label: 'Setup', weight: 0.15, at: 'address' },
  { id: 'back', label: 'Backswing', weight: 0.25, at: 'top' },
  { id: 'down', label: 'Downswing', weight: 0.35, at: 'impact' },
  { id: 'finish', label: 'Finish', weight: 0.1, at: 'finish' },
  { id: 'tempo', label: 'Tempo', weight: 0.15 },
];
// [metric, lo, hi, zero, area, the faults it shows]
const CHECKS = {
  dtl: [
    ['spine_address', 29, 41, 24, 'setup', ['setup_upright', 'setup_hunched']],
    ['spine_loss_top', -5, 3, 18, 'back', ['posture_loss_backswing']],
    ['head_down_top', -0.05, 0.09, 0.3, 'back', ['posture_loss_backswing']],
    ['trail_knee_straighten', -15, 4, 30, 'back', ['trail_knee_straightens']],
    ['spine_loss_impact', -9, 1, 18, 'down', ['early_extension', 'head_rise']],
    ['pelvis_to_ball', -0.15, 0.045, 0.4, 'down', ['early_extension']],
    ['head_down_impact', -0.08, 0.09, 0.3, 'down', ['head_dip', 'head_rise']],
    ['head_to_ball_impact', -0.12, 0.17, 0.45, 'down', ['head_toward_ball']],
    ['path_offset', -0.25, 0.05, 0.45, 'down', ['over_the_top', 'stuck_inside']],
  ],
  fo: [
    ['spine_tilt_address', -1, 13, 18, 'setup', []],
    ['hip_sway_top', -0.08, 0.1, 0.45, 'back', ['hip_sway']],
    ['head_sway_top', -0.08, 0.17, 0.5, 'back', ['head_sway', 'reverse_pivot']],
    ['trunk_tilt_top', 2, 17, 20, 'back', ['reverse_pivot']],
    ['lead_arm_top', 90, 185, 55, 'back', ['lead_arm_collapse']],
    ['hip_slide_impact', 0.12, 0.34, 0.45, 'down', ['hanging_back', 'hip_slide']],
    ['spine_tilt_impact', 5, 24, 24, 'down', ['reverse_tilt_impact']],
    ['head_ahead_impact', -0.15, 0.17, 0.5, 'down', ['hanging_back', 'reverse_tilt_impact']],
    ['finish_weight_lead', 0.8, 1.25, 0.4, 'finish', ['finish_on_back_foot']],
  ],
};
// Tempo reads about 10% low from the hands (docs/measurement-notes.md), so the range starts under the usual 3:1.
const TEMPO = ['tempo', 2.4, 3.6, 2, 'tempo', ['tempo_quick', 'tempo_slow']];

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const points = (v, lo, hi, zero) => 100 * Math.max(0, 1 - Math.max(lo - v, v - hi, 0) / zero);

// list: [{ metrics, view }], one per camera angle of the same swing. ruledOut: fault ids Claude looked for and did not see.
// Returns { total, areas: [{ id, label, score | null }], weakest: id } or null when there is too little to judge.
export function scoreSwing(list, ruledOut = []) {
  const got = {}; let tempo = [];
  for (const { metrics: m, view } of list) {
    if (!m) continue;
    for (const [k, lo, hi, zero, area, ids] of CHECKS[view === 'fo' ? 'fo' : 'dtl']) {
      if (!Number.isFinite(m[k]) || (ids.length && ids.every(i => ruledOut.includes(i)))) continue;
      (got[area] ||= []).push(points(m[k], lo, hi, zero));
    }
    if (Number.isFinite(m.tempo) && !(ruledOut.includes('tempo_quick') && m.tempo < TEMPO[1]) && !(ruledOut.includes('tempo_slow') && m.tempo > TEMPO[2])) tempo.push(points(m.tempo, ...TEMPO.slice(1, 4)));
  }
  if (tempo.length) got.tempo = [mean(tempo)];
  const areas = AREAS.map(a => ({ id: a.id, label: a.label, at: a.at, weight: a.weight, score: got[a.id] ? Math.round((mean(got[a.id]) + Math.min(...got[a.id])) / 2) : null }));
  const seen = areas.filter(a => a.score !== null);
  if (!got.down || !got.back) return null;
  const avg = seen.reduce((x, a) => x + a.score * a.weight, 0) / seen.reduce((x, a) => x + a.weight, 0);
  const low = seen.reduce((x, a) => (a.score < x.score ? a : x));
  return { total: Math.round(0.7 * avg + 0.3 * low.score), areas, weakest: low.score < 90 ? low.id : null };
}
export const band = n => (n >= 90 ? 'tour' : n >= 75 ? 'good' : n >= 55 ? 'mid' : 'low');
export const bandWord = n => ({ tour: 'Tour-like', good: 'Solid', mid: 'Getting there', low: 'Needs work' })[band(n)];
