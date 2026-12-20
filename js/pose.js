// Video -> per-frame pose using MediaPipe Pose Landmarker (runs fully on the device).
import { FilesetResolver, PoseLandmarker } from '../lib/vision_bundle.mjs';

let landmarker = null, loadedModel = null;
// Details of the last run, for the "Copy details" button when something goes wrong.
export const diag = {};
// iPhone/iPad (all browsers there use Safari's engine): the GPU path of the pose model is unreliable, use the CPU.
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const withTimeout = (promise, ms, msg) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export async function loadModel(quality = 'full', onStatus = () => {}, delegate = isIOS ? 'CPU' : 'GPU') {
  const key = quality + delegate;
  if (landmarker && loadedModel === key) return landmarker;
  diag.step = 'load model'; diag.quality = quality;
  onStatus(quality === 'heavy' ? 'Loading the high-accuracy pose model (30 MB the first time)…' : 'Loading the pose model (9 MB the first time)…');
  const fileset = await FilesetResolver.forVisionTasks(new URL('../lib/wasm', import.meta.url).href);
  const modelAssetPath = new URL(`../models/pose_landmarker_${quality}.task`, import.meta.url).href;
  const make = d => makeLandmarker(fileset, modelAssetPath, d, false);
  if (landmarker) { try { landmarker.close(); } catch {} landmarker = null; }
  // Some devices never finish setting up the GPU path: fall back to the CPU instead of waiting forever.
  if (delegate === 'GPU') {
    try { landmarker = await withTimeout(make('GPU'), 45000, 'GPU setup timed out'); diag.delegate = 'GPU'; }
    catch (e) { diag.gpuError = String(e.message || e); delegate = 'CPU'; }
  }
  if (!landmarker) {
    onStatus('Starting the pose model…');
    landmarker = await withTimeout(make('CPU'), 90000, 'The pose model did not start. Check your connection and try again.');
    diag.delegate = 'CPU';
  }
  loadedModel = quality + delegate;
  return landmarker;
}

// Outlines (segmentation masks) are not made while tracking: on iPhone the CPU model can run out of memory
// over a long clip. trackOutlines makes them afterwards, only for the swing frames, in its own instance.
const makeLandmarker = (fileset, modelAssetPath, delegate, seg) => PoseLandmarker.createFromOptions(fileset, {
  baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', numPoses: 1,
  minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  outputSegmentationMasks: seg,
});
function forgetModel() { if (landmarker) { try { landmarker.close(); } catch {} } landmarker = null; loadedModel = null; }

// iPhone Safari only decodes video that is in the page, so the element is attached (invisibly) while it is used.
export function openVideo(file) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(v);
    let done = false;
    diag.step = 'open video'; diag.file = { type: file.type, size: Math.round(file.size / 1e6) + ' MB' };
    const fail = msg => { if (done) return; done = true; v.remove(); reject(new Error(msg)); };
    const ok = async () => {
      if (done || !v.videoWidth || !Number.isFinite(v.duration)) return;
      done = true;
      diag.video = { w: v.videoWidth, h: v.videoHeight, duration: +v.duration.toFixed(2) };
      try { await seek(v, Math.min(0.05, v.duration / 2)); } catch {}
      resolve(v);
    };
    v.onloadedmetadata = ok; v.onloadeddata = ok; v.oncanplay = ok;
    v.onerror = () => fail('This video format could not be opened in this browser. Try an MP4 (H.264) file.');
    setTimeout(() => fail("The video didn't open within 30 seconds. Try a shorter clip, or open the app in Safari or Chrome rather than inside another app."), 30000);
    v.src = URL.createObjectURL(file);
    v.load();
  });
}

export function closeVideo(v) { try { URL.revokeObjectURL(v.src); v.remove(); } catch {} }

// Estimate the frame rate by playing a short stretch and watching presented frames.
export async function estimateFps(v) {
  if (!('requestVideoFrameCallback' in v)) return 30;
  const times = [];
  await new Promise(res => {
    const done = () => { v.pause(); res(); };
    const cb = (_, meta) => { times.push(meta.mediaTime); if (times.length < 25) v.requestVideoFrameCallback(cb); else done(); };
    v.requestVideoFrameCallback(cb);
    v.playbackRate = 0.5;
    v.play().catch(done);
    setTimeout(done, 3000);
  });
  v.playbackRate = 1;
  const d = [];
  for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1]) d.push(times[i] - times[i - 1]);
  if (d.length < 5) return 30;
  d.sort((a, b) => a - b);
  const fps = 1 / d[Math.floor(d.length / 2)];
  for (const s of [24, 25, 30, 50, 60, 120, 240]) if (Math.abs(fps - s) / s < 0.12) return s;
  return Math.round(fps) || 30;
}

// Seek and wait for the frame; resolves true, or false if the seek never reported back (it happens on some
// phones: give up after 4 s rather than stall the whole analysis).
export const seek = (v, t) => new Promise(res => {
  let timer;
  const done = ok => { clearTimeout(timer); v.removeEventListener('seeked', onSeek); res(ok); };
  const onSeek = () => done(true);
  v.addEventListener('seeked', onSeek);
  timer = setTimeout(() => done(false), 4000);
  v.currentTime = t;
});

