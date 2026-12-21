// Strategy quiz: course-management scenarios + club-selection questions built from the player's own distances.
import { pickClub } from './coach.js';

export const CATEGORIES = {
  tee: 'Tee shots', approach: 'Approach', short: 'Short game', putting: 'Putting',
  recovery: 'Trouble & recovery', par5: 'Par 5s', conditions: 'Wind, lies & weather', scoring: 'Scoring & mindset', clubs: 'Club selection',
};

// Hole drawings: viewBox 0 0 300 400, tee at the bottom, green at the top.
// shapes: fairway/rough paths, hazards (water, bunker, trees, ob), green ellipse, pin, ball, targets (A/B/C).
const FW_STRAIGHT = 'M120 390 C110 300 100 220 115 140 L185 140 C200 220 190 300 180 390 Z';
const FW_DOGLEFT = 'M150 390 C150 320 150 260 140 220 C120 170 80 140 60 110 L110 80 C135 120 175 160 195 210 C210 260 205 320 200 390 Z';

export const SCENARIOS = [
  {
    id: 'tee-water-narrow', cat: 'tee', title: 'Par 4, 400 yd, water right',
    situation: 'A creek crosses the right side of the fairway from 230 to 270 yd off the tee. The fairway narrows to 20 yd there. Your driver carries 245 and you miss right more than left. Your 3-wood carries 225.',
    hole: { fairway: FW_STRAIGHT, hazards: [{ t: 'water', d: 'M175 150 C200 160 230 175 260 175 L260 215 C230 215 200 205 178 195 Z' }], green: [150, 50, 38, 26], pin: [150, 45], ball: [150, 385], targets: [[150, 180, 'A'], [140, 220, 'B']] },
    q: 'Best play?', options: [
      { text: 'Driver aimed at the left edge (A), cutting the corner short of the creek', ok: false, why: 'Your driver lands right in the narrowest part, and with a right miss you bring the creek fully into play. A penalty costs about a full stroke on average.' },
      { text: '3-wood or hybrid to the wide part short of the creek (B)', ok: true, why: 'Laying back to where the fairway is wide removes the penalty. You give up 20–30 yd, which usually costs only a fraction of a stroke from the fairway, far less than the water does.' },
      { text: 'Driver straight down the middle and hope', ok: false, why: 'Hope isn\'t a strategy. Your 245 carry lands right where the hazard and the narrowing meet.' },
    ],
    principle: 'Club down only when the hazard is in your driver\'s landing zone. Otherwise distance usually wins.',
  },
  {
    id: 'tee-wide-open', cat: 'tee', title: 'Par 4, 430 yd, wide open',
    situation: 'A wide fairway with light rough and no hazards within 60 yd of the landing area on either side. Your driver carries 245 and finds the fairway about 45% of the time. Your 3-wood carries 225 and finds it about 55%.',
    hole: { fairway: 'M100 390 C90 300 85 220 95 140 L205 140 C215 220 210 300 200 390 Z', green: [150, 50, 38, 26], pin: [160, 50], ball: [150, 385] },
    q: 'Which club off the tee?', options: [
      { text: 'Driver', ok: true, why: 'Strokes-gained research consistently shows extra distance is worth more than hitting the fairway when the misses are just light rough. A 20-yd shorter approach outweighs the rough.' },
      { text: '3-wood for accuracy', ok: false, why: 'Without penalty trouble the extra fairways rarely make up for a 20–25 yd longer approach on a long par 4.' },
      { text: 'Hybrid to guarantee the fairway', ok: false, why: 'This leaves a long iron into a long par 4, which costs more than the rough would.' },
    ],
    principle: 'With no penalty trouble in range, hit driver and take the distance.',
  },
  {
    id: 'tee-dogleg', cat: 'tee', title: 'Dogleg left, trees inside',
    situation: 'The hole bends left at 240 yd with tall trees guarding the corner. Straight through the dogleg at 270 yd is light rough. Your driver carries 245 with a slight fade.',
    hole: { fairway: FW_DOGLEFT, hazards: [{ t: 'trees', c: [[95, 200, 22], [70, 240, 20], [115, 250, 18]] }], green: [80, 60, 34, 24], pin: [80, 58], ball: [175, 385], targets: [[120, 205, 'A'], [170, 225, 'B']] },
    q: 'Where do you aim?', options: [
      { text: 'Over the trees at A to shorten the hole', ok: false, why: 'You need a perfect carry and draw: anything short or with your normal fade ends in the trees. Blocked out from the trees typically costs 0.5–1 stroke.' },
      { text: 'The right-centre of the fairway at the corner (B), letting the fade work', ok: true, why: 'This uses your stock shape, keeps the trees out of play, and leaves a mid-iron into the green.' },
      { text: 'Hit driver as hard as possible straight through the corner', ok: false, why: 'With a fade you run through into the rough, and hitting harder widens your dispersion.' },
    ],
    principle: 'Pick the target that suits your stock shot shape. Don\'t try to hit a shot you don\'t own.',
  },
  {
    id: 'app-pin-left-water', cat: 'approach', title: '160 yd, pin tucked left by water',
    situation: 'The pin is 6 yd from the left edge with water left of the green. The green is 30 yd wide. Your 7-iron spreads about ±12 yd left to right.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', hazards: [{ t: 'water', d: 'M40 20 L100 20 C105 60 100 100 95 130 L40 130 Z' }], green: [150, 70, 48, 30], pin: [112, 68], ball: [150, 330], targets: [[112, 68, 'A'], [150, 72, 'B'], [190, 74, 'C']] },
    q: 'Where do you aim?', options: [
      { text: 'At the pin (A)', ok: false, why: 'Half your dispersion is left of the pin, and left is water. Expected score from aiming here is much worse than aiming centre.' },
      { text: 'The centre of the green (B)', ok: true, why: 'With a ±12 yd spread, centre keeps almost every shot dry and on or near the green. A 15–20 ft putt is fine.' },
      { text: 'The right edge (C)', ok: false, why: 'Too conservative: you start missing the green right on a lot of shots and leave a tough chip.' },
    ],
    principle: 'Aim so your whole shot pattern avoids the penalty, usually the centre of the green or the side away from trouble.',
  },
  {
    id: 'app-shortside', cat: 'approach', title: 'Bunker short-right, pin right',
    situation: 'The pin is on the right side of the green, just over a deep bunker. Short and right of the green is the bunker; left of the pin there is 20 yd of green. You have 140 yd.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', hazards: [{ t: 'bunker', e: [190, 105, 26, 14] }], green: [150, 70, 48, 30], pin: [185, 72], ball: [150, 330], targets: [[185, 72, 'A'], [140, 66, 'B']] },
    q: 'What\'s the smart target?', options: [
      { text: 'Pin-high, left of the flag (B)', ok: true, why: 'A miss left still leaves an uphill putt or an easy chip with green to work with. A miss short-right at the pin leaves you short-sided in a deep bunker.' },
      { text: 'Straight at the flag (A)', ok: false, why: 'The miss short-right is the worst spot on the hole: short-sided in a deep bunker.' },
    ],
    principle: 'Never short-side yourself. Miss on the side with the most green.',
  },
  {
    id: 'app-front-back', cat: 'approach', title: 'Front pin over a bunker',
    situation: '150 yd to a front pin that sits 4 yd over a bunker. The green runs 30 yd deep. Most amateur approach misses finish short.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', hazards: [{ t: 'bunker', e: [150, 112, 34, 12] }], green: [150, 70, 40, 34], pin: [150, 96], ball: [150, 330] },
    q: 'Which yardage do you play?', options: [
      { text: 'The pin number exactly (150)', ok: false, why: 'With most misses finishing short, playing the pin number puts a large share of shots in the bunker.' },
      { text: 'About the middle of the green (around 160)', ok: true, why: 'Club to the middle: a shot 10 yd short is still on the green, and long leaves an uphill putt.' },
      { text: 'Play short and chip on', ok: false, why: 'Laying up short of a bunker from 150 yd costs strokes on average compared with hitting the green.' },
    ],
    principle: 'Most amateurs come up short. Club to the middle of the green unless long is dead.',
  },
  {
    id: 'par5-layup', cat: 'par5', title: 'Par 5 second shot: go or lay up?',
    situation: '250 yd to the green, which is guarded by water front and right. Your 3-wood carries 225 off the fairway when you strike it well, which is about 1 in 3 times.',
    hole: { fairway: 'M110 390 C105 300 110 220 120 160 L180 160 C190 220 195 300 190 390 Z', hazards: [{ t: 'water', d: 'M90 120 L230 120 L230 145 L90 145 Z' }], green: [150, 70, 44, 28], pin: [160, 70], ball: [150, 330], targets: [[150, 70, 'A'], [150, 195, 'B']] },
    q: 'Best play?', options: [
      { text: 'Go for it with the 3-wood (A)', ok: false, why: 'Your 3-wood can\'t carry 250, and even a perfect one finishes in or short of the water. This is the classic blow-up hole.' },
      { text: 'Lay up to a full-wedge distance short of the water (B)', ok: true, why: 'Lay up to where you face no forced carry beyond your comfort and have a full wedge in. Birdie is still possible and double is off the table.' },
    ],
    principle: 'Go for a par 5 in two only when your realistic miss is still safe.',
  },
  {
    id: 'rec-trees', cat: 'recovery', title: 'In the trees, small gap',
    situation: 'Your drive is in the trees 160 yd out. There is a 2-yd gap toward the green through branches, or a wide-open punch sideways to the fairway 60 yd ahead.',
    hole: { fairway: FW_STRAIGHT, hazards: [{ t: 'trees', c: [[70, 230, 20], [60, 270, 22], [95, 260, 16], [80, 300, 20], [100, 215, 14]] }], green: [150, 50, 38, 26], pin: [150, 50], ball: [78, 255], targets: [[130, 120, 'A'], [140, 215, 'B']] },
    q: 'What do you do?', options: [
      { text: 'Thread the gap toward the green (A)', ok: false, why: 'Hitting a branch can leave you deeper in the trees or out of bounds, turning a bogey into a triple. The odds of the gap working are low.' },
      { text: 'Punch out to the fairway (B)', ok: true, why: 'Taking your medicine leaves a wedge in, with par still possible and bogey very likely. That beats the expected score of the hero shot.' },
    ],
    principle: 'When trouble costs more than a shot, get back into play first.',
  },
  {
    id: 'rec-fairway-bunker', cat: 'recovery', title: 'Fairway bunker, lip in front',
    situation: '170 yd from the green in a fairway bunker with a moderate lip. Good lie. Your 5-iron would get there, but its flight is low.',
    hole: { fairway: FW_STRAIGHT, hazards: [{ t: 'bunker', e: [145, 240, 22, 12] }], green: [150, 50, 38, 26], pin: [150, 50], ball: [145, 240] },
    q: 'Which club?', options: [
      { text: '5-iron to reach the green', ok: false, why: 'A low 5-iron risks catching the lip and staying in the bunker. That\'s the worst result.' },
      { text: 'Enough loft to clear the lip comfortably (say an 8-iron), even if it comes up short', ok: true, why: 'Priority one is getting out cleanly. A shot 20 yd short leaves an easy chip; hitting the lip leaves another bunker shot.' },
    ],
    principle: 'From a fairway bunker, choose the club that clears the lip first, then think about distance.',
  },
  {
    id: 'short-chip-choice', cat: 'short', title: 'Just off the green, lots of green to work with',
    situation: 'You are 3 yd off the green on a tight fairway lie. The pin is 20 yd away on a flat green.',
    hole: { fairway: 'M60 390 L240 390 L240 200 L60 200 Z', green: [150, 110, 90, 70], pin: [170, 80], ball: [150, 190] },
    q: 'Best shot?', options: [
      { text: 'Lob wedge flop shot', ok: false, why: 'The highest-risk shot in golf, and unnecessary here. Small strike errors produce big distance errors.' },
      { text: 'Putter, or a bump-and-run with an 8- or 9-iron', ok: true, why: 'Get the ball rolling as soon as possible. A rolling ball is far more predictable than a flying one, and your worst result is still good.' },
      { text: 'Sand wedge pitch landing near the hole', ok: false, why: 'This works, but it\'s harder to control than a putt or bump-and-run on a tight lie.' },
    ],
    principle: 'Use the least loft that gets the ball onto the green and rolling: putt when you can, chip when you can\'t putt, pitch only when you must.',
  },
  {
    id: 'short-shortsided-bunker', cat: 'short', title: 'Short-sided in a greenside bunker',
    situation: 'You are in a greenside bunker with only 5 yd of green between the lip and the pin, which runs away from you downhill.',
    hole: { fairway: 'M60 390 L240 390 L240 220 L60 220 Z', hazards: [{ t: 'bunker', e: [150, 175, 40, 18] }], green: [150, 95, 90, 60], pin: [150, 140], ball: [150, 178], targets: [[150, 140, 'A'], [150, 90, 'B']] },
    q: 'What\'s the target?', options: [
      { text: 'Try to stop it next to the pin (A)', ok: false, why: 'Stopping it in 5 yd downhill needs a perfect shot; the common results are in the bunker or racing past anyway.' },
      { text: 'Get it out and onto the green, accepting 15–25 ft past (B)', ok: true, why: 'Avoid the double. Out and on with a two-putt is a bogey at worst, and sometimes you hole the putt.' },
    ],
    principle: 'When short-sided, the goal is to stay out of the big number, not to get up and down at any cost.',
  },
  {
    id: 'putt-lag', cat: 'putting', title: '45-ft putt',
    situation: 'You have a 45-ft putt across a medium-speed green.',
    hole: { fairway: 'M0 400 L300 400 L300 0 L0 0 Z', green: [150, 200, 130, 180], pin: [150, 60], ball: [150, 340] },
    q: 'What\'s the main goal?', options: [
      { text: 'Hole it: be aggressive', ok: false, why: 'Even tour players hole only a few percent from 45 ft. Charging it leads to 3-putts.' },
      { text: 'Speed: finish within about 3 ft, ideally just past the hole', ok: true, why: '3-putts mostly come from poor speed on long putts. Focus on distance and you take most of the 3-putts off the card.' },
      { text: 'Make sure you\'re short so the next putt is uphill', ok: false, why: 'Too passive: you leave long second putts, and putts that come up short never go in.' },
    ],
    principle: 'On long putts, speed is everything.',
  },
  {
    id: 'cond-into-wind', cat: 'conditions', title: '150 yd into a 15 mph wind',
    situation: '150 yd into a 15 mph headwind. Your 7-iron carries 155 and your 6-iron 165 in calm conditions.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', green: [150, 70, 44, 28], pin: [150, 70], ball: [150, 330], wind: 'into' },
    q: 'Which club and swing?', options: [
      { text: 'A hard 7-iron', ok: false, why: 'Swinging harder adds spin, and spin climbs into the wind. It often comes up short and drifts.' },
      { text: 'An easy, smooth 5- or 6-iron with a slightly lower finish', ok: true, why: 'A 15 mph headwind adds roughly 10–15% (about 165–175 yd effective). Clubbing up and swinging easy lowers the spin and gives a more solid flight.' },
    ],
    principle: '"When it\'s breezy, swing easy." Into the wind, take more club and less swing.',
  },
  {
    id: 'cond-ball-above', cat: 'conditions', title: 'Ball above your feet',
    situation: 'A right-hander has an iron shot from a lie where the ball is well above the feet.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', green: [150, 70, 44, 28], pin: [150, 70], ball: [150, 330] },
    q: 'Which way will the ball tend to go, and what do you do?', options: [
      { text: 'Left. Aim a little right, grip down, and make a flatter swing.', ok: true, why: 'With the ball above your feet, the swing gets flatter and the clubface points left at impact. Grip down for control and aim right of target.' },
      { text: 'Right. Aim left.', ok: false, why: 'That\'s the ball-below-feet pattern.' },
      { text: 'It flies straight. No adjustment.', ok: false, why: 'Sloping lies reliably change direction, especially with lofted clubs.' },
    ],
    principle: 'Ball above the feet goes left; ball below the feet goes right (for a right-hander).',
  },
  {
    id: 'cond-flyer', cat: 'conditions', title: 'Light rough, ball sitting up',
    situation: 'Your ball is in light rough with grass behind it, 150 yd to a pin with trouble long.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', hazards: [{ t: 'water', d: 'M60 10 L240 10 L240 35 L60 35 Z' }], green: [150, 75, 44, 28], pin: [150, 70], ball: [195, 320] },
    q: 'What should you expect?', options: [
      { text: 'A flyer: less spin, it may go farther and won\'t stop quickly. Consider less club and landing it short.', ok: true, why: 'Grass between the club and ball cuts spin. With trouble long, play for it to run.' },
      { text: 'It will come out short. Take more club.', ok: false, why: 'That\'s true of heavy rough. From light rough with the ball sitting up, flyers are the danger, and more club brings the water into play.' },
    ],
    principle: 'Light rough produces flyers; heavy rough grabs the club. Read the lie before you pick the club.',
  },
  {
    id: 'cond-downhill', cat: 'conditions', title: '150 yd, 15 yd downhill',
    situation: 'The green sits 15 yd below you, 150 yd away. Calm. Your 8-iron carries 142 and your 9-iron 131.',
    hole: { fairway: 'M110 390 C110 330 120 260 125 200 L185 200 C190 260 195 330 190 390 Z', green: [150, 70, 44, 28], pin: [150, 70], ball: [150, 330] },
    q: 'Which club?', options: [
      { text: '7-iron: 150 is a 7-iron', ok: false, why: 'Ignores the drop. It will fly long.' },
      { text: '9-iron (about 135 playing distance)', ok: true, why: 'A common rule of thumb is about 1 yd shorter per yard of drop, so 150 plays like about 135, which is a 9-iron for you.' },
      { text: '8-iron', ok: false, why: 'Close, but at 142 carry it likely flies the pin.' },
    ],
    principle: 'Adjust for elevation: roughly a yard per yard of height change.',
  },
  {
    id: 'score-after-double', cat: 'scoring', title: 'Just made a triple',
    situation: 'You made a triple on the last hole. The next hole is a tight par 4 with OB right.',
    hole: { fairway: FW_STRAIGHT, hazards: [{ t: 'ob', x: 240 }], green: [150, 50, 38, 26], pin: [150, 50], ball: [150, 385] },
    q: 'What\'s the right mindset?', options: [
      { text: 'Get it back with an aggressive birdie attempt', ok: false, why: 'Chasing strokes is how one bad hole becomes three. Aggression with OB in play is the opposite of what you need.' },
      { text: 'Play the hole on its merits, same routine and strategy as always', ok: true, why: 'The best scorers reset. Every hole is independent: pick the smart target, hit your stock shot, and take par or bogey.' },
    ],
    principle: 'Never chase a bad hole. Reset and play the next shot on its own merits.',
  },
  {
    id: 'score-par3-long', cat: 'approach', title: 'Long par 3, 205 yd',
    situation: '205 yd to a pin over a bunker, with water long. Your hybrid carries 200 with a wide dispersion.',
    hole: { fairway: 'M120 390 L180 390 L180 330 L120 330 Z', hazards: [{ t: 'bunker', e: [150, 108, 34, 12] }, { t: 'water', d: 'M60 10 L240 10 L240 30 L60 30 Z' }], green: [150, 70, 44, 28], pin: [150, 78], ball: [150, 360], targets: [[150, 78, 'A'], [150, 150, 'B']] },
    q: 'Best plan?', options: [
      { text: 'Hybrid at the flag (A)', ok: false, why: 'Long is water and short is a bunker; your wide dispersion brings both in.' },
      { text: 'Hybrid to the front-centre, accepting a long putt or a chip from short', ok: true, why: 'Aim at the fat part of the green; a miss short of the bunker leaves a simple chip, and long is unlikely. Bogey is the worst common result.' },
      { text: 'Lay up short with a wedge (B)', ok: false, why: 'Too passive: it gives up the chance of a par putt from the green, and still leaves a pitch over the bunker.' },
    ],
    principle: 'On long par 3s, play to the fat part of the green and let your short game save par.',
  },
  {
    id: 'putt-uphill', cat: 'putting', title: '8-ft putt: uphill or downhill?',
    situation: 'On an approach you can choose to leave the ball below the hole or above it on a sloping green.',
    hole: { fairway: 'M0 400 L300 400 L300 0 L0 0 Z', green: [150, 200, 130, 180], pin: [150, 180], ball: [150, 320], targets: [[150, 250, 'A'], [150, 110, 'B']] },
    q: 'Where would you rather putt from?', options: [
      { text: 'Below the hole, putting uphill (A)', ok: true, why: 'Uphill putts can be hit firmly on a straighter line, and a miss stays close. Downhill putts break more and run past.' },
      { text: 'Above the hole, putting downhill (B)', ok: false, why: 'Downhill putts are faster, break more and are harder to judge.' },
    ],
    principle: 'Leave yourself below the hole: plan approaches and chips for uphill putts.',
  },
];

