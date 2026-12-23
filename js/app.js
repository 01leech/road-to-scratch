import { analyze, summarize, diagnose, retime, remeasure, RULES } from './analysis.js';
import { FAULTS, METRIC_INFO, STAT_FIELDS, DEFAULT_CLUBS, priorities, courseInsights, practicePlan, PLAIN, KEY_METRIC, plainValue } from './coach.js';
import * as store from './store.js';
import * as imp from './imports.js';
import * as repoSync from './sync.js';
import * as gdrive from './drive.js';
import * as inbox from './inbox.js';
import * as screen from './screenread.js';
import * as anim from './anim.js';
import * as i18n from './i18n.js';
import * as shot from './shot.js';
import { parseArccos, parseShots, summarizeShots, practiceInsights, applyPractice } from './imports.js';
import { practiceReport, practiceDays, wayOff, TARGETS } from './practice.js';
import { gameVerdict } from './verdict.js';
import { scoreSwing, band, bandWord } from './score.js';
import { simInsights } from './simcoach.js';
import * as charts from './charts.js';

// Bump together with CACHE in sw.js on every release: shown at the bottom of the screen.
export const VERSION = '2026.12.23-d';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2600); };
const fmtDate = ts => new Date(ts).toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric', year: 'numeric' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let settings = { handed: 'right', quality: 'full', saveVideo: true, view: 'auto', club: '7-iron' };
let stats = {}, clubs = DEFAULT_CLUBS.map(c => ({ ...c }));
let sessions = [];
let rangeSessions = [];
let driveCfg = null; // { clientId, folderId, folderName, token, exp, done:{fileId:{at,session,club}}, hidden:{fileId:1} }: Google Drive videos (token stays on this device, never in backups)
const CLUB_LIST = ['Driver', '3-wood', 'Hybrid', '4-iron', '5-iron', '6-iron', '7-iron', '8-iron', '9-iron', 'Wedge'];
let runLog = []; // what happened to each video in the last analysis (for "Copy details for Claude"); kept in kv lastRun
const READER = 2; // raise it when the photo reader gets better: photos it couldn't read before are offered again
let missed = []; // photos that weren't recognised as the RangeX screen, kept (small) until the owner decides (kv missedPics)
let rxPending = []; // shot numbers read from videos of the RangeX screen, waiting for the user to check them (kv rxPending)
let outbox = [], applied = {}, coachQA = [], brief = null, bayLog = []; // Claude coach: what was sent (kv outbox), results taken in (claudeApplied), questions, the latest brief, practice sessions done
let syncCfg = null; // { repo, path, token, last, error }: sync from the owner's data repo (token stays on this device, never in backups)
const liveClips = new Map(); // key -> File (videos analysed in this visit)
let busy = null;
// What the progress card shows, kept here so it comes back if you leave the Analyze screen and return.
const job = { title: '', text: '', p: 0, wait: false, last: 0 };

async function boot() {
  try {
    settings = { ...settings, ...(await store.get('kv', 'settings') || {}) };
    stats = (await store.get('kv', 'stats')) || {};
    clubs = (await store.get('kv', 'clubs')) || clubs;
    sessions = (await store.all('sessions')).sort((a, b) => b.date - a.date);
    rangeSessions = (await store.get('kv', 'range')) || [];
    syncCfg = (await store.get('kv', 'sync')) || null;
    driveCfg = (await store.get('kv', 'drive')) || null;
    outbox = (await store.get('kv', 'outbox')) || []; applied = (await store.get('kv', 'claudeApplied')) || {};
    coachQA = (await store.get('kv', 'coachQA')) || []; brief = (await store.get('kv', 'brief')) || null; bayLog = (await store.get('kv', 'bayLog')) || [];
    store.del('kv', 'claude').catch(() => {}); // an API key saved by an earlier version: no longer used, so not kept
    rxPending = (await store.get('kv', 'rxPending')) || [];
    missed = (await store.get('kv', 'missedPics')) || [];
    let moved = false; for (const r of rxPending) if (/^data:/.test(r.pic || '')) { r.pic = await keepPic({ src: r.pic }); moved = true; } // up to 2026.12.23-c the picture sat in the list
    if (moved) await saveKV('rxPending', rxPending);
    prunePics().catch(() => {});
    const lr = await store.get('kv', 'lastRun');
    if (driveCfg && !driveCfg.unread) { // up to 2026.12.23-b a skipped photo counted as done; the last run still knows their names
      driveCfg.unread = Object.fromEntries((lr?.videos || []).filter(x => x.photo && !x.shot && !x.asked).map(x => [x.video, 1])); await saveKV('drive', driveCfg);
    }
    if (lr?.videos?.length && Date.now() - lr.at < 3 * 86400000) { runLog = lr.videos; Object.assign(job, { title: 'Last analysis', text: new Date(lr.at).toLocaleString(i18n.locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ` · app ${lr.version}`, p: 1 }); }
  } catch (e) { console.error(e); toast('Storage is unavailable: history will not be saved.'); }
  await driveReturn();
  // start swing animations whenever a screen adds them (they only run while on screen)
  new MutationObserver(() => anim.mountAll(view)).observe(view, { childList: true, subtree: true });
  window.addEventListener('hashchange', route);
  route();
  setTimeout(() => remeasureOld().then(async n => n + await recheckShots()).then(n => { if (n && !busy && scrollY < 60 && /^#?(session-|progress|$)/.test(location.hash)) route(); }), 1500);
  i18n.start().catch(e => console.error(e));
  const lp = $('#lang'); lp.value = i18n.lang;
  lp.addEventListener('change', () => i18n.setLang(lp.value));
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Always look for a new version on open; when one takes over, reload once so the new code runs.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !busy) { reloaded = true; location.reload(); } });
  }
  const ver = document.createElement('p'); ver.className = 'muted small'; ver.style.cssText = 'text-align:center;margin:24px 0 90px';
  ver.textContent = 'Swing Lab · version ' + VERSION; document.body.appendChild(ver);
  const net = () => { $('#netnote').textContent = navigator.onLine ? '' : 'Offline · still works'; };
  addEventListener('online', net); addEventListener('offline', net); net();
  setTimeout(autoSync, 2500); setInterval(autoSync, 60000); addEventListener('online', autoSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoSync(); });
}
const saveKV = (k, v) => store.put('kv', v, k).catch(() => {});

function route() {
  if (gdrive.readReturn(location.hash)) return driveReturn().then(route);
  const h = location.hash.slice(1) || 'analyze';
  // the Course tab was folded into Data & settings (and My game): old links land there
  const REDIRECT = { course: 'data', quiz: 'plan' }; // the Course tab and the Strategy quiz were removed
  if (REDIRECT[h]) { location.replace('#' + REDIRECT[h]); return; }
  const tab = h.startsWith('session-') ? 'progress' : h.startsWith('day-') ? 'practice' : ['faults', 'bay'].includes(h) ? 'plan' : h;
  document.querySelectorAll('.tabs a, .gear').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  if (h.startsWith('session-')) renderSession(h.slice(8));
  else if (h === 'progress') renderProgress();
  else if (h === 'plan') renderPlan();
  else if (h === 'practice') renderPractice();
  else if (h.startsWith('day-')) renderDay(h.slice(4));
  else if (h === 'faults') renderFaults();
  else if (h === 'bay') renderBay();
  else if (h === 'data') renderData();
  else renderAnalyze();
  view.focus({ preventScroll: true });
  scrollTo(0, 0);
}

// ---------------- Analyze ----------------
const GOLFER_SVG = `<svg class="art" viewBox="0 0 200 220" aria-hidden="true"><g fill="none" stroke="#F5C518" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><circle cx="88" cy="38" r="15" fill="#F5C518" stroke="none"/><path d="M92 56 L104 112 L92 160 L80 206 M104 112 L124 158 L132 206 M96 70 L70 64 L52 30 M96 70 L74 70 L52 30"/><path d="M52 30 L150 4" stroke="#fff" stroke-width="4"/></g><path d="M40 110 C60 40 120 20 150 4" fill="none" stroke="#38BDF8" stroke-width="4" stroke-dasharray="2 9" stroke-linecap="round"/><path d="M150 4 C130 60 90 120 120 190" fill="none" stroke="#F43F5E" stroke-width="4" stroke-dasharray="2 9" stroke-linecap="round"/></svg>`;

const HOW_TO_FILM = `<ul class="tips">
      <li><b>Down the line:</b> phone behind you, on the line from your hands to the target, at hand height. Best for posture, early extension and swing path.</li>
      <li><b>Face on:</b> phone square to your chest, at belt height. Best for sway, weight shift, lead arm and spine tilt.</li>
      <li>Use a tripod. Whole body and club in frame the entire swing; don't move the camera.</li>
      <li>Slow motion (120 or 240 fps) gives far better timing numbers than 30 fps.</li>
      <li>At RangeX: film the bay screen after the shot, with the numbers and both replays in frame. The club and the numbers are read off the screen.</li>
      <li>Only the numbers? A photo or screenshot of the RangeX shot screen saved to your Drive folder is read too and saved to Practice (no swing analysis from a photo).</li>
    </ul>`;
const warmHeavy = () => { if (settings.quality === 'heavy' && 'caches' in window) caches.open('swing-lab-models').then(c => c.match('models/pose_landmarker_heavy.task').then(hit => hit || c.add('models/pose_landmarker_heavy.task'))).catch(() => {}); };
function renderAnalyze() {
  const isNew = !sessions.length;
  const pickers = `<label class="btn ${isNew ? 'primary' : ''}">Record a swing<input id="cam" type="file" accept="video/*" capture="environment"></label>
      <label class="btn ${isNew ? 'ghost' : ''}">Choose videos<input id="pick" type="file" accept="video/*" multiple></label>`;
  const opts = `<div class="opts">
      <label class="f">Camera angle<select id="o-view"><option value="auto">Detect automatically</option><option value="dtl">Down the line (behind)</option><option value="fo">Face on (in front)</option></select></label>
      <label class="f">Club<select id="o-club">${CLUB_LIST.map(c => `<option value="${c}">${c}</option>`).join('')}</select></label></div>`;
  view.innerHTML = `
  ${isNew ? `<section class="card hero">
    ${GOLFER_SVG}
    <h1>Film it. Measure it. Fix it.</h1>
    <p>Record or upload swing videos. Swing Lab tracks your body frame by frame, measures tempo, posture, hand path and pivot, then tells you what to work on and exactly how.</p>
    <div class="row">${pickers}</div>
    ${driveReady() ? '' : '<p class="small"><a href="#data" id="drvSetupLink">Analyse videos straight from a Google Drive folder</a></p>'}
  </section>` : '<h1 class="pagetitle">Analyze</h1>'}
  <section class="card" id="job" hidden>
    <h3 id="jobT">Working…</h3><div class="progress"><i id="jobP"></i></div><p class="muted small" id="jobS"></p>
    <div id="jobSum"></div>
    <details id="jobDet" hidden><summary>Video by video</summary><ul class="runlog small" id="jobLog"></ul></details>
    <a class="btn primary" id="jobOpen" hidden>Open report</a> <button class="btn small" id="cancel">Cancel</button> <button class="btn small ghost" id="diagCopy" hidden>Copy details for Claude</button> <button class="btn small ghost" id="diagSend" hidden>Send diagnostics to Claude</button>
  </section>
  <section class="card" id="missCard" hidden></section>
  <section class="card" id="rxCard" hidden></section>
  ${driveReady() ? `<section class="card" id="drvCard"><h3>Google Drive · <span>${esc(driveCfg.folderName)}</span></h3><div id="drvList"></div></section>` : ''}
  ${isNew ? `<section class="card"><h3>Settings for this video</h3>${opts}</section>
  <section class="card"><h3>How to film</h3>${HOW_TO_FILM}</section>`
  : `<section class="card"><h3>Your own videos</h3><div class="row">${pickers}</div>
    <details><summary>Camera angle and club for these</summary>${opts}<p class="muted small">Handedness, tracking accuracy and keeping videos are in Data &amp; settings (the gear at the top).</p></details>
    ${driveReady() ? '' : '<p class="small"><a href="#data" id="drvSetupLink">Analyse videos straight from a Google Drive folder</a></p>'}</section>
  <details class="card fold"><summary><div><h3>How to film</h3><span class="muted">Camera spots, frame rate, the RangeX screen</span></div></summary>${HOW_TO_FILM}</details>`}`;
  $('#o-view').value = settings.view; $('#o-club').value = settings.club;
  warmHeavy();
  const sync = () => { Object.assign(settings, { view: $('#o-view').value, club: $('#o-club').value }); saveKV('settings', settings); };
  ['#o-view', '#o-club'].forEach(k => $(k).addEventListener('change', sync));
  const go = e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) run(files); };
  $('#cam').addEventListener('change', go); $('#pick').addEventListener('change', go);
  $('#cancel').addEventListener('click', cancelRun);
  $('#diagSend').addEventListener('click', e => sendDiag(e.currentTarget));
  $('#diagCopy').addEventListener('click', async () => {
    const t = await diagText();
    try { await navigator.clipboard.writeText(t); toast('Copied. Paste it to Claude.'); }
    catch { $('#jobS').textContent = t; toast('Select the text above and copy it.'); }
  });
  if (driveReady()) drawDrive();
  drawRx();
  if (busy || runLog.length) paintJob();
}

function paintJob() {
  const card = $('#job'); if (!card) return;
  card.hidden = false;
  $('#jobT').textContent = job.title; $('#jobS').textContent = job.text;
  const bar = $('#jobP'); bar.style.width = (job.p * 100).toFixed(1) + '%';
  card.querySelector('.progress').classList.toggle('wait', job.wait);
  $('#cancel').hidden = !busy;
  const jo = $('#jobOpen'); if (jo) { jo.hidden = !!busy || !job.link; if (job.link) jo.href = job.link; }
  card.querySelector('.progress').classList.toggle('done', !busy && job.p >= 1);
  const sum = !busy && (runLog.length > 1 || runLog.some(x => x.rx)) ? batchSummary() : null;
  const sm = $('#jobSum'); if (sm) sm.innerHTML = sum ? sum.html : '';
  if (sum) { $('#jobT').textContent = sum.title; $('#jobS').textContent = sum.text; if (jo) jo.hidden = true; }
  // the Claude buttons only when something went wrong (or the run stalled / failed)
  const failed = runLog.some(x => videoState(x) === 'bad');
  const d = $('#diagCopy'); if (d) d.hidden = !job.showDiag && !(failed && !busy);
  const ds = $('#diagSend'); if (ds) ds.hidden = !syncCfg?.token || (d ? d.hidden : true);
  const l = $('#jobLog'), det = $('#jobDet'); if (l && det) { const show = runLog.length > 1 || runLog.some(x => x.kind || x.rx); det.hidden = !show || !!busy; if (show) l.innerHTML = runLog.map(x => `<li>${esc(runLine(x))}</li>`).join(''); }
}
// How a video went: ok (numbers and swing), warn (something to check), bad (nothing came out of it).
function videoState(x) {
  if (x.photo) return x.error || !x.shot ? 'bad' : /saved|already/.test(x.shot) && x.clubFrom !== 'picked' ? 'ok' : 'warn';
  if (x.error || x.kind === 'screen' || x.rx === 'shot panel not readable') return 'bad';
  if (x.rx) { const sw = x.swings ? Object.values(x.swings).filter(Boolean).length : 0; return !sw && !/saved|already|waiting/.test(x.shot || '') ? 'bad' : sw < 2 || x.clubFrom !== 'screen' || !/saved|already/.test(x.shot || '') ? 'warn' : 'ok'; }
  return x.swings ? 'ok' : 'bad';
}
// After a batch: one answer for the whole session at the bay. The fix seen most across the swings (by severity), shots by
// club in your units, then each video as one row.
function batchSummary() {
  const rows = runLog.map(x => ({ x, st: videoState(x), rep: (x.reports || []).map(id => sessions.find(q => q.id === id)).filter(Boolean) }));
  const S = rows.flatMap(r => r.rep);
  const score = {}, seen = {};
  for (const s of S) for (const f of s.faults || []) { score[f.id] = (score[f.id] || 0) + f.severity; (seen[f.id] ||= new Set()).add(s.clips[0]?.name || s.id); }
  const topId = Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0];
  const shots = rows.map(r => r.x.shotNums ? [r.x.shotNums] : r.rep.find(q => q.rx?.length)?.rx || []).flat();
  const byClub = {};
  for (const x of shots) (byClub[x.club] ||= []).push(x);
  const avg = (l, k) => { const v = l.map(x => x[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
  const sim = runLog.some(x => x.rx || x.photo), nVid = runLog.length, f = topId && FAULTS[topId];
  const fixCard = f ? `<div class="bsfix"><p class="eyebrow">Fix #1 today · seen in ${seen[topId].size} of ${nVid} video${nVid === 1 ? '' : 's'}</p><h3>${esc(PLAIN[topId] || f.name)}</h3>
    <div class="dline"><b>Feel</b><p>${esc(f.feels[0])}</p></div><div class="dline"><b>Drill</b><p>${esc(f.drills[0].name)}: ${esc(f.drills[0].reps)}</p></div>
    <details><summary>You've fixed it when</summary><p>${esc(plainTL(f.verify))}</p></details></div>` : S.length ? '<p>No major fault showed up across these swings.</p>' : '';
  const clubRows = Object.entries(byClub).map(([c, l]) => `<tr><td><b>${esc(c)}</b></td><td class="num">${l.length}</td><td class="num">${Number.isFinite(avg(l, 'carry')) ? dist(avg(l, 'carry')) + ' ' + U() : '–'}</td><td class="num">${Number.isFinite(avg(l, 'clubSpeed')) ? avg(l, 'clubSpeed').toFixed(1) : '–'}</td></tr>`).join('');
  const icon = { ok: '✓', warn: '!', bad: '✕' };
  const vids = rows.map(({ x, st, rep }) => `<div class="vres"><span class="st ${st}" aria-label="${st === 'ok' ? 'done' : st === 'warn' ? 'check' : 'failed'}">${icon[st]}</span><div class="tx"><b>${esc(x.video)}</b><span class="muted small">${esc(x.photo ? (x.shot ? `Photo · ${x.club || ''}${x.clubFrom === 'picked' ? ' (check the club)' : ''} · ${x.shot}` : x.error ? `photo couldn't be opened` : x.kind === 'screen' ? 'RangeX numbers couldn\'t be read' : 'no RangeX numbers found') : x.rx ? `${x.club || ''}${x.clubFrom && x.clubFrom !== 'screen' ? ' (check the club)' : ''} · ${x.shot || 'no shot numbers'}` : x.kind === 'screen' || x.rx === 'shot panel not readable' ? 'RangeX numbers couldn\'t be read' : x.error ? 'stopped' : `${x.swings || 0} swing${x.swings === 1 ? '' : 's'}`)}</span></div>
    <div class="go">${rep.length && sessionScore(rep[0]) !== null ? badge(sessionScore(rep[0])) : ''}${rep.map(q => `<a class="btn small" href="#session-${esc(q.id)}">${rep.length > 1 ? (q.view === 'fo' ? 'Face on' : 'Behind') : 'Report'}</a>`).join('')}</div></div>`).join('');
  const done = rows.filter(r => r.st !== 'bad').length, nSaved = runLog.filter(x => /^saved to Practice/.test(x.shot || '')).length;
  return { title: sim ? 'Today at the bay' : `Done: ${nVid} videos`, text: `${done} of ${nVid} ${runLog.every(x => x.photo) ? 'picture' + (nVid === 1 ? '' : 's') + ' read' : runLog.some(x => x.photo) ? 'videos and pictures done' : 'video' + (nVid === 1 ? '' : 's') + ' analysed'}${nSaved ? `, ${nSaved} new shot${nSaved === 1 ? '' : 's'} saved to Practice` : ''}.`,
    html: `${fixCard}${clubRows ? `<table class="bstab"><thead><tr><th>Club</th><th>Shots</th><th>Carry</th><th>Club mph</th></tr></thead><tbody>${clubRows}</tbody></table>` : ''}${(k => k ? `<p><a class="btn primary" href="#day-${k}">See how the day went</a></p>` : '')(runLog.filter(x => /saved|already/.test(x.shot || '')).map(x => x.day).filter(Boolean).sort().pop())}<div class="vlist2">${vids}</div>` };
}
// One line per video for the finished card.
function runLine(x) {
  const n = x.video;
  if (x.error) return `${n}: stopped (${x.error})`;
  if (x.photo) return x.shot ? `${n}: photo of the RangeX numbers · club ${x.club} (${x.clubFrom === 'picked' ? 'picked: the screen club wasn\'t clear' : 'read from the screen'}) · ${x.shot}` : `${n}: ${x.kind === 'screen' ? 'RangeX screen, but the shot numbers couldn\'t be read' : 'no RangeX numbers found in this picture'}`;
  if (x.kind === 'screen') return `${n}: RangeX screen, but the shot numbers couldn't be read on this phone (skipped)`;
  if (x.rx === 'shot panel not readable') return `${n}: looked like the RangeX screen, but the shot numbers couldn't be read; analysed as a normal swing video (${x.swings || 0} swings)`;
  if (x.rx) return `${n}: RangeX screen · club ${x.club} (${x.clubFrom === 'screen' ? 'read from the screen' : x.clubFrom === 'screen, one clear read' ? 'read from the screen on one frame' : 'picked: the screen club wasn\'t clear'}) · ${x.shot || ''} · swing found: ${x.swings ? Object.values(x.swings).filter(Boolean).length + ' of 2 angles' : 'no'}${x.relaxed ? ' (' + x.relaxed.length + ' with looser checks)' : ''}`;
  if (x.kind) return `${n}: not the RangeX screen, analysed as a swing video (${x.picked}) · ${x.swings || 0} swings${x.practice ? `, ${x.practice} practice cut out` : ''}${x.why?.length ? ' (' + x.why.join('; ') + ')' : ''}`;
  return `${n}: not finished`;
}

async function diagText() {
  const { diag } = await import('./pose.js');
  return JSON.stringify({ version: VERSION, ua: navigator.userAgent, standalone: matchMedia('(display-mode: standalone)').matches || !!navigator.standalone,
    card: { title: job.title, text: job.text }, run: JSON.parse(JSON.stringify(runLog.length ? runLog : (await store.get('kv', 'lastRun').catch(() => null))?.videos || [], (k, v) => typeof v === 'string' && v.startsWith('data:') ? undefined : k === 'reports' ? undefined : v)), ...diag });
}

// Everything Claude needs to see what happened, written to the owner's private data repo when they tap
// "Send diagnostics to Claude". Never any token. Key frames only for the last run's reports (or the newest).
const isoOf = t => { const d = new Date(t); return isNaN(d) ? t : d.toISOString(); };
const safe = (f, fb = null) => { try { return f(); } catch (e) { return { error: String(e && e.message || e) }; } };
async function buildDiag() {
  const { diag } = await import('./pose.js');
  const lastRun = runLog.length ? { videos: runLog } : await store.get('kv', 'lastRun').catch(() => null);
  const r2 = v => Number.isFinite(v) ? +v.toFixed(3) : v;
  const rnd = o => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? r2(v) : v && typeof v === 'object' && Number.isFinite(v.mean) ? r2(v.mean) : v]));
  const runIds = new Set((lastRun?.videos || []).flatMap(x => x.reports || []));
  const picIds = new Set(runIds.size ? runIds : sessions.slice(0, 4).map(x => x.id));
  let pics = 0;
  const sess = sessions.slice(0, 30).map(x => safe(() => ({
    id: x.id, name: x.name, date: isoOf(x.date), club: x.club, view: x.view, sim: !!x.sim, swingCount: x.swingCount, detected: x.detected,
    clips: x.clips.map(c => ({ name: c.name, fps: c.fps, timeScale: c.timeScale, w: c.w, h: c.h, duration: c.duration, pane: c.pane, crop: c.crop?.length })),
    rx: x.rx, rejected: (x.rejected || []).slice(0, 10), faults: (x.faults || []).map(f => ({ id: f.id, score: r2(f.score), sev: f.severity })), summary: rnd(x.summary),
    swings: x.swings.map(w => ({ clip: w.clip, start: w.start, address: w.address, top: w.top, impact: w.impact, finish: w.finish, end: w.end, practice: w.practice, shot: w.shot, low: w.lowConfidence, metrics: rnd(w.metrics),
      frames: picIds.has(x.id) && pics < 60 && w.shots ? (pics += 4, Object.fromEntries(['address', 'top', 'impact', 'finish'].map(k => [k, w.shots[k]]))) : undefined })),
  })));
  const est = await Promise.resolve(navigator.storage?.estimate?.()).catch(() => null);
  return {
    kind: 'swing-lab-diagnostics', at: new Date().toISOString(), version: VERSION, ua: navigator.userAgent, standalone: matchMedia('(display-mode: standalone)').matches || !!navigator.standalone,
    screen: [innerWidth, innerHeight, devicePixelRatio], storage: est && { usedMB: Math.round(est.usage / 1e6), quotaMB: Math.round(est.quota / 1e6) },
    settings, job: { title: job.title, text: job.text, busy: !!busy },
    drive: driveCfg && safe(() => ({ folder: driveCfg.folderName, signedIn: driveTokenOk(), error: driveCfg.error, done: Object.entries(driveCfg.done || {}).slice(-40).map(([id, d]) => ({ id, ...d, at: isoOf(d.at) })), hidden: Object.keys(driveCfg.hidden || {}).length, listed: drv.files?.map(f => ({ id: f.id, name: f.name, mb: Math.round((+f.size || 0) / 1e6), created: f.created })) })),
    sync: syncCfg && { repo: syncCfg.repo, path: syncCfg.path, last: syncCfg.last && isoOf(syncCfg.last), error: syncCfg.error },
    lastRun, rxPending, sessions: sess,
    practice: safe(() => ({ sessions: rangeSessions.length, shots: rangeSessions.reduce((a, r) => a + r.shots.length, 0), recent: rangeSessions.slice(-2).map(r => ({ name: r.name, date: r.date, shots: r.shots })) })),
    pose: diag,
  };
}
async function sendDiag(btn) {
  const was = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…';
  let msg, ok = false;
  try {
    if (!syncCfg?.token) msg = 'Set up "Sync from your data repo" on the Data tab first.';
    else {
      const d = await buildDiag();
      const r = await repoSync.putFile(syncCfg, repoSync.DIAG_PATH, JSON.stringify(d, null, 1), `Swing Lab diagnostics ${d.at} (${VERSION})`);
      ok = !r.error; msg = r.error || `Sent to ${syncCfg.repo} at ${new Date().toLocaleTimeString(i18n.locale(), { hour: 'numeric', minute: '2-digit' })}. Tell Claude "diagnostics sent".`;
    }
  } catch (e) { msg = 'Could not send: ' + (e && e.message || e); }
  btn.disabled = false; btn.textContent = was;
  const out = document.createElement('p'); out.className = 'qfb ' + (ok ? 'good' : 'bad'); out.textContent = msg;
  btn.parentElement.querySelectorAll('.diagres').forEach(x => x.remove()); out.classList.add('diagres');
  btn.insertAdjacentElement('afterend', out);
  toast(msg);
}

// Cancel always frees the app, even if a step is stuck and never answers.
function cancelRun() {
  if (!busy) return;
  busy.abort(); busy = null; clearInterval(job.watch);
  Object.assign(job, { title: 'Cancelled', text: 'You can choose another video now.', p: 0, wait: false, showDiag: true });
  paintJob();
}

