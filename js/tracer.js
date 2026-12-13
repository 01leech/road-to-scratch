// Shot tracer: a ball-flight line drawn over the swing video, starting at the ball.
// A phone video can't follow a golf ball in flight reliably (it is a few pixels and blurred within a frame or
// two), so the flight comes from what the player saw: start line, curve and height. The tracer is then put into
// the camera's perspective, so a down-the-line clip shows the ball flying away toward the horizon and a face-on
// clip shows it leaving the frame toward the target. The pure parts are tested in test/shot.mjs.

export const START = [['left', -1], ['straight', 0], ['right', 1]];
export const CURVE = [['hook', -2], ['draw', -1], ['straight', 0], ['fade', 1], ['slice', 2]];
export const HEIGHT = [['low', 0.7], ['mid', 1], ['high', 1.3]];
export const DEFAULT = { start: 0, curve: 0, height: 1 };

// Typical carry / apex (metres) by club family, enough to give the line a realistic shape.
function clubFlight(club = '') {
  const c = String(club).toLowerCase();
  if (/driver|^1w/.test(c)) return { carry: 220, apex: 30 };
  if (/wood|^\dw|hybrid|^\dh/.test(c)) return { carry: 195, apex: 28 };
  if (/wedge|pw|gw|sw|lw|aw|°/.test(c)) return { carry: 95, apex: 24 };
  const n = parseInt(c, 10);
  if (n >= 2 && n <= 9) return { carry: 205 - n * 10, apex: 22 + n };
  return { carry: 150, apex: 27 };
}

// 3D flight: x = metres right of the target line (for a right-hander), y = height, z = downrange.
// start: -1..1 (about 6° per step), curve: -2..2 (each step about 4% of carry sideways by landing).
export function trajectory(p = DEFAULT, club, steps = 48) {
  const { carry, apex } = clubFlight(club), H = apex * (p.height ?? 1);
  const sa = (p.start ?? 0) * 6 * Math.PI / 180, bend = (p.curve ?? 0) * 0.04 * carry;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const z = carry * (1 - Math.pow(1 - u, 1.25));                   // ball slows down a little
    const w = z / carry, a = 0.62;                                     // apex at about 62% of the carry
    const t = w < a ? w / a : (w - a) / (1 - a);
    const y = w < a ? H * (0.5 * t + 0.5 * (3 * t * t - 2 * t * t * t)) // low launch, then the ball climbs
      : H * (1 - Math.pow(t, 1.7));                                    // steeper fall to the landing
    const x = z * Math.tan(sa) + bend * u * u;                        // curve grows late in the flight
    pts.push([x, y, z]);
  }
  return pts;
}

// Camera model from the swing itself. ball: [x, y] in video pixels; L: torso length in pixels at address;
// hipY: hip height in the image (a phone on a tripod is near hip height, so far-away points sink toward it).
// view 'dtl' | 'fo'; handed 'right' | 'left'.
export function camera({ ball, L, hipY, view, handed, H = 0 }) {
  const f = L * 3 / 0.5; // a 0.5 m torso about 3 m from the camera
  return { ball, f, hipY, view, H, side: handed === 'left' ? -1 : 1 };
}
export function project(pts, cam) {
  const out = [];
  const [bx, by] = cam.ball, D = 3;
  for (const [x0, y, z] of pts) {
    const x = x0 * cam.side;
    if (cam.view === 'fo') { // camera in front of the golfer; target to image right for a right-hander
      const depth = D + x;   // a ball curving right (for a RH) moves away from the camera
      if (depth < 0.5) break;
      out.push([bx + cam.side * cam.f * z / depth, by - cam.f * y / depth]);
    } else { // behind the golfer, looking down the target line; the ground plane recedes to the horizon at hipY
      const depth = D + z;
      out.push([bx + cam.f * x / depth, cam.hipY + (by - cam.hipY) * D / depth, cam.f * y / depth]);
    }
  }
  if (cam.view === 'fo') return out;
  // a real flight climbs out of a tight frame within a few metres; squeeze the height so the whole shape
  // stays on screen (top margin 6% of the video height), as broadcast tracers do
  const room = Math.max(10, Math.min(...out.map(q => q[1])) - (cam.H || 0) * 0.06);
  const k = Math.min(1, room / Math.max(1e-6, ...out.map(q => q[2])));
  return out.map(([sx, gy, h]) => [sx, gy - h * k]);
}

