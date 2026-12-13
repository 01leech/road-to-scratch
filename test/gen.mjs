// Build a synthetic down-the-line golfer doing N swings. opts tweak faults.
export function makeFrames({ fps = 60, swings = 3, ee = 0, ott = 0, view = 'dtl', backT = 0.9, downT = 0.3 } = {}) {
  const frames = [];
  const L = 200, hip0 = [300, 500];
  const push = (hands, hipX, spineDeg, head = 0) => {
    const p = new Float32Array(99).fill(0);
    const set = (i, x, y) => { p[i*3] = x; p[i*3+1] = y; p[i*3+2] = 0.9; };
    const s = spineDeg * Math.PI / 180;
    const hip = [hipX, hip0[1]], sh = [hip[0] + L*Math.sin(s), hip[1] - L*Math.cos(s)];
    const half = view === 'fo' ? 80 : 12;
    set(23, hip[0]-half*0.8, hip[1]); set(24, hip[0]+half*0.8, hip[1]);
    set(11, sh[0]-half, sh[1]); set(12, sh[0]+half, sh[1]);
    set(0, sh[0]+40, sh[1]-60+head);
    set(15, hands[0], hands[1]); set(16, hands[0]+5, hands[1]);
    set(13, (sh[0]+hands[0])/2, (sh[1]+hands[1])/2); set(14, (sh[0]+hands[0])/2, (sh[1]+hands[1])/2);
    set(25, hip[0]+30, 620); set(26, hip[0]+30, 620); set(27, hip[0], 740); set(28, hip[0], 740);
    frames.push({ p, w: null });
  };
  const addr = [hip0[0]+90, 580], top = [hip0[0]-40, 230], fin = [hip0[0]-70, 250];
  const lerp = (a, b, t) => [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
  for (let k = 0; k < swings; k++) {
    for (let i = 0; i < fps*1.5; i++) push(addr, hip0[0], 35);
    const nb = Math.round(fps*backT), nd = Math.round(fps*downT), nf = Math.round(fps*0.4);
    // backswing: arc via a point behind (away from ball)
    const ctrlB = [hip0[0]-10, 420], ctrlD = [hip0[0]-10 + ott*-1 + (ott>0? 120:0), 400];
    const bez = (a, c, b, t) => lerp(lerp(a, c, t), lerp(c, b, t), t);
    for (let i = 1; i <= nb; i++) push(bez(addr, ctrlB, top, i/nb), hip0[0], 35 - 0*i/nb);
    for (let i = 1; i <= nd; i++) { const t = i/nd; push(bez(top, ott ? [hip0[0]+130, 380] : [hip0[0]-40, 450], addr, t), hip0[0] + ee*L*t, 35 - ee*40*t); }
    for (let i = 1; i <= nf; i++) push(lerp(addr, fin, i/nf), hip0[0] + ee*L, 35 - ee*40);
    for (let i = 0; i < fps*0.8; i++) push(fin, hip0[0] + ee*L, 35 - ee*40);
    for (let i = 1; i <= fps*1.2; i++) push(lerp(fin, addr, i/(fps*1.2)), hip0[0] + ee*L*(1-i/(fps*1.2)), 35 - ee*40*(1-i/(fps*1.2)));
  }
  for (let i = 0; i < fps; i++) push(addr, hip0[0], 35);
  return frames;
}