// Run pose on every frame (capped at maxFps). Returns { frames, fps, width, height, duration }.
// crop: t -> [x, y, w, h], a moving window of the video (a replay on a screen filmed by hand); w and h must stay
// the same. Landmarks are then in the window's pixels, so the phone's shake doesn't show up as body movement.
export async function trackVideo(v, { quality = 'full', maxFps = 60, onProgress = () => {}, signal, crop = null } = {}) {
  let lm = await loadModel(quality, onProgress);
  onProgress('Checking the frame rate…'); diag.step = 'frame rate';
  const srcFps = await estimateFps(v); diag.srcFps = srcFps;
  const fps = Math.min(srcFps, quality === 'heavy' ? Math.max(maxFps, 120) : maxFps);
  const box0 = crop ? crop(0) : null, VW = box0 ? box0[2] : v.videoWidth, VH = box0 ? box0[3] : v.videoHeight;
  const scale = Math.min(crop ? 2 : 1, 720 / Math.max(VW, VH));
  const W = Math.round(VW * scale), H = Math.round(VH * scale);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const n = Math.floor(v.duration * fps);
  const frames = new Array(n).fill(null);
  const W0 = [11, 12, 23, 24];
  const t0 = performance.now();
  diag.step = 'tracking'; diag.frames = n; diag.fps = fps; diag.seekTimeouts = 0;
  let found = 0, tsOff = 0, restarted = false;
  for (let i = 0; i < n; i++) {
    if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const tt = Math.min(v.duration - 0.001, (i + 0.5) / fps);
    if (!(await seek(v, tt))) diag.seekTimeouts++;
    if (crop) { const [cx, cy, cw, ch] = crop(tt); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.drawImage(v, cx, cy, cw, ch, 0, 0, W, H); }
    else g.drawImage(v, 0, 0, W, H);
    let r;
    try { r = lm.detectForVideo(c, tsOff + Math.round((i + 1) * 1000 / fps)); }
    catch (e) {
      diag.detectError = String(e.message || e);
      if (diag.delegate === 'CPU') {
        // the model crashed (e.g. out of memory): start a fresh one once and carry on from this frame
        if (restarted) throw e;
        restarted = true; diag.restarted = i; forgetModel();
        lm = await loadModel(quality, onProgress, 'CPU'); diag.step = 'tracking'; tsOff = 0; i--; continue;
      }
      r = {};
    }
    // Nothing found in the first 20 frames on the GPU: try again on the CPU before giving up.
    if (r.landmarks && r.landmarks[0]) found++;
    if (i === 19 && !found && diag.delegate === 'GPU') {
      diag.retriedOnCPU = true;
      lm = await loadModel(quality, onProgress, 'CPU');
      tsOff = 0; i = -1; continue;
    }
    diag.done = i + 1; diag.found = found;
    if (r.landmarks && r.landmarks[0]) {
      const p = new Float32Array(99);
      r.landmarks[0].forEach((q, k) => { p[k * 3] = q.x * VW; p[k * 3 + 1] = q.y * VH; p[k * 3 + 2] = q.visibility ?? 1; });
      let w = null;
      if (r.worldLandmarks && r.worldLandmarks[0]) {
        w = new Float32Array(12);
        W0.forEach((k, j) => { const q = r.worldLandmarks[0][k]; w[j * 3] = q.x; w[j * 3 + 1] = q.y; w[j * 3 + 2] = q.z; });
      }
      frames[i] = { p, w };
    }
    if (i % 5 === 0) {
      const el = (performance.now() - t0) / 1000, left = el / (i + 1) * (n - i - 1);
      onProgress(`Tracking your body: frame ${i + 1} of ${n} · about ${Math.ceil(left)} s left`, (i + 1) / n);
    }
  }
  return { frames, fps, width: VW, height: VH, duration: v.duration };
}

