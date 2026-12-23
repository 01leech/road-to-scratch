// The coach's inbox: how Swing Lab and Claude work together through the owner's private data repo, with no API key.
// The app writes one JSON file per item into inbox/ (a RangeX shot with a picture, a swing with frame sheets, a question,
// a request for a new plan) and inbox/context.json (the whole game). A Claude Code session reads them, writes everything
// it concludes into results/results.json (tools/inbox.mjs checks it with the rules below), and the app syncs that file.
// Pure: shared by the app, the tool and the tests.
import { shotId, mergeRange, dayKey } from './imports.js';
import { toShot, checks, FIELDS, RANGE } from './screenread.js';

export const INBOX = 'inbox', CONTEXT_PATH = 'inbox/context.json', RESULTS_PATH = 'results/results.json';
export const KINDS = ['shot', 'swing', 'question', 'brief'];
export const itemPath = id => `${INBOX}/${id}.json`;
export const SHOT_KEYS = FIELDS.map(f => f.key);

// Twelve moments across a swing (frame numbers), setup to finish, denser through the downswing.
export function framePlan(sw) {
  const mix = (a, b, q) => Math.round(a + (b - a) * q), { address: a, top: t, impact: i, finish: f } = sw;
  return [['1 setup', a], ['2 takeaway', mix(a, t, 0.35)], ['3 halfway back', mix(a, t, 0.65)], ['4 top', t], ['5 start down', mix(t, i, 0.3)], ['6 arms level', mix(t, i, 0.55)],
    ['7 delivery', mix(t, i, 0.8)], ['8 impact', i], ['9 just after', mix(i, f, 0.15)], ['10 release', mix(i, f, 0.35)], ['11 follow-through', mix(i, f, 0.65)], ['12 finish', f]].map(([label, frame]) => ({ label, frame }));
}

const isDay = d => /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d);