// What the flight says, using the ball-flight laws: start direction mostly follows the face, curve comes from
// the face relative to the path.
export function describe(p = DEFAULT) {
  const s = p.start ?? 0, c = p.curve ?? 0;
  const startTxt = s < 0 ? 'Starts left' : s > 0 ? 'Starts right' : 'Starts on line';
  const curveTxt = c <= -2 ? 'hooks' : c < 0 ? 'draws' : c >= 2 ? 'slices' : c > 0 ? 'fades' : 'flies straight';
  const name = { '-1,-2': 'Pull-hook', '-1,-1': 'Pull-draw', '-1,0': 'Pull', '-1,1': 'Pull-fade', '-1,2': 'Pull-slice',
    '0,-2': 'Hook', '0,-1': 'Draw', '0,0': 'Straight', '0,1': 'Fade', '0,2': 'Slice',
    '1,-2': 'Push-hook', '1,-1': 'Push-draw', '1,0': 'Push', '1,1': 'Push-fade', '1,2': 'Push-slice' }[`${Math.sign(s)},${c}`];
  const face = s < 0 ? 'face closed to the target' : s > 0 ? 'face open to the target' : 'face close to square';
  let path;
  if (c > 0) path = s > 0 ? 'face more open than the path' : c >= 2 ? 'path out-to-in (left of where the face points): the over-the-top pattern' : 'path a little out-to-in (left of where the face points)';
  else if (c < 0) path = s >= 0 ? 'path in-to-out (right of where the face points)' : 'face more closed than the path';
  else path = 'face matching the path';
  const fix = c >= 2 && s <= 0 ? 'Work on the over-the-top fix: shallow the club in transition so the path moves right.'
    : c === 1 && s <= 0 ? 'A controlled fade is a good shot to own. If it grows into a slice, shallow the club in transition.'
    : c >= 1 ? 'Path is fine; the face is open to it. Check grip and lead-wrist position at the top.'
    : c <= -2 && s >= 0 ? 'Path is well in-to-out; to stop the hook, keep the body turning through impact so the hands don\'t flip.'
    : c === -1 && s >= 0 ? 'A controlled draw. If it grows into a hook, keep the body turning through impact so the hands don\'t flip.'
    : c <= -1 ? 'Face is closing early: check for a strong grip or the hands flipping at impact.'
    : s !== 0 ? 'Straight but off line: check aim and face at address first, then path.' : 'A repeatable straight flight. Keep the rhythm.';
  return { name, text: `${startTxt} and ${curveTxt}: ${face}, ${path}.`, fix };
}

// Draw the flight up to fraction k (0..1) of its length. s = canvas px per video px.
export function draw(g, pts, k, s) {
  if (pts.length < 2 || k <= 0) return;
  const n = Math.max(2, Math.round(pts.length * Math.min(1, k)));
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  const path = () => { g.beginPath(); g.moveTo(pts[0][0] * s, pts[0][1] * s); for (let i = 1; i < n; i++) g.lineTo(pts[i][0] * s, pts[i][1] * s); };
  path(); g.strokeStyle = 'rgba(255,60,40,0.35)'; g.lineWidth = 9; g.stroke();
  path(); g.strokeStyle = '#FF3B2F'; g.lineWidth = 3.5; g.stroke();
  path(); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.2; g.stroke();
  const e = pts[n - 1]; g.fillStyle = '#fff'; g.beginPath(); g.arc(e[0] * s, e[1] * s, 3, 0, 7); g.fill();
  g.restore();
}