// ---------------- Claude coach, through the owner's data repo (no API key) ----------------
// After each analysis the shots and swings go to inbox/ in the private data repo; a Claude session reads them and writes
// results/results.json, which syncs back. Uses the owner's Claude subscription. Formats: js/inbox.js.
const claudeOn = () => !!syncCfg?.token && settings.claude !== false;
const saveOutbox = () => saveKV('outbox', outbox);
const jpegOf = (src, max, q) => { // canvas, image or video frame -> base64 JPEG
  const w = src.videoWidth || src.naturalWidth || src.width, h = src.videoHeight || src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  const u = c.toDataURL('image/jpeg', q); c.width = c.height = 0; return u.slice(u.indexOf(',') + 1);
};
// Queue one item. Swings and questions about a swing are only noted here (build: true): their pictures are made when they
// are sent, from the stored video, so a closed app loses nothing.
async function queueItem(kind, { body = null, ...meta }) {
  const o = { id: `${kind}-${uid()}`, kind, at: Date.now(), ...meta, build: !body };
  if (body) await store.put('kv', JSON.stringify({ v: 1, kind, at: new Date().toISOString(), app: VERSION, lang: i18n.lang, refs: meta.refs || {}, ...body }), 'ob:' + o.id);
  outbox.push(o);
  for (const x of outbox.splice(0, Math.max(0, outbox.length - 200))) store.del('kv', 'ob:' + x.id).catch(() => {});
  await saveOutbox();
  return o;
}
// The picture a shot was read from stays on this phone (kv `pic:<id>`; the shot carries the id), to compare the numbers with.
const keepPic = async pic => { const id = uid(); await store.put('kv', pic, 'pic:' + id); return id; };
async function prunePics() { // pictures whose shot is gone
  const used = new Set([...rangeSessions.flatMap(r => r.shots), ...rxPending, ...outbox.map(o => o.refs || {})].map(x => x.pic).filter(Boolean));
  for (const k of await store.keys('kv')) if (typeof k === 'string' && k.startsWith('pic:') && !used.has(k.slice(4))) await store.del('kv', k);
}
const picHTML = id => id ? `<div class="rxpicw" data-pic="${esc(id)}" hidden></div>` : '';
// Fill in the pictures under root. The number being typed is outlined on the picture; a tap makes it bigger.
async function showPics(root, inMetres = true) {
  for (const el of root.querySelectorAll('[data-pic]')) {
    const p = await store.get('kv', 'pic:' + el.dataset.pic).catch(() => null); if (!p?.src || !el.isConnected) continue;
    el.innerHTML = `<button type="button" aria-label="Make the picture bigger or smaller"><img src="${esc(p.src)}" alt="The shot numbers on the RangeX screen"><i hidden></i></button>${inMetres ? '' : '<p class="muted small">The picture shows metres; the boxes show yards.</p>'}`;
    el.hidden = false;
    const b = el.firstElementChild, mark = b.querySelector('i');
    b.addEventListener('mousedown', e => e.preventDefault()); // keep the keyboard open
    b.addEventListener('click', () => el.classList.toggle('big'));
    const show = t => { const at = p.at?.[t?.dataset?.k]; mark.hidden = !at; if (at) ['left', 'top', 'width', 'height'].forEach((q, i) => { mark.style[q] = at[i] * 100 + '%'; }); };
    el.parentElement.addEventListener('focusin', e => { if (e.target.matches('input')) show(e.target); });
    show(el.parentElement.contains(document.activeElement) ? document.activeElement : null);
  }
}
const queueShot = (lg, { images, reading, refs, name }) => { lg.asked = true; return queueItem('shot', { refs, name, body: { text: `One RangeX shot screen (${name}). Read every number and the club off the picture.`, reading, images } }); };
// The swings of a run: both camera angles of one RangeX video travel together.
async function queueSwings(ids) {
  const seen = new Set();
  for (const id of ids) {
    const s = sessions.find(x => x.id === id); if (!s || seen.has(id) || !s.swings.some(w => !shot.isPractice(w))) continue;
    const twin = twinOf(s), both = [s, twin].filter(Boolean).map(x => x.id); both.forEach(x => seen.add(x));
    await queueItem('swing', { refs: { sessions: both } });
  }
}
// Frame sheets for one session: 12 moments of a swing in two pictures (cut to the golfer), then the tracking drawn on the key frames.
async function swingSheets(s, tag) {
  const out = [], real = s.swings.filter(w => !shot.isPractice(w)), good = real.filter(w => !w.lowConfidence), pool = good.length ? good : real;
  const picks = pool.length > 1 && !s.sim ? [pool[0], pool[pool.length - 1]] : pool.slice(0, 1);
  const sheet = (cells, cw, ch, cols) => { const c = document.createElement('canvas'); c.width = cw * cols; c.height = (ch + 26) * Math.ceil(cells.length / cols); const g = c.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.font = '700 18px sans-serif'; g.fillStyle = '#fff'; return { c, g, at: i => [(i % cols) * cw, Math.floor(i / cols) * (ch + 26)] }; };
  for (const w of picks) {
    const clip = s.clips[w.clip], n = s.swings.indexOf(w) + 1, name = `${tag}${s.swings.length > 1 ? `, swing ${n}` : ''}`;
    const file = liveClips.get(clip.key) || await store.get('videos', clip.videoKey || clip.key).catch(() => null);
    let v = null;
    if (file) try {
      const { openVideo, closeVideo, seek } = await import('./pose.js');
      v = await openVideo(file);
      const W = v.videoWidth, H = v.videoHeight, follow = clip.crop?.length ? screen.cropFromKeys(clip.crop) : null;
      let box = [0, 0, W, H];
      if (!follow) { // the golfer's joints over the swing, with room for the club
        const rec = await store.get('poses', clip.key).catch(() => null), fr = rec ? store.unpackFrames(rec.frames).slice(w.address, w.finish + 1).filter(Boolean) : [];
        const xs = [], ys = []; for (const f of fr) for (let k = 0; k < 33; k++) if (f.p[k * 3 + 2] > 0.5) { xs.push(f.p[k * 3]); ys.push(f.p[k * 3 + 1]); }
        if (xs.length) { const k = W / (clip.w || W), x0 = Math.min(...xs) * k, x1 = Math.max(...xs) * k, y0 = Math.min(...ys) * k, y1 = Math.max(...ys) * k, m = (y1 - y0) * 0.28;
          const a = Math.max(0, x0 - m), b = Math.max(0, y0 - m); box = [a, b, Math.min(W, x1 + m) - a, Math.min(H, y1 + m * 0.5) - b]; }
      }
      const b0 = follow ? follow(w.address / clip.fps) : box, k = Math.min(440 / b0[2], 620 / b0[3]), cw = Math.round(b0[2] * k), ch = Math.round(b0[3] * k), plan = inbox.framePlan(w);
      for (let part = 0; part < 2; part++) {
        const six = plan.slice(part * 6, part * 6 + 6), S = sheet(six, cw, ch, 3);
        for (let i = 0; i < six.length; i++) {
          const t = (six[i].frame + 0.5) / clip.fps, [x, y] = S.at(i), b = follow ? follow(t) : box;
          await seek(v, t); S.g.drawImage(v, b[0], b[1], b[2], b[3], x, y + 26, cw, ch); S.g.fillText(six[i].label, x + 6, y + 19);
        }
        out.push({ label: `${name}: ${part ? 'impact side of the downswing to the finish' : 'setup to the start of the downswing'}`, b64: jpegOf(S.c, 1568, 0.82) }); S.c.width = S.c.height = 0;
      }
      closeVideo(v); v = null;
    } catch (e) { console.warn('frames', e); if (v) (await import('./pose.js')).closeVideo(v); }
    const keys = ['address', 'top', 'impact', 'finish', 'path'].filter(k => w.shots?.[k]);
    if (keys.length) {
      const ims = await Promise.all(keys.map(k => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = w.shots[k]; }))), ok = ims.find(Boolean);
      if (ok) { const cw = 300, ch = Math.round(300 * ok.naturalHeight / ok.naturalWidth), S = sheet(keys, cw, ch, keys.length); ims.forEach((im, i) => { const [x, y] = S.at(i); if (im) S.g.drawImage(im, x, y + 26, cw, ch); S.g.fillText(keys[i], x + 6, y + 19); }); out.push({ label: `${name}: the app's body tracking on the key frames, and the hand path (blue back, red down)`, b64: jpegOf(S.c, 1568, 0.82) }); }
    }
  }
  return out;
}
async function buildItem(o) {
  const s = sessions.find(x => x.id === o.refs?.sessions?.[0]); if (!s) return null;
  const c = reportContext(s), images = await swingSheets(s, 'Angle 1');
  if (c.twin) images.push(...await swingSheets(c.twin, 'Angle 2'));
  return JSON.stringify({ v: 1, kind: o.kind, at: new Date(o.at).toISOString(), app: VERSION, lang: i18n.lang, refs: o.refs, question: o.question, text: coachText(s, c), images });
}
// The whole game for the coach's brief: refreshed whenever something is sent.
function gameContext() {
  const r2 = v => Number.isFinite(v) ? +v.toFixed(2) : undefined, { prios } = planData(), rep = practiceReport(rangeSessions, settings.handed);
  const recent = {}; for (const r of rangeSessions.slice().sort((a, b) => b.date - a.date)) for (const x of r.shots) if ((recent[x.club] ||= []).length < 25) recent[x.club].push({ day: imp.dayKey(r.date), ...Object.fromEntries(['carry', 'total', 'side', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'launchDir', 'spin', 'attack', 'path', 'face', 'faceToPath'].map(k => [k, r2(x[k])]).filter(([, v]) => v !== undefined)) });
  return { kind: 'context', at: new Date().toISOString(), lang: i18n.lang, handed: settings.handed, show_distances_in: U(), note: 'Distances here are yards, speeds mph, angles degrees; right is positive, left negative. Body numbers are 2D estimates in torso lengths (TL, about 50 cm).',
    on_course_stats: stats, club_distances: clubs.filter(c => c.carry || c.total), app_priorities: prios.slice(0, 4).map(p => ({ fault: p.id, name: PLAIN[p.id] || FAULTS[p.id]?.name, why: p.why })),
    swings: sessions.slice(0, 30).map(s => ({ date: isoOf(s.date), club: s.club, view: s.view, simulator: !!s.sim, score: sessionScore(s), swings: s.usableCount ?? s.swingCount, measures: Object.fromEntries(Object.keys(METRIC_INFO).filter(k => s.summary?.[k]).map(k => [k, r2(s.summary[k].mean)])), faults: inbox.liveFaults(s).map(f => ({ id: f.id, severity: r2(f.severity) })), coach: s.coach?.c && { headline: s.coach.c.headline, fix: s.coach.c.top_fix?.title, drill: s.coach.c.top_fix?.drill } })),
    practice: { shots: rep.total, sessions: rep.sessions, by_club: rep.clubs.map(c => ({ club: c.club, n: c.n })), recent_shots: recent }, sessions_done: bayLog.slice(-20), questions: coachQA.slice(-10).map(q => ({ asked: q.q, answered: q.a })), last_brief: brief && { at: brief.at, headline: brief.headline, focus: brief.focus?.title } };
}
let sending = null;
function sendOutbox() { return sending ||= sendAll().catch(e => console.error(e)).finally(() => { sending = null; }); }
async function sendAll() {
  if (!claudeOn() || !outbox.some(o => !o.sent)) return;
  const put = async (path, text, msg) => { for (let i = 0; ; i++) { const r = await repoSync.putFile(syncCfg, path, text, msg); if (!r.error || i > 2 || !/busy/.test(r.error)) return r; await new Promise(f => setTimeout(f, 1500 * (i + 1))); } };
  let n = 0;
  for (const o of outbox.filter(o => !o.sent)) {
    if (busy || !claudeOn()) break; // an analysis comes first; this goes on when it is done
    const text = o.build ? await buildItem(o) : await store.get('kv', 'ob:' + o.id).then(x => x && JSON.stringify({ ...JSON.parse(x), refs: o.refs || {} })).catch(() => null); // refs may have grown since (the swings of the same video)
    if (!text) { outbox = outbox.filter(x => x !== o); await saveOutbox(); continue; }
    if (busy || !claudeOn()) break;
    const r = await put(inbox.itemPath(o.id), text, `Swing Lab: ${o.kind}`);
    if (!syncCfg) return;
    if (r.error) { syncCfg.sendError = r.error; await saveKV('sync', syncCfg); if (n === 0) toast('Not sent to Claude yet: see Data & settings'); break; }
    o.sent = Date.now(); n++; syncCfg.sendError = ''; await saveOutbox(); await saveKV('sync', syncCfg); store.del('kv', 'ob:' + o.id).catch(() => {});
    if (location.hash.startsWith('#session-')) refreshCoach(true);
  }
  if (n) { await put(inbox.CONTEXT_PATH, JSON.stringify(gameContext(), null, 1), 'Swing Lab: the whole game'); refreshCoach(true); }
}
// Take in what Claude wrote. Each result is applied once; the owner's own edits win (see inbox.applyShot).
async function pullResults() {
  if (!claudeOn()) return null;
  const f = await repoSync.readFile(syncCfg, inbox.RESULTS_PATH);
  if (f.error || f.missing) return null;
  const d = inbox.parseResults(f.text); if (!d) return null;
  let shots = 0, fixed = 0, swings = 0, answers = 0, newBrief = false; const touched = new Map();
  for (const [id, x] of Object.entries(d.items).sort((a, b) => String(a[1].at).localeCompare(String(b[1].at)))) {
    if (applied[id] === x.at || inbox.problems(x.kind, x.r).length) continue;
    applied[id] = x.at; const refs = x.refs || {}, o = outbox.find(q => q.id === id); if (o) { o.sent ||= Date.now(); o.done = Date.now(); }
    if (x.kind === 'shot') {
      const club = imp.normClub(screen.clubFromScreen(x.r.club || '')), a = inbox.applyShot(rangeSessions, rxPending, x.r, refs, { club, uid });
      rangeSessions = a.range; rxPending = a.pending; if (o) o.outcome = a.outcome;
      if (a.shot) {
        if (a.outcome !== 'skipped') shots++; if (a.corrected) fixed++;
        for (const s of sessions) if (refs.sessions?.includes(s.id) && s.rx) { // the swing reports of the same video
          const i = s.rx.findIndex(y => imp.shotId(y) === refs.rxId); if (i < 0) continue;
          const yours = s.rx[i].clubBy === 'you' ? { club: s.rx[i].club, clubBy: 'you' } : null;
          s.rx[i] = { ...a.shot, ...yours }; delete s.rx[i].checked;
          if (!yours && s.rx.length === 1 && a.shot.club !== 'Unknown') { const p = s.name.split(' · '); if (p.length >= 2) { p[0] = a.shot.club; s.name = p.join(' · '); } s.club = listClubOf(a.shot.club); }
          rescore(s); touched.set(s.id, s);
        }
      }
    } else if (x.kind === 'swing' || (x.kind === 'question' && refs.qid)) {
      if (x.kind === 'swing') for (const s of sessions) if (refs.sessions?.includes(s.id)) { s.coach = { at: Date.parse(x.at) || Date.now(), c: x.r };
        if (!s.sim && inbox.applyPractice(s, x.r)) rescore(s); touched.set(s.id, s); swings++; }
      const q = refs.qid && coachQA.find(q => q.id === refs.qid); if (q && x.r.answer) { q.a = x.r.answer; q.done = Date.now(); answers++; }
    }
  }
  if (d.brief && d.brief.at !== brief?.at) { brief = d.brief; newBrief = true; await saveKV('brief', brief); for (const o of outbox) if (o.kind === 'brief' && o.sent) o.done ||= Date.now(); }
  for (const s of touched.values()) await store.put('sessions', s);
  if (shots || Object.keys(d.items).length) { await saveKV('range', rangeSessions); await saveKV('rxPending', rxPending); await saveKV('coachQA', coachQA); await saveOutbox(); await saveKV('claudeApplied', applied = Object.fromEntries(Object.entries(applied).slice(-900))); }
  return { shots, fixed, swings, answers, newBrief };
}
const resultMsg = r => !r ? '' : [r.shots && (r.fixed ? `Claude checked ${r.shots} shot${r.shots > 1 ? 's' : ''} and corrected ${r.fixed}` : `Claude checked ${r.shots} shot${r.shots > 1 ? 's' : ''}`), r.swings && 'New coach\'s read of your swing', r.answers && 'Your coach answered', r.newBrief && 'New plan from your coach'].filter(Boolean).join('. ');
// An answer that is due is looked for every minute while the app is open; otherwise the repo is read every half hour.
async function autoSync() {
  if (!syncCfg?.token || busy || document.hidden) return;
  sendOutbox();
  const waits = outbox.some(o => o.sent && !o.done);
  if (Date.now() - (syncCfg.tried || 0) < (waits ? 55000 : 1800000)) return;
  const m = await syncNow(), t = resultMsg(m.coach); if (t) { toast(t); refreshCoach(); }
}
// Redraw the open screen after news from Claude, but never under someone's fingers.
function refreshCoach(sentOnly) {
  const h = location.hash.slice(1) || 'analyze', el = document.activeElement;
  if (busy || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) || view.querySelector('video')?.paused === false) return;
  const y = scrollY, back = () => scrollTo(0, y);
  if (h.startsWith('session-')) { const s = sessions.find(x => x.id === h.slice(8)); if (!s || !$('#coachCard') || (sentOnly && s.coach?.c)) return; if (s.coach?.c) renderSession(s.id).then(back); else { $('#coachCard').outerHTML = coachCard(s); wireCoach(s); } }
  else if (h === 'plan') { renderPlan(); back(); } else if (h === 'practice') { renderPractice(true); back(); } else if (h.startsWith('day-') && !document.querySelector('#view .shoted')) { renderDay(h.slice(4)); back(); } else if (h === 'analyze') drawRx();
}
const itemsFor = s => outbox.filter(o => o.refs?.sessions?.includes(s.id) && (o.kind === 'swing' || o.kind === 'question') && !o.done);
const waitText = o => o.sent ? 'Claude has it. The answer comes back here by itself, usually within a few minutes, at most about an hour (at night, the next morning).' : syncCfg?.sendError ? syncCfg.sendError : 'Sending to Claude… Keep the app open, it takes about a minute.';
const askBox = (label, ph) => `<div class="ask"><label class="f">${label}<textarea id="askT" rows="2" maxlength="600" placeholder="${ph}"></textarea></label><button class="btn small" id="askGo">Send question</button></div>`;
const qaHTML = list => list.map(q => `<div class="qa"><p><b>${esc(q.q)}</b></p>${q.a ? `<p>${esc(q.a)}</p>` : '<p class="muted small">Waiting for Claude</p>'}</div>`).join('');
function wireAsk(s) {
  $('#askGo')?.addEventListener('click', async () => {
    const q = $('#askT').value.trim(); if (!q) return;
    const rec = { id: uid(), q, at: Date.now(), ...(s ? { sid: s.id } : {}) }; coachQA.push(rec); coachQA = coachQA.slice(-60); await saveKV('coachQA', coachQA);
    if (s) await queueItem('question', { question: q, refs: { sessions: [s.id, twinOf(s)?.id].filter(Boolean), qid: rec.id } });
    else await queueItem('question', { refs: { qid: rec.id }, body: { question: q, text: 'A question about the whole game: read context.json first.' } });
    toast('Question sent to your coach'); $('#askT').value = ''; document.activeElement?.blur(); sendOutbox(); refreshCoach();
  });
}
function coachCard(s) {
  const c = s.coach?.c, wait = itemsFor(s);
  if (!c && !claudeOn()) return '';
  if (!c) return `<section class="card coach" id="coachCard"><p class="eyebrow">Claude coach</p>${wait.length ? `<p>${esc(waitText(wait[0]))}</p>` : `<button class="btn" id="coachGo">Send to Claude coach</button>`}</section>`;
  const t = c.top_fix || {}, f = FAULTS[t.fault], anims = f && anim.hasFaultAnim(t.fault) ? `<div class="anim" data-anim="fault:${esc(t.fault)}"></div>` : '';
  const no = (c.fault_checks || []).filter(x => x.verdict === 'disagree' && FAULTS[x.id]);
  return `<section class="card dothis" id="coachCard"><p class="eyebrow">Claude coach</p><h2>${esc(t.title)}</h2><p class="sub">${esc(c.headline)}</p>
    <p>${esc(c.what_happened)}</p>${anims}
    <div class="do"><b>Why this first</b><p>${esc(t.why)}</p></div><div class="do"><b>Feel</b><p>${esc(t.feel)}</p></div>
    <div class="do"><b>Drill</b><p>${esc(t.drill)}</p><p><b>${esc(t.reps)}</b></p></div><div class="do"><b>You've fixed it when</b><p>${esc(t.check)}</p></div>
    ${c.good?.length ? `<div class="do"><b>What's working</b><ul>${c.good.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${c.also?.length || no.length || c.caveats || c.tracking?.ok === false ? `<details class="more"><summary>More from your coach</summary>${c.also?.length ? `<ul>${c.also.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${no.length ? `<p class="small"><b>Flagged by the app, not seen by Claude:</b></p><ul class="small">${no.map(x => `<li><span>${esc(PLAIN[x.id] || FAULTS[x.id].name)}</span>: <span>${esc(x.why)}</span></li>`).join('')}</ul>` : ''}
      ${c.tracking?.ok === false ? `<p class="small"><b>The body tracking slipped on this swing:</b> <span>${esc(c.tracking.note)}</span></p>` : ''}${c.caveats ? `<p class="small">${esc(c.caveats)}</p>` : ''}</details>` : ''}
    <p class="small why"><span>Claude looked at the frames from ${twinOf(s) ? 'both angles' : 'this angle'}</span> · <span>${esc(fmtDate(s.coach.at))}</span></p></section>`;
}
// Questions about this swing, folded.
function askSwing(s) {
  const mine = coachQA.filter(q => q.sid === s.id || q.sid === twinOf(s)?.id);
  if (!s.coach?.c || (!mine.length && !claudeOn())) return '';
  return `<details class="card fold"><summary><div><h3>Ask about this swing</h3></div></summary>${qaHTML(mine)}${claudeOn() ? askBox('Your question', 'Why do I lose it right?') : ''}</details>`;
}
function wireCoach(s) {
  $('#coachGo')?.addEventListener('click', async e => { e.currentTarget.disabled = true; await queueSwings([s.id]); $('#coachCard').outerHTML = coachCard(s); sendOutbox(); });
  wireAsk(s);
}
// My game: the coach's brief over everything (swings, practice, on-course stats).
function briefCard() {
  if (!claudeOn() && !brief) return '';
  const asked = outbox.find(o => o.kind === 'brief' && !o.done), again = claudeOn() ? (asked ? `<p class="muted small">${esc(waitText(asked))}</p>` : `<button class="btn small" id="briefGo">${brief ? 'Ask for a new plan' : 'Ask Claude for my plan'}</button>`) : '';
  if (!brief) return `<section class="card coach"><p class="eyebrow">Your coach</p><h2>One plan from everything</h2><p>Claude reads your swings, practice shots and on-course stats together, and writes what to work on and three practice sessions.</p>${again}</section>`;
  return `<section class="card dothis"><p class="eyebrow"><span>Your coach</span> · <span>${esc(fmtDate(Date.parse(brief.at)))}</span></p><h2>${esc(brief.headline)}</h2>
    <div class="do"><b>Focus</b><p>${esc(brief.focus.title)}</p></div>
    <details class="more"><summary>Detailed analysis</summary><p>${esc(brief.read)}</p><p>${esc(brief.focus.why)}</p>
    ${brief.improving?.length ? `<div class="do"><b>Getting better</b><ul>${brief.improving.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${brief.watch?.length ? `<div class="do"><b>Keep an eye on</b><ul>${brief.watch.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    ${brief.next_upload ? `<div class="do"><b>Film next</b><p>${esc(brief.next_upload)}</p></div>` : ''}</details>${again}</section>`;
}
const askCoachCard = () => claudeOn() ? `<section class="card"><h3>Ask your coach</h3>${qaHTML(coachQA.filter(q => !q.sid).slice(-5))}${askBox('Anything about your game', 'What should I warm up with before a round?')}</section>` : '';
const claudePlan = () => brief && Date.now() - Date.parse(brief.at) < 30 * 86400000 ? inbox.briefPlan(brief) : null;
// What went to Claude, for Data & settings.
function claudeStatus() {
  const n = outbox.filter(o => !o.sent).length, w = outbox.filter(o => o.sent && !o.done).length, d = outbox.filter(o => o.done).length;
  return `<p class="muted small"><span>${n} to send</span> · <span>${w} with Claude</span> · <span>${d} done</span></p>${syncCfg?.sendError ? `<p class="qfb bad">${esc(syncCfg.sendError)}</p>` : ''}`;
}

// One analysis, then its shots and swings go to Claude in the background.
async function run(files, opts = {}) {
  if (!busy && sending) { const s = sending; $('#job') && toast('Finishing the last upload…'); await Promise.race([s, new Promise(r => setTimeout(r, 20000))]); }
  const had = new Set(sessions.map(s => s.id)), res = await analyseFiles(files, opts);
  if (res !== 'busy' && claudeOn()) { await queueSwings(sessions.filter(s => !had.has(s.id)).map(s => s.id)); if (!opts.stay) sendOutbox(); }
  return res;
}
async function analyseFiles(files, opts = {}) {
  if (!opts.keepLog) runLog = [];
  const club = opts.club || settings.club;
  if (busy) { paintJob(); $('#job')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); toast('An analysis is still running. Cancel it to start a new one.'); return 'busy'; }
  const me = busy = new AbortController();
  const live = () => busy === me; // false once cancelled
  Object.assign(job, { title: opts.title || (files.length > 1 ? `Video 1 of ${files.length}` : 'Analysing your swing'), text: 'Opening the video…', p: 0, wait: true, last: Date.now(), showDiag: false, link: '' });
  paintJob(); $('#job')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const setT = t => { if (!live()) return; job.title = t; paintJob(); };
  const doneUI = (diag = true) => { clearInterval(job.watch); job.showDiag = diag; setTimeout(paintJob, 0); const c = $('#cancel'); if (c) c.hidden = true; const d = $('#diagCopy'); if (d) d.hidden = !diag; };
  const status = (t, p) => {
    if (!live()) return;
    job.text = t; job.last = Date.now();
    if (p !== undefined) { job.p = p; job.wait = false; } else job.wait = true;
    paintJob();
  };
  clearInterval(job.watch);
  job.watch = setInterval(() => { // if nothing has moved for a minute, say so
    if (!live()) return clearInterval(job.watch);
    if (Date.now() - job.last > 60000 && !/still working/.test(job.text)) { job.text += ' (still working: if nothing changes, press Cancel and try a shorter clip)'; job.showDiag = true; paintJob(); }
  }, 5000);
  const { openVideo, closeVideo, trackVideo, trackOutlines, grabFrame, seek } = await import('./pose.js');
  const id = uid();
  let readShots = 0, savedShots = 0;
  const simSess = {}, simMissed = [], clubNotes = [];
  const session = { id, shotRules: SHOT_RULES, date: Date.now(), name: `${club} · ${new Date().toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric' })}`, club,
    handed: settings.handed, clips: [], swings: [], view: null, rejected: [] };
  // The numbers read off the RangeX screen (a video or a photo) -> Practice, or the review card when they don't add up.
  async function keepShot(rx, file, when, lg, images = null) {
    const vals = Object.fromEntries(Object.entries(rx.values).map(([k, x]) => [k, x.v]));
    // the club: read off the screen ("Wedge 56 (S)") when two or more frames agree; else the club picked for the video
    // (a wedge's loft then comes from the review card, remembered)
    // or when the club text was legible on only one frame and nothing else read contradicts it (a phone often
    // reads it once); the report's "Wrong club?" fixes a bad read
    const fromScreen = rx.clubSure || rx.clubLikely ? imp.normClub(rx.club) : '';
    if (/^\d{2}°$/.test(fromScreen)) settings.rxWedge = fromScreen; else if (/H$/.test(fromScreen)) settings.rxHybrid = fromScreen;
    const shotClub = fromScreen || imp.normClub(rxClubGuess(club));
    const listClub = fromScreen ? listClubOf(fromScreen) : club;
    lg.club = shotClub || '(none)'; lg.clubFrom = fromScreen ? (rx.clubSure ? 'screen' : 'screen, one clear read') : 'picked';
    if (fromScreen && !clubNotes.includes(fromScreen)) clubNotes.push(fromScreen);
    // Same screen every time: metres and mph, RangeX's layout. Save straight away when the numbers add up; otherwise ask.
    let shotRec = null, refs = null;
    const metres = rx.metres ?? settings.rxMetres !== false;
    lg.day = imp.dayKey(when);
    const pic = rx.pic ? await keepPic(rx.pic) : undefined;
    // Numbers that weren't clear, or can't be right, are left out rather than asked about (Claude fills them in from the
    // picture; the practice day lists what is missing). Only a shot without a club or a distance has to wait.
    const unsure = Object.keys(vals).filter(k => !rx.values[k].sure), all = screen.toShot(vals, { club: imp.normClub(shotClub), metres });
    const out = new Set([...(rx.exact ? unsure : []), ...Object.keys(wayOff(all))]), clear = Object.fromEntries(Object.entries(vals).filter(([k]) => !out.has(k)));
    const gone = screen.FIELDS.map(f => f.key).filter(k => k !== 'sideSpin' && !Number.isFinite(clear[k]));
    if (shotClub && (Number.isFinite(clear.carry) || Number.isFinite(clear.total)) && (rx.exact || (!screen.checks(vals).size && !out.size))) {
      shotRec = screen.toShot(clear, { club: imp.normClub(shotClub), metres, date: imp.dayKey(when) });
      if (pic) shotRec.pic = pic;
      if (gone.length && rx.exact) { shotRec.missing = gone; lg.missing = gone; }
      const m = imp.mergeRange(rangeSessions, [shotRec], { name: 'RangeX', uid });
      rangeSessions = m.sessions; await saveKV('range', rangeSessions); savedShots += m.added; lg.shot = m.added ? 'saved to Practice' : 'already in Practice';
      refs = { shotId: imp.shotId(shotRec) };
    } else {
      refs = { pendingId: uid() };
      rxPending.push({ id: refs.pendingId, asked: !!images, name: file.name, date: when, club: shotClub, metres, vals, sure: Object.fromEntries(Object.entries(rx.values).map(([k, x]) => [k, !!x.sure])), pic });
      await saveKV('rxPending', rxPending); readShots++; lg.shot = 'waiting on the review card';
    }
    if (images) await queueShot(lg, { images, name: file.name || 'photo', reading: { club: fromScreen || '', clubText: rx.clubTexts, unit: metres ? 'm' : 'yd', values: vals },
      refs: { ...refs, pic, club: shotClub, date: imp.dayKey(when), rxId: imp.shotId(shotRec || screen.toShot(vals, { club: shotClub, metres })) } });
    return { shotRec, shotClub, listClub, vals };
  }
  try {
    store.persist();
    for (let ci = 0; ci < files.length; ci++) {
      const pic = files[ci].photo || gdrive.isPhoto(files[ci]);
      setT((opts.title ? opts.title + ' · ' : '') + (files.length > 1 ? `${pic ? 'Picture' : 'Video'} ${ci + 1} of ${files.length}` : pic ? 'Reading the shot numbers' : 'Analysing your swing'));
      let file = files[ci];
      if (file.load) { // a Google Drive video: download it first
        status('Downloading from Google Drive…', 0);
        file = await file.load(p => status('Downloading from Google Drive…', p), me.signal);
        if (!live()) return 'cancelled';
      }
      if (gdrive.isPhoto(file) || files[ci].photo) { // a photo or screenshot: taken to be the RangeX shot numbers
        const lg = { video: file.name || `picture ${ci + 1}`, photo: true, mb: file.size ? +(file.size / 1e6).toFixed(1) : null, picked: club };
        runLog.push(lg);
        status('Reading the shot numbers…');
        let rx = null, canvas = null;
        try { canvas = await screen.pictureCanvas(file); } catch (e) { lg.error = String(e && e.message || e); }
        const images = canvas && claudeOn() ? [{ label: 'the shot screen', b64: jpegOf(canvas, 1920, 0.88) }] : null; // Claude checks the numbers later
        const copy = canvas ? images ? images[0].b64 : jpegOf(canvas, 1600, 0.82) : ''; // readImage frees the canvas
        if (canvas && !rx) {
          try { rx = await screen.readImage(file, { hint: settings.rxPhoto, shape: settings.rxGrid, canvas }); }
          catch (e) { if (e && e.name === 'AbortError') throw e; lg.error = String(e && e.message || e); }
        }
        if (!live()) return 'cancelled';
        if (rx) { lg.screen = rx.colours; lg.read = rx.tries; }
        if (rx?.none) { lg.kind = rx.colours?.yes ? 'screen' : 'not RangeX'; lg.rx = rx.colours?.yes ? 'shot panel not readable' : undefined;
          const when0 = files[ci].date || file.lastModified || Date.now();
          if (rx.colours?.yes && images) { const when = when0; await queueShot(lg, { images, name: file.name || 'photo', reading: null, refs: { fresh: true, pic: await keepPic({ src: 'data:image/jpeg;base64,' + copy }), club: imp.normClub(rxClubGuess(club)), date: imp.dayKey(when) } }); }
          else if (!rx.colours?.yes) { missed = [...missed.filter(m => m.name !== file.name), { id: uid(), name: file.name || 'photo', at: when0, club: imp.normClub(rxClubGuess(club)), b64: copy }].slice(-40); await saveKV('missedPics', missed); }
          continue; }
        if (!rx) continue;
        if (missed.some(m => m.name === file.name)) { missed = missed.filter(m => m.name !== file.name); await saveKV('missedPics', missed); }
        if (rx.panel) { settings.rxPhoto = rx.panel; saveKV('settings', settings); } // photos are framed apart from videos
        lg.rx = { clubPic: rx.clubPic, frames: 1, numbers: Object.values(rx.values).filter(x => Number.isFinite(x.v)).length, clubRead: rx.clubTexts, club: rx.club, sure: rx.clubSure, likely: rx.clubLikely };
        const { shotRec } = await keepShot(rx, file, files[ci].date || file.lastModified || Date.now(), lg, images);
        if (shotRec) lg.shotNums = { club: shotRec.club, carry: shotRec.carry, clubSpeed: shotRec.clubSpeed };
        if (!files.slice(ci + 1).some(f => f.photo || gdrive.isPhoto(f))) await screen.stopEngine(); // free the text reader before any body tracking
        continue;
      }
      status('Opening the video…');
      const v = await openVideo(file);
      if (!live()) { closeVideo(v); return 'cancelled'; }
      const lg = { video: file.name || `video ${ci + 1}`, mb: file.size ? +(file.size / 1e6).toFixed(1) : null, s: +(v.duration || 0).toFixed(1), px: `${v.videoWidth}x${v.videoHeight}`, picked: club };
      runLog.push(lg);
      const scr = await looksLikeScreen(v, seek); lg.screen = [...scr.at]; lg.frame = scr.pic;
      if (scr.yes) { // a video of the RangeX screen: read the shot numbers instead of tracking a body
        status('Reading the shot numbers…', 0);
        let rx = await screen.readVideo(v, seek, { hint: settings.rxPanel, shape: settings.rxGrid, onProgress: p => status('Reading the shot numbers…', p), signal: me.signal }).catch(e => { if (e && e.name === 'AbortError') throw e; console.error(e); return null; });
        if (!live()) { closeVideo(v); return 'cancelled'; }
        await screen.stopEngine(); // free the text reader's memory before body tracking (iPhone)
        lg.read = rx?.tries; if (rx?.none) { lg.readSize = rx.size; rx = null; }
        lg.rx = rx ? { clubPic: rx.clubPic, frames: rx.frames, numbers: Object.values(rx.values).filter(x => Number.isFinite(x.v)).length, clubRead: rx.clubTexts, club: rx.club, sure: rx.clubSure, likely: rx.clubLikely, speed: rx.speed } : 'shot panel not readable';
        if (rx?.panel) { settings.rxPanel = rx.panel; if (rx.gridShape) settings.rxGrid = rx.gridShape; saveKV('settings', settings); } // next video: look there first, with the grid's shape
        const sure = scr.at.every(a => a[1] > 0.12 && a[2] > 0.01 && a[3] > 0.04);
        let images = null;
        if (claudeOn() && (rx || sure)) { // two clear stills of the screen for Claude to check the numbers against
          const ok = (rx?.tries || lg.read || []).filter(x => x.ok).map(x => x.t), d = v.duration || 0;
          const ts = [ok[0] ?? d * 0.5, ok.length > 1 ? ok[ok.length - 1] : d * 0.8]; images = [];
          for (const t of ts) { await seek(v, t); images.push({ label: `the shot screen at ${t.toFixed(1)} s`, b64: jpegOf(v, 1920, 0.85) }); }
          if (!live()) { closeVideo(v); return 'cancelled'; }
        }
        // clearly the RangeX screen but unreadable: tracking a body over the whole video would only find the small
        // golfer in the replay and judge a wrong swing, so stop here and say so
        if (!rx && sure) {
          lg.kind = 'screen'; closeVideo(v);
          if (images) await queueShot(lg, { images, name: file.name || 'video', reading: null, refs: { fresh: true, pic: await keepPic({ src: 'data:image/jpeg;base64,' + images[0].b64 }), club: imp.normClub(rxClubGuess(club)), date: imp.dayKey(files[ci].date || file.lastModified || Date.now()) } });
          continue;
        }
        if (rx) {
          const when = files[ci].date || file.lastModified || Date.now();
          const { shotRec, shotClub, listClub, vals } = await keepShot(rx, file, when, lg, images);
          // the swing itself, from RangeX's two replays on the screen (filmed at x1:4, so time runs 4x slower)
          let videoKey = null;
          for (const pane of ['back', 'front']) {
            if (!rx.track.length) break;
            const view = screen.PANES[pane].view;
            const crop = screen.paneCrop(rx.track, pane, v.videoWidth, v.videoHeight);
            const what = pane === 'back' ? 'down-the-line' : 'face-on';
            status(`Tracking the ${what} replay…`, 0);
            const tr = await (window.__fakeTrack || trackVideo)(v, { quality: settings.quality, maxFps: 15, crop, onProgress: (t, p) => status(`Tracking the ${what} replay: ` + String(t).replace(/^Tracking your body: /, ''), p), signal: me.signal });
            if (!live()) { closeVideo(v); return 'cancelled'; }
            let res = analyze(tr.frames, tr.fps * rx.speed, { view });
            // every RangeX replay holds one real swing (the owner films only those): when the usual checks reject it
            // (a guide line drawn on the replay, a short clip, a misread replay speed), take the clearest movement
            if (!res.swings.length) { res = analyze(tr.frames, tr.fps * rx.speed, { view, relaxed: true }); if (res.swings.length) (lg.relaxed ||= []).push(view); }
            // the replay is cut around one shot: if it also shows a rehearsal, or plays twice, keep the fastest swing
            if (res.swings.length > 1) res.swings = [res.swings.reduce((b, w) => (w.quality?.speed || 0) > (b.quality?.speed || 0) ? w : b)];
            (lg.swings ||= {})[view] = res.swings.length;
            if (!res.swings.length) { simMissed.push(what); continue; }
            const S = simSess[ci + '|' + view] ||= { id: uid(), date: when, name: `${shotClub || club} · ${new Date(when).toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric' })} · RangeX`, club: listClub, handed: settings.handed, clips: [], swings: [], view, rejected: [], sim: true, rx: [] };
            const ck = S.clips.length, key = `${S.id}:${ck}`;
            (lg.reports ||= []).push(S.id);
            const sent = images && outbox[outbox.length - 1]; if (sent?.kind === 'shot') { sent.refs.sessions = [...(sent.refs.sessions || []), S.id]; }
            liveClips.set(key, file);
            if (settings.saveVideo && !videoKey) { await store.put('videos', file, key).catch(() => toast('Not enough space to keep the video.')); videoKey = key; }
            S.clips.push({ key, videoKey: videoKey || key, name: file.name, fps: tr.fps, timeScale: rx.speed, w: tr.width, h: tr.height, duration: tr.duration, view, pane, crop: crop.keys });
            S.rx.push(shotRec || screen.toShot(vals, { club: imp.normClub(shotClub || club), metres: settings.rxMetres !== false }));
            for (const sw of res.swings) {
              sw.clip = ck; sw.practice = false; sw.shot = { hit: true, by: 'sim' }; sw.rx = S.rx.length - 1;
              const shots = {};
              status('Saving key positions…');
              for (const k of ['address', 'top', 'impact', 'finish']) shots[k] = await grabFrame(v, (sw[k] + 0.5) / tr.fps, tr.frames[sw[k]], { width: 300, crop });
              shots.path = await grabFrame(v, (sw.address + 0.5) / tr.fps, null, { width: 360, path: sw.handPath, crop });
              S.swings.push({ ...sw, shots });
            }
            await store.put('poses', { fps: tr.fps, frames: store.packFrames(tr.frames) }, key);
          }
          closeVideo(v);
          continue;
        }
      }
      const tr = await (window.__fakeTrack || trackVideo)(v, { quality: settings.quality, onProgress: status, signal: me.signal });
      if (!live()) { closeVideo(v); return 'cancelled'; }
      const nDet = tr.frames.filter(Boolean).length;
      lg.kind = 'swing video'; lg.reports = [id]; lg.body = +(nDet / (tr.frames.length || 1)).toFixed(2);
      session.detected = Math.max(session.detected || 0, nDet / (tr.frames.length || 1));
      status('Finding swings and measuring…', 1);
      const res = analyze(tr.frames, tr.fps, { view: settings.view });
      session.view ||= res.view; lg.swings = res.swings.length; if (!res.swings.length) lg.why = [...new Set((res.rejected || []).map(r => r.reason))].slice(0, 3);
      session.rejected.push(...(res.rejected || []).map(r => ({ ...r, clip: ci })));
      const key = `${id}:${ci}`;
      liveClips.set(key, file);
      session.clips.push({ key, name: file.name, fps: tr.fps, w: tr.width, h: tr.height, duration: tr.duration, view: res.view });
      if (res.swings.length) { // real shot or practice swing: impact sound and the ball leaving
        status('Cutting out the practice swings…');
        let { hits, balls } = await shot.judgeVideo(v, file, tr.frames, tr.fps, res.swings, seek);
        if (!live()) { closeVideo(v); return 'cancelled'; }
        if (res.swings.every(shot.isPractice)) { // only rehearsals: the shot itself must come later, so look again with a more forgiving eye
          const last = Math.max(...res.swings.map(w => w.finish)), more = analyze(tr.frames, tr.fps, { view: res.view, relaxed: true, from: last + 1 }).swings;
          if (more.length) {
            const both = [...res.swings, ...more], j = await shot.judgeVideo(v, file, tr.frames, tr.fps, both, seek);
            if (!live()) { closeVideo(v); return 'cancelled'; }
            if (more[0].shot.hit) { res.swings = both; ({ hits, balls } = j); lg.relaxed = true; }
          }
        }
        lg.practice = res.swings.filter(shot.isPractice).length; lg.swings = res.swings.length - lg.practice;
        // exact contact: the frame the ball leaves, else the click of the strike; the hands' lowest point is only close
        for (let i = 0; i < res.swings.length; i++) {
          const sw = res.swings[i]; if (shot.isPractice(sw)) continue;
          const off = balls[i].off ?? null;
          if (!retime(tr.frames, sw, tr.fps, res.view, off, 'ball')) retime(tr.frames, sw, tr.fps, res.view, shot.clickFrame(sw, tr.fps, hits), 'sound');
        }
      }
      for (const sw of res.swings) {
        sw.clip = ci;
        const shots = {};
        if (session.swings.length < 24) {
          status('Saving key positions…');
        for (const k of ['address', 'top', 'impact', 'finish']) shots[k] = await grabFrame(v, (sw[k] + 0.5) / tr.fps, tr.frames[sw[k]], { width: 300 });
          shots.path = await grabFrame(v, (sw.address + 0.5) / tr.fps, null, { width: 360, path: sw.handPath });
        }
        session.swings.push({ ...sw, shots });
      }
      const rec = { fps: tr.fps, frames: store.packFrames(tr.frames) };
      if (res.swings.length) { // the golfer's outline for the cut-out replay, only inside swings; optional
        let ol = tr.masks || null;
        if (!ol && !window.__fakeTrack) {
          status('Outlining your swing for the replay…');
          ol = await trackOutlines(v, tr.fps, res.swings.filter(w => !shot.isPractice(w)).map(w => [w.start, w.end]), { quality: settings.quality, onProgress: status, signal: me.signal }).catch(e => { if (e && e.name === 'AbortError') throw e; return null; });
          if (!live()) { closeVideo(v); return 'cancelled'; }
        }
        const keep = ol && ol.rle.map((m, i) => m && res.swings.some(w => i >= w.start && i <= w.end) ? m : null);
        if (keep && keep.some(Boolean)) rec.masks = { w: ol.w, h: ol.h, rle: keep };
      }
      await store.put('poses', rec, key);
      if (settings.saveVideo) await store.put('videos', file, key).catch(() => toast('Not enough space to keep the video.'));
      closeVideo(v);
    }
    saveKV('lastRun', { at: Date.now(), version: VERSION, videos: runLog });
    // sessions from the simulator's replays: one per video and camera angle
    let simLast = null;
    for (const S of Object.values(simSess)) { rescore(S); await store.put('sessions', S); sessions.unshift(S); simLast = S.id; }
    if (simLast || savedShots) sessions.sort((a, b) => b.date - a.date);
    const photoShots = runLog.some(x => x.photo && x.shot), asked = runLog.filter(x => x.asked && !x.shot).length;
    if (!session.swings.length && !simLast && !readShots && !savedShots && !photoShots && asked) {
      setT('Sent to Claude to read'); status('This phone couldn\'t read the numbers, so Claude will read them from the picture. They appear in Practice by themselves.', 1); doneUI(false); busy = null; return 'read';
    }
    if (!session.swings.length && (simLast || readShots || savedShots || photoShots)) {
      const nSim = new Set(Object.keys(simSess).map(k => k.split('|')[0])).size;
      const parts = [nSim > 1 && `${nSim} RangeX videos analysed, each with its own report (see Progress).`, clubNotes.length && `Club read from the screen: ${clubNotes.join(', ')}.`, savedShots && (savedShots === 1 ? 'Shot numbers saved to Practice.' : `${savedShots} shots saved to Practice.`), readShots && 'Some shot numbers need checking below.', simMissed.length && !simLast && 'No full swing was found in the replay: film it from address to finish.'].filter(Boolean);
      setT(simLast ? 'Swing analysed' : readShots ? 'Shot numbers read' : savedShots ? 'Shot numbers saved' : 'Already in Practice');
      status(parts.join(' ') || 'Done.', 1); doneUI(false); busy = null;
      if (opts.stay) return simLast ? 'done:' + simLast : 'read';
      drawRx();
      if (simLast && (!location.hash || location.hash === '#analyze') && !readShots && files.length === 1) location.hash = 'session-' + simLast;
      else if (files.length > 1) $('#job')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else if (readShots) $('#rxCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return simLast ? 'done:' + simLast : 'read';
    }
    if (!session.swings.length && runLog.length && runLog.every(x => x.photo)) {
      const bad = runLog.filter(x => x.error)[0];
      status(bad ? `Couldn't read ${runLog.length > 1 ? 'these pictures' : 'this picture'}: ${bad.error}.` : runLog.some(x => x.kind === 'screen') ? 'The RangeX screen was found, but the shot numbers couldn\'t be read. Take the photo straight on, with the whole blue panel in it and no glare.' : 'No RangeX shot screen in ' + (runLog.length > 1 ? 'these pictures' : 'this picture') + ': pictures are read as photos of the RangeX shot numbers (the blue panel with orange labels).', 0);
      setT('No shot numbers found'); doneUI(); busy = null; drawMissed(); return 'empty';
    }
    const unread = runLog.filter(x => x.rx === 'shot panel not readable').length;
    if (!session.swings.length && unread) {
      status(`The RangeX screen was found in ${unread} video${unread > 1 ? 's' : ''}, but this phone couldn't read the shot numbers, so the swing in the replay couldn't be cut out. This is a problem in the app, not your swing: tap "Copy details for Claude" and paste it to Claude.`, 0);
      setT('Couldn\'t read the RangeX screen'); doneUI(); busy = null; return 'empty';
    }
    if (!session.swings.length) {
      const why = [...new Set(session.rejected.map(r => r.reason))].slice(0, 3);
      if (session.detected !== undefined && session.detected < 0.1) { status('No person was detected in this video. Make sure your whole body is visible, well lit, and not too small in the frame.', 0); setT('No golfer found'); doneUI(); busy = null; return 'empty'; }
      status('No full swings were found.' + (why.length ? ' Movements that looked like swings were skipped because: ' + why.join('; ') + '.' : '') + ' Check that your whole body is in frame and the camera is still. iPhone slow-motion clips should be exported at full frame rate (share the original, not a 30 fps copy).', 0);
      setT('No swings found'); doneUI();
      if (!$('#jobT')) toast('No swings found in that video.');
      busy = null;
      return 'empty';
    }
    // Session-level summary over all clips' swings
    rescore(session);
    await store.put('sessions', session);
    sessions.unshift(session);
    const nPr = session.practiceCount || 0, nSw = session.swings.length - nPr;
    setT(nSw ? `Done: ${nSw} swing${nSw === 1 ? '' : 's'} analysed` : 'Only practice swings found'); status(nPr && nSw ? `${nPr} practice swing${nPr === 1 ? '' : 's'} cut out. Your report is ready.` : nSw ? 'Your report is ready.' : 'No ball was hit in this video. Keep filming until the ball is gone, or open the report if this is wrong.', 1); job.link = '#session-' + id;
    busy = null; doneUI(false);
    if (opts.stay) return 'done:' + id;
    if (readShots) { toast('Shot numbers are waiting for you to check on the Analyze tab.'); drawRx(); }
    if (!location.hash || location.hash === '#analyze') location.hash = 'session-' + id;
    else toast('Analysis finished: open it from Progress.');
    return 'done:' + id;
  } catch (e) {
    if (runLog.length) { runLog.at(-1).error = String(e && e.message || e); saveKV('lastRun', { at: Date.now(), version: VERSION, videos: runLog }); }
    if (!live()) return 'cancelled'; // cancelled: the card already says so
    console.error(e);
    if (e.name === 'AbortError') { status('Cancelled.', 0); setT('Cancelled'); }
    else { setT('Something went wrong'); status(e.message || String(e), 0); if (!$('#jobT')) toast('Analysis failed: ' + (e.message || e)); }
    busy = null;
    doneUI();
    if (e.expired && driveCfg) { driveCfg.token = ''; saveKV('drive', driveCfg); }
    return 'error';
  }
}


// ---------------- Session report ----------------
const fmtMetric = (k, v) => {
  const info = METRIC_INFO[k] || { unit: '' };
  if (!Number.isFinite(v)) return '–';
  if (info.pct) return Math.round(v * 100) + '%';
  const d = Math.abs(v) >= 10 ? 0 : Math.abs(v) >= 1 ? 1 : 2;
  return v.toFixed(d) + (info.unit || '');
};
const rating = (k, v) => {
  const g = METRIC_INFO[k]?.good; if (!g || !Number.isFinite(v)) return '';
  const span = g[1] - g[0];
  return v >= g[0] && v <= g[1] ? 'ok' : (v >= g[0] - span * 0.5 && v <= g[1] + span * 0.5) ? 'warn' : 'bad';
};
const status = (k, v) => ({ ok: '<span class="tag ok">Good</span>', warn: '<span class="tag warn">Close</span>', bad: '<span class="tag bad">Work on</span>' })[rating(k, v)] || '';

// Words people use: torso lengths become an estimated distance (a torso is about 50 cm); yards follow the units setting.
const plainTL = t => String(t || '').replace(/(-?\d*\.?\d+) torso[- ]lengths?/g, (m, n) => `about ${Math.round(Math.abs(+n) * 50)} cm`);
const metres = () => settings.units ? settings.units === 'm' : settings.rxMetres !== false;
const U = () => metres() ? 'm' : 'yd';
const dist = yd => Number.isFinite(yd) ? Math.round(metres() ? yd * 0.9144 : yd) : NaN;
const unitsText = t => metres() ? String(t || '').replace(/(±?)(\d+(?:\.\d+)?)([ -])(yd|yards?)\b/g, (m, pm, n, sep) => `${pm}${Math.round(+n * 0.9144)}${sep}m`) : String(t || '');

// The top of a report: the fault in plain words, one gauge, one feel, one drill and how you'll know it worked.
const ONE_SIDED = new Set(['path_offset', 'spine_loss_top', 'spine_loss_impact', 'pelvis_to_ball', 'trail_knee_straighten', 'hip_sway_top', 'head_sway_top', 'head_to_ball_impact']);
function gaugeHTML(id, S) {
  const k = KEY_METRIC[id], info = METRIC_INFO[k], v = S?.[k]?.mean;
  let gauge = '';
  if (info?.good && Number.isFinite(v)) {
    const [a, b] = info.good, tgt = a <= 0 && b > 0 && ONE_SIDED.has(k) ? `under ${plainValue(k, b)}` : `${plainValue(k, a)} to ${plainValue(k, b)}`, lo = Math.min(a, v), hi = Math.max(b, v), pad = (hi - lo) * 0.12 || 1, L = lo - pad, R = hi + pad, X = x => ((x - L) / (R - L) * 100).toFixed(1);
    gauge = `<div class="gauge" role="img" aria-label="${esc(info.label)}: you ${esc(plainValue(k, v))}, target ${esc(tgt)}">
      <span class="gt" style="left:${X(a)}%;width:${(X(b) - X(a)).toFixed(1)}%"></span><span class="gm" style="left:${X(v)}%"></span></div>
      <div class="glab"><span><b>You:</b> ${esc(plainValue(k, v))}</span><span><b>Target:</b> ${esc(tgt)}</span></div>
      <p class="small gname">${esc(info.label)}${info.unit === ' TL' ? ' (estimate)' : ''}</p>`;
  }
  return gauge;
}
function doThisCard(top, S, simNotes, s) {
  const f = FAULTS[top.id]; if (!f) return '';
  const gauge = gaugeHTML(top.id, S);
  const d = f.drills[0], sn = simNotes.find(n => n.fault === top.id && n.check);
  return `<section class="card dothis"><p class="eyebrow">Fix #1 · ${top.severity > 0.5 ? 'big effect' : 'worth fixing'}</p>
    <h2>${esc(PLAIN[top.id] || f.name)}</h2><p class="sub">${esc(f.name)}</p>
    ${sureLine(top)}${gauge}
    <div class="do"><b>Feel</b><p>${esc(f.feels[0])}</p></div>
    <div class="do"><b>Drill: ${esc(d.name)}</b><p>${esc(d.reps)}</p><details><summary>How to do it</summary><p>${esc(d.how)}</p>${anim.hasDrillAnim(d.name) ? `<div class="anim drill-anim" data-anim="drill:${esc(d.name)}"></div>` : ''}</details></div>
    <div class="do"><b>${sn ? 'Check on RangeX' : 'You\'ve fixed it when'}</b><p>${esc(plainTL(sn ? sn.check : f.verify))}</p></div>
    ${top.why.length ? `<p class="small why"><b>Why this is #1:</b> ${esc(plainTL(top.why.join('. ')))}.</p>` : ''}
    <details class="more"><summary>Why it happens and more drills</summary><p class="small"><b>Measured:</b> ${esc(plainTL(top.evidence))}</p>${fixHTML(top.id)}</details></section>`;
}

function fixHTML(id, extra = '') {
  const f = FAULTS[id]; if (!f) return '';
  return `<div class="fix">${extra}
    ${anim.hasFaultAnim(id) ? `<div class="anim" data-anim="fault:${esc(id)}"></div>` : ''}
    <p>${esc(f.what)}</p>
    <h4>What it does to the ball</h4><p>${esc(f.flight)}</p>
    <h4>Why it happens</h4><ul>${f.causes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <h4>Checkpoints</h4><ul>${f.checkpoints.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <h4>Feels</h4><ul>${f.feels.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <h4>Drills</h4>${f.drills.map(d => `<div class="drill"><b>${esc(d.name)}</b>${anim.hasDrillAnim(d.name) ? `<div class="anim drill-anim" data-anim="drill:${esc(d.name)}"></div>` : ''}${esc(d.how)}<br><em>${esc(d.reps)}</em></div>`).join('')}
    <h4>How to progress</h4><p>${esc(f.progression)}</p>
    <h4>You've fixed it when</h4><p>${esc(plainTL(f.verify))}</p>
    ${f.statNote ? `<h4>In your Arccos stats</h4><p>${esc(f.statNote)}</p>` : ''}
  </div>`;
}

// Averages and diagnosis over the swings that count: tracked with confidence and not practice swings.
function rescore(session) {
  const real = session.swings.filter(w => !shot.isPractice(w));
  const base = real;
  const usable = base.filter(w => !w.lowConfidence);
  const summary = summarize(usable.length ? usable : base);
  const dx = real.length ? diagnose(summary, session.view, base) : { faults: [], strengths: [] };
  Object.assign(session, { summary, faults: dx.faults, strengths: dx.strengths, skipped: dx.skipped || [], unsure: dx.unsure || [], rules: RULES, swingCount: session.swings.length,
    usableCount: usable.length, practiceCount: session.swings.length - real.length });
}

// Sessions measured by older rules are measured again from their stored poses, one at a time in the background, so old and
// new sessions can be compared. A session without stored poses stays as it was.
async function remeasureOld() {
  let n = 0;
  for (const s of [...sessions]) {
    if ((s.rules || 1) >= RULES || busy) continue;
    try {
      const recs = []; for (const c of s.clips || []) recs.push(await store.get('poses', c.key));
      if (!recs.length || recs.some(q => !q?.frames) || !s.swings.every(w => w.t && recs[w.clip || 0])) continue;
      recs.forEach((q, i) => remeasure(store.unpackFrames(q.frames), q.fps * (s.clips[i].timeScale || 1), s.view, s.swings.filter(w => (w.clip || 0) === i)));
      if (!sessions.includes(s)) continue; // deleted meanwhile
      rescore(s); await store.put('sessions', s); n++;
    } catch (e) { console.warn('re-measuring', e); }
    await new Promise(q => setTimeout(q, 30));
  }
  return n;
}
// Reports made before the better practice-swing check are judged again from their stored videos, in the background. What the
// owner set by hand stays.
const SHOT_RULES = 2;
async function recheckShots() {
  let n = 0;
  for (const s of [...sessions]) {
    if (s.sim || (s.shotRules || 1) >= SHOT_RULES) continue;
    if (busy || document.hidden) break;
    let changed = false;
    try {
      const { openVideo, closeVideo, seek } = await import('./pose.js');
      for (let ci = 0; ci < s.clips.length; ci++) {
        const c = s.clips[ci], sws = s.swings.filter(w => (w.clip || 0) === ci && w.t), file = await store.get('videos', c.videoKey || c.key).catch(() => null), rec = file && await store.get('poses', c.key);
        if (!sws.length || !rec?.frames) continue;
        const v = await openVideo(file);
        try {
          const was = sws.map(shot.isPractice);
          await shot.judgeVideo(v, file, store.unpackFrames(rec.frames), rec.fps, sws, seek);
          if (sws.some((w, i) => shot.isPractice(w) !== was[i])) changed = true;
        } finally { closeVideo(v); }
        if (busy) break;
      }
      if (busy || !sessions.includes(s)) continue; // interrupted or deleted: tried again next time
      s.shotRules = SHOT_RULES; if (changed) { rescore(s); n++; }
      await store.put('sessions', s);
    } catch (e) { console.warn('practice-swing check', e); s.shotRules = SHOT_RULES; await store.put('sessions', s).catch(() => {}); }
    await new Promise(q => setTimeout(q, 50));
  }
  if (n) toast(n === 1 ? 'Practice swings cut out of 1 older report' : `Practice swings cut out of ${n} older reports`);
  return n;
}
// How often a fault showed and what agreed, in one line.
function sureLine(f) {
  if (!f.checks) return '';
  const often = f.seen ? `Seen in ${f.seen[0]} of ${f.seen[1]} swings` : 'Seen in this swing';
  return `<p class="small sure"><span class="tag ${f.sure === 'high' ? 'ok' : 'warn'}">${f.sure === 'high' ? 'Clear' : 'Likely'}</span> <span>${esc(often)}</span>${f.checks.map(c => ` · <span>${esc(c)}</span>`).join('')}</p>`;
}

// ---------------- One swing in context ----------------
// The score of one swing (js/score.js), from both camera angles when the simulator filmed the same swing twice. null: a
// practice swing, unclear tracking, or tracking Claude found was off the body.
function swingScore(s, w) {
  if (!w || shot.isPractice(w) || w.lowConfidence) return null;
  const t = twinOf(s), tw = t?.swings.find(q => q.rx === w.rx && !q.lowConfidence);
  const list = [[s, w], [t, tw]].filter(([x, q]) => q && x.coach?.c?.tracking?.ok !== false);
  if (!list.length) return null;
  const out = list.flatMap(([x]) => (x.coach?.c?.fault_checks || []).filter(q => q.verdict === 'disagree').map(q => q.id));
  return scoreSwing(list.map(([x, q]) => ({ metrics: q.metrics, view: x.view })), out);
}
// A session's score: the average of its counted swings, or null.
const sessionScore = s => { const v = s.swings.map(w => swingScore(s, w)?.total).filter(Number.isFinite); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null; };
const badge = n => `<span class="sc sc-${n === null ? 'none' : band(n)}">${n === null ? '–' : n}</span>`;
const ring = n => `<svg class="ring" viewBox="0 0 120 120" role="img" aria-label="${n === null ? 'No score' : `Score ${n} out of 100`}"><circle cx="60" cy="60" r="52" class="rt"/>${n === null ? '' : `<circle cx="60" cy="60" r="52" class="rv sc-${band(n)}" pathLength="100" stroke-dasharray="${n} 100"/>`}<text x="60" y="${n === null ? 74 : 70}" class="rn">${n === null ? '–' : n}</text>${n === null ? '' : '<text x="60" y="90" class="rs">/100</text>'}</svg>`;
// The top of a report: the score, the four positions with their own scores, and one chip per swing.
function scoreCard(s, i) {
  const all = s.swings.map(w => swingScore(s, w)), w = s.swings[i], q = all[i], avg = sessionScore(s), area = id => q?.areas.find(x => x.id === id);
  const pos = [['address', 'Setup', 'setup'], ['top', 'Backswing', 'back'], ['impact', 'Downswing', 'down'], ['finish', 'Finish', 'finish']];
  const nReal = s.swings.filter(x => !shot.isPractice(x)).length, prs = s.swings.map((x, k) => shot.isPractice(x) ? k : -1).filter(k => k >= 0), nextPr = prs.find(k => k > i) ?? prs[0]; // tapping again walks through them
  const why = shot.isPractice(w) ? 'Practice swing: not scored' : s.coach?.c?.tracking?.ok === false ? 'The body tracking slipped, so no score' : 'Tracking not clear enough to score';
  return `<div class="sctop">${ring(q ? q.total : null)}<div><h2>${esc(q ? bandWord(q.total) : 'No score')}</h2>
      <p class="small">${q ? q.weakest ? `<span>Improve first:</span> <b>${esc(q.areas.find(x => x.id === q.weakest).label)}</b>` : '<span>Every part looks textbook</span>' : `<span>${esc(why)}</span>`}</p>
      ${all.filter(Boolean).length > 1 ? `<p class="small muted"><span>Average ${avg}</span> · <span>Best ${Math.max(...all.filter(Boolean).map(x => x.total))}</span></p>` : ''}</div></div>
    ${s.swings.length > 1 && (nReal > 1 || nReal < s.swings.length) ? `<div class="scchips" role="group" aria-label="Choose swing">${s.swings.map((x, k) => shot.isPractice(x) ? '' : `<button type="button" data-sw="${k}" class="${k === i ? 'on' : ''}" aria-pressed="${k === i}"><i>${k + 1}</i>${badge(all[k] ? all[k].total : null)}</button>`).join('')}${nReal < s.swings.length ? `<button type="button" class="pr${shot.isPractice(w) ? ' on' : ''}" data-sw="${nextPr}">${s.swings.length - nReal} practice cut out</button>` : ''}</div>` : ''}
    <div class="scpos">${pos.map(([k, label, id]) => `<figure>${w.shots?.[k] ? `<img alt="${label}" src="${w.shots[k]}">` : ''}${badge(area(id)?.score ?? null)}<figcaption>${label}</figcaption></figure>`).join('')}</div>
    ${Number.isFinite(w.metrics.tempo) ? `<div class="sctempo"><span>Tempo</span><b>${w.metrics.tempo.toFixed(1)}:1</b>${badge(area('tempo')?.score ?? null)}</div>` : ''}
    <p class="small muted scnote"><span>100 = a textbook tour swing</span>${q && q.areas.some(x => x.score === null) ? ` · <span>– = not visible from this angle</span>` : ''}</p>`;
}
const ICON = { feel: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>', drill: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16M17 4v16M3 8v8M21 8v8M7 12h10"/></svg>' };
// One fix, mostly picture: the title, yours next to the fix, the feel and the drill. The words are in the detailed analysis.
function fixCard(s, top, S) {
  const c = s.coach?.c, t = c?.top_fix, id = c ? t?.fault : top?.id, f = FAULTS[id];
  if (s.swings.every(shot.isPractice)) return '<section class="card dothis fixv"><p class="eyebrow">Fix first</p><h2>Only practice swings found</h2><p>Keep filming until the ball is gone. If one of these was a real shot, say so under "Watch your swing".</p></section>';
  if (!c && !top) return '<section class="card dothis fixv"><p class="eyebrow">Fix first</p><h2>No major faults found</h2><p>Film the other angle for a full picture.</p></section>';
  const title = t?.title || PLAIN[id] || f?.name, feel = t?.feel || f?.feels[0], d = f?.drills[0];
  return `<section class="card dothis fixv"><p class="eyebrow">${c ? 'Fix first · Claude coach' : 'Fix first'}</p><h2>${esc(title)}</h2>
    ${f && anim.hasFaultAnim(id) ? `<div class="anim" data-anim="fault:${esc(id)}"></div>` : ''}${c ? '' : gaugeHTML(id, S)}
    <div class="tiles">${feel ? `<div>${ICON.feel}<b>Feel</b><p>${esc(feel)}</p></div>` : ''}${t?.drill || d ? `<div>${ICON.drill}<b>Drill</b><p>${esc(t?.drill ? t.reps || t.drill : d.name)}</p>${t?.drill ? '' : `<p class="small">${esc(d.reps)}</p>`}</div>` : ''}</div></section>`;
}
const twinOf = s => s.sim ? sessions.find(x => x.sim && x !== s && x.view !== s.view && Math.abs(x.date - s.date) < 2000 && x.clips[0]?.name === s.clips[0]?.name) || null : null;
// The ball numbers, the other camera angle and the priorities that belong to a session (faults Claude ruled out left out).
function reportContext(s) {
  const live = inbox.liveFaults(s);
  // simulator sessions: the ball numbers from the same video, read together with the faults from both replays
  const twin = twinOf(s);
  const ball = s.sim && s.rx?.length ? avgShot(s.rx) : null;
  // full swing or chip: the hand height at the top from either angle; the golfer's usual speed with this club from Practice
  const tops = [s, twin].filter(Boolean).map(x => x.summary?.hand_height_top?.mean).filter(Number.isFinite);
  const speeds = ball ? rangeSessions.flatMap(r => r.shots).filter(x => x.club === ball.club && Number.isFinite(x.clubSpeed)).map(x => x.clubSpeed).sort((a, b) => a - b) : [];
  const usualSpeed = speeds.length >= 5 ? speeds[speeds.length >> 1] : undefined;
  const simNotes = ball ? simInsights({ shot: ball, faults: [...live, ...(twin ? inbox.liveFaults(twin) : [])], views: [s.view, twin?.view].filter(Boolean), club: ball.club, handed: s.handed, handTop: tops.length ? Math.max(...tops) : undefined, usualSpeed }) : [];
  const boosts = { ...practiceInsights(rangeSessions, s.handed).boosts };
  for (const n of simNotes) if (n.fault && n.tone === 'work' && live.some(f => f.id === n.fault)) { const b = boosts[n.fault] = { score: (boosts[n.fault]?.score || 0) + 2, why: [...(boosts[n.fault]?.why || [])] }; b.why.push(`RangeX: ${n.title.toLowerCase()}`); }
  const prios = applyPractice(priorities(live, stats, s.handed), boosts);
  return { twin, ball, simNotes, prios, usualSpeed };
}
// The session in words and numbers for the coach.
function coachText(s, { twin, ball, prios, simNotes, usualSpeed }) {
  const lines = [];
  const one = (x, tag) => {
    const S = x.summary || {};
    lines.push(`${tag} (${x.view === 'fo' ? 'face on' : 'down the line'}), ${x.usableCount ?? x.swingCount} swing(s) averaged${x.sim ? ', measured from the simulator\'s replay filmed off its screen' : ''}:`);
    for (const k of Object.keys(METRIC_INFO)) {
      if (!S[k]) continue;
      const info = METRIC_INFO[k];
      lines.push(`- ${info.label}: ${fmtMetric(k, S[k].mean)}${S[k].n > 1 ? ` (varies ±${fmtMetric(k, S[k].std).replace(/^-/, '')})` : ''}${info.good ? `; target ${info.good[0]} to ${info.good[1]}${info.unit || ''}` : ''}`);
    }
    if ((x.faults || []).length) lines.push(`Faults the app flagged: ${x.faults.map(f => `${PLAIN[f.id] || FAULTS[f.id]?.name || f.id} [${f.id}] (severity ${f.severity}${f.seen ? `; in ${f.seen[0]} of ${f.seen[1]} swings` : ''}${f.checks ? `; signs: ${f.checks.join(', ')}` : ''}; ${f.evidence || ''})`).join('; ')}`);
    if ((x.unsure || []).length) lines.push(`The app saw but could not confirm (please judge these from the pictures): ${x.unsure.map(u => `${PLAIN[u.id] || u.id} [${u.id}] (${u.evidence} ${u.reason})`).join('; ')}`);
  };
  lines.push(`Golfer: ${s.handed === 'left' ? 'left' : 'right'}-handed, club ${ball?.club || s.club}. Distances in ${U() === 'm' ? 'metres' : 'yards'}. Torso length (TL) is about 50 cm.`);
  one(s, 'Angle 1'); if (twin) one(twin, 'Angle 2');
  if (prios?.length) lines.push(`The app's #1 fix: ${PLAIN[prios[0].id] || FAULTS[prios[0].id]?.name || prios[0].id}.`);
  if (ball) {
    const d = v => Number.isFinite(v) ? `${dist(v)} ${U()}` : 'not read';
    const side = v => Number.isFinite(v) ? `${Math.abs(v).toFixed(1)}° ${v > 0 ? 'right' : v < 0 ? 'left' : ''}`.trim() : 'not read';
    lines.push(`RangeX measured (this swing): carry ${d(ball.carry)}, total ${d(ball.total)}, club speed ${ball.clubSpeed ?? '?'} mph, ball speed ${ball.ballSpeed ?? '?'} mph, smash ${ball.smash ?? '?'}, launch ${ball.launch ?? '?'}°, spin ${ball.spin ?? '?'} rpm, attack ${ball.attack ?? '?'}°, club path ${side(ball.path)}, face ${side(ball.face)}, face to path ${side(ball.faceToPath)}, launch direction ${side(ball.launchDir)}.`);
    if (usualSpeed) lines.push(`The golfer's usual club speed with this club: ${usualSpeed} mph.`);
    if (simNotes?.length) lines.push(`The app's ball-and-body notes: ${simNotes.map(n => n.title).join('; ')}.`);
  }
  return lines.join('\n');
}

async function renderSession(id) {
  const s = sessions.find(x => x.id === id);
  if (!s) { view.innerHTML = '<div class="card empty"><h2>Session not found</h2><a class="btn" href="#progress">Back</a></div>'; return; }
  const prev = sessions.find(x => x.view === s.view && x.date < s.date);
  const { twin, ball, simNotes, prios } = reportContext(s);
  const top = prios[0];
  const S = s.summary, unsure = (s.unsure || []).filter(u => !prios.some(p => p.id === u.id) && !(s.coach?.c?.fault_checks || []).some(q => q.id === u.id && q.verdict === 'disagree'));
  const by = k => s.swings.filter(w => w.impactBy === k).length;
  const timed = [by('ball') && `Impact was timed from the ball leaving in ${by('ball')} of ${s.swingCount} swings.`, by('sound') && `Impact was timed from the sound of the strike in ${by('sound')} of ${s.swingCount} swings.`].filter(Boolean);
  const pracN = s.practiceCount || 0, lowN = Math.max(0, (s.usableCount ?? s.swingCount) < s.swingCount - pracN ? s.swingCount - pracN - s.usableCount : 0);
  const pracWhy = [...new Set(s.swings.filter(w => shot.isPractice(w)).map(w => w.practice === true ? 'marked by you' : w.shot?.by === 'sound' ? 'no impact sound' : w.shot?.by === 'ball' ? 'the ball stayed put' : w.shot?.by === 'waiting' ? 'the ball was still waiting to be hit' : w.shot?.by === 'order' ? 'made just before the shot' : w.shot?.by === 'claude' ? 'Claude saw the ball stay' : w.shot?.by === 'slower' ? 'slower than the swing next to it' : w.shot?.by === 'stepped' ? 'taken away from where you hit the ball' : 'no impact sound and the ball stayed put'))].join('; ');
  const keyList = Object.keys(METRIC_INFO).filter(k => S[k]);
  const best = s.swings.slice(0, 24).filter(w => w.shots && w.shots.top);
  const first = Math.max(0, s.swings.findIndex(w => swingScore(s, w)));
  const kpis = `<div class="kpis">
    ${S.tempo ? `<div class="kpi"><b>${S.tempo.mean.toFixed(1)}:1</b><span>Tempo (tour ≈ 3:1)</span></div>` : ''}
    ${S.downswing_s ? `<div class="kpi"><b>${S.downswing_s.mean.toFixed(2)} s</b><span>Downswing${S.downswing_s.n > 1 && S.downswing_s.std >= 0.005 ? ` ±${S.downswing_s.std.toFixed(2)}` : ''}</span></div>` : ''}
    ${S.spine_loss_impact ? `<div class="kpi"><b>${Math.max(0, S.spine_loss_impact.mean).toFixed(1)}°</b><span>Posture lost by impact</span></div>` : ''}
    ${S.hip_slide_impact ? `<div class="kpi"><b>${esc(plainValue('hip_slide_impact', S.hip_slide_impact.mean))}</b><span>Hip shift to lead side (estimate)</span></div>` : ''}
  </div>`;
  const counts = { ok: 0, warn: 0, bad: 0 };
  keyList.forEach(k => { const r = rating(k, S[k].mean); if (r) counts[r]++; });
  const countText = [counts.bad && `${counts.bad} to work on`, counts.warn && `${counts.warn} close`, counts.ok && `${counts.ok} good`].filter(Boolean).join(' · ') || `${keyList.length} measures`;
  view.innerHTML = `
  <header class="sess-head">
    <div class="row" style="justify-content:space-between"><a class="back" href="#progress">← All sessions</a>
      <details class="menu"><summary aria-label="More actions">⋯</summary><div class="menu-list">
        <button class="btn small" id="rename">Rename</button><button class="btn small" id="csv">Download numbers (CSV)</button>
        <button class="btn small" id="shotCopy">Something wrong? Copy details for Claude</button>${syncCfg?.token ? '<button class="btn small" id="shotSend">Send diagnostics to Claude</button>' : ''}
        <button class="btn small danger" id="del">Delete session</button></div></details></div>
    <h1 id="sname">${esc(s.name)}</h1>
    <p class="muted"><span>${fmtDate(s.date)} · ${s.swingCount - pracN} swing${s.swingCount - pracN === 1 ? '' : 's'} · ${s.view === 'fo' ? 'Face on' : 'Down the line'}${s.clips.length > 1 ? ` · ${s.clips.length} videos` : ''}</span></p>
  </header>
  <section class="card score" id="scoreCard">${scoreCard(s, first)}</section>
  ${fixCard(s, top, S)}
  ${s.coach?.c ? '' : coachCard(s)}
  ${ball ? ballStrip(ball) : ''}

  <section class="card">
    <div class="row" style="justify-content:space-between"><h3 style="margin:0">Watch your swing</h3>
      <select id="swsel" style="width:auto" aria-label="Choose swing">${s.swings.map((w, i) => `<option value="${i}"${i === first ? ' selected' : ''}>Swing ${i + 1}${s.clips.length > 1 ? ` (video ${w.clip + 1})` : ''}${shot.isPractice(w) ? ' · practice' : ''}</option>`).join('')}</select></div>
    <div id="playerWrap" style="margin-top:12px"></div>
    <div class="row shotline" id="shotLine"></div>
  </section>

  ${askSwing(s)}

  <details class="deep" id="deep"><summary>Detailed analysis</summary>
  ${s.coach?.c ? coachCard(s) : ''}
  ${top ? s.coach?.c ? `<details class="card fold"><summary><div><h3>The app's own measurement</h3><span class="muted">${esc(PLAIN[top.id] || FAULTS[top.id]?.name)}</span></div></summary>${doThisCard(top, S, simNotes, s)}</details>` : doThisCard(top, S, simNotes, s) : ''}
  ${ball ? simStory(ball, top, s) + simCard(ball, simNotes, s, twin) : ''}

  ${best.length ? `<section class="card"><h3>Hand path</h3><p class="muted small"><span style="color:var(--blue)">■</span> backswing <span style="color:var(--rose)">■</span> downswing. A red line outside (toward the ball) the blue one means over the top.</p>
    <div class="strip" id="paths"></div></section>` : ''}

  ${kpis}

  <details class="card fold" id="numbersFold"><summary><div><h3>Your numbers</h3><span class="muted">${esc(countText)}</span></div></summary>
    <p class="muted small">Average of ${s.usableCount ?? s.swingCount} swings ± how much they vary${lowN ? ` (${lowN} low-confidence swing${lowN > 1 ? 's' : ''} left out)` : ''}${pracN ? ` (${pracN} practice swing${pracN > 1 ? 's' : ''} left out)` : ''}. TL = torso lengths (hip to shoulder), so numbers don't depend on camera distance.${prev ? ` Change is against your previous ${s.view === 'fo' ? 'face-on' : 'down-the-line'} session (${fmtDate(prev.date)}).` : ''}</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Measure</th><th>You</th><th>Varies</th>${prev ? '<th>Change</th>' : ''}<th>Target</th><th></th></tr></thead><tbody>
    ${keyList.map(k => { const info = METRIC_INFO[k]; const v = S[k].mean; const pv = prev?.summary?.[k]?.mean;
      return `<tr><td>${esc(info.label)}</td><td class="num" data-l="You">${fmtMetric(k, v)}</td><td class="num" data-l="Varies">${S[k].n > 1 ? '±' + fmtMetric(k, S[k].std).replace(/^-/, '') : '–'}</td>${prev ? `<td class="num" data-l="Change">${Number.isFinite(pv) ? (v - pv >= 0 ? '+' : '') + fmtMetric(k, v - pv) : '–'}</td>` : ''}<td class="num" data-l="Target">${info.good ? fmtMetric(k, info.good[0]) + ' to ' + fmtMetric(k, info.good[1]) : ''}</td><td>${status(k, v)}</td></tr>`; }).join('')}
    </tbody></table></div></details>

  <details class="card fold" id="chartFold"><summary><div><h3>Swing by swing</h3><span class="muted">Each swing, one measure at a time</span></div></summary>
    <div class="row" id="chartPick"></div><svg class="chart" id="swChart"></svg></details>

  ${prios.length > 1 ? `<section class="card"><h3>Also work on (after #1)</h3>${prios.slice(1).map(p => `<details><summary>${esc(PLAIN[p.id] || FAULTS[p.id]?.name || p.id)} <span class="tag ${p.severity > 0.5 ? 'bad' : 'warn'}">${p.severity > 0.5 ? 'Major' : 'Minor'}</span></summary>${sureLine(p)}<p><b>Measured:</b> ${esc(plainTL(p.evidence))}</p>${fixHTML(p.id)}</details>`).join('')}</section>` : ''}
  ${s.strengths.length ? `<section class="card"><h3>What's working</h3><ul>${s.strengths.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
  ${unsure.length ? `<section class="card" id="unsure"><h3>Not sure yet</h3><p class="muted small">Something was seen, but not enough to call it a fault. Another video, or the other camera angle, will settle it. Don't practise these yet.</p><ul>
    ${unsure.map(u => `<li><b>${esc(PLAIN[u.id] || u.id)}</b><br><span class="small">${esc(plainTL(u.evidence))}</span><br><span class="small muted">${esc(u.saw ? 'One sign of it, but a second check disagrees' : u.reason[0].toUpperCase() + u.reason.slice(1))}</span></li>`).join('')}
  </ul></section>` : ''}
  ${lowN || pracN || timed.length || (s.skipped || []).length ? `<section class="card"><h3>Measurement notes</h3><ul>
    ${pracN ? `<li>${pracN} of ${s.swingCount} swings look like practice swings and are left out of the averages and diagnosis. (<span>${esc(pracWhy)}</span>) Change it under "Watch your swing" if that's wrong.</li>` : ''}
    ${lowN ? `<li>${lowN} of ${s.swingCount} swings were tracked with low confidence (hidden body parts, low frame rate or tracking gaps) and left out of the averages and diagnosis.</li>` : ''}
    ${timed.map(t => `<li>${esc(t)}</li>`).join('')}
    ${(s.skipped || []).map(k => `<li>${esc(k.id === '*' ? '' : (FAULTS[k.id]?.name || k.id) + ': ')}not judged, ${esc(k.reason)}.</li>`).join('')}
  </ul></section>` : ''}
  <section class="card"><h3>What a single camera can't see</h3>${s.sim ? '<p class="muted">This swing was measured from the simulator\'s replay filmed off its screen, so the body numbers are a little rougher than from your own tripod video. The club and ball numbers come straight from RangeX.</p>' : ''}<p class="muted">Club face angle, true club path and precise hip rotation need a launch monitor or a second camera angle. The club path here is inferred from your hands. Turn numbers are estimates. Treat this as measured body data read against known fundamentals, alongside a coach's eye.</p>
    <p class="muted">The score compares the body positions this camera shows with textbook ranges. It does not include the club face, the strike or where the ball went, and it can be a few points off.</p></section>
  </details>`;

  // key-position strip
  if (best.length) {
    $('#paths').innerHTML = best.map((w, i) => `<figure><img alt="hand path swing ${i + 1}" src="${w.shots.path}"><figcaption>Swing ${s.swings.indexOf(w) + 1}</figcaption></figure>`).join('');
  }
  wireCoach(s);
  // per-swing chart
  const chartKeys = ['tempo', 'downswing_s', 'backswing_s', 'spine_loss_impact', 'pelvis_to_ball', 'path_offset', 'head_down_impact', 'hip_sway_top', 'hip_slide_impact', 'lead_arm_top'].filter(k => S[k]);
  let ck = chartKeys[0];
  const drawSw = () => {
    lineChart($('#swChart'), s.swings.map((w, i) => ({ x: `${i + 1}${shot.isPractice(w) ? 'P' : w.lowConfidence ? '?' : ''}`, y: w.metrics[ck] })), METRIC_INFO[ck], 'bars');
  };
  $('#chartPick').innerHTML = `<select id="ckSel" style="width:auto">${chartKeys.map(k => `<option value="${k}">${esc(METRIC_INFO[k].label)}</option>`).join('')}</select>`;
  $('#ckSel').addEventListener('change', e => { ck = e.target.value; drawSw(); });
  $('#chartFold').addEventListener('toggle', e => { if (e.target.open && ck) drawSw(); });
  if (ck) { drawSw(); const chartRO = new ResizeObserver(() => { if (!$('#swChart')) return chartRO.disconnect(); drawSw(); }); chartRO.observe($('#swChart')); }

  $('#rename').addEventListener('click', () => {
    const h = $('#sname'); h.contentEditable = 'true'; h.focus();
    const done = async () => { h.contentEditable = 'false'; s.name = h.textContent.trim().slice(0, 80) || s.name; h.textContent = s.name; await store.put('sessions', s); };
    h.addEventListener('blur', done, { once: true });
    h.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); h.blur(); } });
  });
  $('#csv').addEventListener('click', () => downloadCSV(s));
  $('#del').addEventListener('click', async () => {
    const b = $('#del');
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete'; return; }
    await store.del('sessions', s.id);
    for (const c of s.clips) { await store.del('poses', c.key); await store.del('videos', c.key); }
    sessions = sessions.filter(x => x !== s);
    location.hash = 'progress';
  });
  if ($('#simClubBtn')) {
    const both = [s, twin].filter(Boolean);
    $('#simClubBtn').addEventListener('click', () => { $('#simClubRow').hidden = !$('#simClubRow').hidden; $('#simClubIn').focus(); });
    $('#simClubSave').addEventListener('click', async () => {
      const v = $('#simClubIn').value.trim(); if (!imp.normClub(v)) return;
      await fixSimClub(both, v); toast('Club changed on this swing and in Practice'); renderSession(s.id);
    });
    $('#simDrop').addEventListener('click', async () => {
      const b = $('#simDrop'), m = rangeMatches(s.rx);
      if (!m.length) return;
      if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to remove'; return; }
      for (const { r, shot: x } of m) r.shots = r.shots.filter(y => y !== x);
      rangeSessions = rangeSessions.filter(r => r.shots.length);
      await saveKV('range', rangeSessions); b.textContent = 'Removed from Practice'; b.disabled = true;
    });
  }
  const shotLine = i => {
    const w = s.swings[i], pr = shot.isPractice(w), how = w.practice !== undefined ? 'you set this' : w.shot?.by ? (pr ? { sound: 'no impact sound at impact', ball: 'the ball did not move', 'sound+ball': 'no impact sound, and the ball did not move', waiting: 'the ball you hit later was still lying there', order: 'made just before the shot', claude: 'Claude saw the ball stay', slower: 'no sound or ball to go by, and it was clearly slower than the swing next to it', stepped: 'no sound or ball to go by, and you stepped in to a new spot before the next swing' } : { sound: 'impact sound heard', ball: 'the ball left its spot', 'sound+ball': 'impact sound heard and the ball left', order: 'the last swing before you stopped' })[w.shot.by] : 'could not tell (no sound or visible ball), so it counts';
    const ask = !pr && w.practice === undefined && !s.sim && w.shot && !w.shot.sure && w.shot.hit !== true;
    $('#shotLine').innerHTML = `<span class="tag ${pr || ask ? 'warn' : 'ok'}">${pr ? 'Practice swing: not counted' : ask ? 'Real shot? The video doesn\'t show it clearly' : 'Shot: counted'}</span>${pr || w.practice !== undefined ? `<span class="muted small">${esc(how)}</span>` : ''}
      <button class="btn small" id="shotFlip">${pr ? 'It was a real shot' : 'It was a practice swing'}</button>${ask ? '<button class="btn small" id="shotYes">It was a real shot</button>' : ''}`;
    $('#shotYes')?.addEventListener('click', async () => { w.practice = false; await store.put('sessions', s); shotLine(i); });
    const cp = $('#shotCopy').cloneNode(true); $('#shotCopy').replaceWith(cp);
    cp.addEventListener('click', async () => {
      const lastRun = runLog.length ? runLog : (await store.get('kv', 'lastRun').catch(() => null))?.videos;
      const t = JSON.stringify({ app: VERSION, report: { name: s.name, club: s.club, sim: !!s.sim, view: s.view, clips: s.clips.map(c => c.name), rx: (s.rx || []).map(x => x.club) }, fps: s.clips.map(c => c.fps), swings: s.swings.map((x, k) => ({ n: k + 1, clip: x.clip, practice: shot.isPractice(x), set: x.practice, ...(x.shot || {}) })), lastRun });
      try { await navigator.clipboard.writeText(t); toast('Copied. Paste it into your chat with Claude.'); } catch { prompt('Copy this:', t); }
    });
    $('#shotFlip').addEventListener('click', async () => {
      w.practice = !pr; rescore(s); await store.put('sessions', s);
      const y = scrollY; await renderSession(s.id); scrollTo(0, y); $('#swsel').value = i; $('#swsel').dispatchEvent(new Event('change'));
      toast(w.practice ? 'Marked as a practice swing; averages updated' : 'Counted as a shot; averages updated');
    });
  };
  $('#shotSend')?.addEventListener('click', e => sendDiag(e.currentTarget));
  shotLine(first);
  $('#swsel').addEventListener('change', e => { const i = +e.target.value; mountPlayer(s, i); shotLine(i); $('#scoreCard').innerHTML = scoreCard(s, i); });
  $('#scoreCard').addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (b) { $('#swsel').value = b.dataset.sw; $('#swsel').dispatchEvent(new Event('change')); $(`#scoreCard [data-sw="${b.dataset.sw}"]`)?.focus({ preventScroll: true }); } });
  mountPlayer(s, first);
}