// ---------- Hole renderer ----------
const escTxt = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Illustrated top-down hole, in the style of a yardage book / TV graphic: textured rough, striped fairway with a
// first cut, shaded tree clusters, bunkers with lips, water with banks, green with a collar, aim lines from the ball.
// Everything is drawn here (no map tiles), so it works offline. Same hole spec as before.
let holeN = 0;
const R = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function blob(cx, cy, rx, ry, seed, k = 0.18, n = 14) { // irregular closed shape around an ellipse
  const r = R(seed), pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, f = 1 + (r() - 0.5) * 2 * k; pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); }
  let d = '';
  for (let i = 0; i < n; i++) { // smooth through midpoints
    const p = pts[i], q = pts[(i + 1) % n], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    d += i === 0 ? `M${m[0].toFixed(1)},${m[1].toFixed(1)}` : '';
    const q2 = pts[(i + 1) % n], m2 = [(q2[0] + pts[(i + 2) % n][0]) / 2, (q2[1] + pts[(i + 2) % n][1]) / 2];
    d += ` Q${q2[0].toFixed(1)},${q2[1].toFixed(1)} ${m2[0].toFixed(1)},${m2[1].toFixed(1)}`;
  }
  return d + 'Z';
}

// ---------- Real holes ----------
// Aerial photos of real holes (USDA NAIP imagery via USGS, public domain), cropped and rotated so the shot
// plays up the picture, and stored in img/holes so they work offline. Coordinates are in the same 300x400
// frame as the drawn holes. A scenario without a matching photo keeps its drawing.
const PLACES = { fl: 'Ponte Vedra Beach, FL', ca: 'Torrey Pines, La Jolla, CA', ds: 'La Quinta, CA' };
const PHOTO_HOLES = {
  'tee-water-narrow': { photo: 'ds-water-right', ball: [100, 385], pin: [145, 72], targets: [[98, 172, 'A'], [78, 196, 'B']] },
  'tee-wide-open': { photo: 'ca-wide', ball: [150, 385] },
  'app-pin-left-water': { photo: 'fl-water-left', ball: [160, 375], pin: [133, 88], targets: [[133, 88, 'A'], [148, 96, 'B'], [162, 104, 'C']] },
  'app-shortside': { photo: 'ca-bunkers', ball: [150, 370], pin: [176, 80], targets: [[176, 80, 'A'], [144, 84, 'B']] },
  'app-front-back': { photo: 'ca-front-bunker', ball: [150, 350], pin: [157, 118] },
  'par5-layup': { photo: 'ds-par5', ball: [120, 370], pin: [135, 55], targets: [[135, 55, 'A'], [112, 225, 'B']] },
  'rec-trees': { photo: 'ca-bunkers', ball: [75, 235], pin: [160, 85], targets: [[118, 140, 'A'], [140, 220, 'B']] },
  'rec-fairway-bunker': { photo: 'ca-bunkers', ball: [165, 336], pin: [160, 85] },
  'short-chip-choice': { photo: 'ca-green', ball: [120, 322], pin: [160, 200] },
  'short-shortsided-bunker': { photo: 'ca-green', ball: [196, 282], pin: [190, 206], targets: [[190, 206, 'A'], [166, 165, 'B']] },
  'putt-lag': { photo: 'ca-green', ball: [118, 268], pin: [188, 172] },
  'cond-into-wind': { photo: 'fl-water-left', ball: [160, 375], pin: [148, 92] },
  'cond-ball-above': { photo: 'ca-front-bunker', ball: [150, 350], pin: [150, 100] },
  'cond-flyer': { photo: 'ds-par3', ball: [150, 375], pin: [155, 112] },
  'cond-downhill': { photo: 'ca-front-bunker', ball: [150, 350], pin: [150, 100] },
  'score-after-double': { photo: 'ca-ob-right', ball: [150, 385] },
  'score-par3-long': { photo: 'ds-par3', ball: [150, 375], pin: [158, 105], targets: [[158, 105, 'A'], [150, 165, 'B']] },
  'putt-uphill': { photo: 'ca-green', pin: [150, 200], targets: [[150, 250, 'A'], [150, 135, 'B']] },
};
const CLUB_Q_HOLE = { photo: 'ca-front-bunker', ball: [150, 350], pin: [150, 100] };