// ---------------- checking what Claude wrote ----------------
const str = (o, k, errs, at, opt) => { const v = o?.[k]; if (typeof v !== 'string' || (!opt && !v.trim())) { if (!(opt && v === undefined)) errs.push(`${at}${k}: text needed`); } };
const list = (o, k, errs, at, max) => { const v = o?.[k]; if (v === undefined) return; if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) errs.push(`${at}${k}: list of texts needed`); else if (v.length > max) errs.push(`${at}${k}: at most ${max}`); };
// Problems with one result (an empty list = fine). faultIds: the app's fault library, when known.
export function problems(kind, r, { faultIds } = {}) {
  const e = [];
  if (!r || typeof r !== 'object' || Array.isArray(r)) return ['not an object'];
  const fault = (id, at) => { if (id !== null && id !== undefined && faultIds && !faultIds.includes(id)) e.push(`${at}: unknown fault "${id}"`); };
  if (kind === 'shot') {
    if (typeof r.screen !== 'boolean') e.push('screen: true or false');
    if (r.screen !== true) return e;
    if (typeof r.club !== 'string') e.push('club: the text on the screen ("" if not visible)');
    if (!['m', 'yd'].includes(r.unit)) e.push('unit: "m" or "yd"');
    if (!r.values || typeof r.values !== 'object') return [...e, 'values: needed'];
    for (const k of Object.keys(r.values)) if (!SHOT_KEYS.includes(k)) e.push(`values.${k}: unknown field`);
    for (const k of SHOT_KEYS) {
      const v = r.values[k];
      if (v === null || v === undefined) continue;
      if (!Number.isFinite(v)) e.push(`values.${k}: number or null`);
      else if (v < RANGE[k][0] || v > RANGE[k][1]) e.push(`values.${k}: ${v} is out of range`);
    }
    if (!Number.isFinite(r.values.carry) && !Number.isFinite(r.values.total)) e.push('values: carry or total needed (or say screen: false)');
    if (r.date !== undefined && !(isDay(r.date) && r.date <= dayKey(Date.now() + 864e5))) e.push('date: YYYY-MM-DD, not in the future (leave it out if the screen shows none)');
    const bad = [...checks(r.values)];
    if (bad.length && !r.confirmed) e.push(`these numbers don't agree with each other: ${bad.join(', ')}. Look at the picture again; if they really are what the screen shows, add "confirmed": true`);
  } else if (kind === 'swing') {
    ['headline', 'what_happened'].forEach(k => str(r, k, e, ''));
    ['title', 'why', 'feel', 'drill', 'reps', 'check'].forEach(k => str(r.top_fix, k, e, 'top_fix.'));
    fault(r.top_fix?.fault, 'top_fix.fault');
    if (typeof r.tracking?.ok !== 'boolean') e.push('tracking.ok: true or false');
    str(r.tracking, 'note', e, 'tracking.', true);
    list(r, 'good', e, '', 3); list(r, 'also', e, '', 3); str(r, 'caveats', e, '', true);
    if (!Array.isArray(r.fault_checks)) e.push('fault_checks: a list (empty if the app flagged nothing)');
    else r.fault_checks.forEach((c, i) => { fault(c?.id ?? '', `fault_checks[${i}].id`); if (!['agree', 'disagree', 'unsure'].includes(c?.verdict)) e.push(`fault_checks[${i}].verdict: agree, disagree or unsure`); str(c, 'why', e, `fault_checks[${i}].`); });
    if (r.practice_swings !== undefined && (!Array.isArray(r.practice_swings) || r.practice_swings.some(n => !Number.isInteger(n) || n < 1))) e.push('practice_swings: list of swing numbers (1, 2, …)');
    if (r.answer !== undefined) str(r, 'answer', e, '');
  } else if (kind === 'question') str(r, 'answer', e, '');
  else if (kind === 'brief') {
    ['headline', 'read'].forEach(k => str(r, k, e, ''));
    ['title', 'why'].forEach(k => str(r.focus, k, e, 'focus.')); fault(r.focus?.fault, 'focus.fault');
    list(r, 'improving', e, '', 4); list(r, 'watch', e, '', 4); str(r, 'next_upload', e, '', true);
    if (!Array.isArray(r.plan) || !r.plan.length || r.plan.length > 4) e.push('plan: 1 to 4 sessions');
    else r.plan.forEach((d, i) => {
      str(d, 'title', e, `plan[${i}].`);
      if (!Array.isArray(d?.blocks) || !d.blocks.length || d.blocks.length > 7) e.push(`plan[${i}].blocks: 1 to 7`);
      else d.blocks.forEach((b, j) => { const at = `plan[${i}].blocks[${j}].`; ['title', 'reps', 'how', 'check'].forEach(k => str(b, k, e, at)); if (!(b?.mins > 0 && b.mins <= 60)) e.push(at + 'mins: 1 to 60'); });
    });
  } else e.push(`unknown kind "${kind}"`);
  return e;
}

// ---------------- applying results in the app ----------------
export function parseResults(text) {
  try { const d = JSON.parse(text); return d && typeof d === 'object' && d.items && typeof d.items === 'object' ? { items: d.items, brief: d.brief && !problems('brief', d.brief).length ? d.brief : null } : null; } catch { return null; }
}
// Claude's plan in the shape bay mode uses.
export const briefPlan = b => b.plan.map((d, i) => ({ day: i + 1, title: d.title, blocks: d.blocks.map(x => ({ mins: x.mins, title: x.title, text: `${x.title}: ${x.reps}`, how: x.how, check: x.check })) }));
// Swings Claude saw were rehearsals (the ball still there after impact) stop counting, unless the owner set them by hand.
// Returns true when something changed.
export function applyPractice(s, r) {
  let n = 0;
  for (const k of r.practice_swings || []) { const w = s.swings[k - 1]; if (!w || w.practice !== undefined || w.shot?.hit === false) continue; w.shot = { ...w.shot, hit: false, by: 'claude', sure: true }; n++; }
  return n > 0;
}
// The faults that stand: those Claude looked for in the frames and did not see are left out, and when the body tracking
// was off, only those Claude saw for itself stay.
export const liveFaults = s => {
  const c = s.coach?.c, said = Object.fromEntries((c?.fault_checks || []).map(x => [x.id, x.verdict]));
  // something the app was not sure of counts once Claude has seen it in the frames too
  const seen = (s.unsure || []).filter(u => said[u.id] === 'agree').map(u => ({ id: u.id, severity: 0.4, evidence: u.evidence }));
  return [...(s.faults || []).filter(f => c?.tracking?.ok === false ? said[f.id] === 'agree' : said[f.id] !== 'disagree'), ...seen];
};