// Average of the simulator shots stored with a session (usually one per video).
function avgShot(list) {
  const out = { club: list[0].club };
  for (const k of ['carry', 'total', 'height', 'ballSpeed', 'clubSpeed', 'smash', 'launch', 'launchDir', 'spin', 'spinAxis', 'attack', 'path', 'face', 'faceToPath']) {
    const v = list.map(x => x[k]).filter(Number.isFinite);
    if (v.length) out[k] = +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(k === 'smash' ? 2 : 1);
  }
  out.n = list.length;
  return out;
}
const lrTxt = v => !Number.isFinite(v) ? '–' : v === 0 ? '0°' : `${Math.abs(v).toFixed(1)}° ${v < 0 ? 'L' : 'R'}`;
// The practice shots (kv range) that came from these RangeX numbers: same club and the same measured numbers.
function rangeMatches(rx = []) {
  const out = [], same = (a, b) => ['carry', 'ballSpeed', 'clubSpeed', 'spin'].every(k => a[k] === b[k] || (!Number.isFinite(a[k]) && !Number.isFinite(b[k])));
  for (const x of rx) for (const r of rangeSessions) { const i = r.shots.findIndex(y => y.club === x.club && same(x, y) && !out.some(o => o.shot === y)); if (i >= 0) { out.push({ r, shot: r.shots[i] }); break; } }
  return out;
}
// Correct the club of a simulator swing: both camera angles' sessions and the shots in Practice.
async function fixSimClub(list, club) {
  const nc = imp.normClub(club);
  if (!nc) return;
  for (const S of list) {
    for (const m of rangeMatches(S.rx)) { m.shot.club = nc; m.shot.clubBy = 'you'; }
    for (const x of S.rx || []) { x.club = nc; x.clubBy = 'you'; }
    const parts = S.name.split(' · '); if (parts.length >= 2) { parts[0] = nc; S.name = parts.join(' · '); }
    S.club = listClubOf(nc); rescore(S); await store.put('sessions', S);
  }
  if (/^\d{2}°$/.test(nc)) settings.rxWedge = nc; else if (/H$/.test(nc)) settings.rxHybrid = nc;
  await saveKV('settings', settings); await saveKV('range', rangeSessions);
}
// One sentence that joins what the ball did (RangeX) and what the body did (the video).
function simStory(b, top, s) {
  const flip = s.handed === 'left' ? -1 : 1, p = b.path * flip, ftp = b.faceToPath * flip, fin = Number.isFinite;
  const path = !fin(p) ? '' : Math.abs(p) < 1.5 ? 'the path was about square' : p > 0 ? `the path was ${Math.abs(p).toFixed(1)}° in-to-out` : `the path was ${Math.abs(p).toFixed(1)}° out-to-in`;
  const face = !fin(ftp) ? '' : Math.abs(ftp) < 1.5 ? 'the face square to it, so it flew fairly straight' : ftp > 0 ? `the face ${Math.abs(ftp).toFixed(1)}° open to it, so it curved ${s.handed === 'left' ? 'left' : 'right'}` : `the face ${Math.abs(ftp).toFixed(1)}° closed to it, so it curved ${s.handed === 'left' ? 'right' : 'left'}`;
  const ball = [path, face].filter(Boolean).join(', with ');
  const body = s.coach?.c ? String(s.coach.c.headline).replace(/\.$/, '') : top ? `${PLAIN[top.id] || FAULTS[top.id]?.name}${top.severity > 0.5 ? '' : ' (a little)'}` : 'no major fault on this angle';
  return `<section class="card story"><p class="eyebrow">RangeX · ${esc(b.club)}${b.n > 1 ? ` · ${b.n} shots` : ''}</p>
    <p class="st"><b class="ball">Ball:</b> ${esc(ball ? ball[0].toUpperCase() + ball.slice(1) : 'no path or face reading')}.</p>
    <p class="st"><b class="body">Body:</b> ${esc(body)}.${top || s.coach?.c ? ' <span>Fix the body first: the ball numbers are how you\'ll know it worked.</span>' : ''}</p></section>`;
}
// The three ball numbers that matter most, no words.
function ballStrip(b) {
  const big = (label, val) => `<div><b>${esc(val)}</b><span>${esc(label)}</span></div>`;
  return `<section class="card"><p class="eyebrow">RangeX · ${esc(b.club)}${b.n > 1 ? ` · ${b.n} shots` : ''}</p><div class="big3">${big('Carry', Number.isFinite(b.carry) ? dist(b.carry) + ' ' + U() : '–')}${big('Club path', lrTxt(b.path))}${big('Face to path', lrTxt(b.faceToPath))}</div></section>`;
}
function simCard(b, notes, s, twin) {
  const cell = (label, val) => `<div class="kpi"><b>${val}</b><span>${esc(label)}</span></div>`;
  const f = (v, d = 0, u = '') => Number.isFinite(v) ? v.toFixed(d) + u : '–';
  return `<details class="card sim fold"><summary><div><h3>All ball numbers and notes</h3><span class="muted">${esc(b.club)} · ${notes.filter(n => n.tone === 'work').length} note${notes.filter(n => n.tone === 'work').length === 1 ? '' : 's'} · wrong club or misread?</span></div></summary>
    <p class="muted small">RangeX numbers for ${b.n > 1 ? `these ${b.n} shots (average)` : 'this shot'} · ${esc(b.club)}${twin ? ` · <a href="#session-${esc(twin.id)}">${twin.view === 'fo' ? 'face-on' : 'down-the-line'} analysis of the same swing</a>` : ''}</p>
    <div class="kpis sim-k">${cell('Carry', Number.isFinite(b.carry) ? dist(b.carry) + ' ' + U() : '–')}${cell('Ball speed', f(b.ballSpeed, 1, ' mph'))}${cell('Club speed', f(b.clubSpeed, 1, ' mph'))}${cell('Smash', f(b.smash, 2))}
      ${cell('Attack', f(b.attack, 1, '°'))}${cell('Club path', esc(lrTxt(b.path)))}${cell('Face', esc(lrTxt(b.face)))}${cell('Face to path', esc(lrTxt(b.faceToPath)))}
      ${cell('Launch', f(b.launch, 1, '°'))}${cell('Spin', f(b.spin, 0, ' rpm'))}</div>
    <div class="row simfix"><button class="btn small ghost" id="simClubBtn">Wrong club?</button><button class="btn small ghost" id="simDrop">${rangeMatches(s.rx).length ? 'Remove from Practice' : 'Not in Practice'}</button></div>
    <div class="row simfix" id="simClubRow" hidden><input id="simClubIn" list="rxClubs" placeholder="e.g. 56, 7i, Driver" value="${esc(b.club)}" style="max-width:160px"><datalist id="rxClubs">${['Driver', '3W', '5W', '4H', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', '50°', '52°', '54°', '56°', '58°', '60°'].map(c => `<option value="${c}">`).join('')}</datalist><button class="btn small primary" id="simClubSave">Save club</button></div>
    ${notes.length ? `<div class="simnotes">${notes.map(n => `<div class="simnote ${n.tone}"><h4>${esc(unitsText(n.title))}</h4><p>${esc(unitsText(n.text))}</p>${n.check ? `<p class="small"><b>Check:</b> ${esc(n.check)}</p>` : ''}${n.fault && FAULTS[n.fault] ? `<details><summary>How to fix: ${esc(FAULTS[n.fault].name)}</summary>${fixHTML(n.fault)}</details>` : ''}</div>`).join('')}</div>` : ''}
  </details>`;
}