export function holeSVG(h) {
  if (!h) return '';
  const id = 'h' + (++holeN);
  const u = k => `url(#${id}${k})`;
  let s = `<svg viewBox="0 0 300 400" class="hole" role="img" aria-label="Hole diagram"><defs>
<filter id="${id}n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0.08  0 0 0 0 0  0 0 0 0.55 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
<filter id="${id}sh" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.2"/><feOffset dx="3" dy="4"/><feComponentTransfer><feFuncA type="linear" slope="0.45"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="${id}in"><feGaussianBlur in="SourceAlpha" stdDeviation="2"/><feOffset dx="-1.5" dy="-2"/><feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="i"/><feFlood flood-color="#000" flood-opacity="0.35"/><feComposite in2="i" operator="in"/><feComposite in2="SourceGraphic" operator="over"/></filter>
<pattern id="${id}st" width="300" height="24" patternUnits="userSpaceOnUse"><rect width="300" height="12" fill="#86C66A"/><rect y="12" width="300" height="12" fill="#79BB5E"/></pattern>
<pattern id="${id}gs" width="300" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)"><rect width="300" height="5" fill="#A6E38A"/><rect y="5" width="300" height="5" fill="#98D97C"/></pattern>
<radialGradient id="${id}sand" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#F6EBC8"/><stop offset="0.7" stop-color="#E7D3A0"/><stop offset="1" stop-color="#CDB37A"/></radialGradient>
<linearGradient id="${id}wat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E78B8"/><stop offset="1" stop-color="#1D5A92"/></linearGradient>
<radialGradient id="${id}tree" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#4C8F3E"/><stop offset="0.6" stop-color="#2F6A2C"/><stop offset="1" stop-color="#1F4D20"/></radialGradient>
<radialGradient id="${id}vig" cx="50%" cy="50%" r="75%"><stop offset="0.65" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.35"/></radialGradient>
<clipPath id="${id}fw"><path d="${h.fairway || ''}"/></clipPath>
</defs>
<rect width="300" height="400" fill="#4F8A3F"/>` + (h.photo ? `<image href="img/holes/${escTxt(h.photo)}.jpg" width="300" height="400" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect width="300" height="400" fill="#4F8A3F" filter="${u('n')}"/>`);
  if (h.photo) h = { ...h, fairway: null, hazards: [], green: null, teeBox: false };
  if (h.fairway) s += `<path d="${h.fairway}" fill="none" stroke="#5E9C4A" stroke-width="16" stroke-linejoin="round"/>` // first cut
    + `<path d="${h.fairway}" fill="${u('st')}" filter="${u('in')}"/>`;
  if (h.ball && h.ball[1] > 365 && h.teeBox !== false) { const [x, y] = h.ball; s += `<rect x="${x - 26}" y="${y - 12}" width="52" height="30" rx="6" fill="#8ACB6E" stroke="#6FAF55" stroke-width="2" filter="${u('sh')}"/><circle cx="${x - 16}" cy="${y - 4}" r="2.6" fill="#fff"/><circle cx="${x + 16}" cy="${y - 4}" r="2.6" fill="#fff"/>`; } // tee box
  let seed = 7;
  const water = [], bunkers = [], trees = [], ob = [];
  for (const z of h.hazards || []) (z.t === 'trees' ? trees : z.t === 'bunker' ? bunkers : z.t === 'ob' ? ob : water).push(z);
  for (const z of water) s += `<path d="${z.d}" fill="none" stroke="#3E6E33" stroke-width="7" stroke-linejoin="round"/><path d="${z.d}" fill="${u('wat')}" filter="${u('in')}"/><path d="${z.d}" fill="none" stroke="#8EC5EA" stroke-width="1.2" stroke-opacity="0.7"/>`;
  if (h.green) {
    const [gx, gy, rx, ry] = h.green;
    s += `<path d="${blob(gx, gy, rx + 6, ry + 6, 11, 0.08)}" fill="#6FB257" filter="${u('sh')}"/><path d="${blob(gx, gy, rx, ry, 11, 0.08)}" fill="${u('gs')}"/>`;
  }
  for (const z of bunkers) { const [x, y, rx, ry] = z.e; s += `<path d="${blob(x, y, rx, ry, seed += 5, 0.22)}" fill="${u('sand')}" stroke="#F8F1DA" stroke-width="1.6" filter="${u('in')}"/>`; }
  for (const z of trees) for (const [x, y, r] of z.c) {
    s += `<g filter="${u('sh')}">`;
    const rr = R(seed += 3);
    for (let k = 0; k < 4; k++) { const a = rr() * 6.28, d = r * 0.35 * rr(); s += `<circle cx="${(x + Math.cos(a) * d).toFixed(1)}" cy="${(y + Math.sin(a) * d).toFixed(1)}" r="${(r * (0.6 + 0.25 * rr())).toFixed(1)}" fill="${u('tree')}"/>`; }
    s += `</g>`;
  }
  for (const z of ob) { s += `<line x1="${z.x}" y1="0" x2="${z.x}" y2="400" stroke="#fff" stroke-width="1.5" stroke-opacity="0.6"/>`; for (let y = 12; y < 400; y += 26) s += `<rect x="${z.x - 2}" y="${y}" width="4" height="9" rx="1" fill="#fff" stroke="#333" stroke-width="0.5"/>`; s += `<rect x="${z.x + 5}" y="188" width="26" height="16" rx="4" fill="#fff"/><text x="${z.x + 18}" y="200" text-anchor="middle" fill="#B91C1C" font-size="11" font-weight="800" font-family="system-ui,sans-serif">OB</text>`; }
  // aim lines from the ball to each target
  if (h.ball) for (const [x, y] of h.targets || []) s += `<line x1="${h.ball[0]}" y1="${h.ball[1]}" x2="${x}" y2="${y}" stroke="#fff" stroke-width="1.6" stroke-dasharray="5 5" stroke-opacity="0.85"/>`;
  if (h.pin) { const [x, y] = h.pin; s += `<ellipse cx="${x + 9}" cy="${y + 2}" rx="10" ry="2.2" fill="#000" opacity="0.25"/><circle cx="${x}" cy="${y}" r="3.2" fill="#1b1b1b" stroke="#fff" stroke-width="0.8"/><line x1="${x}" y1="${y}" x2="${x}" y2="${y - 26}" stroke="#F8FAFC" stroke-width="2"/><path d="M${x} ${y - 26} l14 5 l-14 5z" fill="#E11D48"/>`; }
  if (h.ball) s += `<circle cx="${h.ball[0] + 1.5}" cy="${h.ball[1] + 2}" r="5.5" fill="#000" opacity="0.3"/><circle cx="${h.ball[0]}" cy="${h.ball[1]}" r="5.5" fill="#fff" stroke="#9CA3AF" stroke-width="0.8"/>`;
  for (const [x, y, l] of h.targets || []) s += `<g filter="${u('sh')}"><circle cx="${x}" cy="${y}" r="12" fill="#F5C518" stroke="#0E3B2C" stroke-width="2.5"/></g><text x="${x}" y="${y + 4.5}" text-anchor="middle" fill="#0E3B2C" font-size="13" font-weight="900" font-family="system-ui,sans-serif">${escTxt(l)}</text>`;
  s += `<rect width="300" height="400" fill="${u('vig')}" pointer-events="none"/>`;
  if (h.wind) { const up = h.wind === 'into'; s += `<g transform="translate(262 362)"><circle r="26" fill="#0B1F17" fill-opacity="0.78" stroke="#fff" stroke-opacity="0.5"/><path d="M0 12 L0 -12 M-6 -5 L0 -12 L6 -5" stroke="#F5C518" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="rotate(${up ? 180 : 0})"/><text y="21" text-anchor="middle" fill="#fff" font-size="7.5" font-weight="800" letter-spacing="1" font-family="system-ui,sans-serif">WIND</text></g>`; }
  if (h.photo) s += `<text x="6" y="394" fill="#fff" fill-opacity="0.85" font-size="8" font-family="system-ui,sans-serif" style="paint-order:stroke" stroke="#000" stroke-opacity="0.5" stroke-width="2">Real hole · ${escTxt(PLACES[h.photo.slice(0, 2)] || '')} · USDA NAIP aerial</text>`;
  return s + '</svg>';
}
for (const sc of SCENARIOS) if (PHOTO_HOLES[sc.id]) sc.hole = { ...PHOTO_HOLES[sc.id], wind: sc.hole.wind };