// The golfer's outline for the frames in ranges ([start, end] pairs), for the replay's cut-out view.
// Runs in its own model instance, closed afterwards; any failure just means no outline (returns what it has).
export async function trackOutlines(v, fps, ranges, { quality = 'full', onProgress = () => {}, signal } = {}) {
  const n = Math.floor(v.duration * fps), idx = [];
  for (const [a, b] of ranges) for (let i = Math.max(0, a); i <= Math.min(n - 1, b); i++) if (!idx.length || i > idx[idx.length - 1]) idx.push(i);
  if (!idx.length) return null;
  const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
  const W = Math.round(v.videoWidth * scale), H = Math.round(v.videoHeight * scale);
  const MW = Math.min(120, W), MH = Math.round(H * MW / W), rle = new Array(n).fill(null);
  let lm = null;
  // Segmentation on the CPU path hangs or aborts (seen on iPhone): there the replay draws the outline from the
  // tracked joints instead.
  const delegate = diag.delegate || (isIOS ? 'CPU' : 'GPU');
  if (delegate !== 'GPU') { diag.outlineSkipped = delegate; return null; }
  try {
    diag.step = 'outline';
    const fileset = await FilesetResolver.forVisionTasks(new URL('../lib/wasm', import.meta.url).href);
    const modelAssetPath = new URL(`../models/pose_landmarker_${quality}.task`, import.meta.url).href;
    lm = await withTimeout(makeLandmarker(fileset, modelAssetPath, 'GPU', true), 60000, 'outline model timed out');
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    for (let k = 0; k < idx.length; k++) {
      if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const i = idx[k];
      await seek(v, Math.min(v.duration - 0.001, (i + 0.5) / fps));
      g.drawImage(v, 0, 0, W, H);
      const r = lm.detectForVideo(c, Math.round((i + 1) * 1000 / fps));
      if (r.segmentationMasks && r.segmentationMasks[0]) {
        try { rle[i] = maskRLE(r.segmentationMasks[0], MW, MH); } catch {}
        r.segmentationMasks.forEach(m => { try { m.close(); } catch {} });
      }
      if (k % 5 === 0) onProgress(`Outlining your swing for the replay: ${k + 1} of ${idx.length}`, (k + 1) / idx.length);
    }
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    diag.outlineError = String(e && e.message || e);
  } finally { if (lm) { try { lm.close(); } catch {} } }
  return rle.some(Boolean) ? { w: MW, h: MH, rle } : null;
}

// Shrink a segmentation mask to w x h and store it as run lengths of alternating outside/inside pixels.
function maskRLE(m, w, h) {
  const src = m.getAsFloat32Array(), sw = m.width, sh = m.height, runs = [];
  let cur = 0, run = 0;
  for (let y = 0; y < h; y++) {
    const sy = Math.min(sh - 1, Math.floor((y + 0.5) * sh / h)) * sw;
    for (let x = 0; x < w; x++) {
      const v = src[sy + Math.min(sw - 1, Math.floor((x + 0.5) * sw / w))] > 0.5 ? 1 : 0;
      if (v === cur && run < 65535) run++; else { runs.push(run); if (v !== cur) { cur = v; run = 1; } else { runs.push(0); run = 1; } }
    }
  }
  runs.push(run);
  return Uint16Array.from(runs);
}
export function maskImage(rle, w, h) { // -> ImageData (white inside, transparent outside)
  const d = new ImageData(w, h); let p = 0, inside = 0;
  for (const r of rle) { if (inside) for (let k = 0; k < r; k++) { const o = (p + k) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = 255; d.data[o + 3] = 255; } p += r; inside ^= 1; }
  return d;
}

// Grab a still with the skeleton drawn, as a JPEG data URL.
export async function grabFrame(v, t, pose, { width = 360, path = null, crop = null } = {}) {
  await seek(v, t);
  const box = crop ? crop(t) : [0, 0, v.videoWidth, v.videoHeight];
  const s = width / box[2], c = document.createElement('canvas');
  c.width = width; c.height = Math.round(box[3] * s);
  const g = c.getContext('2d');
  g.drawImage(v, box[0], box[1], box[2], box[3], 0, 0, c.width, c.height);
  if (path) drawPath(g, path, s);
  if (pose) drawSkeleton(g, pose, s);
  return c.toDataURL('image/jpeg', 0.75);
}

export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12]];

export function drawSkeleton(g, pose, s = 1, color = '#7CFC6A', lw = 0) {
  const p = pose.p;
  g.lineWidth = lw || Math.max(2, 3 * s * 2); g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round';
  for (const [a, b] of BONES) {
    if (p[a * 3 + 2] < 0.3 || p[b * 3 + 2] < 0.3) continue;
    g.beginPath(); g.moveTo(p[a * 3] * s, p[a * 3 + 1] * s); g.lineTo(p[b * 3] * s, p[b * 3 + 1] * s); g.stroke();
  }
  for (const k of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (p[k * 3 + 2] < 0.3) continue;
    g.beginPath(); g.arc(p[k * 3] * s, p[k * 3 + 1] * s, lw ? lw * (k ? 0.55 : 1.4) : Math.max(3, 4 * s * 1.5), 0, 7); g.fill();
  }
}

// path: { pts:[[x,y]], top, impact } — backswing blue, downswing red, follow-through grey
export function drawPath(g, path, s = 1, upto = Infinity) {
  const seg = (a, b, col) => {
    b = Math.min(b, upto); if (b <= a) return;
    g.strokeStyle = col; g.lineWidth = Math.max(3, 5 * s * 1.5); g.lineJoin = 'round'; g.beginPath();
    for (let i = a; i <= b && i < path.pts.length; i++) { const [x, y] = path.pts[i]; i === a ? g.moveTo(x * s, y * s) : g.lineTo(x * s, y * s); }
    g.stroke();
  };
  seg(0, path.top, '#38BDF8');
  seg(path.top, path.impact, '#F43F5E');
  seg(path.impact, path.pts.length - 1, 'rgba(255,255,255,.7)');
}
