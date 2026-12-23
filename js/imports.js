// Paste importers: Arccos stats text and practice/launch-monitor shot tables (RangeX, TrackMan, Garmin, etc).
// Pure functions: parse, summarise, and turn practice data into coaching evidence.

const num = s => { const m = String(s ?? '').replace(/,/g, '').match(/[+-]?\d+(\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };

// ---------------- Arccos text ----------------
// Works on text copied from the Arccos app or web dashboard, or typed notes like "Putting -0.8".
const ARCCOS_RULES = [
  ['handicap', /handicap(?: index)?\D{0,20}?(\+?\d{1,2}(?:\.\d)?)/i, v => (String(v).startsWith('+') ? -num(v) : num(v))],
  ['avg_score', /(?:average|avg\.?|scoring)\s*(?:score|average)\D{0,15}?(\d{2,3}(?:\.\d)?)/i],
  ['sg_tee', /(?:off the tee|driving|tee shots?)\D{0,30}?([+-]?\d+\.\d+)/i],
  ['sg_approach', /approach(?:es| shots?)?\D{0,30}?([+-]?\d+\.\d+)/i],
  ['sg_short', /(?:short game|around the green|chipping|pitching)\D{0,30}?([+-]?\d+\.\d+)/i],
  ['sg_putting', /putting\D{0,30}?([+-]?\d+\.\d+)/i],
  ['fairways', /fairways?(?: hit| in regulation)?\D{0,15}?(\d{1,3}(?:\.\d+)?)\s*%/i],
  ['miss_left', /(?:miss(?:ed)? left|left miss(?:es)?|left of fairway|fairway left)\D{0,10}?(\d{1,3}(?:\.\d+)?)\s*%/i],
  ['miss_right', /(?:miss(?:ed)? right|right miss(?:es)?|right of fairway|fairway right)\D{0,10}?(\d{1,3}(?:\.\d+)?)\s*%/i],
  ['gir', /(?:\bgir\b|greens? in regulation)\D{0,15}?(\d{1,3}(?:\.\d+)?)\s*%/i],
  ['putts', /putts(?: per round| \/ round)?\D{0,10}?(\d{2}(?:\.\d+)?)(?!\s*%)/i],
  ['up_down', /(?:up\s*(?:&|and)\s*downs?|scrambling)\D{0,15}?(\d{1,3}(?:\.\d+)?)\s*%/i],
  ['drive_dist', /(?:driving distance|avg\.? drive|average drive|drive distance)\D{0,15}?(\d{3})/i],
];
const CLUB_RE = /^\s*(driver|dr|\d\s?w(?:ood)?|\d\s?h(?:ybrid)?|\d\s?i(?:ron)?|[pgalsu]w|pitching wedge|gap wedge|sand wedge|lob wedge|\d{2}\s?°)\b\D{0,20}?(\d{2,3}(?:\.\d)?)(?:\D{1,12}?(\d{2,3}(?:\.\d)?))?/i;

export function normClub(s) {
  const t = String(s).trim().toLowerCase().replace(/\s+/g, '');
  const m = t.match(/^(\d)(w|wood|h|hybrid|i|iron)$/);
  if (m) return m[1] + ({ w: 'W', wood: 'W', h: 'H', hybrid: 'H', i: 'i', iron: 'i' })[m[2]];
  const w = t.match(/^(4[4-9]|5\d|6[0-4])(°|deg|degrees?|w|wedge|degreewedge|°wedge)?$/); // wedges by loft: 56, 56°, 56 wedge
  if (w) return w[1] + '°';
  return ({ driver: 'Driver', dr: 'Driver', pw: 'PW', pitchingwedge: 'PW', gw: 'GW', aw: 'GW', gapwedge: 'GW', sw: 'SW', sandwedge: 'SW', lw: 'LW', lobwedge: 'LW', uw: 'GW' })[t]
    || String(s).trim();
}

export function parseArccos(text) {
  const stats = {}, clubs = [];
  // join "Label" + next-line "value" pairs, as copied tables often split them
  const raw = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean), lines = [];
  for (let i = 0; i < raw.length; i++) {
    if (!/\d/.test(raw[i]) && raw[i + 1] && /^[+-]?\d+(\.\d+)?\s*%?$/.test(raw[i + 1])) { lines.push(raw[i] + ' ' + raw[i + 1]); i++; }
    else lines.push(raw[i]);
  }
  for (const [k, re, fn] of ARCCOS_RULES) {
    for (const line of lines) { // line by line so one label doesn't grab the next line's number
      const m = line.match(re);
      if (m) { const v = fn ? fn(m[1]) : num(m[1]); if (Number.isFinite(v)) { stats[k] = v; break; } }
    }
  }
  for (const line of lines) {
    const m = line.match(CLUB_RE);
    if (m && !/strokes|gained|%/.test(line)) clubs.push({ club: normClub(m[1]), a: num(m[2]), b: m[3] ? num(m[3]) : NaN });
  }
  return { stats, clubs };
}


// ---------------- RangeX shot pages ----------------
// Text copied from a RangeX shot page: "LABEL" / value (e.g. 6.1R) / unit lines, sections Ball, Club, Flight.
const RX = { 'BALL SPEED': 'ballSpeed', 'LAUNCH ANG.': 'launch', 'LAUNCH DIR.': 'launchDir', 'SPIN RATE': 'spin', 'SPIN AXIS': 'spinAxis',
  'SMASH FAC.': 'smash', 'CLUB SPEED': 'clubSpeed', 'ATTACK ANG.': 'attack', 'CLUB PATH': 'path', 'FACE ANG.': 'face', 'FACE TO PATH': 'faceToPath',
  'DYN. LOFT': 'dynLoft', 'SPIN LOFT': 'spinLoft', 'TOTAL': 'total', 'CARRY': 'carry', 'RUN': 'run', 'SIDE TOTAL': 'sideTotal', 'SIDE': 'side',
  'HEIGHT': 'height', 'LAND. ANG.': 'landAngle' };
const LENGTH = new Set(['total', 'carry', 'run', 'sideTotal', 'side', 'height']);
const SIGNED = new Set(['launchDir', 'spinAxis', 'path', 'face', 'faceToPath', 'sideTotal', 'side']);
const M_TO_YD = 1.09361;

export function isRangeXText(text) { return /BALL SPEED/.test(text) && /SMASH FAC\./.test(text) && /CARRY/.test(text) && !/\t|,.*,/.test(String(text).split(/\r?\n/)[0]); }

export function parseRangeX(text, club = '') {
  const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const shots = []; let cur = null, units = {};
  const flush = () => { if (cur && (Number.isFinite(cur.carry) || Number.isFinite(cur.total))) shots.push(cur); };
  for (let k = 0; k < lines.length; k++) {
    const L = lines[k].toUpperCase();
    if (L === 'BALL' || (L === 'BALL SPEED' && cur && 'ballSpeed' in cur)) { flush(); cur = { club: club || 'Unknown' }; if (L === 'BALL') continue; }
    const key = RX[L];
    if (!key) continue;
    cur ||= { club: club || 'Unknown' };
    const raw = lines[k + 1] || '', unit = (lines[k + 2] || '').toLowerCase();
    if (/^-+$/.test(raw)) continue;
    let v = num(raw);
    if (!Number.isFinite(v)) continue;
    if (SIGNED.has(key) && /L$/i.test(raw)) v = -Math.abs(v);
    if (LENGTH.has(key) && unit === 'm') { v = v * M_TO_YD; units.length = 'm'; }
    if (/km\/h/.test(unit) && /speed/i.test(key)) { v = v / 1.609; units.speed = 'km/h'; }
    cur[key] = +v.toFixed(key === 'smash' ? 2 : 1);
  }
  flush();
  for (const sh of shots) sh.id = shotId(sh);
  return { shots, units };
}

// ---------------- Shot tables ----------------
const COLS = [
  ['id', /^(shot id|shot_id|id)$/i],
  ['date', /^(date|day|session date)$/i],
  ['link', /^(link|url|share link)$/i],
  ['club', /^(club|club type|club name|clubs?)$/i],
  ['carry', /carry(?! side| dev| lat)/i],
  ['total', /^(total|total distance|distance|total dist)/i],
  ['side', /(offline|side|lateral|deviation|carry side|total side|dispersion)/i],
  ['ballSpeed', /ball\s*speed/i],
  ['clubSpeed', /(club(head)?\s*speed|swing\s*speed|head\s*speed)/i],
  ['smash', /smash/i],
  ['launchDir', /(launch dir|hla|horiz(ontal)? launch)/i],
  ['launch', /^(launch|launch angle|vla|vert(ical)? launch)/i],
  ['spin', /(spin rate|total spin|back ?spin|^spin$)/i],
  ['spinAxis', /spin axis/i],
  ['faceToPath', /face to path|^ftp$/i],
  ['dynLoft', /dyn(amic|\.)? ?loft/i],
  ['path', /(club )?path/i],
  ['face', /(face angle|face to target|^face$)/i],
  ['attack', /(attack|aoa)/i],
  ['height', /(height|apex|peak)/i],
];

const TEXT_COLS = new Set(['club', 'id', 'date', 'link']);

// A stable id from the numbers, so pasting the same shot twice is caught.
export function shotId(s) {
  return 'x' + ['ballSpeed', 'spin', 'carry', 'total', 'path', 'face', 'clubSpeed', 'launch'].map(k => Number.isFinite(s[k]) ? s[k] : '').join('|');
}

// Local calendar day, YYYY-MM-DD.
export function dayKey(ts) { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

// Add shots to the practice sessions: one session per day (shots with a date column go to that day,
// others to today), joined onto an existing session with the same day and name, skipping shots already stored.
export function mergeRange(sessions, shots, { name = '', now = Date.now(), uid = () => Math.random().toString(36).slice(2, 10) } = {}) {
  const out = sessions.map(r => ({ ...r, shots: r.shots.slice() }));
  const seen = new Map(out.flatMap(r => r.shots.map(s => [s.id || shotId(s), s])));
  let added = 0, dupes = 0, updated = 0;
  const groups = {};
  for (const sh of shots) {
    const s = { ...sh }; s.id ||= shotId(s);
    const had = seen.get(s.id);
    if (had) { // already stored: take a corrected club and a picture it lacks, otherwise skip
      if (s.pic && !had.pic) had.pic = s.pic;
      if (s.club && s.club !== 'Unknown' && had.club !== s.club) { had.club = s.club; updated++; } else dupes++;
      continue;
    }
    seen.set(s.id, s);
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s.date || '');
    const day = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : dayKey(now);
    delete s.date;
    (groups[day] ||= []).push(s);
  }
  for (const [day, list] of Object.entries(groups)) {
    const [y, mo, d] = day.split('-').map(Number);
    const date = day === dayKey(now) ? now : new Date(y, mo - 1, d, 12).getTime();
    const nm = (name || 'Practice ' + new Date(date).toLocaleDateString()).slice(0, 60);
    let ses = out.find(r => dayKey(r.date) === day && r.name === nm);
    if (!ses) out.push(ses = { id: uid(), date, name: nm, shots: [] });
    ses.shots.push(...list); added += list.length;
  }
  return { sessions: out, added, dupes, updated };
}

const CSV_COLS = ['date', 'club', 'carry', 'total', 'side', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'launchDir', 'spin', 'spinAxis', 'attack', 'path', 'face', 'faceToPath', 'dynLoft', 'height', 'id', 'link'];
const CSV_HEAD = { date: 'Date', club: 'Club', carry: 'Carry', total: 'Total', side: 'Offline', ballSpeed: 'Ball Speed', clubSpeed: 'Club Speed', smash: 'Smash', launch: 'Launch', launchDir: 'Launch Dir', spin: 'Spin Rate', spinAxis: 'Spin Axis', attack: 'Attack', path: 'Club Path', face: 'Face Angle', faceToPath: 'Face to Path', dynLoft: 'Dyn Loft', height: 'Height', id: 'Shot ID', link: 'Link' };
// Shots -> CSV that parseShots reads back (yards, mph, right = positive).
export function toCSV(shots) {
  const q = v => v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return [CSV_COLS.map(k => CSV_HEAD[k]).join(','), ...shots.map(s => CSV_COLS.map(k => q(s[k])).join(','))].join('\n') + '\n';
}

function splitRow(line, delim) {
  if (delim === ',') { // simple CSV with quotes
    const out = []; let cur = '', q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out.map(s => s.trim());
  }
  return line.split(delim === 'ws' ? /\s{2,}|\t/ : delim).map(s => s.trim());
}

// "12 L" -> -12, "8R" -> 8 (right positive)
const sideVal = s => { const v = num(s); if (!Number.isFinite(v)) return NaN; return /l\b|left/i.test(String(s)) && v > 0 ? -v : v; };

export function parseShots(text, club = '') {
  if (isRangeXText(text)) {
    const r = parseRangeX(text, club);
    return { shots: r.shots, mapped: Object.fromEntries(Object.keys(r.shots[0] || {}).map(k => [k, 1])), source: 'rangex', units: r.units, error: r.shots.length ? null : 'Recognised a RangeX shot page but found no carry/total.' };
  }
  const lines = String(text).split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return { shots: [], mapped: {}, error: 'Paste a table with a header row and at least one shot.' };
  const sample = lines.slice(0, 5).join('\n');
  const delim = sample.includes('\t') ? '\t' : (sample.match(/,/g) || []).length >= lines.slice(0, 5).length ? ',' : sample.includes(';') ? ';' : 'ws';
  // header = first row containing a known column name
  let hi = lines.findIndex(l => splitRow(l, delim).some(c => /carry|club|ball speed|total|offline/i.test(c)));
  if (hi < 0) return { shots: [], mapped: {}, error: "Couldn't find a header row (looking for columns like Club, Carry, Total, Offline, Ball Speed)." };
  const head = splitRow(lines[hi], delim);
  const mapped = {};
  head.forEach((h, i) => { for (const [k, re] of COLS) if (!(k in mapped) && re.test(h)) { mapped[k] = i; break; } });
  if (!('carry' in mapped) && !('total' in mapped)) return { shots: [], mapped, error: 'No Carry or Total column found.' };
  const shots = [];
  let lastClub = '';
  for (const line of lines.slice(hi + 1)) {
    const c = splitRow(line, delim);
    if (c.length < 2) continue;
    const s = {};
    for (const [k, i] of Object.entries(mapped)) s[k] = TEXT_COLS.has(k) ? (c[i] || '').trim() : SIGNED.has(k) ? sideVal(c[i]) : num(c[i]);
    for (const k of TEXT_COLS) if (k !== 'club' && !s[k]) delete s[k];
    if (!s.club) s.club = lastClub; else lastClub = s.club;
    if (/avg|average|mean|total|std|dev/i.test(s.club)) continue; // summary rows
    s.club = normClub(s.club || 'Unknown');
    if (Number.isFinite(s.carry) || Number.isFinite(s.total)) shots.push(s);
  }
  return { shots, mapped, error: shots.length ? null : 'Found the header but no shot rows with numbers.' };
}

const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const sd = a => { const m = avg(a); return Math.sqrt(avg(a.map(v => (v - m) ** 2))); };

export function summarizeShots(shots) {
  const by = {};
  for (const s of shots) (by[s.club] ||= []).push(s);
  const out = [];
  for (const [club, list] of Object.entries(by)) {
    const row = { club, n: list.length };
    for (const k of ['carry', 'total', 'side', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'spin', 'path', 'face', 'attack']) {
      const v = list.map(s => s[k]).filter(Number.isFinite);
      if (v.length) { row[k] = +avg(v).toFixed(k === 'smash' ? 2 : 1); if (['carry', 'side', 'path', 'face'].includes(k) && v.length > 1) row[k + 'Sd'] = +sd(v).toFixed(1); }
    }
    if (!Number.isFinite(row.smash) && row.ballSpeed && row.clubSpeed) row.smash = +(row.ballSpeed / row.clubSpeed).toFixed(2);
    out.push(row);
  }
  return out.sort((a, b) => (b.carry || b.total || 0) - (a.carry || a.total || 0));
}

// ---------------- Practice data -> coaching evidence ----------------
// Returns { notes: [string], boosts: { faultId: { score, why } }, stats: {...derived} }
export function practiceInsights(rangeSessions = [], handed = 'right') {
  const notes = [], boosts = {}, derived = {};
  const recent = rangeSessions.slice(-5);
  const shots = recent.flatMap(r => r.shots || []);
  if (!shots.length) return { notes, boosts, derived };
  const sum = summarizeShots(shots);
  const flip = handed === 'left' ? -1 : 1; // make "right" mean the slice side
  const boost = (id, score, why) => { const b = boosts[id] ||= { score: 0, why: [] }; b.score += score; b.why.push(why); };
  const isDriver = r => /driver/i.test(r.club), isIron = r => /^\d+i$|^[PGSL]W$/.test(r.club);

  // Club path: negative = out-to-in for a right-hander
  const pathRows = sum.filter(r => Number.isFinite(r.path) && r.n >= 3);
  if (pathRows.length) {
    const p = avg(pathRows.map(r => r.path * flip));
    derived.path = +p.toFixed(1);
    if (p < -2) { boost('over_the_top', 3, `practice data shows an out-to-in club path averaging ${p.toFixed(1)}°`); notes.push(`Club path averages ${p.toFixed(1)}° (out-to-in) in your practice data, which matches an over-the-top move.`); }
    else if (p > 4) { boost('stuck_inside', 2, `practice path is ${p.toFixed(1)}° in-to-out`); notes.push(`Club path averages +${p.toFixed(1)}° (in-to-out): watch for blocks and hooks.`); }
  }
  const faceRows = sum.filter(r => Number.isFinite(r.face) && Number.isFinite(r.path) && r.n >= 3);
  if (faceRows.length) {
    const ftp = avg(faceRows.map(r => (r.face - r.path) * flip));
    derived.faceToPath = +ftp.toFixed(1);
    if (Math.abs(ftp) > 3) notes.push(`Face is ${Math.abs(ftp).toFixed(1)}° ${ftp > 0 ? 'open' : 'closed'} to the path on average, so the ball curves ${ftp > 0 ? 'right (fade/slice)' : 'left (draw/hook)'}${handed === 'left' ? ' (mirrored for a left-hander)' : ''}. Face control is part of the fix, not just path.`);
  }
  // Directional bias and dispersion
  for (const r of sum.filter(r => Number.isFinite(r.side) && r.n >= 4)) {
    const bias = r.side * flip;
    if (isDriver(r) && bias > 8) { boost('over_the_top', 1.5, `driver averages ${bias.toFixed(0)} yd right in practice`); }
    if (isDriver(r) && r.sideSd > 25) notes.push(`Driver dispersion in practice is ±${r.sideSd} yd. Aim so that whole width fits the fairway and its safe side.`);
  }
  // Strike quality via smash factor
  const drv = sum.find(isDriver);
  if (drv && Number.isFinite(drv.smash)) {
    derived.driverSmash = drv.smash;
    if (drv.smash < 1.42) { boost('early_extension', 1.5, `driver smash factor is only ${drv.smash} (centred strikes are usually 1.45+)`); notes.push(`Driver smash factor ${drv.smash}: off-centre strikes are costing distance. Use face spray to check strike location.`); }
  }
  if (drv && Number.isFinite(drv.attack) && drv.attack < -1) notes.push(`Driver angle of attack is ${drv.attack}° (hitting down). A level-to-upward attack (tee it higher, ball forward) is free distance.`);
  const i7 = sum.find(r => r.club === '7i');
  if (i7 && Number.isFinite(i7.smash) && i7.smash < 1.3) boost('early_extension', 1, `7-iron smash factor is ${i7.smash}`);
  // Distance consistency and gapping
  const irons = sum.filter(r => isIron(r) && Number.isFinite(r.carry)).sort((a, b) => b.carry - a.carry);
  for (const r of irons) if (r.carrySd && r.n >= 4 && r.carrySd / r.carry > 0.08) { notes.push(`${r.club} carry varies ±${r.carrySd} yd. Distance control is a strike/tempo issue; see the tempo drills.`); boost('tempo_inconsistent', 1, `${r.club} carry varies ±${r.carrySd} yd`); break; }
  for (let i = 1; i < irons.length; i++) {
    const gap = irons[i - 1].carry - irons[i].carry;
    if (gap < 6) notes.push(`Only ${gap.toFixed(0)} yd between ${irons[i - 1].club} and ${irons[i].club}: check lofts or strike; you may be carrying a redundant club.`);
    if (gap > 18) notes.push(`${gap.toFixed(0)} yd gap between ${irons[i - 1].club} and ${irons[i].club}: consider a club or a stock three-quarter shot to fill it.`);
  }
  return { notes: notes.slice(0, 8), boosts, derived, summary: sum };
}

// Apply practice boosts to an already-ranked priority list (from coach.priorities)
export function applyPractice(prios, boosts) {
  if (!boosts || !Object.keys(boosts).length) return prios;
  const out = prios.map(p => boosts[p.id] ? { ...p, score: +(p.score + boosts[p.id].score).toFixed(1), why: [...(p.why || []), ...boosts[p.id].why] } : p)
    .sort((a, b) => b.score - a.score);
  // keep the coach's root-cause rule: a fault never ranks above the fault that likely causes it
  for (let moved = true, guard = 0; moved && guard < 50; guard++) {
    moved = false;
    for (let i = 0; i < out.length; i++) {
      const j = out[i].causedBy ? out.findIndex(q => q.id === out[i].causedBy) : -1;
      if (j > i) { const [up] = out.splice(j, 1); out.splice(i, 0, up); moved = true; break; }
    }
  }
  return out;
}