// ---------- Club-selection questions from the player's own distances ----------
export const SAMPLE_CLUBS = [['Driver', 230], ['3W', 210], ['Hybrid', 190], ['5i', 175], ['6i', 165], ['7i', 155], ['8i', 145], ['9i', 135], ['PW', 120], ['GW', 105], ['SW', 90]]
  .map(([club, carry]) => ({ club, carry }));

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];

export function makeClubQuestion(clubs) {
  const list = (clubs || []).filter(c => +c.carry > 0).map(c => ({ ...c, carry: +c.carry })).sort((a, b) => a.carry - b.carry);
  const own = list.length >= 4;
  const bag = own ? list : SAMPLE_CLUBS;
  const irons = bag.filter(c => c.carry <= 200 && c.carry >= 80);
  const usable = irons.length >= 4 ? irons : bag;
  const base = rnd(usable[0].carry + 5, usable[usable.length - 1].carry - 5);
  const cond = pick([
    { wind: 0, elevation: 0, temp: 70, text: 'Calm, flat' },
    { wind: rnd(8, 20), elevation: 0, temp: 70, text: null },
    { wind: -rnd(8, 15), elevation: 0, temp: 70, text: null },
    { wind: 0, elevation: rnd(8, 20), temp: 70, text: null },
    { wind: 0, elevation: -rnd(8, 20), temp: 70, text: null },
    { wind: 0, elevation: 0, temp: rnd(40, 50), text: null },
  ]);
  const parts = [];
  if (cond.wind > 0) parts.push(`${cond.wind} mph into the wind`);
  if (cond.wind < 0) parts.push(`${-cond.wind} mph downwind`);
  if (cond.elevation > 0) parts.push(`green ${cond.elevation} yd uphill`);
  if (cond.elevation < 0) parts.push(`green ${-cond.elevation} yd downhill`);
  if (cond.temp < 60) parts.push(`${cond.temp}°F`);
  const r = pickClub(base, usable, cond);
  const i = usable.indexOf(r.pick);
  const opts = [usable[i - 1], r.pick, usable[i + 1], usable[i + 2] || usable[i - 2]].filter(Boolean);
  const uniq = [...new Set(opts)].slice(0, 4).sort((a, b) => a.carry - b.carry);
  return {
    id: 'club-' + base, cat: 'clubs', generated: true, sample: !own,
    title: `${base} yd to the pin`,
    situation: `${base} yd to a middle pin, fairway lie. ${cond.text || parts.join(', ')}.${own ? '' : ' (Sample distances: add your Arccos distances in Data & settings to make these yours.)'}`,
    hole: { ...CLUB_Q_HOLE, wind: cond.wind > 0 ? 'into' : cond.wind < 0 ? 'down' : null },
    q: 'Which club?',
    options: uniq.map(c => ({ text: `${c.club} (${c.carry} carry)`, ok: c === r.pick,
      why: c === r.pick ? `Plays like about ${r.playsLike} yd. Your ${c.club} carries ${c.carry}, the shortest club that covers it.` : c.carry < r.playsLike ? `Carries ${c.carry}, short of the ${r.playsLike}-yd playing distance.` : `Carries ${c.carry}: more than you need for ${r.playsLike} yd.` })),
    principle: 'Work out the "plays like" distance first: about 1% per mph into the wind, half that downwind, a yard per yard of elevation, and about 2 yd per 10°F below 70°F. Then pick the club that carries it.',
  };
}

// Build a round of questions: mix fixed scenarios (least-recently-seen first) with club questions.
export function buildRound(clubs, progress = {}, { n = 8, cat = 'all' } = {}) {
  const seen = progress.seen || {};
  let pool = SCENARIOS.filter(s => cat === 'all' || s.cat === cat);
  pool = pool.map(s => ({ s, k: (seen[s.id] || 0) + Math.random() * 0.5 })).sort((a, b) => a.k - b.k).map(x => x.s);
  const out = [];
  const clubQs = cat === 'clubs' ? n : cat === 'all' ? Math.max(2, Math.round(n / 4)) : 0;
  for (let i = 0; i < clubQs; i++) out.push(makeClubQuestion(clubs));
  out.push(...pool.slice(0, n - out.length));
  // shuffle questions and options
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.map(q => ({ ...q, options: q.generated ? q.options : [...q.options].sort(() => Math.random() - 0.5) }));
}