// Video player with skeleton + hand-path overlay
async function mountPlayer(s, swIdx) {
  const wrap = $('#playerWrap'); if (!wrap) return;
  const sw = s.swings[swIdx], clip = s.clips[sw.clip];
  const file = liveClips.get(clip.key) || await store.get('videos', clip.videoKey || clip.key).catch(() => null);
  if (!wrap.isConnected) return;
  if (!file) {
    wrap.innerHTML = sw.shots?.top ? `<p class="muted small">The video wasn't kept on this device, so here are the key frames.</p><div class="strip">${['address', 'top', 'impact', 'finish'].map(k => `<figure><img alt="${k}" src="${sw.shots[k]}"><figcaption>${k}</figcaption></figure>`).join('')}</div>` : '<p class="muted">Video not kept on this device.</p>';
    return;
  }
  const poseRec = await store.get('poses', clip.key).catch(() => null);
  const frames = poseRec ? store.unpackFrames(poseRec.frames) : [];
  const { drawSkeleton, drawPath, maskImage } = await import('./pose.js');
  const { mountReplay } = await import('./replay.js');
  if (!wrap.isConnected) return; // user left the report while the video was loading
  if (wrap._rp) wrap._rp.stop();
  wrap.innerHTML = `<div id="rpRoot"></div>`;
  const v = document.createElement('video');
  if (wrap._url) URL.revokeObjectURL(wrap._url);
  v.src = wrap._url = URL.createObjectURL(file);
  wrap._rp = mountReplay($('#rpRoot'), {
    v, frames, masks: poseRec?.masks || null, sw, clip: { fps: clip.fps, w: clip.w, h: clip.h, crop: clip.crop ? screen.cropFromKeys(clip.crop) : null, timeScale: clip.timeScale || 1 }, view: s.view, handed: s.handed,
    faults: s.faults || [], FAULTS, esc, shots: sw.shots, drawSkeleton, drawPath, maskImage,
    ball: sw.shot?.ball ? [sw.shot.ball.x, sw.shot.ball.y] : null,
  });
}