// Put one checked shot into Practice. refs (written by the app with the item): { shotId } saved in Practice, { pendingId } on
// the review card, or { fresh } nothing could be read; { date } its day. The owner's own edits win: a shot they removed,
// saved by hand or gave a club stays theirs. Returns { range, pending, shot, corrected, outcome }.
export function applyShot(range, pending, r, refs, { club, uid, now } = {}) {
  const out = { range, pending, shot: null, corrected: 0, outcome: 'skipped' };
  const wait = refs.pendingId ? pending.find(p => p.id === refs.pendingId) : null;
  if (r.screen !== true) { if (wait) { out.pending = pending.filter(p => p !== wait); out.outcome = 'not a shot'; } return out; }
  const vals = Object.fromEntries(SHOT_KEYS.filter(k => Number.isFinite(r.values?.[k])).map(k => [k, r.values[k]]));
  const shot = { ...toShot(vals, { club: club || refs.club || 'Unknown', metres: r.unit !== 'yd' }), checked: 1 };
  const nid = shotId(shot), pic = refs.pic || wait?.pic; if (typeof pic === 'string') shot.pic = pic; // the picture it was read from, on this phone
  if (refs.shotId) {
    const idOf = x => x.id || shotId(x), ses = range.find(q => q.shots.some(x => idOf(x) === refs.shotId));
    if (!ses) return { ...out, shot }; // removed, or the same shot from another video already corrected: only its reports change
    const old = ses.shots.find(x => idOf(x) === refs.shotId);
    if (old.clubBy === 'you') { shot.club = old.club; shot.clubBy = 'you'; }
    if (old.link) shot.link = old.link;
    if (old.pic) shot.pic = old.pic;
    if (old.edited) { shot.edited = old.edited; for (const k of old.edited) { if (Number.isFinite(old[k])) shot[k] = old[k]; else delete shot[k]; } } // what the owner typed stays
    const keys = ['carry', 'total', 'height', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'attack', 'spin', 'path', 'face', 'launchDir', 'faceToPath'];
    out.corrected = keys.filter(k => (Number.isFinite(old[k]) || Number.isFinite(shot[k])) && old[k] !== shot[k]).length + (old.club !== shot.club ? 1 : 0);
    const twice = nid !== refs.shotId && range.some(q => q.shots.some(x => x !== old && idOf(x) === nid)); // the same shot is already there from the analyst's log
    out.range = range.map(q => q !== ses ? q : { ...q, shots: twice ? q.shots.filter(x => x !== old) : q.shots.map(x => x === old ? { ...shot, id: nid } : x) }).filter(q => q.shots.length);
    if (!twice && isDay(r.date) && r.date !== dayKey(ses.date)) { // the screen shows another day than the file did
      const rest = out.range.map(q => ({ ...q, shots: q.shots.filter(x => idOf(x) !== nid) })).filter(q => q.shots.length);
      out.range = mergeRange(rest, [{ ...shot, date: r.date }], { name: ses.name, uid, ...(now ? { now } : {}) }).sessions.sort((a, b) => a.date - b.date);
    }
    out.shot = shot; out.outcome = 'checked';
    return out;
  }
  if (!wait && !refs.fresh) return out;
  if (!(club || refs.club)) return { ...out, outcome: 'no club' };
  const m = mergeRange(range, [{ ...shot, date: isDay(r.date) ? r.date : refs.date }], { name: 'RangeX', uid, ...(now ? { now } : {}) });
  return { range: m.sessions, pending: wait ? pending.filter(p => p !== wait) : pending, shot, corrected: 0, outcome: 'added' };
}
