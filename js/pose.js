// Video -> per-frame pose using MediaPipe Pose Landmarker (runs fully on the device).
import { FilesetResolver, PoseLandmarker } from '../lib/vision_bundle.mjs';

let landmarker = null, loadedModel = null;

export async function loadModel(quality = 'full', onStatus = () => {}) {
  if (landmarker && loadedModel === quality) return landmarker;
  onStatus('Loading pose model…');
  const fileset = await FilesetResolver.forVisionTasks(new URL('../lib/wasm', import.meta.url).href);
  const modelAssetPath = new URL(`../models/pose_landmarker_${quality}.task`, import.meta.url).href;
  const make = delegate => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', numPoses: 1,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { landmarker = await make('GPU'); } catch { landmarker = await make('CPU'); }
  loadedModel = quality;
  return landmarker;
}

export function openVideo(file) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.src = URL.createObjectURL(file);
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('This video format could not be opened in this browser. Try an MP4 (H.264) file.'));
  });
}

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

const seek = (v, t) => new Promise(res => {
  const done = () => { v.removeEventListener('seeked', done); res(); };
  v.addEventListener('seeked', done);
  v.currentTime = t;
});

// Run pose on every frame (capped at maxFps). Returns { frames, fps, width, height, duration }.
export async function trackVideo(v, { quality = 'full', maxFps = 60, onProgress = () => {}, signal } = {}) {
  const lm = await loadModel(quality, onProgress);
  const srcFps = await estimateFps(v);
  const fps = Math.min(srcFps, quality === 'heavy' ? Math.max(maxFps, 120) : maxFps);
  const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
  const W = Math.round(v.videoWidth * scale), H = Math.round(v.videoHeight * scale);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  const n = Math.floor(v.duration * fps);
  const frames = new Array(n).fill(null);
  const W0 = [11, 12, 23, 24];
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    await seek(v, Math.min(v.duration - 0.001, (i + 0.5) / fps));
    g.drawImage(v, 0, 0, W, H);
    const r = lm.detectForVideo(c, Math.round((i + 1) * 1000 / fps));
    if (r.landmarks && r.landmarks[0]) {
      const p = new Float32Array(99);
      r.landmarks[0].forEach((q, k) => { p[k * 3] = q.x * v.videoWidth; p[k * 3 + 1] = q.y * v.videoHeight; p[k * 3 + 2] = q.visibility ?? 1; });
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
  return { frames, fps, width: v.videoWidth, height: v.videoHeight, duration: v.duration };
}

// Grab a still with the skeleton drawn, as a JPEG data URL.
export async function grabFrame(v, t, pose, { width = 360, path = null } = {}) {
  await seek(v, t);
  const s = width / v.videoWidth, c = document.createElement('canvas');
  c.width = width; c.height = Math.round(v.videoHeight * s);
  const g = c.getContext('2d');
  g.drawImage(v, 0, 0, c.width, c.height);
  if (path) drawPath(g, path, s);
  if (pose) drawSkeleton(g, pose, s);
  return c.toDataURL('image/jpeg', 0.75);
}

export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [0, 11], [0, 12]];

export function drawSkeleton(g, pose, s = 1, color = '#7CFC6A') {
  const p = pose.p;
  g.lineWidth = Math.max(2, 3 * s * 2); g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round';
  for (const [a, b] of BONES) {
    if (p[a * 3 + 2] < 0.3 || p[b * 3 + 2] < 0.3) continue;
    g.beginPath(); g.moveTo(p[a * 3] * s, p[a * 3 + 1] * s); g.lineTo(p[b * 3] * s, p[b * 3 + 1] * s); g.stroke();
  }
  for (const k of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if (p[k * 3 + 2] < 0.3) continue;
    g.beginPath(); g.arc(p[k * 3] * s, p[k * 3 + 1] * s, Math.max(3, 4 * s * 1.5), 0, 7); g.fill();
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