function downloadCSV(s) {
  const keys = Object.keys(s.swings[0].metrics);
  const rows = [['swing', 'video', ...keys].join(','), ...s.swings.map((w, i) => [i + 1, JSON.stringify(s.clips[w.clip].name), ...keys.map(k => w.metrics[k])].join(','))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' }));
  a.download = `swing-lab-${s.name.replace(/[^\w-]+/g, '_')}.csv`;
  a.click();
}

// ---------------- Charts ----------------
function lineChart(svg, pts, info = {}, kind = 'line') {
  const W = svg.clientWidth || 600, H = svg.clientHeight || 180, P = { l: 44, r: 10, t: 12, b: 24 };
  const ys = pts.map(p => p.y).filter(Number.isFinite);
  if (!ys.length) { svg.innerHTML = ''; return; }
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (info.good) { lo = Math.min(lo, info.good[0]); hi = Math.max(hi, info.good[1]); }
  if (kind === 'bars') lo = Math.min(lo, 0);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= kind === 'bars' && lo === 0 ? 0 : pad; hi += pad;
  const X = i => P.l + (pts.length === 1 ? (W - P.l - P.r) / 2 : i * (W - P.l - P.r) / (pts.length - 1));
  const Y = v => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b);
  let out = '';
  if (info.good) out += `<rect x="${P.l}" width="${W - P.l - P.r}" y="${Y(info.good[1])}" height="${Math.max(0, Y(info.good[0]) - Y(info.good[1]))}" fill="var(--ok)" opacity=".14"/>`;
  for (const t of [lo + pad, (lo + hi) / 2, hi - pad]) out += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${P.l - 6}" y="${Y(t) + 4}" text-anchor="end">${info.int ? Math.round(t) : fmtMetric('', t)}</text>`;
  if (kind === 'bars') {
    const bw = Math.max(4, Math.min(36, (W - P.l - P.r) / pts.length * 0.6));
    const x0 = i => P.l + (i + 0.5) * (W - P.l - P.r) / pts.length;
    pts.forEach((p, i) => { if (!Number.isFinite(p.y)) return; const y = Y(p.y), y0 = Y(Math.max(lo, 0));
      out += `<rect x="${x0(i) - bw / 2}" y="${Math.min(y, y0)}" width="${bw}" height="${Math.abs(y0 - y)}" rx="3" fill="var(--green2)"/>`; });
    const step = Math.ceil(pts.length / Math.max(1, Math.floor((W - P.l) / 34)));
    pts.forEach((p, i) => { if (i % step === 0) out += `<text x="${x0(i)}" y="${H - 6}" text-anchor="middle">${esc(p.x)}</text>`; });
  } else {
    const d = pts.map((p, i) => Number.isFinite(p.y) ? `${X(i)},${Y(p.y)}` : null).filter(Boolean).join(' ');
    out += `<polyline points="${d}" fill="none" stroke="var(--green2)" stroke-width="2.5"/>`;
    pts.forEach((p, i) => { if (Number.isFinite(p.y)) out += p.hollow ? `<circle cx="${X(i)}" cy="${Y(p.y)}" r="5" fill="var(--card)" stroke="var(--green2)" stroke-width="2.5"/>` : `<circle cx="${X(i)}" cy="${Y(p.y)}" r="5" fill="var(--green2)"/>`; });
    const step = Math.ceil(pts.length / Math.max(1, Math.floor((W - P.l) / 70)));
    pts.forEach((p, i) => { if (i % step === 0 || i === pts.length - 1) out += `<text x="${X(i)}" y="${H - 6}" text-anchor="${pts.length > 1 && i === pts.length - 1 ? 'end' : pts.length > 1 && i === 0 ? 'start' : 'middle'}">${esc(p.x)}</text>`; });
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = out;
}

// ---------------- Progress ----------------
function renderProgress() {
  if (!sessions.length) { view.innerHTML = `<div class="card empty"><h2>No sessions yet</h2><p class="muted">Analyse a swing video and your history and trends will build up here.</p><a class="btn primary" href="#analyze">Analyse a swing</a></div>`; return; }
  // the current #1 fault's key number over time, so the question "is my fix working?" is answered first
  const { prios } = planData(), top = prios[0], tk = top && KEY_METRIC[top.id], tInfo = tk && METRIC_INFO[tk];
  const tv = top && FAULTS[top.id]?.view;
  const tList = tk ? sessions.filter(s => (tv === 'any' || !tv || s.view === tv) && Number.isFinite(s.summary?.[tk]?.mean)).slice().reverse() : [];
  let verdictLine = '';
  if (tList.length >= 2 && tInfo?.good) {
    const a = tList[0].summary[tk].mean, b = tList.at(-1).summary[tk].mean, [g0, g1] = tInfo.good, dist2 = v => v < g0 ? g0 - v : v > g1 ? v - g1 : 0;
    const da = dist2(a), db = dist2(b), word = db === 0 ? 'On target' : db < da * 0.8 ? 'Better' : db > da * 1.2 ? 'Worse' : 'About the same';
    verdictLine = `${word}: ${plainValue(tk, a)} → ${plainValue(tk, b)} (target ${g0 <= 0 && g1 > 0 && ONE_SIDED.has(tk) ? 'under ' + plainValue(tk, g1) : plainValue(tk, g0) + ' to ' + plainValue(tk, g1)}).`;
  }
  const vSel = tList.length ? tList[0].view : sessions.some(s => s.view === 'dtl') ? 'dtl' : 'fo';
  // one point per swing session (the two angles of a simulator swing share a score), only from the same camera angle as the
  // latest: each angle judges different positions, so their scores are not compared
  const angle = s => twinOf(s) ? 'both' : s.view;
  const every = sessions.filter((s, i) => !sessions.slice(0, i).includes(twinOf(s))).map(s => ({ s, n: sessionScore(s) })).filter(x => x.n !== null).reverse(), last = every.at(-1), scored = last ? every.filter(x => angle(x.s) === angle(last.s)) : [];
  const scoreOf = new Map(sessions.map(s => [s, sessionScore(s)]));
  view.innerHTML = `<h1>Progress</h1>
  ${last ? `<section class="card score"><div class="sctop">${ring(last.n)}<div><h2>${esc(bandWord(last.n))}</h2><p class="small"><span>Latest score</span> · <span>${{ both: 'both angles', dtl: 'down the line', fo: 'face on' }[angle(last.s)]}</span></p>${scored.length > 1 ? `<p class="small muted"><span>Best ${Math.max(...scored.map(x => x.n))}</span> · <span>First ${scored[0].n}</span></p>` : ''}</div></div>${scored.length > 1 ? '<svg class="chart" id="scoreTrend"></svg>' : ''}</section>` : ''}
  ${top && tInfo ? `<section class="card"><p class="eyebrow">Your #1 fix</p><h2 style="margin:2px 0">${esc(PLAIN[top.id] || FAULTS[top.id]?.name)}</h2>
    <p class="big-verdict">${esc(verdictLine || (tList.length < 2 ? 'Film the same angle again after some practice to see whether it\'s getting better.' : ''))}</p>
    <svg class="chart" id="topTrend"></svg><p class="muted small">${esc(tInfo.label)}${tInfo.unit === ' TL' ? ' (estimate)' : ''} · shaded band = target · filled dots = your own videos, rings = RangeX replays (rougher)</p></section>` : ''}
  <section class="card"><div class="row" style="justify-content:space-between"><h3>Other measures</h3>
    <div class="row"><div class="seg" id="pv"><button data-v="dtl">Down the line</button><button data-v="fo">Face on</button></div><select id="pm" style="width:auto"></select></div></div>
    <svg class="chart" id="trend"></svg><p class="muted small" id="trendNote"></p></section>
  <section class="card list"><h3>All sessions</h3>${sessions.map(s => `<a class="sess" href="#session-${esc(s.id)}"><span><b>${esc(s.name)}</b><br><span class="muted small">${fmtDate(s.date)} · ${s.swingCount} swing${s.swingCount === 1 ? '' : 's'} · ${s.view === 'fo' ? 'face on' : 'down the line'}${s.sim ? ' · RangeX' : ''}</span></span>${badge(scoreOf.get(s))}</a>`).join('')}</section>`;
  const drawTop = () => { const sc = $('#scoreTrend'); if (sc) lineChart(sc, scored.map(({ s, n }) => ({ x: new Date(s.date).toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric' }), y: n, hollow: !!s.sim })), { good: [90, 100], int: true }); const el = $('#topTrend'); if (el) lineChart(el, tList.map(s => ({ x: new Date(s.date).toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric' }), y: s.summary[tk].mean, hollow: !!s.sim })), tInfo); };
  drawTop();
  let pv = vSel;
  const draw = () => {
    $('#pv').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === pv));
    const list = sessions.filter(s => s.view === pv).slice().reverse();
    const keys = Object.keys(METRIC_INFO).filter(k => list.some(s => s.summary[k]));
    const pm = $('#pm'); const cur = pm.value;
    pm.innerHTML = keys.map(k => `<option value="${k}">${esc(METRIC_INFO[k].label)}</option>`).join('');
    if (keys.includes(cur)) pm.value = cur;
    const k = pm.value;
    lineChart($('#trend'), list.map(s => ({ x: new Date(s.date).toLocaleDateString(i18n.locale(), { month: 'short', day: 'numeric' }), y: s.summary[k]?.mean, hollow: !!s.sim })), METRIC_INFO[k] || {});
    $('#trendNote').textContent = list.length < 2 ? 'Film the same angle again after some practice to see a trend.' : 'Shaded band = target range.';
  };
  $('#pv').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { pv = b.dataset.v; draw(); } });
  $('#pm').addEventListener('change', draw);
  draw();
  const trendRO = new ResizeObserver(() => { if (!$('#trend')) return trendRO.disconnect(); draw(); drawTop(); });
  trendRO.observe($('#trend'));
}

// ---------------- My game (verdict + plan) ----------------
const latestVideoFaults = () => {
  const latest = ['dtl', 'fo'].map(v => sessions.find(s => s.view === v)).filter(Boolean);
  const faults = [];
  for (const s of latest) for (const f of inbox.liveFaults(s)) if (!faults.some(x => x.id === f.id)) faults.push(f);
  return { latest, faults };
};
const SRC = { course: 'On course', range: 'Practice', video: 'Swing video' };
const drillHTML = w => `${w.feel ? `<div class="dline"><b>Feel</b><p>${esc(w.feel)}</p></div>` : ''}${w.drill ? `<div class="dline"><b>Drill</b><p>${esc(w.drill)}</p></div>` : ''}${w.check ? `<div class="dline"><b>Check</b><p>${esc(w.check)}</p></div>` : ''}`;

function planData() {
  const { latest, faults } = latestVideoFaults();
  const practice = practiceInsights(rangeSessions, settings.handed);
  const prios = applyPractice(priorities(faults, stats, settings.handed), practice.boosts);
  return { latest, faults, practice, prios, plan: claudePlan() || practicePlan(prios, stats, 3), byClaude: !!claudePlan() };
}
function renderPlan() {
  const { latest, faults, practice, prios, plan, byClaude } = planData();
  const rep = practiceReport(rangeSessions, settings.handed, { last: 5 });
  const V = gameVerdict({ stats, faults, FAULTS, practice: rep, clubs, handed: settings.handed, video: { sessions: sessions.length, latest: sessions[0]?.date } });
  const notes = courseInsights(stats);
  const cov = V.coverage, word = { strength: 'Strength', ok: 'OK', leak: 'Leak', unknown: 'No data' }, tag = { strength: 'ok', ok: 'warn', leak: 'bad', unknown: '' };
  const toScr = V.toScratch && Math.abs(V.toScratch - V.handicap) > 0.3 ? ` · <span>about ${esc(Math.round(V.toScratch * 10) / 10)} strokes from scratch</span>` : '';
  const missing = [!cov.course && 'on-course stats', !cov.video && 'a swing video', !cov.practice && 'practice shots'].filter(Boolean);
  const mins = d => d.blocks.reduce((a, b) => a + b.mins, 0);
  const verdict = `<section class="card verdict"><p class="muted small">Your verdict · confidence ${esc(V.confidence)}</p>
    <h2>${esc(V.headline)}</h2>
    ${V.handicap !== null ? `<p><b>Handicap ${esc(V.handicap)}</b>${toScr}${V.sgAll !== null ? ` · <span>strokes gained ${V.sgAll > 0 ? '+' : ''}${esc(V.sgAll.toFixed(1))} a round</span>` : ''}</p>` : ''}
    ${charts.areaBars(V.areas)}
    ${missing.length ? `<p class="small">Missing: ${esc(missing.join(', '))}. <a href="${!cov.video ? '#analyze' : '#data'}">Add it</a></p>` : ''}
  </section>
  ${V.priorities.length ? `<section class="card"><h3>Work on next</h3>${V.priorities.map((p, i) => `<details ${i === 0 ? 'open' : ''} class="prio"><summary>${i + 1}. ${esc(p.fault && PLAIN[p.fault] && (p.title === FAULTS[p.fault]?.name || /swing/i.test(p.area || '')) ? PLAIN[p.fault] : p.title)} <span class="tag">${esc(p.area)}</span></summary>${p.text ? `<p>${esc(unitsText(plainTL(p.text)))}</p>` : ''}${drillHTML({ feel: p.feel, drill: unitsText(p.drill), check: unitsText(plainTL(p.check)) })}${(p.why || []).filter(w => w && w.toLowerCase() !== String(p.title).toLowerCase()).length ? `<p class="muted small"><b>Also showing up:</b> ${esc(unitsText(plainTL(p.why.filter(w => w.toLowerCase() !== String(p.title).toLowerCase()).join('; '))))}</p>` : ''}${p.fault && FAULTS[p.fault] ? `<details><summary>Full fix: ${esc(FAULTS[p.fault].name)}</summary>${fixHTML(p.fault)}</details>` : ''}</details>`).join('')}</section>` : ''}`;
  const week = `${plan.length && (prios.length || byClaude) ? `<section class="card"><h3>This week: ${plan.length} practice session${plan.length === 1 ? '' : 's'}</h3><p class="muted small">Start one at the bay: one block at a time, with a ball counter and what to check.</p>${byClaude ? '<p class="small"><b>Planned by Claude from your swings, shots and stats.</b></p>' : ''}
    ${plan.map(d => `<div class="pday"><div><b>Session ${d.day}</b> <span class="muted small">· about ${mins(d)} min · ${d.blocks.length} blocks</span><p class="small muted">${esc(d.blocks.map(b => b.title || b.text.split(':')[0]).join(' → '))}</p></div><a class="btn small primary" href="#bay" data-day="${d.day}">Start</a></div>`).join('')}</section>`
    : !latest.length ? '<section class="card"><p>Analyse a swing first and your plan appears here.</p><a class="btn primary" href="#analyze">Analyse a swing</a></section>' : ''}`;
  view.innerHTML = `<h1>My game</h1>
  ${briefCard()}
  ${brief ? week + `<details class="card fold"><summary><div><h3>What the numbers say</h3><span class="muted">${esc(V.headline)}</span></div></summary>${verdict}</details>` : verdict + week}
  ${askCoachCard()}
  <section class="card"><h3>Area by area</h3>${V.areas.map(a => `<details class="area"><summary><b>${esc(a.name)}</b><span class="tag ${tag[a.rating]}">${esc(word[a.rating])}${a.basis === 'range' ? ' · practice only' : ''}</span></summary>
    ${a.evidence.length ? `<ul class="ev">${a.evidence.map(e => `<li class="${e.tone}"><span class="src">${esc(SRC[e.src])}</span> ${esc(unitsText(plainTL(e.text)))}</li>`).join('')}</ul>` : `<p class="muted small">${a.id === 'short' || a.id === 'putting' ? 'Enter your Arccos short game and putting numbers in Data &amp; settings (the gear at the top) to rate this.' : 'Add on-course stats, practice shots or a swing video to rate this.'}</p>`}</details>`).join('')}</section>
  ${notes.length || V.notes.length ? `<details class="card fold"><summary><div><h3>On the course</h3><span class="muted">Where your strokes go, practice against course</span></div></summary>
    ${notes.length ? `<ul>${notes.map(n => `<li>${esc(unitsText(n))}</li>`).join('')}</ul>` : ''}${V.notes.length ? `<ul>${V.notes.map(n => `<li>${esc(unitsText(n.text))}</li>`).join('')}</ul>` : ''}</details>` : ''}
  <div class="linkrow"><a class="btn small" href="#faults">Fault library</a><a class="btn small" href="#data">Update my data</a></div>`;
  wireAsk(null);
  $('#briefGo')?.addEventListener('click', async () => { await queueItem('brief', { body: { text: 'The golfer asks for a fresh brief and plan: read context.json.' } }); renderPlan(); sendOutbox(); });
  view.querySelectorAll('[data-day]').forEach(a => a.addEventListener('click', () => { saveKV('bay', { day: +a.dataset.day, block: 0, balls: {}, at: Date.now() }); }));
}

function renderFaults() {
  view.innerHTML = `<p><a class="back" href="#plan">← My game</a></p><h1>Fault library</h1><p class="muted">Every fault Swing Lab can detect, with the full fix.</p>
  <section class="card">${Object.keys(FAULTS).map(id => `<details><summary>${esc(PLAIN[id] || FAULTS[id].name)} <span class="tag">${FAULTS[id].view === 'fo' ? 'Face on' : FAULTS[id].view === 'dtl' ? 'Down the line' : 'Any angle'}</span></summary><p class="muted small">${esc(FAULTS[id].name)}</p>${fixHTML(id)}</details>`).join('')}</section>`;
}

// Bay mode: this week's session one block at a time, big text, a ball counter and what to check. Remembers where you stopped (kv bay).
async function renderBay() {
  const { plan } = planData();
  const st = (await store.get('kv', 'bay').catch(() => null)) || { day: 1, block: 0, balls: {} };
  const d = plan.find(x => x.day === st.day) || plan[0];
  if (!d) { view.innerHTML = '<section class="card"><h2>No plan yet</h2><p>Analyse a swing first and your week\'s practice appears here.</p><a class="btn primary" href="#analyze">Analyse a swing</a></section>'; return; }
  const draw = () => {
    const i = Math.min(st.block, d.blocks.length - 1), b = d.blocks[i], n = st.balls[i] || 0, last = i === d.blocks.length - 1;
    const parts = b.title ? [b.title, b.text.slice(b.text.indexOf(b.title) + b.title.length).replace(/^[^:]*:\s*/, '')] : [b.text.split(':')[0], b.text.split(':').slice(1).join(':').trim()];
    view.innerHTML = `<div class="row" style="justify-content:space-between"><a class="back" href="#plan">← My game</a><span class="muted small">Session ${d.day} · block ${i + 1} of ${d.blocks.length}</span></div>
    <div class="dots" aria-hidden="true">${d.blocks.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
    <section class="card bay"><p class="eyebrow">${b.mins} min${/^Warm-up \(/.test(b.text) ? ' · warm up first: 15 balls, wedge to 7-iron' : ''}</p><h2>${esc(parts[0])}</h2>${parts[1] ? `<p class="reps">${esc(unitsText(parts[1]))}</p>` : ''}
      ${b.how ? `<details><summary>How to do it</summary><p>${esc(b.how)}</p></details>` : ''}
      ${b.check ? `<div class="do"><b>Check</b><p>${esc(unitsText(plainTL(b.check)))}</p></div>` : ''}
      <div class="counter"><button class="btn" id="bMinus" aria-label="One ball less">−</button><div><span class="n" id="bN">${n}</span><span class="muted small">balls</span></div><button id="bPlus" aria-label="One more ball">+1</button></div>
      <div class="row"><button class="btn" id="bPrev" ${i ? '' : 'disabled'}>Back</button><button class="btn primary" id="bNext" style="flex:1">${last ? 'Finish session' : 'Next block'}</button></div></section>`;
    const save = () => saveKV('bay', { ...st, at: Date.now() });
    $('#bPlus').addEventListener('click', () => { st.balls[i] = (st.balls[i] || 0) + 1; $('#bN').textContent = st.balls[i]; save(); });
    $('#bMinus').addEventListener('click', () => { st.balls[i] = Math.max(0, (st.balls[i] || 0) - 1); $('#bN').textContent = st.balls[i]; save(); });
    $('#bPrev').addEventListener('click', () => { st.block = Math.max(0, i - 1); save(); draw(); });
    $('#bNext').addEventListener('click', () => {
      if (last) { const tot = Object.values(st.balls).reduce((a, x) => a + x, 0); bayLog.push({ at: imp.dayKey(Date.now()), session: d.title || d.blocks.map(x => x.title).filter(Boolean).join(', '), balls: tot }); bayLog = bayLog.slice(-60); saveKV('bayLog', bayLog); saveKV('bay', { day: d.day % plan.length + 1, block: 0, balls: {}, at: Date.now() }); toast(`Session ${d.day} done${tot ? `: ${tot} balls` : ''}`); location.hash = 'plan'; return; }
      st.block = i + 1; save(); draw(); scrollTo(0, 0);
    });
  };
  draw();
}

// ---------------- Practice (launch-monitor shots by club) ----------------
// Pull the shot file from the data repo and merge it (shots already saved are skipped). Returns the merge result or { error }.
let syncing = null;
async function syncNow() {
  if (!syncCfg || !syncCfg.token) return { error: 'Sync is not set up.' };
  if (syncing) return syncing;
  syncing = (async () => {
    syncCfg.tried = Date.now();
    const coach = await pullResults().catch(e => { console.error(e); return null; });
    if (!syncCfg) return { error: 'Sync is not set up.' };
    const r = await repoSync.fetchShots(syncCfg);
    if (r.error) { syncCfg.error = r.error; await saveKV('sync', syncCfg); return { ...r, coach }; }
    const p = parseShots(r.text);
    if (p.error || !p.shots.length) { syncCfg.error = 'The file in your repo has no shots this app can read.'; await saveKV('sync', syncCfg); return { error: syncCfg.error, coach }; }
    const m = imp.mergeRange(rangeSessions, p.shots, { name: 'RangeX', uid });
    if (m.added || m.updated) { rangeSessions = m.sessions; await saveKV('range', rangeSessions); }
    Object.assign(syncCfg, { last: Date.now(), error: '' }); await saveKV('sync', syncCfg);
    return { ...m, coach };
  })();
  try { return await syncing; } finally { syncing = null; }
}
const syncMsg = m => resultMsg(m.coach) ? resultMsg(m.coach) : m.error ? m.error : m.added ? `Synced: ${m.added} new shot${m.added > 1 ? 's' : ''}` : 'Synced: no new shots';
function syncLine() {
  if (!syncCfg || !syncCfg.token) return `<p class="small"><a href="#data">Sync shots from your data repo</a></p>`;
  return `<p class="small syncl"><button class="btn small" id="syncBtn">Sync now</button> <span class="muted">${syncCfg.error ? `<span class="bad">${esc(syncCfg.error)}</span>` : syncCfg.last ? `<span>Last synced</span> <span>${esc(new Date(syncCfg.last).toLocaleString(i18n.locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span>` : ''}</span></p>`;
}
function wireSync(after) {
  $('#syncBtn')?.addEventListener('click', async () => {
    const b = $('#syncBtn'); b.disabled = true; b.textContent = 'Syncing…'; sendOutbox();
    const m = await syncNow(); toast(syncMsg(m)); after();
  });
}


// ---------------- Shot numbers read from videos of the RangeX screen ----------------
// Cheap look before the text reader: RangeX's shot panel is a large blue area with orange labels.
// A video of the RangeX screen: a big blue panel with orange labels, at any of three moments (the shot panel may
// only be up for part of the video). Returns { yes, at: [[t, blue, orange]] }.
async function looksLikeScreen(v, seek) {
  const at = [];
  try {
    const W = v.videoWidth || 216, H = v.videoHeight || 384, k = 384 / Math.max(W, H);
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    for (const f of [0.5, 0.8, 0.25]) {
      const t = (v.duration || 0) * f;
      await seek(v, t); g.drawImage(v, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data; let blue = 0, orange = 0, navy = 0; // the shot panel is dark navy; a blue sky over a course is light
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        if (b > 90 && b > r + 30 && b > gg + 10) { blue++; if (r * 0.3 + gg * 0.59 + b * 0.11 < 110) navy++; }
        else if (r > gg && r > 90 && r - b > 60 && gg - b > 25) orange++;
      }
      const n = d.length / 4;
      at.push([+t.toFixed(1), +(blue / n).toFixed(3), +(orange / n).toFixed(4), +(navy / n).toFixed(3)]);
      if (at.length === 1) try { at.pic = c.toDataURL('image/jpeg', 0.6); } catch {}
      if (blue / n > 0.08 && orange / n > 0.003 && navy / n > 0.02) return { yes: true, at, pic: at.pic };
    }
  } catch (e) { at.push(['error', String(e && e.message || e)]); }
  return { yes: false, at, pic: at.pic };
}
// A club read off the RangeX screen (practice names: 56°, 7i, 3W, 4H, PW, Driver) -> the swing list's names.
function listClubOf(c) {
  let m;
  if (c === 'Driver') return 'Driver';
  if ((m = /^(\d)i$/.exec(c))) return CLUB_LIST.includes(m[1] + '-iron') ? m[1] + '-iron' : +m[1] < 4 ? 'Hybrid' : 'Wedge';
  if (/W$/.test(c)) return '3-wood';
  if (/H$/.test(c)) return 'Hybrid';
  return 'Wedge';
}
// The Drive list's club names -> practice club names; for wedges, the loft typed last time.
function rxClubGuess(club) {
  const m = /^(\d)-(iron|wood)$/.exec(club);
  if (m) return m[1] + (m[2] === 'iron' ? 'i' : 'W');
  if (club === 'Wedge') return settings.rxWedge || '';
  if (club === 'Hybrid') return settings.rxHybrid || '';
  return club;
}
const RX_ROWS = [['carry', 'Carry', 'dist'], ['total', 'Total', 'dist'], ['height', 'Height', 'dist'], ['ballSpeed', 'Ball speed', 'mph'], ['clubSpeed', 'Club speed', 'mph'], ['smash', 'Smash factor', ''],
  ['launch', 'Launch angle', '°'], ['attack', 'Attack angle', '°'], ['spin', 'Back spin', 'rpm'], ['path', 'Club path', '° L/R'], ['face', 'Face angle', '° L/R'], ['faceToPath', 'Face to path', '° L/R'],
  ['launchDir', 'Launch direction', '° L/R'], ['sideSpin', 'Side spin', 'rpm L/R']];
const rxShow = (k, v) => !Number.isFinite(v) ? '' : screen.SIGNED.has(k) ? (v === 0 ? '0' : Math.abs(v).toFixed(screen.FIELDS.find(f => f.key === k).dec) + (v < 0 ? 'L' : 'R')) : v.toFixed(screen.FIELDS.find(f => f.key === k).dec);
// What the user typed: "5.0L", "5 L", "-5" (left), "1.5R", "39.7".
function rxRead(k, t) {
  t = String(t || '').trim().toUpperCase().replace(/[−–—]/g, '-').replace(/[°\s]/g, ''); if (!t) return NaN;
  const m = t.match(/^(L|R)?([+-]?\d*[.,]?\d+)(L|R|LEFT|RIGHT)?$/); if (!m) return NaN;
  let v = parseFloat(m[2].replace(',', '.')); const side = (m[3] || m[1] || '')[0];
  if (side === 'L') v = -Math.abs(v); else if (side === 'R') v = Math.abs(v);
  return v || 0;
}
// One number to type. Fields with a direction or a minus get the full keyboard and a button that flips L/R or +/−.
const RX_NEG = new Set(['attack', 'launch']);
function rxInput(k, v, unit = '') {
  const lr = screen.SIGNED.has(k), neg = RX_NEG.has(k);
  return `<span class="lrw"><input data-k="${k}" inputmode="${lr || neg ? 'text' : 'decimal'}" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(rxShow(k, v))}" placeholder="${lr ? '1.5L' : k === 'attack' ? '-2.4' : unit === 'dist' ? '' : esc(unit)}">${lr ? `<button type="button" data-flip="lr" aria-label="Switch left and right">L/R</button>` : neg ? `<button type="button" data-flip="neg" aria-label="Switch plus and minus">+/−</button>` : ''}</span>`;
}
function wireFlip(root) {
  root.querySelectorAll('[data-flip]').forEach(b => b.addEventListener('click', e => {
    e.preventDefault(); const i = b.parentElement.querySelector('input'), t = i.value.trim();
    if (b.dataset.flip === 'neg') i.value = /^[-−–]/.test(t) ? t.slice(1) : '-' + t;
    else { const n = t.replace(/[LR+\-−–\s]/gi, ''), left = /L/i.test(t) || /^[-−–]/.test(t); i.value = n + (left ? 'R' : 'L'); }
    i.dispatchEvent(new Event('input', { bubbles: true })); if (!/\d/.test(i.value)) i.focus();
  }));
}
// Photos without recognisable RangeX numbers: never dropped quietly. One tap sends them to Claude, or clears them.
// Asked first, because such a photo could be of anything.
function drawMissed() {
  const card = $('#missCard'); if (!card) return;
  card.hidden = !missed.length || !!busy; if (card.hidden) { card.innerHTML = ''; return; }
  const n = missed.length;
  card.innerHTML = `<h3>${n === 1 ? 'No RangeX numbers found in 1 photo' : `No RangeX numbers found in ${n} photos`}</h3>
    <div class="mpics">${missed.map(m => `<img src="data:image/jpeg;base64,${esc(m.b64)}" alt="${esc(m.name)}">`).join('')}</div>
    ${claudeOn() ? '<p class="muted small">If these show your RangeX shots, Claude can read them. They are sent to your private repo.</p>' : '<p class="muted small">If these show your RangeX shots, try a closer or sharper photo.</p>'}
    <div class="row">${claudeOn() ? '<button class="btn primary" id="missGo">Have Claude read them</button>' : ''}<button class="btn small ghost" id="missNo">Clear these photos</button></div>`;
  const clear = async () => { missed = []; await saveKV('missedPics', missed); drawMissed(); };
  $('#missNo').addEventListener('click', clear);
  $('#missGo')?.addEventListener('click', async e => {
    e.target.disabled = true;
    for (const m of missed) await queueShot({}, { images: [{ label: 'the shot screen', b64: m.b64 }], name: m.name, reading: null, refs: { fresh: true, pic: await keepPic({ src: 'data:image/jpeg;base64,' + m.b64 }), club: m.club, date: imp.dayKey(m.at) } });
    await clear(); toast('Sent to Claude. The shots appear in Practice once they are read.'); sendOutbox();
  });
}
function drawRx() {
  drawMissed();
  const card = $('#rxCard'); if (!card) return;
  card.hidden = !rxPending.length;
  if (!rxPending.length) { card.innerHTML = ''; return; }
  // only what needs a decision up front (the club and the numbers marked check or empty); the ones that read well are folded
  const field = (r, [k, label, unit]) => { const v = r.vals[k], miss = !Number.isFinite(v), check = !miss && !r.sure[k];
    return `<label class="f${miss || check ? ' rxwarn' : ''}"><span>${esc(label)}${miss ? ' <span class="tag bad">empty</span>' : check ? ' <span class="tag warn">check</span>' : ''}</span>${rxInput(k, v, unit)}</label>`; };
  const unsure = (r, k) => !Number.isFinite(r.vals[k]) || !r.sure[k];
  // Claude has the picture: nothing to do, unless the owner wants to
  if (claudeOn() && rxPending.every(r => r.asked) && !drawRx.open) {
    card.innerHTML = `<h3>${rxPending.length === 1 ? 'Claude is reading 1 photo' : `Claude is reading ${rxPending.length} photos`}</h3><p class="muted small">This phone couldn't read enough of the numbers. They go to Practice by themselves; you don't have to do anything.</p><button class="btn small ghost" id="rxOpen">Fill in myself</button>`;
    $('#rxOpen').addEventListener('click', () => { drawRx.open = true; drawRx(); });
    return;
  }
  card.innerHTML = `<h3>Check ${rxPending.length === 1 ? 'this shot' : `these ${rxPending.length} shots`}</h3>
    <p class="muted small">Read from the RangeX screen. Compare the marked numbers with the picture, then save to Practice.</p>
    ${rxPending.map((r, i) => { const bad = RX_ROWS.filter(([k]) => unsure(r, k)), ok = RX_ROWS.filter(([k]) => !unsure(r, k));
      return `<div class="rxshot" data-i="${i}">
      <p><b>${esc(r.name)}</b> <span class="muted small">${esc(new Date(r.date).toLocaleString(i18n.locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span></p>
      ${picHTML(r.pic)}
      <div class="rxgrid rxbig"><label class="f">Club<input data-club value="${esc(r.club)}" placeholder="56, 7i, Driver" autocapitalize="off"></label>${bad.map(x => field(r, x)).join('')}</div>
      ${ok.length ? `<details class="rxok"><summary>${ok.length} number${ok.length === 1 ? '' : 's'} read clearly</summary><div class="rxgrid">${ok.map(x => field(r, x)).join('')}</div></details>` : ''}
      <div class="row"><button class="btn primary" data-save>Save shot</button><button class="btn small ghost" data-drop>Discard</button></div>
      <p class="small" data-out></p></div>`; }).join('')}
    <details class="rxok"><summary>Screen units</summary><label class="f">Distances on the RangeX screen are in<select id="rxUnit"><option value="m">metres</option><option value="yd">yards</option></select></label></details>
    ${rxPending.length > 1 ? '<div class="row"><button class="btn primary" id="rxAll">Save all shots</button></div>' : ''}`;
  wireFlip(card); showPics(card);
  $('#rxUnit').value = settings.rxMetres === false ? 'yd' : 'm';
  $('#rxUnit').addEventListener('change', e => { settings.rxMetres = e.target.value === 'm'; saveKV('settings', settings); });
  const collect = el => {
    const r = rxPending[+el.dataset.i], vals = {};
    el.querySelectorAll('[data-k]').forEach(inp => { const v = rxRead(inp.dataset.k, inp.value); if (Number.isFinite(v)) vals[inp.dataset.k] = v; });
    return { r, vals, club: el.querySelector('[data-club]').value.trim() };
  };
  const save = async els => {
    const shots = [];
    for (const el of els) {
      const { r, vals, club } = collect(el);
      const out = el.querySelector('[data-out]');
      if (!club) { out.innerHTML = '<span class="bad">Enter the club (for a wedge, its loft: 56).</span>'; return false; }
      if (!Number.isFinite(vals.carry) && !Number.isFinite(vals.total)) { out.innerHTML = '<span class="bad">Enter the carry at least.</span>'; return false; }
      const bad = screen.checks(vals);
      if (bad.size && el.dataset.ok !== '1') { el.dataset.ok = '1'; out.innerHTML = `<span class="bad">These don't add up: ${esc([...bad].map(k => RX_ROWS.find(x => x[0] === k)[1]).join(', '))}. Check them, or press save again to keep them as they are.</span>`; return false; }
      const nc = imp.normClub(club);
      if (/^\d{2}°$/.test(nc)) settings.rxWedge = club; else if (/H$/.test(nc)) settings.rxHybrid = club;
      shots.push({ r, shot: { ...screen.toShot(vals, { club: nc, metres: settings.rxMetres !== false, date: imp.dayKey(r.date) }), ...(r.pic ? { pic: r.pic } : {}) } });
    }
    const m = imp.mergeRange(rangeSessions, shots.map(x => x.shot), { name: 'RangeX', uid });
    rangeSessions = m.sessions; await saveKV('range', rangeSessions); await saveKV('settings', settings);
    rxPending = rxPending.filter(r => !shots.some(x => x.r === r)); await saveKV('rxPending', rxPending);
    toast([m.added && (m.added === 1 ? 'Saved 1 shot to Practice' : `Saved ${m.added} shots to Practice`), m.dupes && `${m.dupes} already saved`, m.updated && `updated the club on ${m.updated}`].filter(Boolean).join(', ') || 'Saved');
    drawRx(); return true;
  };
  card.querySelectorAll('.rxshot').forEach(el => {
    el.querySelector('[data-save]').addEventListener('click', () => save([el]));
    el.querySelector('[data-drop]').addEventListener('click', async e => {
      const b = e.target; if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to discard'; return; }
      rxPending.splice(+el.dataset.i, 1); await saveKV('rxPending', rxPending); drawRx();
    });
    el.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { delete el.dataset.ok; inp.closest('.f')?.classList.remove('rxwarn'); }));
  });
  $('#rxAll')?.addEventListener('click', () => save([...card.querySelectorAll('.rxshot')]));
}

// ---------------- Google Drive videos ----------------
const driveReady = () => !!(driveCfg && driveCfg.clientId && driveCfg.folderId);
const driveTokenOk = () => !!(driveCfg && driveCfg.token && driveCfg.exp > Date.now());
const driveRedirect = () => location.origin + location.pathname;
async function driveSignIn(after) {
  driveCfg.state = uid() + uid(); driveCfg.after = after;
  await saveKV('drive', driveCfg);
  location.assign(gdrive.authUrl({ clientId: driveCfg.clientId, redirect: driveRedirect(), state: driveCfg.state }));
}
// Google sends the user back to the app with the sign-in in the address; take it, then clean the address.
async function driveReturn() {
  const back = gdrive.readReturn(location.hash);
  if (!back) return;
  const after = driveCfg?.after || 'analyze';
  history.replaceState(null, '', location.pathname + location.search + '#' + after);
  if (!driveCfg || !back.state || back.state !== driveCfg.state) { toast('That Google sign-in did not come from this app. Try again.'); return; }
  driveCfg.state = '';
  if (back.error) { driveCfg.error = back.error; await saveKV('drive', driveCfg); return; }
  Object.assign(driveCfg, { token: back.token, exp: back.exp, error: '' });
  if (!driveCfg.folderId && driveCfg.folderInput) {
    const f = await gdrive.findFolder(driveCfg.token, driveCfg.folderInput);
    if (f.error) driveCfg.error = f.error;
    else { Object.assign(driveCfg, { folderId: f.id, folderName: f.name }); toast(`Connected to ${f.name}`); }
  }
  await saveKV('drive', driveCfg);
}
const fmtSize = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
const fmtDur = ms => { const t = Math.round(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const drv = { files: null, all: false, club: {}, off: {}, got: {}, url: {}, open: null }; // the folder's list for this visit, choices per video, videos downloaded to watch
async function drawDrive(refresh) {
  const box = $('#drvList'); if (!box) return;
  if (!driveTokenOk()) {
    box.innerHTML = `${driveCfg.error ? `<p class="qfb bad">${esc(driveCfg.error)}</p>` : ''}<p class="muted small">Sign in to Google to see new videos in this folder (the sign-in lasts an hour).</p><button class="btn primary" id="drvSign">Sign in to Google</button>`;
    $('#drvSign').addEventListener('click', () => driveSignIn('analyze'));
    return;
  }
  if (!drv.files || refresh) {
    box.innerHTML = '<p class="muted small">Looking for videos…</p>';
    const r = await gdrive.listVideos(driveCfg.token, driveCfg.folderId);
    if (r.error) {
      if (r.expired) driveCfg.token = '';
      driveCfg.error = r.error; await saveKV('drive', driveCfg);
      drv.files = null; return drawDrive();
    }
    drv.files = r.files;
    if (driveCfg.error) { driveCfg.error = ''; saveKV('drive', driveCfg); }
    if (!$('#drvList')) return;
  }
  const seen = f => driveCfg.done?.[f.id] && !(f.photo && driveCfg.unread?.[f.name] < READER) ? 'analysed' : driveCfg.hidden?.[f.id] ? 'hidden' : '';
  const fresh = drv.files.filter(f => !seen(f)), shown = drv.all ? drv.files : fresh, old = drv.files.length - fresh.length;
  const pick = f => drv.club[f.id] || driveCfg.done?.[f.id]?.club || settings.club;
  box.innerHTML = `${shown.length ? `<p class="muted small">${fresh.length ? 'Tap a picture to watch the video. Pick the club for each one, untick any you want to skip, then analyse. Videos of the RangeX screen take the club shown on the screen.' : 'No new videos.'}${shown.some(f => f.photo) ? ' <span>Photos are read as pictures of the RangeX shot numbers and saved to Practice (the club from the screen; the one picked if it can\'t be read).</span>' : ''}${shown.some(f => f.photo && driveCfg.done?.[f.id] && !seen(f)) ? ' <b>Photos skipped before are listed again: the photo reader is better now.</b>' : ''}</p>
    <div class="vlist">${shown.map(f => `<div class="vrow" data-id="${esc(f.id)}">
      <button class="vthumb" data-watch aria-label="${f.photo ? 'See the photo' : 'Watch the video'}">${f.thumb ? `<img src="${esc(f.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}${f.photo ? '' : '<span class="vplayi" aria-hidden="true">▶</span>'}</button>
      <label class="check"><input type="checkbox" data-on ${drv.off[f.id] || seen(f) ? '' : 'checked'}><span><b>${esc(f.name)}</b><br><span class="muted small">${f.created ? esc(new Date(f.created).toLocaleString(i18n.locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })) : ''}${f.photo ? ' · <span class="tag">RangeX numbers photo</span>' : ''}${f.ms ? ' · ' + fmtDur(f.ms) : ''}${f.size ? ' · ' + fmtSize(f.size) : ''}${seen(f) ? ` · <span class="tag">${seen(f) === 'analysed' ? (f.photo ? 'Read' : 'Analysed') : 'Hidden'}</span>` : ''}</span></span></label>
      <div class="vctl"><select data-club aria-label="Club">${CLUB_LIST.map(c => `<option value="${c}"${c === pick(f) ? ' selected' : ''}>${c}</option>`).join('')}</select>${seen(f) ? '' : '<button class="btn small ghost" data-hide>Hide</button>'}</div><div class="vplay" hidden></div></div>`).join('')}</div>`
    : `<p class="muted small">${drv.files.length ? 'No new videos. Save swing videos to this folder and check again.' : 'This folder has no videos yet. Save swing videos to it (from the Google Drive app: + then Upload) and check again.'}</p>`}
    <div class="row">${shown.length ? '<button class="btn primary" id="drvGo"></button>' : ''}<button class="btn small" id="drvRe">Check again</button>${old ? `<button class="btn small ghost" id="drvAll">${drv.all ? 'Show only new videos' : `Show analysed and hidden (${old})`}</button>` : ''}</div>
    <p class="muted small">Big slow-motion clips take a while to download on mobile data. Videos are only read from Drive: the analysis runs on this phone.</p>`;
  const count = () => {
    const on = [...box.querySelectorAll('.vrow')].filter(r => r.querySelector('[data-on]').checked).map(r => drv.files.find(f => f.id === r.dataset.id));
    const n = on.length, p = on.filter(f => f?.photo).length, v = n - p, b = $('#drvGo');
    if (b) { b.textContent = !p ? (n === 1 ? 'Analyse 1 video' : `Analyse ${n} videos`) : !v ? (p === 1 ? 'Read 1 photo' : `Read ${p} photos`) : `Analyse ${v} video${v === 1 ? '' : 's'} and ${p} photo${p === 1 ? '' : 's'}`; b.disabled = !n; }
  };
  count();
  box.querySelectorAll('.vrow').forEach(row => {
    const id = row.dataset.id;
    row.querySelector('[data-on]').addEventListener('change', e => { drv.off[id] = !e.target.checked; count(); });
    row.querySelector('[data-club]').addEventListener('change', e => { drv.club[id] = e.target.value; });
    row.querySelector('[data-watch]').addEventListener('click', () => driveWatch(row, drv.files.find(f => f.id === id)));
    row.querySelector('img')?.addEventListener('error', e => e.target.remove());
    if (drv.open === id && drv.got[id]) driveWatch(row, drv.files.find(f => f.id === id), true);
    row.querySelector('[data-hide]')?.addEventListener('click', async () => { (driveCfg.hidden ||= {})[id] = 1; await saveKV('drive', driveCfg); drawDrive(); });
  });
  $('#drvRe').addEventListener('click', () => drawDrive(true));
  $('#drvAll')?.addEventListener('click', () => { drv.all = !drv.all; drawDrive(); });
  $('#drvGo')?.addEventListener('click', () => {
    const chosen = [...box.querySelectorAll('.vrow')].filter(r => r.querySelector('[data-on]').checked).map(r => ({ f: drv.files.find(f => f.id === r.dataset.id), club: r.querySelector('[data-club]').value }));
    if (chosen.length) driveAnalyse(chosen).finally(sendOutbox);
  });
}
// Play a Drive video in its row, so the club is easy to pick. Downloads it once; the analysis reuses the download.
async function driveWatch(row, f, reopen) {
  const box = row.querySelector('.vplay'); if (!box || !f) return;
  if (!reopen && drv.open === f.id && !box.hidden) { box.querySelector('video')?.pause(); box.hidden = true; drv.open = null; return; }
  view.querySelectorAll('.vplay').forEach(b => { if (b !== box) { b.querySelector('video')?.pause(); b.hidden = true; } });
  drv.open = f.id; box.hidden = false;
  if (!drv.got[f.id]) {
    if (drv.loading === f.id) return;
    if (!driveTokenOk()) return drawDrive();
    drv.loading = f.id;
    box.innerHTML = `<p class="muted small"><span>${f.photo ? 'Loading the photo…' : 'Loading the video…'}</span> <b>0%</b></p>`;
    const pct = box.querySelector('b');
    try { drv.got[f.id] = await gdrive.download(driveCfg.token, f, { onProgress: p => { pct.textContent = Math.round(p * 100) + '%'; } }); }
    catch (e) {
      box.innerHTML = `<p class="qfb bad">${esc(e.message || e)}</p>`;
      if (e.expired) { driveCfg.token = ''; saveKV('drive', driveCfg); }
      return;
    } finally { drv.loading = null; }
    if (drv.open !== f.id || !box.isConnected) return;
  }
  const url = drv.url[f.id] ||= URL.createObjectURL(drv.got[f.id]);
  if (f.photo) { box.innerHTML = `<img class="vphoto" src="${esc(url)}" alt="${esc(f.name)}">`; box.querySelector('img').addEventListener('error', () => { box.innerHTML = '<p class="muted small">This browser can\'t show this photo (iPhone HEIC photos open in Safari). It can still be read on the iPhone.</p>'; }); return; }
  box.innerHTML = `<video src="${esc(url)}" controls playsinline ${reopen ? '' : 'autoplay'} muted preload="metadata"></video>`;
}
const driveForget = id => { if (drv.url[id]) URL.revokeObjectURL(drv.url[id]); delete drv.url[id]; delete drv.got[id]; if (drv.open === id) drv.open = null; };

// Analyse the chosen Drive videos: one session per club, each video downloaded just before it is analysed.
async function driveAnalyse(chosen) {
  if (!driveTokenOk()) return drawDrive();
  view.querySelectorAll('.vplay video').forEach(v => v.pause());
  const groups = [];
  for (const c of chosen) { let g = groups.find(g => g.club === c.club); if (!g) groups.push(g = { club: c.club, items: [] }); g.items.push(c.f); }
  let lastId = null, made = 0, readAny = false;
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi], token = driveCfg.token;
    const files = g.items.map(f => ({ name: f.name, date: f.created, photo: !!f.photo, type: f.type, load: (onProgress, signal) => drv.got[f.id] ? Promise.resolve(drv.got[f.id]) : gdrive.download(token, f, { onProgress, signal }) }));
    const res = await run(files, { club: g.club, stay: true, title: groups.length > 1 ? g.club : '', keepLog: gi > 0 });
    if (res === 'busy') return;
    if (res === 'cancelled' || res === 'error') break;
    const sid = res.startsWith('done:') ? res.slice(5) : null;
    if (res === 'read') readAny = true;
    if (sid) { lastId = sid; made++; }
    // a photo this browser couldn't open stays new, so it can be read on the phone
    for (const f of g.items) { if (f.photo && runLog.some(x => x.photo && x.video === f.name && x.error)) continue; (driveCfg.done ||= {})[f.id] = { at: Date.now(), session: sid, club: g.club }; driveForget(f.id);
      if (f.photo) { if (runLog.some(x => x.photo && x.video === f.name && !x.shot && !x.asked)) (driveCfg.unread ||= {})[f.name] = READER; else if (driveCfg.unread) delete driveCfg.unread[f.name]; } }
    await saveKV('drive', driveCfg);
  }
  drawMissed();
  if (readAny) { if ($('#drvList')) drawDrive(); drawRx(); $('#rxCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (lastId) toast(made > 1 ? `${made} sessions saved; open them from Progress` : 'Swing session saved; open it from Progress'); return; }
  if (!lastId) { if ($('#drvList')) drawDrive(); return; }
  if (runLog.length > 1 && (!location.hash || location.hash === '#analyze')) { paintJob(); $('#job')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (!location.hash || location.hash === '#analyze') location.hash = made > 1 ? 'progress' : 'session-' + lastId;
  else toast('Analysis finished: open it from Progress.');
  if (made > 1) toast(`${made} sessions saved, one per club`);
}

let practiceView = { mode: 'day', last: 5, club: null };
function renderPractice(fromSync) {
  // opening the tab syncs quietly when sync is set up and the last sync is over 10 minutes old
  if (!fromSync && syncCfg?.token && !(Date.now() - (syncCfg.tried || 0) < 600000)) syncNow().then(m => { if (location.hash === '#practice') { if (m.added || resultMsg(m.coach)) toast(syncMsg(m)); renderPractice(true); } });
  if (!rangeSessions.some(r => r.shots && r.shots.length)) {
    view.innerHTML = `<h1>Practice</h1><div class="card empty"><h2>No practice shots yet</h2><p class="muted">Add your RangeX (or other launch-monitor) shots and this page shows, club by club, where they land, how you strike it, your face and path, and what to work on.</p><a class="btn primary" href="#data">Import practice data</a>${syncLine()}</div>`;
    wireSync(() => renderPractice(true));
    return;
  }
  if (practiceView.mode === 'day') return renderDays();
  const all = practiceReport(rangeSessions, settings.handed);
  const lastOpts = [[1, 'Last session'], [5, 'Last 5 sessions'], [0, 'All']].filter(([n]) => n === 0 || n === 1 || all.sessions > n);
  if (!lastOpts.some(([n]) => n === practiceView.last)) practiceView.last = all.sessions > 1 ? 0 : 1;
  const rep = practiceReport(rangeSessions, settings.handed, { last: practiceView.last });
  if (!rep.clubs.some(c => c.club === practiceView.club)) practiceView.club = (rep.clubs.find(c => c.club !== 'Unknown') || rep.clubs[0])?.club;
  const c = rep.clubs.find(x => x.club === practiceView.club);
  const f = (v, d = 0) => Number.isFinite(v) ? v.toFixed(d) : '–';
  const pm = (st, d = 0) => Number.isFinite(st.mean) ? `${f(st.mean, d)}${Number.isFinite(st.sd) ? ` <small>±${f(st.sd, d)}</small>` : ''}` : '–';
  const side = st => Number.isFinite(st.mean) ? `${f(Math.abs(st.mean))} ${st.mean > 0.5 ? 'R' : st.mean < -0.5 ? 'L' : ''}${Number.isFinite(st.sd) ? ` <small>±${f(st.sd)}</small>` : ''}` : '–';
  const flip = settings.handed === 'left' ? -1 : 1, T = TARGETS[c.kind] || {};
  // distances shown in the units setting (stored in yards)
  const k = metres() ? 0.9144 : 1, kv = v => Number.isFinite(v) ? v * k : v;
  const cvStat = st => st ? { ...st, mean: kv(st.mean), sd: kv(st.sd) } : st;
  const cvShot = x => ({ ...x, carry: kv(x.carry), total: kv(x.total), side: kv(x.side) });
  const shotsU = c.shots.map(cvShot);
  // gap notes only between clubs next to each other in your bag (a gap to a club you didn't hit that day isn't a gap)
  const bag = clubs.map(x => imp.normClub(x.club)).filter(Boolean), nextInBag = (a, b) => { const i = bag.indexOf(imp.normClub(a)), j = bag.indexOf(imp.normClub(b)); return i >= 0 && j >= 0 && Math.abs(i - j) === 1; };
  const gapNotes = rep.gaps.filter(g => g.gap < 6 || (g.gap > 18 && nextInBag(g.from, g.to)));
  view.innerHTML = `<h1>Practice</h1>
  <p class="muted"><span>${rep.total} shots from ${rep.sessions} session${rep.sessions === 1 ? '' : 's'}</span>${rep.lastDate ? ` · <span>Latest session</span> <span>${fmtDate(rep.lastDate)}</span>` : ''}<br><span class="small">Distances in ${metres() ? 'metres' : 'yards'}, speeds in mph.</span></p>
  ${syncLine()}
  ${modeSeg()}
  ${lastOpts.length > 1 ? `<div class="seg" id="prLast" style="margin-bottom:12px">${lastOpts.map(([n, l]) => `<button data-n="${n}" class="${n === practiceView.last ? 'on' : ''}" aria-pressed="${n === practiceView.last}">${l}</button>`).join('')}</div>` : ''}
  <section class="card"><h3>Your clubs</h3>${charts.gapping(rep.clubs.map(x => ({ ...x, stats: { ...x.stats, carry: cvStat(x.stats.carry), total: cvStat(x.stats.total) } })))}
    <p class="muted small">Bar = average carry, whisker = ± one standard deviation, orange tick = total with roll.</p>
    ${gapNotes.map(g => `<p class="small"><b>${esc(g.from)} → ${esc(g.to)}</b> <span>${esc(unitsText(g.gap < 6 ? `Only ${g.gap} yd apart: check lofts or strike.` : `${g.gap} yd apart: a stock three-quarter shot with the longer club could fill the gap.`))}</span></p>`).join('')}
    <div class="clubpick" id="prClub" role="group" aria-label="Club">${rep.clubs.map(x => `<button data-c="${esc(x.club)}" class="${x.club === c.club ? 'on' : ''}" aria-pressed="${x.club === c.club}"><b>${esc(x.club)}</b><span>${x.n} shot${x.n === 1 ? '' : 's'}</span>${x.work.length ? `<i class="bad">${x.work.length} to work on</i>` : x.good.length ? '<i class="ok">Looking good</i>' : ''}</button>`).join('')}</div>
  </section>
  <section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(c.club)}</h2><span class="muted small">${c.n} shot${c.n === 1 ? '' : 's'}</span></div>
    ${c.club === 'Unknown' ? '<p class="qfb bad">These shots have no club. Load them again on the Import page with the club filled in and they move to the right club.</p>' : ''}
    ${c.early ? `<p class="muted small">Early read: ${c.n} shot${c.n === 1 ? '' : 's'}. Ten or more of one club give a reliable picture.</p>` : ''}
    <div class="tiles">
      <div><span>Carry</span><b>${pm(cvStat(c.stats.carry))}</b></div>
      <div><span>Offline</span><b>${side(cvStat(c.stats.side))}</b></div>
      <div><span>Smash</span><b>${f(c.stats.smash.mean, 2)}</b>${T.smash ? `<small>target ${T.smash[0].toFixed(2)}+</small>` : ''}</div>
      <div><span>Club speed</span><b>${pm(c.stats.clubSpeed)}</b></div>
      <div><span>Path / face</span><b>${f(c.stats.path.mean, 1)}° / ${f(c.stats.face.mean, 1)}°</b></div>
      <div><span>Attack</span><b>${f(c.stats.attack.mean, 1)}°</b></div>
    </div>
    ${c.flagged.length ? `<p class="muted small">${c.flagged.length} shot${c.flagged.length === 1 ? '' : 's'} had club numbers the launch monitor clearly misread (${esc(c.flagged[0].why)}); only ${c.flagged.length === 1 ? 'its' : 'their'} ball flight is used.</p>` : ''}
    <div class="gw">
      <div><h3 class="good">Doing well</h3>${c.good.length ? c.good.map(g => `<details><summary>${esc(g.title)}</summary><p>${esc(unitsText(g.text))}</p></details>`).join('') : '<p class="muted small">Nothing at target level yet.</p>'}</div>
      <div><h3 class="bad">Work on</h3>${c.work.length ? c.work.map(w => `<details><summary>${esc(w.title)}</summary><p>${esc(unitsText(w.text))}</p>${drillHTML({ feel: w.feel, drill: unitsText(w.drill), check: unitsText(w.check) })}</details>`).join('') : '<p class="muted small">Nothing stands out. Keep it sharp.</p>'}</div>
    </div>
  </section>
  <section class="grid pcharts">
    ${(x => x ? `<div class="card"><h3>Where they land</h3>${x}<p class="muted small">Seen from above. Dashed ellipse = where most shots land; cross = average. Darker dots are the latest session.</p></div>` : '')(charts.dispersion(shotsU, { unit: U() }))}
    ${(x => x ? `<div class="card"><h3>Face and path</h3>${x}<p class="muted small">On the dashed line the face matches the path and the ball flies straight along it. The further a dot sits from the line, the more the ball curves.</p></div>` : '')(charts.facePath(c.shots, { flip }))}
    ${(x => x ? `<div class="card"><h3>Strike</h3>${x}<p class="muted small">Green band = centred strike. Dots below it hit off-centre; red dots are well off-centre.</p></div>` : '')(charts.strike(c.shots, T.smash))}
    ${(x => x ? `<div class="card"><h3>Launch and spin</h3>${x}</div>` : '')(T.spin ? charts.launchSpin(c.shots, { spin: T.spin, launch: T.launch }) : '')}
    ${(x => x ? `<div class="card"><h3>Carry by session (${U()})</h3>${x}</div>` : '')(charts.sessionTrend(shotsU, 'carry', { label: 'Carry by session' }))}
    ${(x => x ? `<div class="card"><h3>Smash by session</h3>${x}</div>` : '')(charts.sessionTrend(c.shots, 'smash', { label: 'Smash by session', band: T.smash ? T.smash[0] : null, digits: 2 }))}
  </section>
  <div class="row" style="gap:8px"><a class="btn small" href="#plan">See your overall verdict</a><a class="btn small" href="#data">Add practice shots</a></div>`;
  wireMode();
  $('#prLast')?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; practiceView.last = +b.dataset.n; renderPractice(); });
  wireSync(() => renderPractice(true));
  $('#prClub').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; practiceView.club = b.dataset.c; renderPractice(); });
}

// ---------------- Practice, day by day ----------------
const modeSeg = () => `<div class="seg wide" id="prMode">${[['day', 'By day'], ['club', 'By club']].map(([m, l]) => `<button data-m="${m}" class="${m === practiceView.mode ? 'on' : ''}" aria-pressed="${m === practiceView.mode}">${l}</button>`).join('')}</div>`;
const wireMode = () => $('#prMode')?.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; practiceView.mode = b.dataset.m; renderPractice(true); });
const MARK = { strike: 'Strike', direction: 'Direction', distance: 'Distance control' };
const DAY_WORD = { good: ['Strong day', 'ok'], ok: ['Mixed day', 'warn'], work: ['Tough day', 'bad'], '': ['Few shots', ''] };
const dayName = d => new Date(d.key + 'T12:00').toLocaleDateString(i18n.locale(), { weekday: 'short', month: 'short', day: 'numeric' });
const toCheck = d => d.shots.filter(s => !s.okd && (Object.keys(wayOff(s)).length || (s.missing?.length && !claudeOn()))).length;
const marksHTML = d => `<div class="dmarks">${Object.entries(d.marks).filter(([, m]) => m.n).map(([k, m]) => `<div class="dm ${m.level}"><span>${MARK[k]}</span><i><b style="width:${Math.max(4, Math.round(m.pct * 100))}%"></b></i><em>${m.hit}/${m.n}</em></div>`).join('')}</div>`;
function renderDays() {
  const days = practiceDays(rangeSessions, settings.handed);
  const card = d => { const n = toCheck(d), [w, t] = DAY_WORD[d.level];
    return `<a class="card daycard" href="#day-${d.key}"><div class="dh"><h3>${esc(dayName(d))}</h3><span class="tag ${t}">${w}</span></div>
      <p class="muted small"><span>${d.n} shot${d.n === 1 ? '' : 's'}</span> · <span>${esc(d.clubs.map(c => c.club).join(', '))}</span></p>${marksHTML(d)}
      ${n ? `<p class="small"><span class="tag warn">${n === 1 ? '1 shot to check' : `${n} shots to check`}</span></p>` : ''}</a>`; };
  view.innerHTML = `<h1>Practice</h1>${syncLine()}${modeSeg()}${days.map(card).join('')}
  <div class="row"><a class="btn small" href="#data">Add practice shots</a></div>`;
  wireSync(() => renderPractice(true)); wireMode();
}
function renderDay(key, open = null) {
  const days = practiceDays(rangeSessions, settings.handed), i = days.findIndex(d => d.key === key), d = days[i];
  if (!d) { location.hash = 'practice'; return; }
  const [w, t] = DAY_WORD[d.level], k = metres() ? 0.9144 : 1, f = (v, n = 0) => Number.isFinite(v) ? v.toFixed(n) : '–';
  const lr = v => !Number.isFinite(v) ? '–' : Math.abs(v) < 0.05 ? '0°' : `${Math.abs(v).toFixed(1)}°${v < 0 ? 'L' : 'R'}`;
  const delta = (v, n, min, unit, up = true) => !Number.isFinite(v) || Math.abs(v) < min ? '' : ` <em class="dl ${(v > 0) === up ? 'up' : 'dn'}">${v > 0 ? '▲' : '▼'}${Math.abs(v).toFixed(n)}${unit}</em>`;
  const pts = (list, cls, none) => list.length ? list.map(x => `<details><summary><span>${esc(x.title)}</span> <span class="tag">${esc(x.club)}</span></summary><p>${esc(unitsText(x.text))}</p>${x.drill ? drillHTML({ feel: x.feel, drill: unitsText(x.drill), check: unitsText(x.check) }) : ''}</details>`).join('') : `<p class="muted small">${none}</p>`;
  const row = (s, j) => { const odd = s.okd ? {} : wayOff(s), n = Object.keys(odd).length, miss = !s.okd && s.missing?.length;
    return `<div class="shotr${n ? ' odd' : ''}"><button data-shot="${j}" aria-expanded="${open === j}"><b>${esc(s.club || '?')}</b><span>${Number.isFinite(s.carry) ? `${dist(s.carry)} ${U()}` : Number.isFinite(s.total) ? `${dist(s.total)} ${U()} <small>total</small>` : '–'}</span><span>${f(s.smash, 2)}</span><span>${lr(s.launchDir)}</span><i>${s === d.best ? '★' : n ? '!' : miss ? '…' : ''}</i></button>
      ${n ? `<p class="small bad">${Object.entries(odd).map(([q, why]) => `<b>${esc((RX_ROWS.find(x => x[0] === q) || [q, q])[1])}</b> <span>${esc(why)}</span>`).join(' ')}</p>` : ''}
      ${open === j ? editor(s) : ''}</div>`; };
  const editor = s => `<div class="shoted">${s.pic ? picHTML(s.pic) : s.link ? '' : '<p class="muted small">No picture saved for this shot. Read its photo again to add one.</p>'}<div class="rxgrid"><label class="f">Club<input data-club value="${esc(s.club || '')}" autocapitalize="off"></label>${RX_ROWS.filter(([q]) => q !== 'sideSpin').map(([q, label, unit]) => `<label class="f${s.missing?.includes(q) || wayOff(s)[q] ? ' rxwarn' : ''}"><span>${esc(label)}</span>${rxInput(q, unit === 'dist' && Number.isFinite(s[q]) ? s[q] * k : s[q], unit)}</label>`).join('')}</div>
      <div class="row"><button class="btn primary" data-keep>Save</button>${Object.keys(wayOff(s)).length && !s.okd ? '<button class="btn small" data-okd>The numbers are right</button>' : ''}<button class="btn small ghost danger" data-del>Delete shot</button></div></div>`;
  view.innerHTML = `<p><a class="back" href="#practice">← Practice</a></p>
  <section class="card"><div class="dh"><h1>${esc(dayName(d))}</h1><span class="tag ${t}">${w}</span></div>
    <p class="muted small"><span>${d.n} shot${d.n === 1 ? '' : 's'}</span> · <span>${esc(d.clubs.map(c => `${c.club} ×${c.n}`).join(', '))}</span></p>
    ${marksHTML(d)}
    ${d.top || d.low ? `<p class="dsay">${d.top ? `<span>Best part:</span> <b>${MARK[d.top]}</b>` : ''}${d.top && d.low ? ' · ' : ''}${d.low ? `<span>Needs work:</span> <b>${MARK[d.low]}</b>` : ''}</p>` : ''}
    <details class="small"><summary>How this is counted</summary><p>Strike: smash factor at least near the target for that club. Direction: the ball started within 4° of the target line and the face was within 4° of the path. Distance control: carry within 7% of your middle shot with the same club, for clubs with three or more shots.</p></details>
  </section>
  <section class="card"><div class="gw"><div><h3 class="good">Went well</h3>${pts(d.good, 'good', 'Nothing at target level yet.')}</div><div><h3 class="bad">Work on</h3>${pts(d.work, 'bad', 'Nothing stands out. Keep it sharp.')}</div></div></section>
  <section class="card"><h3>By club</h3><table class="bstab"><thead><tr><th>Club</th><th>Carry</th><th>Smash</th><th>Face to path</th></tr></thead><tbody>${d.clubs.map(c => { const v = d.versus[c.club] || {};
    return `<tr><td><b>${esc(c.club)}</b> <small>×${c.n}</small></td><td class="num">${Number.isFinite(c.stats.carry.mean) ? `${dist(c.stats.carry.mean)} ${U()}` : '–'}${delta(v.carry * k, 0, 1, '').replace(/dl (up|dn)/, 'dl')}</td><td class="num">${f(c.stats.smash.mean, 2)}${delta(v.smash, 2, 0.015, '')}</td><td class="num">${lr(c.stats.faceToPath.mean)}${delta(v.curve, 1, 0.5, '°', false)}</td></tr>`; }).join('')}</tbody></table>
    ${Object.keys(d.versus).length ? '<p class="muted small">Arrows: change from the last day you hit that club. Green is better, red is worse.</p>' : ''}</section>
  ${(x => x ? `<section class="card"><h3>Face and path</h3>${x}<p class="muted small">On the dashed line the ball flies straight. The further from it, the more it curves.</p></section>` : '')(d.n >= 3 ? charts.facePath(d.shots.filter(s => !wayOff(s).faceToPath), { flip: settings.handed === 'left' ? -1 : 1 }) : '')}
  <section class="card"><h3>Every shot</h3><p class="muted small">Tap a shot to see or change its numbers. ★ is the best strike and line of the day.</p>
    <div class="shotr head"><span>Club</span><span>Carry</span><span>Smash</span><span>Start line</span><i></i></div>${d.shots.map(row).join('')}</section>
  <div class="row daynav">${days[i + 1] ? `<a class="btn small" href="#day-${days[i + 1].key}">← ${esc(dayName(days[i + 1]))}</a>` : ''}${days[i - 1] ? `<a class="btn small" href="#day-${days[i - 1].key}">${esc(dayName(days[i - 1]))} →</a>` : ''}</div>`;
  const again = o => { const y = scrollY; renderDay(key, o); scrollTo(0, y); };
  view.querySelectorAll('[data-shot]').forEach(b => b.addEventListener('click', () => again(open === +b.dataset.shot ? null : +b.dataset.shot)));
  const ed = view.querySelector('.shoted'), s = d.shots[open]; if (!ed || !s) return;
  wireFlip(ed); showPics(ed, metres() === (settings.rxMetres !== false) || metres());
  const store_ = async msg => { await saveKV('range', rangeSessions); toast(msg); if (practiceDays(rangeSessions).some(x => x.key === key)) again(null); else location.hash = 'practice'; };
  ed.querySelector('[data-keep]').addEventListener('click', () => {
    const bad = [...ed.querySelectorAll('[data-k]')].find(x => x.value.trim() && !Number.isFinite(rxRead(x.dataset.k, x.value)));
    if (bad) { toast('That isn\'t a number: use 1.5L, 1.5R or -2.4'); bad.focus(); return; }
    s.id ||= imp.shotId(s); // the shot keeps its name, so a later answer from Claude still finds it
    const mine = new Set(s.edited || []);
    ed.querySelectorAll('[data-k]').forEach(x => { const q = x.dataset.k, far = ['carry', 'total', 'height'].includes(q), was = far && Number.isFinite(s[q]) ? s[q] * k : s[q]; if (x.value.trim() === rxShow(q, was)) return;
      const v = rxRead(q, x.value); if (Number.isFinite(v)) s[q] = far ? +(v / k).toFixed(1) : v; else delete s[q]; mine.add(q); });
    const club = imp.normClub(ed.querySelector('[data-club]').value.trim()); if (club && club !== s.club) { s.club = club; s.clubBy = 'you'; }
    s.edited = [...mine]; if (s.missing) { s.missing = s.missing.filter(q => !Number.isFinite(s[q])); if (!s.missing.length) delete s.missing; }
    store_('Saved');
  });
  ed.querySelector('[data-okd]')?.addEventListener('click', () => { s.okd = 1; store_('Saved'); });
  ed.querySelector('[data-del]').addEventListener('click', e => { const b = e.target; if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to delete'; return; }
    rangeSessions = rangeSessions.map(r => ({ ...r, shots: r.shots.filter(x => x !== s) })).filter(r => r.shots.length); store_('Shot deleted'); });
}

// ---------------- Course (Arccos) ----------------
// Arccos stats, club distances and backups (they had their own Course tab; now part of Data & settings).
function courseHTML() {
  return {
  stats: `<details class="card fold"><summary><div><h3>Your Arccos numbers</h3><span class="muted">${stats._updated ? 'Last updated ' + fmtDate(stats._updated) + ' · tap to edit' : 'Type them in instead of pasting'}</span></div></summary>
    <p class="muted small">Arccos doesn't offer a public way for other apps to read your data, so copy these from the Arccos app (Analyze → Strokes Gained, Driving and Putting). They save as you type and feed your plan.</p>
    <div class="opts" id="stats">${STAT_FIELDS.map(f => `<label class="f">${esc(f.label)}<input type="number" inputmode="decimal" step="${f.step}" data-k="${f.id}" value="${Number.isFinite(stats[f.id]) ? stats[f.id] : ''}"></label>`).join('')}</div>
    <p class="muted small" id="statsSaved">${stats._updated ? 'Last updated ' + fmtDate(stats._updated) : ''}</p></details>`,
  clubs: `<section class="card"><h3>Club distances</h3><p class="muted small">From Arccos Smart Distance (carry and total, in yards). You can also paste lines like <code>7i, 155, 165</code>.</p>
    <div class="scroll"><table><thead><tr><th>Club</th><th>Carry</th><th>Total</th></tr></thead><tbody id="clubs"></tbody></table></div>
    <div class="row" style="margin-top:10px"><button class="btn small" id="addClub">Add club</button><button class="btn small" id="paste">Paste list</button></div>
    <div id="pasteBox" hidden><p></p><textarea id="pasteText" rows="6" style="width:100%;font:inherit;padding:10px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)" placeholder="Driver, 245, 265&#10;7i, 155, 165"></textarea><button class="btn small primary" id="pasteGo">Import</button></div></section>`,
  backup: `<section class="card"><h3>Backup</h3><p class="muted small">Everything stays on this device. Back it up or move it to another device with a file.</p>
    <div class="row"><button class="btn small" id="exp">Export backup</button><label class="btn small">Import backup<input type="file" id="imp" accept="application/json"></label><button class="btn small danger" id="wipe">Delete everything</button></div></section>
  <p class="muted small">Golfer model: MakeHuman (CC0). Checked against recorded swings: The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.</p><p class="muted small">Range photo: Spruit Sunrise, Poly Haven (CC0).</p>` };
}
function wireCourse() {

  const drawClubs = () => {
    $('#clubs').innerHTML = clubs.map((c, i) => `<tr><td><input data-i="${i}" data-f="club" value="${esc(c.club)}"></td><td><input data-i="${i}" data-f="carry" type="number" inputmode="numeric" value="${esc(c.carry)}"></td><td><input data-i="${i}" data-f="total" type="number" inputmode="numeric" value="${esc(c.total)}"></td></tr>`).join('');
  };
  const drawInsights = () => {};
  drawClubs();
  $('#stats').addEventListener('input', e => {
    const k = e.target.dataset.k; if (!k) return;
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v)) stats[k] = v; else delete stats[k];
    stats._updated = Date.now(); saveKV('stats', stats); drawInsights();
    $('#statsSaved').textContent = 'Saved';
  });
  $('#clubs').addEventListener('input', e => { const i = +e.target.dataset.i, f = e.target.dataset.f; if (!clubs[i]) return; clubs[i][f] = e.target.value; saveKV('clubs', clubs); });
  $('#addClub').addEventListener('click', () => { clubs.push({ club: '', carry: '', total: '' }); drawClubs(); saveKV('clubs', clubs); });
  $('#paste').addEventListener('click', () => { $('#pasteBox').hidden = !$('#pasteBox').hidden; });
  $('#pasteGo').addEventListener('click', () => {
    const lines = $('#pasteText').value.split(/\n/).map(l => l.split(/[,\t;]+/).map(x => x.trim())).filter(p => p[0] && p[1]);
    for (const [club, carry, total] of lines) {
      const ex = clubs.find(c => c.club.toLowerCase() === club.toLowerCase());
      if (ex) Object.assign(ex, { carry, total: total || '' }); else clubs.push({ club, carry, total: total || '' });
    }
    saveKV('clubs', clubs); drawClubs(); toast(`Imported ${lines.length} clubs`); $('#pasteBox').hidden = true;
  });
  $('#exp').addEventListener('click', async () => {
    const quiz = await store.get('kv', 'quiz').catch(() => null);
    const data = { app: 'swing-lab', version: 2, exported: Date.now(), settings, stats, clubs, sessions, range: rangeSessions, quiz };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    a.download = `swing-lab-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  });
  $('#imp').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.app !== 'swing-lab') throw new Error('Not a Swing Lab backup');
      if (d.stats) { stats = d.stats; await saveKV('stats', stats); }
      if (d.clubs) { clubs = d.clubs; await saveKV('clubs', clubs); }
      if (Array.isArray(d.range)) { for (const r of d.range) if (!rangeSessions.some(x => x.id === r.id)) rangeSessions.push(r); await saveKV('range', rangeSessions); }
      if (d.quiz && !(await store.get('kv', 'quiz').catch(() => null))) await saveKV('quiz', d.quiz);
      for (const s of d.sessions || []) { if (!sessions.some(x => x.id === s.id)) { await store.put('sessions', s); sessions.push(s); } }
      sessions.sort((a, b) => b.date - a.date);
      toast('Backup imported'); renderData();
    } catch (err) { toast('Could not import: ' + err.message); }
  });
  $('#wipe').addEventListener('click', async () => {
    const b = $('#wipe');
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again: deletes all sessions, videos and stats'; return; }
    indexedDB.deleteDatabase('swing-lab'); location.hash = 'analyze'; location.reload();
  });
}

// ---------------- Import: Arccos + practice data ----------------
const ARCCOS_GUIDE = [
  ['Strokes Gained overview', 'Your handicap and strokes gained for Driving, Approach, Short Game (chipping) and Putting. This is the most important one: it decides how your plan splits time between swing and short game.'],
  ['Driving', 'Fairways hit %, missed left %, missed right %, and average driving distance. The miss pattern tells the coach which way your swing fault sends the ball.'],
  ['Approach', 'Greens in regulation (GIR) %.'],
  ['Short game', 'Up & down (scrambling) %.'],
  ['Putting', 'Putts per round.'],
  ['Smart Distance (club distances)', 'Each club with its distance. Used to compare your range and course distances.'],
];

let pendingArccos = null, pendingShots = null;

function renderData() {
  const ins = practiceInsights(rangeSessions, settings.handed);
  const C = courseHTML();
  view.innerHTML = `<h1>Data &amp; settings</h1>
  <p class="muted">Connections, your Arccos stats and club distances, app settings and backups. Everything stays on this device, except what you connect below.</p>
  <nav class="scroll jump">${[['set', 'Settings'], ['syncCard', 'Data repo'], ['claudeCard', 'Claude'], ['drvSetup', 'Google Drive'], ['arc', 'Arccos'], ['clubsCard', 'Clubs'], ['pract', 'Practice shots'], ['help', 'Something wrong?']].map(([i, t]) => `<a href="#data" data-jump="${i}">${t}</a>`).join('')}</nav>

  <section class="card" id="set"><h2>App settings</h2><div class="opts">
    <label class="f">Distances in<select id="s-units"><option value="m">metres</option><option value="yd">yards</option></select></label>
    <label class="f">You swing<select id="s-hand"><option value="right">Right-handed</option><option value="left">Left-handed</option></select></label>
    <label class="f">Tracking accuracy<select id="s-q"><option value="full">Standard (faster)</option><option value="heavy">High (slower, best for slow-motion)</option></select></label></div>
    <p></p><label class="check"><input type="checkbox" id="s-save"> Keep swing videos on this device for playback</label></section>
  <section class="card" id="syncCard"><h2>Sync from your data repo</h2>
    <p class="muted">Pull the shots your RangeX analyst saves in your private GitHub repo straight into the Practice tab. The app uses an access token you make, for that one repo only. The key stays on this phone and is not included in backups.</p>
    ${syncCfg && syncCfg.token ? `<p><b>${esc(syncCfg.repo)}</b> <span class="muted small">${esc(syncCfg.path)}</span></p>${syncLine()}
      <p class="muted small">The Practice tab syncs by itself when you open it (at most every 10 minutes). Shots you delete here come back on the next sync unless they are also removed from the file in your repo.</p>
      <div class="row"><button class="btn small" id="syncEdit">Change settings</button> <button class="btn small danger" id="syncOff">Disconnect</button></div>
` : ''}
    <div id="syncForm" ${syncCfg && syncCfg.token ? 'hidden' : ''}>
      <div class="opts"><label class="f">Repo<input id="syRepo" placeholder="owner/name" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(syncCfg?.repo || '')}"></label>
      <label class="f">File<input id="syPath" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(syncCfg?.path || repoSync.DEFAULT_PATH)}"></label>
      <label class="f">Access token<input id="syTok" type="password" autocomplete="off" placeholder="github_pat_…"></label></div>
      <div class="row"><button class="btn primary" id="syGo">Connect and sync</button></div>
      <div id="syOut"></div>
      <details><summary>How to make the access token (2 minutes)</summary><ol>
        <li>On github.com, open Settings, then Developer settings, Personal access tokens, Fine-grained tokens, and Generate new token.</li>
        <li>Name it Swing Lab and pick an expiry, for example one year.</li>
        <li>Under Repository access choose Only select repositories, and pick your data repo.</li>
        <li>Under Permissions, Repository permissions, set Contents to Read and write (Claude coach needs it; Read-only still syncs shots). Leave everything else at No access.</li>
        <li>Generate the token, copy it (it starts with github_pat_) and paste it above.</li>
      </ol><p class="muted small">The token only opens that one repo. If you lose your phone, delete the token on GitHub.</p></details>
    </div>
  </section>

  <section class="card" id="claudeCard"><h2>Claude coach</h2>
    <p class="muted">After each analysis the app sends stills of the shot screen, frames of your swing and your numbers to your private data repo. Claude reads them with your Claude subscription (no API key, nothing extra to pay), corrects misread numbers, and writes your coaching and practice plan. The results come back here by themselves.</p>
    ${syncCfg?.token ? `<label class="check"><input type="checkbox" id="clOn" ${claudeOn() ? 'checked' : ''}> Send my shots and swings to Claude</label>${claudeStatus()}
      ${outbox.some(o => !o.sent) ? '<button class="btn small" id="clSend">Send now</button>' : ''}` : '<p>Connect your data repo above first.</p>'}
  </section>

  <section class="card" id="drvSetup"><h2>Swing videos from Google Drive</h2>
    <p class="muted">Save swing videos to one Google Drive folder, from your phone or a computer. The Analyze tab then lists the new ones, you pick the club for each, and they are analysed on this phone. Photos or screenshots of the RangeX shot numbers in the same folder are read too and saved to Practice. The app can only read your Drive (it never changes or uploads anything), and the Google sign-in stays on this phone.</p>
    ${driveReady() ? `<p>Folder: <b>${esc(driveCfg.folderName)}</b> <span class="muted small">${Object.keys(driveCfg.done || {}).length} videos analysed</span></p>
      ${driveCfg.error ? `<p class="qfb bad">${esc(driveCfg.error)}</p>` : ''}
      <div class="row"><a class="btn small primary" href="#analyze">See new videos</a><button class="btn small" id="drvEdit">Change settings</button> <button class="btn small danger" id="drvOff">Disconnect</button></div>` : driveCfg?.error ? `<p class="qfb bad">${esc(driveCfg.error)}</p>` : ''}
    <div id="drvForm" ${driveReady() ? 'hidden' : ''}>
      <div class="opts"><label class="f">Google client ID<input id="dvCid" placeholder="…apps.googleusercontent.com" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(driveCfg?.clientId || '')}"></label>
      <label class="f">Folder link or name<input id="dvFolder" placeholder="Swing videos" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(driveCfg?.folderInput || '')}"></label></div>
      <div class="row"><button class="btn primary" id="dvGo">Sign in to Google and connect</button></div>
      <div id="dvOut"></div>
      <details><summary>One-time Google setup (about 10 minutes, free)</summary>
        <p class="muted small">Google only lets an app read Drive through a sign-in "client" you own. You make it once, on a computer if you can.</p><ol>
        <li>Go to console.cloud.google.com, sign in with the Google account that has your videos, and create a project called Swing Lab.</li>
        <li>In APIs &amp; Services, Library, search for Google Drive API and press Enable.</li>
        <li>In APIs &amp; Services, OAuth consent screen (Google Auth Platform): choose External, app name Swing Lab, your email for support and contact. Under Audience, leave it in Testing and add your own Gmail address as a test user. Under Data access, add the scope drive.readonly.</li>
        <li>In Clients (or Credentials, Create credentials, OAuth client ID): type Web application, name Swing Lab.</li>
        <li>Authorised JavaScript origins: <code>${esc(location.origin)}</code></li>
        <li>Authorised redirect URIs: <code>${esc(driveRedirect())}</code></li>
        <li>Create it and copy the Client ID (it ends in .apps.googleusercontent.com). Paste it above with your folder's name, then sign in.</li>
      </ol><p class="muted small">When you sign in, Google warns that it hasn't verified the app: that's expected for an app only you use. Press Continue. The sign-in lasts an hour, after which the Analyze tab asks you to sign in again. To remove access at any time, open your Google Account, Security, Third-party connections.</p></details>
    </div>
  </section>
  <section class="card" id="arc"><h2>Arccos stats</h2>
    <details><summary>What to copy from Arccos</summary>
      <p class="muted small">The Arccos web dashboard is usually easiest for copying text; in the phone app you can type the numbers in instead. Section names can differ slightly between versions. Copy any of these, in any order, and paste them all in one go:</p>
      <ol>${ARCCOS_GUIDE.map(([t, d]) => `<li><b>${esc(t)}:</b> ${esc(d)}</li>`).join('')}</ol>
      <p class="muted small">Simple lines also work, e.g. <code>Putting -0.8</code>, <code>Fairways hit 52%</code>, <code>7i 154</code>.</p>
    </details>
    <textarea id="arcText" rows="7" placeholder="Handicap 8.4&#10;Driving -1.2&#10;Approach -0.6&#10;Short game 0.3&#10;Putting -0.4&#10;Fairways hit 48%&#10;Missed right 38%&#10;Driver 252&#10;7i 154"></textarea>
    <div class="row"><button class="btn primary" id="arcRead">Read Arccos data</button></div>
    <div id="arcOut"></div>
  </section>
  ${C.stats.replace('<section class="card">', '<section class="card">')}
  <div id="clubsCard">${C.clubs}</div>

  <details class="card fold" id="pract"><summary><div><h3>Add practice shots by hand</h3><span class="muted">RangeX share links, launch-monitor CSV (the data-repo sync usually does this for you)</span></div></summary>
    <details><summary>What to paste</summary>
      <p class="muted small"><b>RangeX:</b> open a shot's share link, select all the text on the page, copy, and paste it here, then Save shots. Enter the club first: the shot page doesn't say which club it was. Shots saved on the same day go into one session, and a shot saved twice is skipped, so you can add them one at a time. A shot file Claude made for you (CSV) loads with the file button below.</p><p class="muted small">From any other launch monitor or range app (TrackMan, Garmin, Rapsodo, Toptracer and others), export the session's shot list as CSV or copy the shot table, including the header row. One row per shot.</p>
      <ul>
        <li><b>Needed:</b> Club and Carry (or Total).</li>
        <li><b>Very useful:</b> Offline/side (dispersion), Club path and Face angle (confirms or rules out an over-the-top move), Ball speed and Club speed (strike quality via smash factor), Attack angle.</li>
        <li>Left/right can be signed numbers or values like <code>12 L</code> / <code>8 R</code>.</li>
      </ul>
    </details>
    <div class="opts"><label class="f">Session name<input id="rgName" placeholder="Range, Tuesday"></label><label class="f">Club (if the data doesn't say)<input id="rgClub" placeholder="7i"></label><label class="f">Or load a CSV file<input id="rgFile" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain"></label></div>
    <textarea id="rgText" rows="7" placeholder="Club, Carry, Total, Offline, Ball Speed, Club Speed, Club Path, Face Angle&#10;7i, 152, 160, 5 R, 112, 84, -3.1, -0.5&#10;7i, 148, 155, 12 R, 110, 84, -4.0, 1.0"></textarea>
    <div class="row"><button class="btn primary" id="rgRead">Read practice data</button></div>
    <div id="rgOut"></div>
  </details>


  <section class="card"><h2>Your practice sessions</h2>
    ${rangeSessions.length ? `<div class="list">${rangeSessions.slice().reverse().map(r => `<div class="sess" style="display:flex;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)"><span><b>${esc(r.name)}</b><br><span class="muted small">${fmtDate(r.date)} · ${r.shots.length} shots · ${esc([...new Set(r.shots.map(s => s.club))].join(', '))}</span></span><button class="btn small danger" data-del="${esc(r.id)}">Delete</button></div>`).join('')}</div>
      ${ins.summary ? `<h3 style="margin-top:14px">${rangeSessions.length > 1 ? `Last ${Math.min(5, rangeSessions.length)} sessions` : 'This session'} by club</h3>${shotTable(ins.summary)}
      <div class="row" style="margin-top:10px"><button class="btn small" id="fillClubs">Fill missing club distances from practice</button></div>` : ''}
      ${ins.notes.length ? `<h3 style="margin-top:14px">What your practice data says</h3><ul>${ins.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}`
      : '<p class="muted">No practice sessions imported yet.</p>'}
  </section>
  ${C.backup}
  <section class="card" id="help"><h2>Something wrong?</h2><p class="muted small">If an analysis went wrong, copy the details and paste them to Claude.${syncCfg?.token ? ` Send diagnostics writes one file, ${esc(repoSync.DIAG_PATH)}, to your data repo instead: your last analysis video by video, recent reports with key frames, and settings. Never your tokens. It needs the token's Contents permission set to "Read and write".` : ''}</p>
    <div class="row"><button class="btn small" id="diagCopy2">Copy details for Claude</button>${syncCfg?.token ? '<button class="btn small" id="diagSend2">Send diagnostics to Claude</button>' : ''}</div><p class="small" id="diagOut2"></p></section>
  <p class="muted small" style="text-align:center"><a href="#faults">Fault library</a></p>`;
  wireCourse();
  view.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); document.getElementById(a.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  $('#s-units').value = metres() ? 'm' : 'yd'; $('#s-hand').value = settings.handed; $('#s-q').value = settings.quality; $('#s-save').checked = settings.saveVideo;
  ['#s-units', '#s-hand', '#s-q', '#s-save'].forEach(k => $(k).addEventListener('change', () => {
    Object.assign(settings, { units: $('#s-units').value, handed: $('#s-hand').value, quality: $('#s-q').value, saveVideo: $('#s-save').checked }); saveKV('settings', settings); warmHeavy(); toast('Saved');
  }));
  $('#diagCopy2').addEventListener('click', async () => {
    const t = await diagText();
    try { await navigator.clipboard.writeText(t); toast('Copied. Paste it to Claude.'); } catch { $('#diagOut2').textContent = t; toast('Select the text below and copy it.'); }
  });

  $('#arcRead').addEventListener('click', () => {
    const r = parseArccos($('#arcText').value);
    pendingArccos = r;
    const keys = Object.keys(r.stats);
    if (!keys.length && !r.clubs.length) { $('#arcOut').innerHTML = '<p class="qfb bad">Nothing recognised. Check the guide above, or use lines like <code>Putting -0.8</code>.</p>'; return; }
    const label = k => (STAT_FIELDS.find(f => f.id === k) || {}).label || k;
    $('#arcOut').innerHTML = `<h3>Found</h3>
      ${keys.length ? `<table><tbody>${keys.map(k => `<tr><td>${esc(label(k))}</td><td class="num">${esc(r.stats[k])}${Number.isFinite(stats[k]) && stats[k] !== r.stats[k] ? ` <span class="muted small">(was ${esc(stats[k])})</span>` : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${r.clubs.length ? `<p><b>${r.clubs.length} club distances:</b> ${esc(r.clubs.map(c => `${c.club} ${c.a}${Number.isFinite(c.b) ? '/' + c.b : ''}`).join(', '))}</p>
        <label class="f">These distances are<select id="arcDist"><option value="carry">Carry</option><option value="total">Total (with roll)</option><option value="both">Carry / Total (two numbers)</option></select></label>` : ''}
      <p></p><button class="btn primary" id="arcSave">Save to my stats</button>`;
    if (r.clubs.some(c => Number.isFinite(c.b))) $('#arcDist').value = 'both';
    $('#arcSave').addEventListener('click', async () => {
      Object.assign(stats, pendingArccos.stats, { _updated: Date.now() });
      await saveKV('stats', stats);
      const mode = $('#arcDist')?.value || 'carry';
      for (const c of pendingArccos.clubs) {
        let ex = clubs.find(x => x.club.toLowerCase() === c.club.toLowerCase());
        if (!ex) clubs.push(ex = { club: c.club, carry: '', total: '' });
        if (mode === 'total') ex.total = c.a; else { ex.carry = c.a; if (mode === 'both' && Number.isFinite(c.b)) ex.total = c.b; }
      }
      await saveKV('clubs', clubs);
      toast('Arccos data saved'); renderData();
    });
  });

  $('#rgFile').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; $('#rgText').value = await f.text(); if (!$('#rgName').value) $('#rgName').value = f.name.replace(/\.\w+$/, ''); $('#rgRead').click(); });
  $('#rgRead').addEventListener('click', () => {
    const { normClub } = imp;
    const r = parseShots($('#rgText').value, $('#rgClub').value.trim() ? normClub($('#rgClub').value) : '');
    if (r.error) { $('#rgOut').innerHTML = `<p class="qfb bad">${esc(r.error)}</p>`; return; }
    pendingShots = r.shots;
    const cols = Object.keys(r.mapped).join(', ');
    $('#rgOut').innerHTML = `<h3>Found ${r.shots.length} shots</h3><p class="muted small">${r.source === 'rangex' ? `Read as RangeX shot page${r.units && r.units.length === 'm' ? ' (metres converted to yards)' : ''}.${r.shots.some(s => s.club === 'Unknown') ? ' Enter the club above and press Read again so it counts toward that club.' : ''}` : `Columns recognised: ${esc(cols)}`}</p>${shotTable(summarizeShots(r.shots))}<p></p><button class="btn primary" id="rgSave">Save shots</button>`;
    $('#rgSave').addEventListener('click', async () => {
      const m = imp.mergeRange(rangeSessions, pendingShots, { name: $('#rgName').value.trim(), uid });
      rangeSessions = m.sessions;
      await saveKV('range', rangeSessions);
      const keep = { name: $('#rgName').value, club: $('#rgClub').value };
      toast([m.added && `Saved ${m.added} new shot${m.added > 1 ? 's' : ''}`, m.updated && `updated the club on ${m.updated}`, m.dupes && `${m.dupes} already saved`].filter(Boolean).join(', ') || 'Nothing new');
      renderData();
      $('#rgName').value = keep.name; $('#rgClub').value = keep.club; // ready for the next shot
      $('#rgText')?.scrollIntoView({ block: 'center' });
    });
  });
  wireSync(() => renderData());
  $('#clOn')?.addEventListener('change', e => { settings.claude = e.target.checked; saveKV('settings', settings); if (e.target.checked) sendOutbox(); });
  $('#clSend')?.addEventListener('click', async e => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Sending…'; await sendOutbox(); if (location.hash === '#data') { renderData(); $('#claudeCard')?.scrollIntoView({ block: 'start' }); } });
  $('#diagSend2')?.addEventListener('click', e => sendDiag(e.currentTarget));
  $('#syncEdit')?.addEventListener('click', () => { $('#syncForm').hidden = false; $('#syTok').focus(); });
  $('#syncOff')?.addEventListener('click', async () => {
    const b = $('#syncOff');
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to disconnect'; return; }
    syncCfg = null; await store.del('kv', 'sync').catch(() => {}); toast('Disconnected. The token was removed from this phone.'); renderData();
  });
  $('#syGo').addEventListener('click', async () => {
    const repo = repoSync.cleanRepo($('#syRepo').value), path = repoSync.cleanPath($('#syPath').value), token = $('#syTok').value.trim() || syncCfg?.token || '';
    if (!repo) { $('#syOut').innerHTML = '<p class="qfb bad">Enter the repo as owner/name, for example yourname/golf-data.</p>'; return; }
    if (!token) { $('#syOut').innerHTML = '<p class="qfb bad">Paste your GitHub access token first.</p>'; return; }
    const b = $('#syGo'); b.disabled = true; b.textContent = 'Syncing…';
    const prev = syncCfg;
    syncCfg = { repo, path, token };
    const m = await syncNow();
    if (m.error) { syncCfg = prev; b.disabled = false; b.textContent = 'Connect and sync'; $('#syOut').innerHTML = `<p class="qfb bad">${esc(m.error)}</p>`; if (prev) await saveKV('sync', prev); else await store.del('kv', 'sync').catch(() => {}); return; }
    toast(syncMsg(m)); renderData();
  });
  $('#drvEdit')?.addEventListener('click', () => { $('#drvForm').hidden = false; $('#dvFolder').focus(); });
  $('#drvOff')?.addEventListener('click', async () => {
    const b = $('#drvOff');
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap again to disconnect'; return; }
    driveCfg = null; drv.files = null; await store.del('kv', 'drive').catch(() => {}); toast('Disconnected from Google Drive.'); renderData();
  });
  $('#dvGo').addEventListener('click', async () => {
    const clientId = gdrive.cleanClientId($('#dvCid').value), folderInput = $('#dvFolder').value.trim();
    if (!clientId) { $('#dvOut').innerHTML = '<p class="qfb bad">Paste the client ID from Google Cloud. It ends in .apps.googleusercontent.com.</p>'; return; }
    if (!folderInput) { $('#dvOut').innerHTML = '<p class="qfb bad">Enter the folder\'s name or paste its link.</p>'; return; }
    const same = driveCfg && driveCfg.clientId === clientId;
    driveCfg = { ...(same ? driveCfg : {}), clientId, folderInput, folderId: '', folderName: '', error: '', done: driveCfg?.done || {}, hidden: driveCfg?.hidden || {} };
    drv.files = null;
    if (same && driveTokenOk()) { // already signed in: just look the folder up
      const b = $('#dvGo'); b.disabled = true;
      const f = await gdrive.findFolder(driveCfg.token, folderInput);
      if (f.error) driveCfg.error = f.error; else Object.assign(driveCfg, { folderId: f.id, folderName: f.name });
      await saveKV('drive', driveCfg);
      if (!f.error) toast(`Connected to ${f.name}`);
      return renderData();
    }
    if (!same) driveCfg.token = '';
    driveSignIn('data');
  });
  view.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (b.dataset.confirm !== '1') { b.dataset.confirm = '1'; b.textContent = 'Tap to confirm'; return; }
    rangeSessions = rangeSessions.filter(r => r.id !== b.dataset.del); await saveKV('range', rangeSessions); renderData();
  }));
  $('#fillClubs')?.addEventListener('click', async () => {
    let n = 0;
    for (const r of ins.summary) {
      if (!Number.isFinite(r.carry)) continue;
      let ex = clubs.find(x => x.club.toLowerCase() === r.club.toLowerCase());
      if (!ex) { clubs.push(ex = { club: r.club, carry: '', total: '' }); }
      if (!(+ex.carry > 0)) { ex.carry = Math.round(r.carry); if (Number.isFinite(r.total) && !(+ex.total > 0)) ex.total = Math.round(r.total); n++; }
    }
    await saveKV('clubs', clubs); toast(n ? `Filled ${n} clubs` : 'All clubs already have distances');
  });
}

function shotTable(sum) {
  const f = (v, d = 0) => Number.isFinite(v) ? v.toFixed(d) : '–';
  const side = (v, sdv) => Number.isFinite(v) ? `${Math.abs(v).toFixed(0)} ${v > 0 ? 'R' : v < 0 ? 'L' : ''}${Number.isFinite(sdv) ? ` ±${sdv.toFixed(0)}` : ''}` : '–';
  return `<div class="scroll"><table class="stack"><thead><tr><th>Club</th><th>Shots</th><th>Carry</th><th>Offline</th><th>Smash</th><th>Path / face</th></tr></thead><tbody>
    ${sum.map(r => `<tr><td>${esc(r.club)}</td><td class="num" data-l="Shots">${r.n}</td><td class="num" data-l="Carry">${f(r.carry)}${Number.isFinite(r.carrySd) ? ` ±${f(r.carrySd)}` : ''}</td><td class="num" data-l="Offline">${side(r.side, r.sideSd)}</td><td class="num" data-l="Smash">${f(r.smash, 2)}</td><td class="num" data-l="Path / face">${Number.isFinite(r.path) ? `${f(r.path, 1)}° / ${f(r.face, 1)}°` : '–'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

boot();
